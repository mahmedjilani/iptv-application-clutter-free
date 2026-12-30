"use strict";
const $ = id => document.getElementById(id);
// All provider text goes through text nodes, never HTML.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k.includes("-") || k === "role") n.setAttribute(k, v);
    else n[k] = v;
  }
  n.append(...kids.filter(k => k != null && k !== ""));
  return n;
}
async function api(path, body) {
  let r;
  try {
    r = await fetch("/api/" + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch { throw new Error("The player's background service has stopped. Close this window and open the app again."); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
const ICONS = {
  tv: '<rect x="2.5" y="5" width="19" height="12.5" rx="2.5"/><path d="M8 21h8"/>', film: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7.5 4.5v15M16.5 4.5v15M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21"/>',
  stack: '<rect x="3" y="9" width="18" height="11.5" rx="2.5"/><path d="M5.5 6h13M8 3h8"/>', star: '<path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 16.9l-5.5 3 1.2-6.1-4.5-4.2 6.1-.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>', grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
  house: '<path d="m3.5 11 8.5-7.5 8.5 7.5M5.5 9.5v10.5h13V9.5"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.7"/><circle cx="8" cy="17" r="2.7"/>', refresh: '<path d="M20 11.5A8 8 0 1 0 18 17M20.500 5.500v6h-6"/>',
  play: '<path d="M7 4.800v14.400a.8.8 0 0 0 1.200.7l12-7.200a.8.8 0 0 0 0-1.400l-12-7.200A.8.8 0 0 0 7 4.800z" fill="currentColor" stroke="none"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  back10: '<path d="M4 12a8 8 0 1 0 3-6.200M7 2v4h4"/><text x="12.200" y="15.300" font-size="7.500" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>', fwd10: '<path d="M20 12a8 8 0 1 1-3-6.200M17 2v4h-4"/><text x="11.800" y="15.300" font-size="7.500" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
  vol: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>', mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="m16 9.500 5 5M21 9.500l-5 5"/>',
  full: '<path d="M4 9.500V4h5.500M20 14.500V20h-5.500M4 4l6 6M20 20l-6-6"/>', pip: '<path d="M21 11V7a2.500 2.500 0 0 0-2.500-2.500h-13A2.500 2.500 0 0 0 3 7v9a2.500 2.500 0 0 0 2.500 2.500H10"/><rect x="13" y="13.500" width="8.500" height="6.500" rx="1.500" fill="currentColor"/>',
  out: '<path d="M10 5H6.500A2.500 2.500 0 0 0 4 7.500v10A2.500 2.500 0 0 0 6.500 20h10a2.500 2.500 0 0 0 2.500-2.500V14M14 4h6v6M20 4l-9 9"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>', check: '<path d="m5 12.5 4.500 4.500L19 7.500"/>', list: '<path d="M8.500 6H20M8.500 12H20M8.500 18H20M4 6h.01M4 12h.01M4 18h.01"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13"/>', pencil: '<path d="m4 20 1-4.500L16.500 4 20 7.500 8.500 19z"/>', move: '<path d="M4 12h14M12.500 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c.8-4 3.700-6 7.500-6s6.700 2 7.500 6"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.500 5 12.500 0 18-5-5.500-5-12.500 0-18"/>',
  prev: '<path d="m6 15 6-6 6 6"/>', next: '<path d="m6 9 6 6 6-6"/>', skip: '<path d="M5 5v14l10-7zM18.500 5v14" fill="currentColor"/>'
};
function icon(name) {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
const iconButton = (name, label, onclick, className = "") => el("button", { type: "button", title: label, "aria-label": label, className, onclick }, icon(name));
let toastTimer;
function toast(msg) { $("toast").textContent = msg; $("toast").classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 5000); }

const S = { tab: "live", cat: {}, lists: {}, shown: [], state: null, channel: null, epoch: 0 };
const favs = t => S.state.fav[t] || [];
const progress = (t, id) => S.state.progress[(t === "series" ? "e" : "m") + id];

/* ---------- player ---------- */
// Anti-freeze: seconds of video held in reserve before a live channel starts.
const BUFFERS = { 2: "Low: starts fastest", 10: "Normal: 10 seconds", 15: "Strong: 15 seconds", 30: "Maximum: 30 seconds" };
const reserve = () => { const n = +(localStorage.reserve || 10); return n === 6 ? 10 : n; }; // 6 was the old Normal
const player = {
  video: null, engine: null, timers: [], item: null, stage: null, onend: null,
  stop(release = true) {
    this.saveProgress();
    this.timers.forEach(clearTimeout); this.timers = [];
    this.kill();
    if (this.video) { this.video.pause(); this.video.removeAttribute("src"); this.video.load(); }
    this.stage?.replaceChildren(); this.stage?.classList.remove("idle");
    if (this.item && release) api("stop", {}).catch(() => {}); // frees the provider's single connection at once
    this.video = this.item = this.stage = this.onend = null;
  },
  kill() { const e = this.engine; this.engine = null; try { e?.destroy(); } catch { /* already gone */ } },
  // item: {type, id, ext, title, series}
  play(item, stage, onend) {
    this.stop(false);
    Object.assign(this, { item, stage, onend });
    const v = this.video = el("video", { autoplay: true, playsInline: true });
    v.volume = +(localStorage.volume ?? 1);
    v.muted = this.tile ? this.tile !== multi.sound : localStorage.muted === "1";
    if (!this.tile) v.addEventListener("volumechange", () => { localStorage.volume = v.volume; localStorage.muted = v.muted ? "1" : "0"; });
    stage.replaceChildren(v, (this.controls || controls)(this, v, item, stage));
    this.message("Loading…");
    v.addEventListener("playing", () => { if (v !== this.video) return; this.message(); this.started = true; this.tries = 0; this.checkSound(v); });
    this.started = false; this.tries = 0; this.base = 0; this.holding = false; this.lastAt = 0;
    if (item.type === "live") { v.autoplay = false; this.guard(v); this.startLive(); } else this.file();
  },
  ahead(v) {
    const b = v.buffered;
    for (let i = 0; i < b.length; i++) if (v.currentTime >= b.start(i) - .5 && v.currentTime < b.end(i)) return b.end(i) - v.currentTime;
    return 0;
  },
  // Holds playback until the reserve is full, refills it after a stall, hops
  // over gaps left by a reconnect, and restarts a channel that stays frozen.
  guard(v) {
    let filling = true, since = Date.now(), lastTime = -1, stuck = 0, lastEnd = 0, dry = 0, userPaused = false, goal = reserve();
    v.addEventListener("pause", () => { if (!filling) userPaused = true; });
    v.addEventListener("play", () => { userPaused = false; });
    const step = () => {
      this.later(step, 500);
      const b = v.buffered;
      if (!b.length || !this.engine) return;
      const end = b.end(b.length - 1), ahead = this.ahead(v);
      dry = end > lastEnd + .01 ? 0 : dry + 1; lastEnd = end;
      if (filling) {
        const waited = (Date.now() - since) / 1000, want = this.started ? Math.min(goal, 15) : reserve();
        // Some providers send no head start, so never hold much longer than the reserve itself.
        if (ahead >= want || (ahead > 1 && waited > want + 4)) { filling = false; stuck = 0; v.play().catch(() => this.message("Press play to start.")); }
        else {
          if (!ahead && v.currentTime < b.start(b.length - 1)) v.currentTime = b.start(b.length - 1) + .05;
          this.message(`Buffering ${Math.min(99, Math.round(ahead / want * 100))}%`);
        }
      } else if (!userPaused) {
        stuck = v.currentTime === lastTime ? stuck + 1 : 0;
        if (stuck >= 2) {
          const gap = [...Array(b.length).keys()].map(i => b.start(i)).find(s => s > v.currentTime);
          if (gap !== undefined && ahead < .3) v.currentTime = gap + .05;
          else if (ahead < .5) { filling = true; since = Date.now(); v.pause(); goal = Math.min(30, goal + 5); if (this.tile) multi.starved(); }
          else if (stuck === 6) v.currentTime += .2;
        }
      }
      // Play 4% slower while the reserve is low, which is not noticeable, so it
      // grows until it can outlast the provider's pauses. Every stall raises the goal.
      const aim = Math.max(goal, 12);
      if (reserve() > 2 && ahead < aim) v.playbackRate = .96; else if (ahead > aim + 4 || reserve() <= 2) v.playbackRate = 1;
      lastTime = v.currentTime;
      if (dry > 50 && ahead < .5 && !userPaused) { dry = 0; this.restart(); }
    };
    this.later(step, 500);
    this.refill = () => { filling = true; since = Date.now(); lastEnd = 0; dry = 0; };
  },
  restart() {
    this.kill();
    if (++this.tries > 5) return this.fail("The channel stopped sending video.");
    this.message("Reconnecting…");
    this.refill();
    this.later(() => this.startLive(), 1000 * this.tries);
  },
  later(fn, ms) { const v = this.video; this.timers.push(setTimeout(() => v === this.video && fn(), ms)); },
  message(text, actions) {
    const old = this.stage?.querySelector(".msg");
    if (text && !actions && old && !old.classList.contains("err")) { old.lastChild.textContent = text; return; }
    old?.remove();
    if (!text) return;
    const box = el("div", { className: "msg" + (actions ? " err" : ""), role: "status" }, actions ? "" : el("div", { className: "spin" }), el("div", {}, text));
    if (actions) {
      const { item, stage, onend } = this;
      box.append(el("div", { className: "acts" }, el("button", { className: "primary", onclick: () => this.play(item, stage, onend) }, "Try again"),
        S.state.vlc && !this.tile ? el("button", { onclick: () => openVlc(item) }, "Open in VLC") : ""));
    }
    this.stage.append(box);
  },
  fail(text) { this.kill(); this.timers.forEach(clearTimeout); this.message(text, true); },
  startLimit() { const e = this.engine; this.later(() => { if (!this.started && e === this.engine) this.fail("This stream has not started. The channel may be offline, or its format may not play here."); }, 25000 + reserve() * 1000); },
  // Provider channels use HLS first: it survives long pauses and does not tie up a
  // connection that some providers cut off. If a provider has no HLS, .ts is used.
  startLive() { if (this.item.kind === "hls" || !this.item.kind && !this.noHls) this.liveHls(); else this.liveTs(); },
  liveUrl(ext) { return `/${this.item.kind ? "custom" : "stream/live"}/${this.item.id}.${ext}${this.slot ? "?slot=" + this.slot : ""}`; },
  liveTs() {
    if (!mpegts.isSupported()) return this.liveHls();
    const p = this.engine = mpegts.createPlayer({ type: "mpegts", isLive: true, url: this.liveUrl("ts") },
      { enableStashBuffer: true, autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 60, autoCleanupMinBackwardDuration: 30 });
    const lost = (type, detail) => {
      if (this.engine !== p) return;
      if (String(detail).includes("Codec")) return this.fail("This channel uses a video format that cannot play here.");
      if (this.started) return this.restart();
      if (this.noHls) return this.fail("This channel is not available right now.");
      this.kill(); this.liveHls();
    };
    p.on(mpegts.Events.ERROR, lost);
    p.on(mpegts.Events.LOADING_COMPLETE, lost);
    p.attachMediaElement(this.video);
    p.load();
    this.startLimit();
  },
  liveHls() {
    const h = this.engine = new Hls({ renderTextTracksNatively: false, capLevelToPlayerSize: !!this.tile, manifestLoadingMaxRetry: 1, fragLoadingMaxRetry: 8, levelLoadingMaxRetry: 8, levelLoadingTimeOut: 6000, maxBufferLength: 60, backBufferLength: 30,
      liveSyncDuration: Math.max(30, reserve() + 10), liveMaxLatencyDuration: 120 });
    let recovered = false;
    h.on(Hls.Events.ERROR, (_, d) => {
      if (this.engine !== h || !d.fatal) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) { recovered = true; return h.recoverMediaError(); }
      const code = d.response?.code;
      if (this.started && code !== 401 && code !== 403) return this.restart();
      if (!this.item.kind && !this.noHls && !this.started) { this.noHls = true; this.kill(); return this.liveTs(); }
      this.fail(code === 403 || code === 401
        ? "The provider refused this channel. The account may be expired or in use on another device."
        : "This channel is not available right now.");
    });
    h.loadSource(this.liveUrl("m3u8"));
    h.attachMedia(this.video);
    this.startLimit();
  },
  // Position and length. A .ts episode has no index, so we track where it was opened.
  now() { return this.base + (this.video?.currentTime || 0); },
  total() { return this.item?.ext === "ts" ? this.item.len || 0 : this.video?.duration || 0; },
  seekTo(t) {
    const v = this.video, rel = t - this.base; if (!v) return;
    this.lastSeek = Date.now();
    if (this.item.ext !== "ts") { v.currentTime = t; return; }
    for (let i = 0; i < v.buffered.length; i++) if (rel >= v.buffered.start(i) && rel < v.buffered.end(i) - 1) { v.currentTime = rel; return; }
    if (this.item.len) this.openFile(t);
  },
  openFile(at) {
    const { item, video: v } = this, url = `/stream/${item.type}/${item.id}.${item.ext}`;
    this.kill(); this.lastSeek = Date.now(); this.holding = false;
    if (item.ext !== "ts") {
      v.addEventListener("loadedmetadata", () => { if (at > 0) v.currentTime = at; v.play().catch(() => {}); }, { once: true });
      v.src = url; return;
    }
    this.base = item.len && at > 0 ? at : 0;
    const p = this.engine = mpegts.createPlayer({ type: "mpegts", isLive: false, url: url + (this.base ? "?from=" + (at / item.len).toFixed(6) : "") },
      { enableStashBuffer: true, autoCleanupSourceBuffer: true, lazyLoadMaxDuration: 120 });
    p.on(mpegts.Events.ERROR, (type, detail) => { if (this.engine === p) this.fileProblem(String(detail).includes("Codec")); });
    p.attachMediaElement(v); p.load(); v.play().catch(() => {});
  },
  file() {
    const { item, video: v } = this, saved = progress(item.type, item.id);
    v.addEventListener("error", () => { if (v === this.video && item.ext !== "ts" && v.getAttribute("src")) this.fileProblem(v.error?.code === 3); });
    v.addEventListener("ended", () => { if (v !== this.video) return; const next = this.onend; this.saveProgress(true); next?.(); });
    v.addEventListener("pause", () => v === this.video && this.saveProgress());
    v.addEventListener("timeupdate", () => { if (v === this.video && v.currentTime > 0) this.lastAt = this.now(); });
    v.addEventListener("waiting", () => v === this.video && this.hold());
    v.addEventListener("play", () => { this.holding = false; });
    const tick = () => { if (!v.paused) this.saveProgress(); this.later(tick, 15000); };
    this.later(tick, 15000);
    this.lastAt = saved && !saved.done && saved.pos > 15 ? saved.pos : 0;
    this.openFile(this.lastAt);
    this.watchLoading();
  },
  // While nothing is on screen yet, say what the provider is doing.
  watchLoading() {
    const v = this.video, step = async () => {
      if (v !== this.video) return;
      if ((v.readyState < 3 || this.holding) && !this.stage.querySelector(".msg.err")) {
        const s = await api("vod").catch(() => ({}));
        if (v !== this.video) return;
        if (this.holding && (s.complete || s.ahead >= 12 || Date.now() - this.holdStart > 20000)) { this.holding = false; v.play().catch(() => {}); }
        else if (v.readyState < 3 || this.holding) this.message(s.mbps ? `Buffering, receiving ${s.mbps} Mbps` : "Waiting for the provider…");
      }
      this.later(step, 700);
    };
    this.later(step, 1500);
  },
  // Ran dry: refill properly once instead of stuttering every second.
  hold() {
    const v = this.video;
    if (this.holding || v.paused || !this.started || v.seeking || Date.now() - (this.lastSeek || 0) < 4000) return;
    this.later(() => {
      if (v.readyState > 2 || v.paused || v.ended || v.seeking) return;
      this.holding = true; this.holdStart = Date.now(); v.pause();
    }, 400);
  },
  async fileProblem(badFormat) {
    const v = this.video, { item } = this; this.kill();
    const s = await api("vod").catch(() => ({})); if (v !== this.video) return;
    const kind = item.ext.toUpperCase();
    if (s.error) return this.fail(s.error);
    // Nothing decoded although data arrived: the format is the problem, not the connection.
    if (badFormat && this.tries > 0 || !this.started && s.got && this.tries > 0) return this.fail(`This ${kind} file uses a format that only VLC can play.`);
    if (++this.tries > 4) return this.fail("The provider keeps interrupting this file.");
    this.message("Reconnecting…");
    this.later(() => this.openFile(this.lastAt), 600 * this.tries);
  },
  saveProgress(ended) {
    const { item, video: v } = this;
    if (!item || item.type === "live" || !v) return;
    const dur = this.total(), pos = this.now();
    if (!(dur > 0) || pos < 5 || v.readyState === 0) return;
    const key = (item.type === "series" ? "e" : "m") + item.id;
    const rec = { pos: Math.floor(pos), dur: Math.floor(dur), done: !!ended || pos / dur > .95, series: item.series || "" };
    S.state.progress[key] = { ...rec, at: Date.now() / 1000 };
    api("progress", { key, ...rec }).catch(() => {});
  },
  // The engine silently drops audio it cannot decode (often AC3/DTS), so say so.
  checkSound(v) {
    if (this.soundChecked === v || this.tile) return;
    this.soundChecked = v;
    this.later(() => {
      if (v.paused || v.webkitAudioDecodedByteCount !== 0 || !(v.webkitVideoDecodedByteCount > 0)) return;
      toast("No sound? This one may use an audio format that only VLC can play. Use the Open in VLC button.");
    }, 6000);
  }
};
const clock = s => (s >= 3600 ? Math.floor(s / 3600) + ":" + String(Math.floor(s % 3600 / 60)).padStart(2, "0") : Math.floor(s / 60)) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
function toggleFull() { document.fullscreenElement ? document.exitFullscreen() : player.stage?.requestFullscreen(); }
function togglePlay() { const v = player.video; if (v) v.paused ? v.play().catch(() => {}) : v.pause(); }
function seekBy(s) { const v = player.video; if (v && player.item.type !== "live" && player.total()) player.seekTo(Math.max(0, Math.min(player.total() - 1, player.now() + s))); }
function volumeBy(d) { const v = player.video; if (v) { v.muted = false; v.volume = Math.max(0, Math.min(1, v.volume + d)); } }
let wake = () => {};
// Our own controls, so they match the app and stay available in full screen.
function controls(p, v, item, stage) {
  const live = item.type === "live", set = (b, name, label) => { b.replaceChildren(icon(name)); b.title = label; b.setAttribute("aria-label", label); };
  const play = iconButton("play", "Play", togglePlay, "big"), sound = iconButton("vol", "Mute", () => v.muted = !v.muted);
  const range = (cls, label) => el("input", { type: "range", min: 0, max: 1000, value: 0, className: cls, "aria-label": label });
  const seek = range("seek", "Position"), vol = range("vol", "Volume"), at = el("time", {}, "0:00"), left = el("time", {}, "");
  const paint = (r, f) => { r.value = f * 1000; r.style.setProperty("--p", f * 100 + "%"); };
  let dragging = false, timer, click;
  const time = () => { if (dragging || live || v !== p.video) return; const now = p.now(), all = p.total(); at.textContent = clock(now); if (!(all > 0)) return; paint(seek, Math.min(1, now / all)); left.textContent = "-" + clock(Math.max(0, all - now)); };
  seek.oninput = () => { dragging = true; const f = seek.value / 1000; paint(seek, f); if (p.total() > 0) at.textContent = clock(f * p.total()); };
  seek.onchange = () => { dragging = false; if (p.total() > 0) p.seekTo(seek.value / 1000 * p.total()); };
  vol.oninput = () => { v.muted = false; v.volume = vol.value / 1000; };
  const loud = () => { paint(vol, v.muted ? 0 : v.volume); set(sound, v.muted || !v.volume ? "mute" : "vol", v.muted ? "Unmute" : "Mute"); };
  for (const e of ["timeupdate", "durationchange", "seeked"]) v.addEventListener(e, time);
  v.addEventListener("volumechange", loud); loud();
  const awake = () => { stage.classList.remove("idle"); clearTimeout(timer); timer = setTimeout(() => { if (v === p.video && !v.paused && !dragging) stage.classList.add("idle"); }, 2600); };
  for (const e of ["play", "pause"]) v.addEventListener(e, () => { set(play, v.paused ? "play" : "pause", v.paused ? "Play" : "Pause"); awake(); });
  if (!live) { v.addEventListener("waiting", () => v === p.video && p.message("Buffering…")); v.addEventListener("seeked", () => v === p.video && v.readyState > 2 && p.message()); }
  v.addEventListener("click", () => { clearTimeout(click); if (!live) click = setTimeout(togglePlay, 230); });
  v.addEventListener("dblclick", () => { clearTimeout(click); toggleFull(); });
  stage.onpointermove = stage.onpointerdown = wake = awake; awake();
  stage.onpointerleave = () => { if (v === p.video && !v.paused && !dragging) stage.classList.add("idle"); };
  const top = el("div", { className: "ctlTop" }, live ? "" : el("button", { id: "back", className: "round glass", title: "Back", "aria-label": "Back", onclick: closeTheatre }, icon("left")), el("h2", { id: live ? "" : "theatreTitle" }, item.title));
  const bar = el("div", { className: "ctlBar glass" },
    ...(live ? [iconButton("prev", "Previous channel", () => zap(-1)), play, iconButton("next", "Next channel", () => zap(1)), el("span", { className: "livetag" }, "LIVE"), el("span", { className: "gap" })]
      : [iconButton("back10", "Back 10 seconds", () => seekBy(-10)), play, iconButton("fwd10", "Forward 10 seconds", () => seekBy(10)), at, seek, left]),
    item.next ? iconButton("skip", "Next episode", item.next) : "", sound, vol,
    document.pictureInPictureEnabled ? iconButton("pip", "Picture in picture", () => (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => toast("Picture in picture is not ready yet."))) : "",
    S.state.vlc ? iconButton("out", "Open in VLC", () => openVlc(item)) : "", iconButton("full", "Full screen", toggleFull));
  return el("div", { className: "ctl" }, top, bar);
}
async function openVlc(item) {
  const theatre = !$("theatre").hidden;
  player.stop();
  if (theatre) closeTheatre(); else $("liveStage").replaceChildren(el("div", { className: "hint" }, icon("out"), "Playing in VLC"));
  try { await api("vlc", { type: item.type, id: item.id, ext: item.ext }); } catch (e) { toast(e.message); }
}

