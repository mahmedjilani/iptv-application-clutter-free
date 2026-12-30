"""IPTV Player - local backend for Xtream Codes accounts (standard library only).

Serves the UI on 127.0.0.1, talks to the provider, and relays streams so the
browser engine can play them. Run with pythonw to get the app window.
"""
import base64
import ctypes
import http.client
import json
import os
import re
import select
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP_ID = "iptv-player-local"
VERSION = "1.0.1"
# In the packaged .exe, bundled files are unpacked to a temporary folder.
WEB = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent)).resolve() / "web"
DATA = Path(os.environ.get("IPTV_DATA") or
            Path(os.environ.get("LOCALAPPDATA", Path.home())) / "IPTVPlayer")
PORTS = [int(os.environ["IPTV_PORT"])] if os.environ.get("IPTV_PORT") else range(8731, 8741)
USER_AGENT = "IPTVPlayer/1.0"
VOD_TYPES = {"mp4": "video/mp4", "m4v": "video/mp4", "mkv": "video/x-matroska", "ts": "video/mp2t"}
CACHE_SECONDS = 6 * 3600
LIVE_SILENCE = 12   # seconds without data before reconnecting; some providers pause for 10 between bursts
LIVE_RETRIES = 12
MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".ico": "image/x-icon"}


class AppError(Exception):
    """An error whose message is safe and useful to show in the UI."""


# ---------- password protection (Windows DPAPI, tied to this Windows user) ----------

class _Blob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _dpapi(func, data):
    buf = ctypes.create_string_buffer(data, len(data))
    src, out = _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), _Blob()
    if not func(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(out)):
        raise AppError("Windows could not unlock the saved password. Remove the account and add it again.")
    try:
        return ctypes.string_at(out.pbData, out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(out.pbData)


def protect(text):
    return base64.b64encode(_dpapi(ctypes.windll.crypt32.CryptProtectData, text.encode())).decode()


def unprotect(text):
    return _dpapi(ctypes.windll.crypt32.CryptUnprotectData, base64.b64decode(text)).decode()


# ---------- saved state ----------

class Store:
    def __init__(self):
        self.lock = threading.RLock()
        self.path = DATA / "state.json"
        self.data = {"profiles": [], "active": None, "fav": {}, "progress": {}}
        if self.path.exists():
            try:
                self.data.update(json.loads(self.path.read_text("utf-8")))
            except ValueError:
                shutil.copy(self.path, self.path.with_suffix(".damaged.json"))
        self.data.setdefault("groups", {})  # per account: channel ids belong to a provider
        self.data.setdefault("custom", [])
        self.take_import()

    def take_import(self):
        """Merge channels and groups left in import.json, once, then remove that file."""
        path = DATA / "import.json"
        if not path.exists():
            return
        try:
            extra = json.loads(path.read_text("utf-8"))
            have = {c["url"] for c in self.data["custom"]}
            custom = [c for c in extra["custom"] if c["url"] not in have]
            groups = {pid: self.data["groups"].get(pid, []) + g for pid, g in extra["groups"].items()}
        except (ValueError, KeyError, TypeError, AttributeError):
            path.replace(path.with_suffix(".damaged.json"))
            return
        self.data["custom"] += custom
        self.data["groups"].update(groups)
        self.save()
        path.unlink()

    def save(self):
        DATA.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data), "utf-8")
        os.replace(tmp, self.path)

    def active(self):
        with self.lock:
            for p in self.data["profiles"]:
                if p["id"] == self.data["active"]:
                    return p
        raise AppError("No account is selected.")

    def custom(self, cid):
        with self.lock:
            for c in self.data["custom"]:
                if c["id"] == cid:
                    return c
        raise AppError("That channel is no longer in My Channels.")

    def public(self):
        with self.lock:
            pid = self.data["active"]
            return {
                "profiles": [{k: p[k] for k in ("id", "name", "server", "username")}
                             for p in self.data["profiles"]],
                "active": pid,
                "fav": self.data["fav"].get(pid, {}),
                "progress": self.data["progress"].get(pid, {}),
                "custom": self.data["custom"],
                "groups": self.data["groups"].get(pid, []),
            }


# ---------- provider access ----------

def open_url(url, insecure=False, headers=None, timeout=25):
    if urllib.parse.urlsplit(url).scheme not in ("http", "https"):
        raise AppError("Only http and https addresses are supported.")
    ctx = ssl._create_unverified_context() if insecure else ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **(headers or {})})
    return urllib.request.urlopen(req, timeout=timeout, context=ctx)


def explain(err):
    if isinstance(err, AppError):
        return str(err)
    if isinstance(err, urllib.error.HTTPError):
        hints = {401: "the username or password was refused",
                 403: "access was refused: the account may be expired, blocked, or already in use on another device",
                 404: "this address or stream was not found"}
        return f"The provider answered with error {err.code}" + (
            f": {hints[err.code]}." if err.code in hints else ".")
    reason = getattr(err, "reason", err)
    if isinstance(reason, ssl.SSLCertVerificationError):
        return ("The provider's security certificate is not valid. Try http:// in the address, "
                "or tick the certificate option if you trust this provider.")
    if isinstance(reason, socket.gaierror):
        return "That server address could not be found. Check the spelling and your internet connection."
    if isinstance(reason, TimeoutError):
        return "The provider took too long to answer."
    if isinstance(reason, ConnectionRefusedError):
        return "The provider refused the connection. Check the port number in the address."
    return f"Could not reach the provider ({type(reason).__name__})."


def parse_login(body):
    """Accept separate fields, or a full get.php / player_api.php link in the server field."""
    raw = (body.get("server") or "").strip()
    user, pw = (body.get("username") or "").strip(), (body.get("password") or "").strip()
    if not raw:
        raise AppError("Enter the server address.")
    if "://" not in raw:
        raw = "http://" + raw
    try:
        parts = urllib.parse.urlsplit(raw)
        parts.port
    except ValueError:
        raise AppError("That server address is not valid.")
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise AppError("That server address is not valid.")
    query = urllib.parse.parse_qs(parts.query)
    user = user or query.get("username", [""])[0]
    pw = pw or query.get("password", [""])[0]
    if not user or not pw:
        raise AppError("Enter the username and password.")
    path = re.sub(r"/[^/]*\.php$", "", parts.path).rstrip("/")
    return f"{parts.scheme}://{parts.netloc}{path}", user, pw


def text(value):
    return value if isinstance(value, str) else "" if value is None else str(value)


def number(value):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return 0


def b64text(value):
    try:
        return base64.b64decode(text(value), validate=True).decode("utf-8")
    except ValueError:
        return text(value)


def picture(value):
    if isinstance(value, list):
        value = value[0] if value else ""
    value = text(value).strip()
    return value if value.lower().startswith(("http://", "https://")) else ""


class Provider:
    def __init__(self, server, username, password, insecure=False):
        self.server, self.username, self.password, self.insecure = server, username, password, insecure

    @classmethod
    def current(cls):
        p = store.active()
        return cls(p["server"], p["username"], unprotect(p["password"]), p.get("insecure", False))

    def call(self, action=None, **params):
        query = {"username": self.username, "password": self.password, **params}
        if action:
            query["action"] = action
        url = f"{self.server}/player_api.php?{urllib.parse.urlencode(query)}"
        with open_url(url, self.insecure, timeout=60) as r:
            raw = r.read()
        try:
            return json.loads(raw.decode("utf-8", "replace"), strict=False)
        except ValueError:
            raise AppError("That server did not answer like an Xtream Codes service. Check the address and port.")

    def account(self):
        data = self.call()
        info = data.get("user_info") if isinstance(data, dict) else None
        if not isinstance(info, dict):
            raise AppError("That server did not answer like an Xtream Codes service. Check the address and port.")
        if number(info.get("auth", 1)) == 0:
            raise AppError("The provider refused this username or password.")
        return {"status": text(info.get("status")), "expires": number(info.get("exp_date")),
                "active": number(info.get("active_cons")), "max": number(info.get("max_connections"))}

    def stream_url(self, kind, sid, ext):
        q = lambda s: urllib.parse.quote(s, safe="")
        return f"{self.server}/{kind}/{q(self.username)}/{q(self.password)}/{sid}.{ext}"

    def catalogue(self, kind):
        cat_action, list_action, id_key = {
            "live": ("get_live_categories", "get_live_streams", "stream_id"),
            "movie": ("get_vod_categories", "get_vod_streams", "stream_id"),
            "series": ("get_series_categories", "get_series", "series_id")}[kind]
        cats, rows = self.call(cat_action), self.call(list_action)
        cats = cats if isinstance(cats, list) else []
        rows = list(rows.values()) if isinstance(rows, dict) else rows if isinstance(rows, list) else []
        items = []
        for r in rows:
            if not isinstance(r, dict) or not re.fullmatch(r"\d+", text(r.get(id_key))):
                continue
            items.append({"id": text(r[id_key]), "n": text(r.get("name")).strip() or "Untitled",
                          "c": text(r.get("category_id")),
                          "i": picture(r.get("cover") if kind == "series" else r.get("stream_icon")),
                          "x": safe_ext(r.get("container_extension")), "r": text(r.get("rating"))[:4]})
        return {"categories": [{"id": text(c.get("category_id")), "n": text(c.get("category_name"))}
                               for c in cats if isinstance(c, dict)], "items": items}

    def details(self, kind, sid):
        data = self.call("get_series_info", series_id=sid) if kind == "series" else \
            self.call("get_vod_info", vod_id=sid)
        data = data if isinstance(data, dict) else {}
        info = data.get("info") if isinstance(data.get("info"), dict) else {}
        out = {"plot": text(info.get("plot") or info.get("description")), "genre": text(info.get("genre")),
               "cast": text(info.get("cast") or info.get("actors")), "director": text(info.get("director")),
               "date": text(info.get("releaseDate") or info.get("releasedate") or info.get("release_date")),
               "duration": text(info.get("duration")),
               "cover": picture(info.get("cover_big") or info.get("movie_image") or info.get("cover")),
               "backdrop": picture(info.get("backdrop_path"))}
        if kind == "series":
            eps = data.get("episodes") or {}
            groups = eps.values() if isinstance(eps, dict) else eps
            seasons = {}
            for group in groups:
                for e in group if isinstance(group, list) else [group]:
                    if not isinstance(e, dict) or not re.fullmatch(r"\d+", text(e.get("id"))):
                        continue
                    ei = e.get("info") if isinstance(e.get("info"), dict) else {}
                    seasons.setdefault(number(e.get("season")), []).append(
                        {"id": text(e["id"]), "num": number(e.get("episode_num")), "n": text(e.get("title")),
                         "x": safe_ext(e.get("container_extension")), "plot": text(ei.get("plot")),
                         "duration": text(ei.get("duration"))})
            out["seasons"] = [{"season": s, "episodes": sorted(seasons[s], key=lambda e: e["num"])}
                              for s in sorted(seasons)]
        return out

    def epg(self, sid):
        data = self.call("get_short_epg", stream_id=sid, limit=8)
        rows = data.get("epg_listings") if isinstance(data, dict) else None
        return [{"title": b64text(r.get("title")), "desc": b64text(r.get("description")),
                 "start": number(r.get("start_timestamp")), "stop": number(r.get("stop_timestamp"))}
                for r in rows or [] if isinstance(r, dict)]


def safe_ext(value):
    value = text(value).lower().strip(".")
    return value if re.fullmatch(r"[a-z0-9]{2,5}", value) else "mp4"


store = Store()
cache, cache_lock = {}, threading.Lock()


def catalogue(kind, refresh):
    pid = store.active()["id"]
    with cache_lock:
        hit = cache.get((pid, kind))
    if hit and not refresh and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    data = Provider.current().catalogue(kind)
    with cache_lock:
        cache[(pid, kind)] = (time.time(), data)
    return data


# ---------- one stream at a time: most accounts allow a single connection ----------

class CurrentStream:
    def __init__(self):
        self.lock, self.resp = threading.Lock(), None

    def replace(self, resp):
        with self.lock:
            old, self.resp = self.resp, resp
        if old is not None:
            try:  # shutdown (not close) safely wakes the thread that is reading
                old.fp.raw._sock.shutdown(socket.SHUT_RDWR)
            except (AttributeError, OSError, ValueError):
                pass

    def swap(self, old, new):
        """Take over from old, unless something else started in the meantime."""
        with self.lock:
            if self.resp is not old:
                return False
            self.resp = new
            return True

    def release(self, resp):
        with self.lock:
            if self.resp is resp:
                self.resp = None


slots = {name: CurrentStream() for name in ("", "1", "2", "3")}


class VodFile:
    """Anti-freeze for movies and episodes.

    One background download fills a large reserve in memory and reconnects by itself
    when the provider drops, stalls or briefly refuses. The player reads from that
    reserve, so its many small jumps do not each cost a new provider connection.
    """
    BLOCK = 1 << 18  # 256 KB
    AHEAD = 192 * 4  # blocks to keep ready in front of the viewer (192 MB)
    KEEP = 288 * 4   # blocks held in memory in total
    PATIENCE = 30  # seconds of failed attempts before giving up

    def __init__(self, url, insecure):
        self.url, self.insecure = url, insecure
        self.cond = threading.Condition()
        self.blocks, self.size, self.ctype, self.error = {}, None, "", None
        self.readers, self.serial = {}, 0      # request number -> [block wanted, waiting?]
        self.resp, self.stopped, self.ranges = None, False, True
        self.speed, self.last_used = 0.0, time.monotonic()
        threading.Thread(target=self.run, daemon=True).start()

    # --- download side ---
    def missing(self, first, count):
        end = first + count if self.size is None else min(first + count, -(-self.size // self.BLOCK))
        return next((b for b in range(first, end) if b not in self.blocks), None)

    def next_block(self):
        if not self.readers:
            return None
        newest = self.readers[max(self.readers)][0]
        target = self.missing(newest, 16)
        if target is None:
            target = next((w for w, waiting in self.readers.values() if waiting and w not in self.blocks), None)
        return self.missing(newest, self.AHEAD) if target is None else target

    def close(self):
        resp, self.resp = self.resp, None
        if resp is not None:
            try:
                resp.close()
            except OSError:
                pass

    def run(self):
        pos, failing, tries, marks = 0, None, 0, []
        while True:
            with self.cond:
                target = self.next_block()
                while target is None and not self.stopped:
                    if not self.cond.wait(5) and not self.readers and time.monotonic() - self.last_used > 20:
                        self.close()               # paused for long: free the provider connection
                        if time.monotonic() - self.last_used > 900:
                            self.blocks.clear()
                    target = self.next_block()
                if self.stopped:
                    self.close()
                    return
            try:
                near = self.resp is not None and (pos <= target <= pos + 8 or not self.ranges and pos <= target)
                if not near:
                    self.close()
                    pos = target
                    resp = open_url(self.url, self.insecure, {"Range": f"bytes={pos * self.BLOCK}-"}, timeout=10)
                    self.resp = resp
                    if resp.status == 206:
                        total = (resp.headers.get("Content-Range") or "").rpartition("/")[2]
                        size = int(total) if total.isdecimal() else pos * self.BLOCK + number(resp.headers.get("Content-Length"))
                    else:
                        pos, self.ranges, size = 0, False, number(resp.headers.get("Content-Length"))
                    if not size or "text/html" in (resp.headers.get("Content-Type") or ""):
                        raise AppError("The provider did not send a video file.")
                    with self.cond:
                        self.size, self.ctype = size, resp.headers.get("Content-Type") or ""
                        self.cond.notify_all()
                want, data = min(self.BLOCK, self.size - pos * self.BLOCK), bytearray()
                while len(data) < want and not self.stopped:
                    chunk = self.resp.read1(min(262144, want - len(data)))
                    if not chunk:
                        raise ConnectionResetError
                    data += chunk
                    now = time.monotonic()
                    marks = [m for m in marks if now - m[0] < 5] + [(now, len(chunk))]
                    self.speed = sum(m[1] for m in marks) * 8 / 1e6 / max(now - marks[0][0], 1)
                if self.stopped:
                    continue
                with self.cond:
                    self.blocks[pos] = bytes(data)
                    self.trim()
                    self.error, failing, tries = None, None, 0
                    self.cond.notify_all()
                pos += 1
                if pos * self.BLOCK >= self.size:
                    self.close()
            except Exception as err:
                self.close()
                if self.stopped:
                    return
                failing, tries = failing or time.monotonic(), tries + 1
                gone = isinstance(err, urllib.error.HTTPError) and err.code in (404, 410) and tries > 1
                if gone or isinstance(err, AppError) or time.monotonic() - failing > self.PATIENCE:
                    with self.cond:
                        self.error = explain(err)
                        self.readers.clear()
                        self.cond.notify_all()
                    failing, tries = None, 0
                else:
                    time.sleep(min(0.4 * tries, 3))

    def trim(self):
        """Forget what is furthest from the viewer, but keep the file's start and end (its index)."""
        if len(self.blocks) <= self.KEEP or not self.readers:
            return
        at, last = self.readers[max(self.readers)][0], -(-self.size // self.BLOCK)
        spare = [b for b in self.blocks if 8 <= b < last - 16]
        if spare:
            del self.blocks[max(spare, key=lambda b: at - b if b < at else (b - at) / 4)]

    def stop(self):
        with self.cond:
            self.stopped = True
            self.readers.clear()
            self.blocks.clear()
            self.cond.notify_all()
        resp = self.resp
        try:
            resp.fp.raw._sock.shutdown(socket.SHUT_RDWR)
        except (AttributeError, OSError, ValueError):
            pass

    # --- player side ---
    def enter(self, block):
        with self.cond:
            self.serial += 1
            self.readers[self.serial] = [block, True]
            self.error = None
            self.cond.notify_all()
            return self.serial

    def leave(self, me):
        with self.cond:
            self.readers.pop(me, None)
            self.last_used = time.monotonic()

    def wait_for(self, me, ready, connection):
        while not ready():
            if self.error:
                raise AppError(self.error)
            if self.stopped or me not in self.readers or hung_up(connection):
                raise ConnectionAbortedError
            self.cond.wait(1)

    def get(self, me, block, connection):
        with self.cond:
            if me in self.readers:
                self.readers[me] = [block, True]
            self.cond.notify_all()
            self.wait_for(me, lambda: block in self.blocks, connection)
            self.readers[me][1] = False
            return self.blocks[block]

    def status(self):
        with self.cond:
            at = self.readers[max(self.readers)][0] if self.readers else 0
            end = self.missing(at, self.AHEAD)
            total = -(-self.size // self.BLOCK) if self.size else 0
            return {"error": self.error, "mbps": round(self.speed, 1), "got": bool(self.blocks), "size": self.size or 0,
                    "ahead": ((end if end is not None else min(at + self.AHEAD, total)) - at) * self.BLOCK >> 20, "complete": end is None}


def hung_up(connection):
    try:
        ready = select.select([connection], [], [], 0)[0]
        return bool(ready) and connection.recv(1, socket.MSG_PEEK) == b""
    except (OSError, ValueError):
        return True


vod, vod_lock = None, threading.Lock()


def take_over(url=None, insecure=False, slot=None):
    """Free the provider connection for something new. Returns the file for url, if one is given.

    With a slot, only that slot is freed, so other multiview channels keep playing."""
    global vod
    with vod_lock:
        if vod is not None and (vod.url != url or vod.stopped):
            vod.stop()
            vod = None
        for name, stream in slots.items():
            if slot is None or name in ("", slot):
                stream.replace(None)
        if url and vod is None:
            vod = VodFile(url, insecure)
        return vod


def find_vlc():
    for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)")):
        if base and (exe := Path(base) / "VideoLAN" / "VLC" / "vlc.exe").exists():
            return str(exe)
    return shutil.which("vlc")


live_sessions = {}  # live playlist address -> (address it redirected to, last used)


def rewrite_playlist(body, base):
    link = lambda u: "/hls?u=" + urllib.parse.quote(urllib.parse.urljoin(base, u), safe="")
    out = []
    for line in body.splitlines():
        s = line.strip()
        if s and not s.startswith("#"):
            line = link(s)
        elif s:
            line = re.sub(r'URI="([^"]+)"', lambda m: f'URI="{link(m[1])}"', line)
        out.append(line)
    return "\n".join(out) + "\n"


def packet_start(data):
    """Offset of the first MPEG-TS packet, or None if there is no regular packet pattern."""
    for i in range(min(188, len(data) - 188 * 3)):
        if data[i] == data[i + 188] == data[i + 376] == 0x47:
            return i
    return None


idle_ticks = 0


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass  # request lines can contain account details

    def allowed(self):
        """Only this app's own page may talk to the server, not other websites."""
        host = self.headers.get("Host", "")
        return host == f"127.0.0.1:{self.server.server_port}" and \
            self.headers.get("Sec-Fetch-Site", "none") in ("same-origin", "none")

    def reply(self, body, status=200, ctype="application/json; charset=utf-8"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def run(self, action):
        global idle_ticks
        idle_ticks = 0
        if not self.allowed():
            self.close_connection = True
            return self.reply({"error": "Not allowed."}, 403)
        try:
            url = urllib.parse.urlsplit(self.path)
            action(url.path, {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()})
        except (ConnectionError, socket.timeout) as e:
            if isinstance(e, ConnectionRefusedError):
                self.reply({"error": explain(e)}, 502)
            self.close_connection = True
        except Exception as e:
            code = e.code if isinstance(e, urllib.error.HTTPError) else 400 if isinstance(e, AppError) else 502
            try:
                self.reply({"error": explain(e)}, code if code >= 400 else 502)
            except OSError:
                self.close_connection = True

    def do_GET(self):
        self.run(self.get)

    def do_POST(self):
        self.run(self.post)

    def get(self, path, q):
        if path == "/api/ping":
            return self.reply({"app": APP_ID, "version": VERSION})
        if path == "/api/state":
            return self.reply({**store.public(), "vlc": bool(find_vlc())})
        if path == "/api/vod":
            return self.reply(vod.status() if vod else {})
        if path == "/api/account":
            return self.reply(Provider.current().account())
        if path == "/api/list" and q.get("type") in ("live", "movie", "series"):
            return self.reply(catalogue(q["type"], "refresh" in q))
        if path == "/api/info" and q.get("type") in ("movie", "series") and q.get("id", "").isdecimal():
            return self.reply(Provider.current().details(q["type"], q["id"]))
        if path == "/api/epg" and q.get("id", "").isdecimal():
            return self.reply(Provider.current().epg(q["id"]))
        if m := re.fullmatch(r"/stream/(live|movie|series)/(\d+)\.([a-z0-9]{2,5})", path):
            provider = Provider.current()
            slot = q.get("slot", "")  # multiview: each provider channel has its own slot
            if m[1] == "live":
                take_over(slot=slot if slot in ("1", "2", "3") else None)
            url = provider.stream_url(*m.groups())
            if m[1] != "live":
                return self.send_vod(take_over(url, provider.insecure), m[3], q.get("from"))
            if m[1] == "live" and m[3] == "ts":
                return self.relay_live(url, provider.insecure, slots[slot if slot in slots else ""])
            # The provider answers with a redirect that opens a new session, and counts each
            # one as a connection. Keep refreshing the playlist inside the session we have.
            pin, used = live_sessions.get(url, (None, 0))
            if pin and time.time() - used < 30:
                try:
                    return self.relay(pin, provider.insecure, track=False, session=url)
                except (OSError, http.client.HTTPException):
                    live_sessions.pop(url, None)
            return self.relay(url, provider.insecure, track=False, session=url)
        if m := re.fullmatch(r"/custom/(c[0-9a-f]+)\.(ts|m3u8)", path):
            url = store.custom(m[1])["url"]  # not the provider's server, so nothing to free
            return self.relay_live(url, False, CurrentStream()) if m[2] == "ts" else self.relay(url, False, track=False)
        if path == "/hls" and q.get("u"):
            return self.relay(q["u"], Provider.current().insecure, track=False)
        file = (WEB / (path.lstrip("/") or "index.html")).resolve()
        if file.is_relative_to(WEB) and file.is_file() and file.suffix in MIME:
            return self.reply(file.read_bytes(), ctype=MIME[file.suffix])
        self.reply({"error": "Not found."}, 404)

    def relay(self, url, insecure, track, session=None):
        rng = self.headers.get("Range")
        resp = open_url(url, insecure, {"Range": rng} if rng else None)
        if track:
            slots[""].replace(resp)
        try:
            first = resp.read1(65536)
            if first.startswith((b"#EXTM3U", b"\xef\xbb\xbf#EXTM3U")):
                body = (first + resp.read()).decode("utf-8-sig", "replace")
                if session:
                    live_sessions[session] = (resp.geturl(), time.time())
                return self.reply(rewrite_playlist(body, resp.geturl()).encode(),
                                  ctype="application/vnd.apple.mpegurl")
            self.send_response(resp.status)
            for h in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"):
                if resp.headers.get(h):
                    self.send_header(h, resp.headers[h])
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.close_connection = True
            self.end_headers()
            while first:
                self.wfile.write(first)
                first = resp.read1(65536)
        except Exception:
            # Headers may already be out, so the only honest signal left is a dropped connection.
            self.close_connection = True
        finally:
            slots[""].release(resp)
            resp.close()

    def send_vod(self, file, ext, share):
        size_of, first = file.BLOCK, 0
        m = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        start, stop = (int(m[1]), int(m[2]) if m[2] else None) if m else (0, None)
        me = file.enter(start // size_of if not share else 0)
        try:
            with file.cond:
                file.wait_for(me, lambda: file.size is not None, self.connection)
            if share:  # start partway through a .ts file, on a packet boundary
                first = int(file.size * min(max(float(share), 0), 0.99)) // 188 * 188
            total = file.size - first
            if start >= total:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{total}")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            stop = total - 1 if stop is None else min(stop, total - 1)
            at, end = first + start, first + stop + 1
            block = file.get(me, at // size_of, self.connection)  # so failures are reported before the headers
            self.send_response(206 if m else 200)
            self.send_header("Content-Type", VOD_TYPES.get(ext) or file.ctype or "video/mp4")
            self.send_header("Content-Length", str(end - at))
            self.send_header("Accept-Ranges", "bytes")
            if m:
                self.send_header("Content-Range", f"bytes {start}-{stop}/{total}")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.close_connection = True
            self.end_headers()
            try:
                while at < end:
                    if block is None:
                        block = file.get(me, at // size_of, self.connection)
                    offset = at % size_of
                    piece = block[offset:offset + end - at]
                    self.wfile.write(piece)
                    at, block = at + len(piece), None
            except (AppError, OSError):
                pass  # headers are out: a short reply tells the player to ask again
        finally:
            file.leave(me)

    def edit_groups(self, path, body, d, pid):
        """Channel lists in the Library. "fav" is Favourites; "mine" holds extras in My Channels."""
        groups = d["groups"].setdefault(pid, [])
        items = body.get("items") or []
        if not isinstance(items, list) or not all(re.fullmatch(r"\d+|c[0-9a-f]+", text(i)) for i in items):
            raise AppError("Those channels could not be read.")
        items = list(dict.fromkeys(text(i) for i in items))

        def name():
            value = text(body.get("n")).strip()[:80]
            if not value:
                raise AppError("Enter a name for the list.")
            if any(g["n"].lower() == value.lower() and g["id"] != body.get("id") for g in groups) \
                    or value.lower() in ("favourites", "my channels", "all channels"):
                raise AppError("There is already a list with that name.")
            return value

        def members(gid):
            if gid == "fav":
                return d["fav"].setdefault(pid, {}).setdefault("live", [])
            group = next((g for g in groups if g["id"] == gid), None)
            if group is None and gid == "mine":
                group = {"id": "mine", "n": "My Channels", "items": []}
                groups.append(group)
            if group is None:
                raise AppError("That list no longer exists.")
            return group["items"]

        if path == "/api/groups":
            title, source = name(), members(body["from"]) if body.get("from") else []
            groups.append({"id": "g" + uuid.uuid4().hex, "n": title, "items": items})
            source[:] = [i for i in source if i not in set(items)]
        elif path == "/api/groups/rename":
            title = name()
            members(body.get("id"))
            next(g for g in groups if g["id"] == body["id"])["n"] = title
        elif path == "/api/groups/delete":
            groups[:] = [g for g in groups if g["id"] != body.get("id") or g["id"] == "mine"]
        elif path == "/api/groups/edit":
            # Look both lists up first, so a move can never remove without adding.
            source = members(body["from"]) if body.get("from") else None
            target = members(body["to"]) if body.get("to") else None
            if source is not None and source is not target:
                source[:] = [i for i in source if i not in set(items)]
            if target is not None:
                target += [i for i in items if i not in set(target)]
        elif path == "/api/groups/order":
            row, item, seen = members(body.get("id")), text(body.get("item")), body.get("before")
            if item in row and item != seen:
                row.remove(item)
                row.insert(row.index(seen) if seen in row else len(row), item)
        else:
            raise AppError("Unknown action.")

    def relay_live(self, url, insecure, current):
        """Relay a live channel, reconnecting to the provider behind the scenes.

        The player keeps one unbroken connection to us, so while its buffer lasts
        a dropped or silent provider connection is never visible on screen.
        """
        resp = open_url(url, insecure, timeout=LIVE_SILENCE)
        current.replace(resp)
        started, aligned, failures, tail = False, False, 0, b""
        try:
            while True:
                try:
                    chunk = resp.read1(65536)
                except (OSError, ValueError, http.client.HTTPException):
                    chunk = b""
                if chunk and not aligned:
                    # A new connection can begin mid-packet: find where packets really start.
                    tail += chunk
                    offset = packet_start(tail)
                    if offset is None:
                        if len(tail) < 65536:
                            continue
                        chunk = b""  # not a video stream
                    else:
                        chunk, tail, aligned = tail[offset:], b"", True
                if chunk:
                    if not started:
                        self.send_response(200)
                        self.send_header("Content-Type", "video/mp2t")
                        self.send_header("Cache-Control", "no-store")
                        self.send_header("Connection", "close")
                        self.close_connection = True
                        self.end_headers()
                        started = True
                    failures = 0
                    # Pass on whole 188-byte packets only, so a cut never corrupts what follows.
                    tail += chunk
                    whole = len(tail) - len(tail) % 188
                    self.wfile.write(tail[:whole])
                    tail = tail[whole:]
                    continue
                if not started:
                    return self.reply({"error": "This channel sent no video."}, 502)
                while True:
                    if current.resp is not resp:
                        return  # another channel was chosen
                    failures += 1
                    if failures > LIVE_RETRIES:
                        return
                    resp.close()
                    time.sleep(min(0.3 * failures, 2))
                    try:
                        fresh = open_url(url, insecure, timeout=LIVE_SILENCE)
                    except (OSError, http.client.HTTPException):
                        continue
                    if not current.swap(resp, fresh):
                        fresh.close()
                        return
                    resp, tail, aligned = fresh, b"", False
                    break
        except OSError:
            self.close_connection = True  # the player went away
        finally:
            current.release(resp)
            resp.close()

    def post(self, path, _):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 2_000_000:
            self.close_connection = True
            raise AppError("Request too large.")
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            raise AppError("Bad request.")
        if path == "/api/profiles":
            server, user, pw = parse_login(body)
            insecure = bool(body.get("insecure"))
            account = Provider(server, user, pw, insecure).account()
            with store.lock:
                profs = store.data["profiles"]
                old = next((p for p in profs if p["server"] == server and p["username"] == user), None)
                pid = old["id"] if old else uuid.uuid4().hex
                name = text(body.get("name")).strip() or urllib.parse.urlsplit(server).hostname
                new = {"id": pid, "name": name, "server": server, "username": user,
                       "password": protect(pw), "insecure": insecure}
                store.data["profiles"] = [p for p in profs if p["id"] != pid] + [new]
                store.data["active"] = pid
                store.save()
            return self.reply({**store.public(), "account": account})
        if path == "/api/quit":
            self.reply({})
            take_over()
            os._exit(0)
        if path == "/api/stop":
            take_over()
            return self.reply({})
        with store.lock:
            d, pid = store.data, store.data["active"]
            if path == "/api/profiles/select":
                if not any(p["id"] == body.get("id") for p in d["profiles"]):
                    raise AppError("That account no longer exists.")
                d["active"] = body["id"]
            elif path == "/api/profiles/delete":
                gone = body.get("id")
                d["profiles"] = [p for p in d["profiles"] if p["id"] != gone]
                d["fav"].pop(gone, None)
                d["progress"].pop(gone, None)
                d["groups"].pop(gone, None)
                if pid == gone:
                    d["active"] = d["profiles"][0]["id"] if d["profiles"] else None
            elif path == "/api/fav" and pid and body.get("type") in ("live", "movie", "series"):
                ids = d["fav"].setdefault(pid, {}).setdefault(body["type"], [])
                sid = text(body.get("id"))
                if sid in ids:
                    ids.remove(sid)
                if body.get("on"):
                    ids.insert(0, sid)
            elif path == "/api/progress" and pid:
                items = d["progress"].setdefault(pid, {})
                items[text(body.get("key"))] = {
                    "pos": number(body.get("pos")), "dur": number(body.get("dur")), "at": int(time.time()),
                    "done": bool(body.get("done")), "series": text(body.get("series"))}
                for k in sorted(items, key=lambda k: items[k]["at"])[:-2000]:
                    del items[k]
            elif path == "/api/channels":
                name, url, logo = (text(body.get(k)).strip() for k in ("n", "url", "i"))
                if not name:
                    raise AppError("Enter a name for the channel.")
                try:
                    parts = urllib.parse.urlsplit(url)
                except ValueError:
                    parts = None
                if not parts or parts.scheme not in ("http", "https") or not parts.hostname:
                    raise AppError("Enter a stream link that starts with http:// or https://")
                if any(c["url"] == url for c in d["custom"]):
                    raise AppError("That link is already in My Channels.")
                d["custom"].append({"id": "c" + uuid.uuid4().hex, "n": name[:120], "url": url, "i": picture(logo),
                                    "page": picture(body.get("page"))})
            elif path.startswith("/api/groups") and pid:
                self.edit_groups(path, body, d, pid)
            elif path == "/api/channels/delete":
                gone = text(body.get("id"))
                d["custom"] = [c for c in d["custom"] if c["id"] != gone]
                for row in [f.get("live", []) for f in d["fav"].values()] + \
                        [g["items"] for gs in d["groups"].values() for g in gs]:
                    if gone in row:
                        row.remove(gone)
            elif path == "/api/vlc" and body.get("type") in ("live", "movie", "series") \
                    and re.fullmatch(r"\d+|c[0-9a-f]+", text(body.get("id"))):
                exe = find_vlc()
                if not exe:
                    raise AppError("VLC is not installed on this computer.")
                take_over()
                ext = "ts" if body["type"] == "live" else safe_ext(body.get("ext"))
                cid = text(body["id"])
                subprocess.Popen([exe, store.custom(cid)["url"] if cid.startswith("c")
                                  else Provider.current().stream_url(body["type"], cid, ext)])
                return self.reply({"ok": True})
            else:
                return self.reply({"error": "Not found."}, 404)
            store.save()
        self.reply(store.public())


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False  # on Windows, reuse would let two copies share a port

    def handle_error(self, request, client_address):
        pass


def open_window(port):
    url = f"http://127.0.0.1:{port}/"
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
        for rel in (r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe"):
            if base and (exe := Path(base) / rel).exists():
                return subprocess.Popen([str(exe), f"--app={url}", "--window-size=1400,860"])
    os.startfile(url)


def running_version(port):
    """Version of the copy already using this port: "" if it does not say, None if it is not ours."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=2) as r:
            info = json.loads(r.read())
        return info.get("version", "") if info.get("app") == APP_ID else None
    except (OSError, ValueError, AttributeError):
        return None


def quit_running(port):
    try:
        urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/quit", b"{}"), timeout=3).close()
    except (OSError, http.client.HTTPException):
        pass


def start_server():
    """Bind a port. Returns (server, port), or (None, port) if this version already runs there."""
    for port in PORTS:
        for _ in range(20):
            try:
                return Server(("127.0.0.1", port), Handler), port
            except OSError:
                version = running_version(port)
                if version == VERSION or version == "":
                    return None, port
                if version is None:
                    break
                quit_running(port)  # an older or newer copy: hand over to this one
                time.sleep(0.5)
    return None, None


def main():
    global idle_ticks
    show = "--no-window" not in sys.argv
    if getattr(sys, "frozen", False):
        import installer
        if installer.handled(sys.argv, [p for p in PORTS if running_version(p)], quit_running):
            return
    server, port = start_server()
    if server is None:
        if port is None:
            ctypes.windll.user32.MessageBoxW(None, "The app could not find a free port to start on.",
                                             "IPTV Application - Clutter Free", 0x10)
        elif show:
            open_window(port)
        return
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if show:
        open_window(port)
    # The page pings regularly. Counting ticks rather than clock time survives laptop sleep.
    while idle_ticks < 12 or not show:
        time.sleep(15)
        idle_ticks = 0 if any(x.resp is not None for x in slots.values()) or vod and vod.readers else idle_ticks + 1


if __name__ == "__main__":
    main()
