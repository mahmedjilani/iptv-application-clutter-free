"use strict";
/* ---------- multiview: up to six live channels at once ---------- */
// Providers often allow more than their account page reports, so this is the viewer's choice.
const providerStreams = () => Math.min(3, Math.max(1, +(localStorage.providerStreams || 2)));
const multi = {
  MAX: 6, tiles: [], sound: null, limit: 1, open: false,
  isOwn: ch => !!ch.kind, // streams added by link do not use the provider's connection
  async show(channels) {
    const playing = S.channel, saved = JSON.parse(localStorage.multi || "[]").map(id => S.lists.live.byId.get(id)).filter(Boolean);
    const first = channels || (playing ? [playing, ...saved.filter(c => c.id !== playing.id)] : saved);
    this.open = true; $("multi").hidden = false; this.layout();
    player.stop(false); S.channel = null; liveIdle(); draw(true);
    await api("stop", {}).catch(() => {});
    this.limit = providerStreams();
    if (!this.open) return;
    let provider = 0, left = 0;
    for (const ch of first.slice(0, this.MAX)) {
      if (!this.isOwn(ch) && ++provider > this.limit) { left++; continue; }
      this.add(ch);
    }
    if (left) toast(`Multiview is set to ${plural(this.limit)} from your provider, so ${plural(left)} could not be added. You can change this in Settings.`);
    if (!this.tiles.length) this.picker(true);
  },
  close() {
    if (document.fullscreenElement) document.exitFullscreen();
    this.tiles.forEach(t => t.player.stop(false)); this.tiles = []; this.sound = null; this.open = false;
    $("multiGrid").replaceChildren(); $("multi").hidden = true; this.picker(false);
    api("stop", {}).catch(() => {});
  },
  add(ch) {
    if (this.tiles.some(t => t.ch.id === ch.id)) return toast(`${ch.n} is already on screen.`);
    if (this.tiles.length >= this.MAX) return toast("Six channels is the most you can watch together. Remove one first.");
    const own = this.isOwn(ch), used = this.tiles.filter(t => !this.isOwn(t.ch));
    if (!own && used.length >= this.limit) return this.askReplace(ch, used);
    const slot = own ? null : [1, 2, 3].find(n => !used.some(t => t.slot === n));
    const stage = el("div", { className: "stage tile", tabIndex: 0, role: "button", "aria-label": `Listen to ${ch.n}` });
    const t = { ch, slot, stage };
    t.player = Object.assign(Object.create(player), { video: null, engine: null, timers: [], item: null, stage: null, onend: null, tile: t, slot,
      controls: () => el("div", { className: "tileBar" }, el("button", { className: "round glass tileAll", title: "Back to all channels", "aria-label": "Back to all channels", onclick: e => { e.stopPropagation(); this.full(t); } }, icon("grid")),
        el("span", { className: "tileName" }, el("b", {}, ch.n)),
        iconButton("vol", "Listen to this channel", e => { e.stopPropagation(); this.listen(t); }, "round glass tileSound"),
        iconButton("full", "Full screen", e => { e.stopPropagation(); this.full(t); }, "round glass tileFull"),
        iconButton("close", "Remove", e => { e.stopPropagation(); this.remove(t); }, "round glass")) });
    stage.onclick = () => this.listen(t); stage.ondblclick = () => this.full(t);
    stage.onkeydown = e => { if (e.key === "Enter" && e.target === stage) this.listen(t); };
    stage.title = "Click to listen, double-click for full screen";
    this.tiles.push(t); $("multiGrid").append(stage);
    t.player.play({ type: "live", id: ch.id, title: ch.n, kind: ch.kind }, stage);
    if (!this.sound) this.sound = t;
    this.update();
  },
  askReplace(ch, used) {
    const swap = async old => { this.remove(old); await new Promise(r => setTimeout(r, 700)); if (this.open) this.add(ch); };
    showMenu($("multiAdd"), [`Multiview is set to ${plural(this.limit)} from your provider. Links you added yourself are not limited.`,
      ...used.map(t => ({ n: `Replace ${t.ch.n}`, icon: "refresh", run: () => swap(t) })), this.limit < 3 && { n: `Allow ${this.limit + 1} at Once`, icon: "plus", run: () => { localStorage.providerStreams = ++this.limit; this.add(ch); } },
      { n: "Cancel", icon: "close", run: () => {} }]);
  },
  remove(t) {
    t.player.stop(false); t.stage.remove(); this.tiles = this.tiles.filter(x => x !== t);
    if (this.sound === t) this.sound = this.tiles[0] || null;
    this.update(); if (!this.tiles.length) this.picker(true);
  },
  listen(t) { this.sound = t; this.update(); },
  // Double-click a channel to fill the screen with it, and again to see them all.
  // The others keep playing silently, so coming back is instant.
  async full(t) {
    const back = document.fullscreenElement === t.stage;
    if (!back) { this.listen(t); return t.stage.requestFullscreen().catch(() => {}); }
    await document.exitFullscreen().catch(() => {});
  },
  // Only one channel is heard. Every tile keeps playing when the layout changes.
  update() {
    for (const t of this.tiles) {
      const on = t === this.sound, v = t.player.video;
      t.stage.classList.toggle("heard", on); t.stage.setAttribute("aria-pressed", String(on));
      if (v) { v.muted = !on || this.muted; v.volume = +(localStorage.volume ?? 1); }
    }
    localStorage.multi = JSON.stringify(this.tiles.map(t => t.ch.id));
    this.layout(); if (!$("multiPicker").hidden) this.fill();
  },
  layout() {
    const n = this.tiles.length, big = localStorage.multiBig === "1";
    $("multiGrid").className = `n${n}` + (big && n > 1 ? " big" : "");
    $("multiCount").textContent = n ? `${n} of ${this.MAX}` : ""; $("multiAdd").disabled = n >= this.MAX;
    $("multiLayout").textContent = big ? "Equal Sizes" : "One Large";
  },
  picker(on) { $("multiPicker").hidden = !on; if (on) { $("multiSearch").value = ""; this.fill(); $("multiSearch").focus(); } },
  fill() {
    const list = S.lists.live, words = $("multiSearch").value.toLowerCase().split(/\s+/).filter(Boolean), used = new Set(this.tiles.map(t => t.ch.id));
    const row = ch => el("button", { disabled: used.has(ch.id), onclick: () => { this.add(ch); if (this.tiles.length >= this.MAX) this.picker(false); } }, art("logo", ch.i, ch.n), el("span", {}, ch.n, this.isOwn(ch) ? el("small", {}, "No limit") : ""), used.has(ch.id) ? icon("check") : icon("plus"));
    const out = [];
    if (words.length) { const hit = list.items.filter(i => words.every(w => i.low.includes(w))); out.push(...hit.slice(0, 80).map(row)); if (!hit.length) out.push(el("p", { className: "note" }, "Nothing matches that search.")); if (hit.length > 80) out.push(el("p", { className: "note" }, "Type more to narrow the results.")); }
    else for (const l of [...libraryLists()].sort((a, b) => (b.id === "mine") - (a.id === "mine"))) { const rows = l.items.map(i => list.byId.get(i)).filter(Boolean).slice(0, 40); if (rows.length) out.push(el("h3", {}, l.n), ...rows.map(row)); }
    const box = $("multiResults"), at = box.scrollTop; box.replaceChildren(...out); box.scrollTop = words.length ? 0 : at;
  },
  // Repeated stalls across tiles usually mean the internet connection is full.
  starved() {
    const now = Date.now(); this.stalls = (this.stalls || []).filter(t => now - t < 40000).concat(now);
    if (this.stalls.length < 3 || this.tiles.length < 2 || now - (this.warned || 0) < 180000) return;
    this.warned = now; toast("Your internet may be too slow for this many channels. Try removing one.");
  },
  key(e, k) {
    const v = this.sound?.player.video;
    if (k === "escape" && !document.fullscreenElement) return $("multiPicker").hidden || !this.tiles.length ? this.close() : this.picker(false);
    if (e.target.tagName === "INPUT") return;
    if (k === "f") return document.fullscreenElement ? document.exitFullscreen() : $("multi").requestFullscreen();
    if (k === "m") { this.muted = !this.muted; return this.update(); }
    if (/^[1-6]$/.test(k) && this.tiles[k - 1]) return this.listen(this.tiles[k - 1]);
    if (v && (k === "arrowup" || k === "arrowdown")) { e.preventDefault(); localStorage.volume = Math.max(0, Math.min(1, v.volume + (k === "arrowup" ? .05 : -.05))); this.update(); }
  }
};
$("multiBack").onclick = () => multi.close();
$("multiAdd").onclick = () => multi.picker($("multiPicker").hidden);
$("multiDone").onclick = () => multi.picker(false);
$("multiLayout").onclick = () => { localStorage.multiBig = localStorage.multiBig === "1" ? "0" : "1"; multi.layout(); };
$("multiFull").onclick = () => document.fullscreenElement ? document.exitFullscreen() : $("multi").requestFullscreen();
$("multiSearch").oninput = () => multi.fill();
let multiIdle; $("multi").onpointermove = () => { $("multi").classList.remove("quiet"); clearTimeout(multiIdle); multiIdle = setTimeout(() => $("multiPicker").hidden && $("multi").classList.add("quiet"), 3000); };
