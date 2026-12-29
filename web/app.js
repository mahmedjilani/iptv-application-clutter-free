"use strict";
document.querySelectorAll("[data-icon]").forEach(b => b.prepend(icon(b.dataset.icon)));
$("searchBox").prepend(icon("search"));
const NAMES = { live: "Live TV", movie: "Movies", series: "Series" };

/* ---------- artwork ---------- */
function art(cls, url, name) {
  const letter = (name.match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
  let h = 0; for (const c of name) h = (h * 31 + c.codePointAt(0)) % 360;
  const box = el("div", { className: `art ${cls}${url ? " has" : ""}`, style: `background:linear-gradient(160deg,hsl(${h} 22% 36%),hsl(${h} 26% 19%))` }, letter);
  if (url) {
    box.firstChild.textContent = "";
    const img = el("img", { alt: "", loading: "lazy", decoding: "async", draggable: false });
    img.onload = () => img.classList.add("in");
    img.onerror = () => { img.remove(); box.classList.remove("has"); box.prepend(letter); };
    img.src = url; box.append(img);
  }
  return box;
}
// Wide backdrop if there is one, otherwise a soft blur of the poster.
function backdrop(box, wide, poster) {
  const url = wide || poster; if (!url) return;
  const img = new Image();
  img.onload = () => {
    const bg = el("div", { className: "bg" + (wide ? "" : " soft") }); bg.style.backgroundImage = `url(${JSON.stringify(url)})`;
    box.prepend(bg); bg.offsetWidth; bg.classList.add("in");
  };
  img.onerror = () => { if (wide) backdrop(box, "", poster); };
  img.src = url;
}
const bar = f => el("div", { className: "prog" }, el("i", { style: `width:${Math.min(100, Math.max(0, f * 100))}%` }));
function press(node, fn) {
  node.tabIndex = 0; node.setAttribute("role", "button"); node.addEventListener("click", fn);
  node.addEventListener("keydown", e => { if (e.key === "Enter" && e.target === node) fn(e); });
  return node;
}
function card(type, it, style = "") {
  const poster = art("poster", it.i, it.n), p = type === "movie" && progress(type, it.id);
  if (p && !p.done && p.dur) poster.append(bar(p.pos / p.dur));
  return press(el("div", { className: "card", title: it.n, style }, poster, el("div", { className: "name" }, it.n)), () => openDetail(it, poster));
}
function starButton(type, id) {
  const on = favs(type).includes(id);
  return el("button", { className: "star", title: "Favourite", "aria-label": "Favourite", "aria-pressed": String(on), onclick: async e => {
    e.stopPropagation();
    const btn = e.currentTarget, want = btn.getAttribute("aria-pressed") !== "true";
    try {
      S.state.fav = (await api("fav", { type, id, on: want })).fav;
      document.querySelectorAll(".star").forEach(b => { if (b === btn || (b.dataset.key === type + id)) b.setAttribute("aria-pressed", String(want)); });
      renderCats(); if (S.cat[S.tab] === "fav" || S.cat[S.tab] === "home") filter(true);
    } catch (err) { toast(err.message); }
  }, "data-key": type + id }, icon("star"));
}

/* ---------- lists ---------- */
function continueIds(type) {
  const rows = Object.entries(S.state.progress).filter(([k, p]) => k[0] === (type === "series" ? "e" : "m") && (type === "series" || !p.done))
    .sort((a, b) => b[1].at - a[1].at).map(([k, p]) => type === "series" ? p.series : k.slice(1));
  return [...new Set(rows)];
}
function pick(ids) { const by = S.lists[S.tab].byId; return ids.map(i => by.get(i)).filter(Boolean); }
function choose(id) { endSelect(); S.cat[S.tab] = id; $("search").value = ""; renderCats(); filter(); }
const myGroups = () => S.tab === "live" ? (S.state.groups || []).filter(g => g.id !== "mine") : [];
const mineIds = () => [...new Set([...(S.state.custom || []).map(c => c.id), ...((S.state.groups || []).find(g => g.id === "mine")?.items || [])])];
function groups(list) { return list.categories.filter(c => list.counts.get(c.id)); }
function renderCats() {
  const list = S.lists[S.tab]; if (!list) return $("cats").replaceChildren();
  const cur = S.cat[S.tab], vod = S.tab !== "live";
  const btn = (id, name, count, ic) => el("button", { "aria-current": String(cur === id), title: name, onclick: () => choose(id) },
    ic ? icon(ic) : "", el("span", { className: "t" }, name), count == null ? "" : el("span", { className: "n" }, count.toLocaleString()));
  const at = $("cats").scrollTop;
  $("cats").replaceChildren(el("h3", {}, "Library"), ...(vod ? [btn("home", "Home", null, "house")] : []),
    btn("all", vod ? "All " + NAMES[S.tab] : "All Channels", list.items.length, "grid"), btn("fav", "Favourites", pick(favs(S.tab)).length, "star"),
    ...(vod ? [] : [btn("mine", "My Channels", pick(mineIds()).length, "user"), ...myGroups().map(g => btn(g.id, g.n, pick(g.items).length, "list")),
      el("button", { onclick: () => multi.show() }, icon("grid"), el("span", { className: "t" }, "Multiview")),
      el("button", { className: "new", onclick: () => nameList({}) }, icon("plus"), el("span", { className: "t" }, "New List"))]),
    ...(vod ? [btn("cont", S.tab === "series" ? "Recently Watched" : "Continue Watching", pick(continueIds(S.tab)).length, "clock")] : []),
    el("h3", {}, "Categories"), ...groups(list).filter(c => c.id !== "mine").map(c => btn(c.id, c.n, list.counts.get(c.id))));
  $("cats").scrollTop = at;
}
function animate(node) { node.classList.remove("enter"); void node.offsetWidth; node.classList.add("enter"); }
function filter(keep) {
  const list = S.lists[S.tab]; if (!list) return;
  const words = $("search").value.toLowerCase().split(/\s+/).filter(Boolean), cat = S.cat[S.tab];
  const home = cat === "home" && !words.length;
  $("home").hidden = !home; $("scroller").hidden = home; $("head").hidden = home && list.items.length > 0;
  if (home) { S.shown = list.items; status(list.items.length ? "" : "Your provider lists nothing here."); return renderHome(list, keep); }
  $("home").replaceChildren();
  const group = !words.length && myGroups().find(g => g.id === cat);
  $("listMenu").hidden = !group;
  S.shown = words.length ? list.items.filter(i => words.every(w => i.low.includes(w)))
    : cat === "all" ? list.items : cat === "fav" ? pick(favs(S.tab)) : cat === "cont" ? pick(continueIds(S.tab)) : cat === "mine" ? pick(mineIds()) : group ? pick(group.items)
    : list.items.filter(i => i.c === cat);
  $("title").textContent = words.length ? "Results" : cat === "all" ? (S.tab === "live" ? "All Channels" : "All " + NAMES[S.tab]) : cat === "fav" ? "Favourites"
    : cat === "cont" ? (S.tab === "series" ? "Recently Watched" : "Continue Watching") : group ? group.n : list.categories.find(c => c.id === cat)?.n || NAMES[S.tab];
  $("count").textContent = S.shown.length.toLocaleString() + (S.tab === "live" ? " channels" : " titles");
  if (!keep) { $("scroller").scrollTop = 0; if (!words.length) animate($("scroller")); }
  status(S.shown.length ? "" : words.length ? "Nothing matches that search." : cat === "fav" ? "No favourites yet. Use the star to add some." : cat === "mine" ? "No channels here yet. Use the plus button to add one." : "Nothing here yet.");
  lastPick = -1; if (S.sel) selBar();
  draw(true);
}
function status(text, retry, busy) {
  $("status").replaceChildren(...(text ? [...(busy ? [el("div", { className: "spin" })] : []), el("div", {}, text), ...(retry ? [el("button", { onclick: retry }, "Try again")] : [])] : []));
}
// Only visible rows exist in the page, and rows are reused while scrolling,
// so catalogues with 100k entries scroll smoothly.
const nodes = new Map();
function draw(force) {
  const box = $("scroller"), sp = $("spacer"), n = S.shown.length, live = S.tab === "live", w = box.clientWidth;
  if (box.hidden || !w) return;
  const cols = live ? 1 : Math.max(2, Math.floor((w - 40) / 172)), gap = 22;
  const cw = (w - 64 - gap * (cols - 1)) / cols, rh = live ? 62 : cw * 1.5 + 54;
  if (force || draw.w !== w || draw.live !== live) { sp.replaceChildren(); nodes.clear(); draw.w = w; draw.live = live; sp.style.height = Math.ceil(n / cols) * rh + 24 + "px"; }
  const from = Math.max(0, Math.floor(box.scrollTop / rh) - 2) * cols, to = Math.min(n, (Math.ceil((box.scrollTop + box.clientHeight) / rh) + 2) * cols);
  for (const [k, node] of nodes) if (k < from || k >= to) { node.remove(); nodes.delete(k); }
  const kept = nodes.size ? Math.min(...nodes.keys()) : Infinity, before = document.createDocumentFragment(), after = document.createDocumentFragment();
  for (let k = from; k < to; k++) {
    if (nodes.has(k)) continue;
    const it = S.shown[k], y = Math.floor(k / cols) * rh + (live ? 2 : 10);
    const node = live
      ? channelRow(it, k, y)
      : card(S.tab, it, `top:${y}px;left:${32 + (k % cols) * (cw + gap)}px;width:${cw}px`);
    nodes.set(k, node); (k < kept ? before : after).append(node); // page order matches screen order for keyboard use
  }
  sp.prepend(before); sp.append(after);
}

/* ---------- library lists ---------- */
// Every place a channel can be filed. Links added by hand always stay in My Channels.
const libraryLists = () => [{ id: "fav", n: "Favourites", icon: "star", items: favs("live") }, { id: "mine", n: "My Channels", icon: "user", items: mineIds() }, ...myGroups().map(g => ({ ...g, icon: "list" }))];
const openList = () => $("search").value.trim() ? null : libraryLists().find(l => l.id === S.cat.live);
const plural = n => n === 1 ? "1 channel" : n.toLocaleString() + " channels";
async function editLists(path, body, done) {
  try { S.state = { ...S.state, ...await api("groups" + path, body) }; } catch (e) { toast(e.message); return false; }
  document.querySelectorAll("#liveInfo .star").forEach(b => b.setAttribute("aria-pressed", String(favs("live").includes(S.channel?.id))));
  renderCats(); filter(true); if (done) toast(done);
  return true;
}
function showMenu(anchor, rows, at) {
  document.querySelector(".menu")?.remove();
  const menu = el("div", { className: "menu", role: "menu", popover: "auto" }, ...rows.filter(Boolean).map(r => r === "-" ? el("hr") : typeof r === "string" ? el("h3", {}, r)
    : el("button", { role: r.checked == null ? "menuitem" : "menuitemcheckbox", ...(r.checked == null ? {} : { "aria-checked": String(r.checked) }), className: r.danger ? "danger" : "", title: r.n, onclick: () => { menu.hidePopover(); r.run(); } }, icon(r.icon), el("span", {}, r.n), r.checked ? icon("check") : "")));
  menu.addEventListener("toggle", e => { if (e.newState === "closed") menu.remove(); });
  menu.addEventListener("keydown", e => {
    const all = [...menu.querySelectorAll("button")], i = all.indexOf(document.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); all[(i + step + all.length) % all.length].focus(); }
  });
  document.body.append(menu); menu.showPopover();
  const r = at ? { left: at.x, right: at.x, bottom: at.y, top: at.y } : anchor.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px";
  menu.style.top = Math.max(8, r.bottom + 6 + h > innerHeight ? Math.min(r.top - h - 6, innerHeight - h - 8) : r.bottom + 6) + "px";
  menu.querySelector("button")?.focus({ preventScroll: true });
}
// One menu for a single channel or a whole selection.
function channelMenu(ids, anchor, at) {
  const here = openList(), lists = libraryLists(), many = ids.length > 1, what = many ? plural(ids.length) : S.lists.live.byId.get(ids[0])?.n || "Channel";
  const has = l => { const s = new Set(l.items); return ids.every(i => s.has(i)); }, own = i => /^c/.test(i);
  const finish = async (path, body, done) => { if (await editLists(path, body, done)) endSelect(); };
  const canLeave = here && !(here.id === "mine" && ids.some(own)), row = here && !many ? here.items : null, spot = row ? row.indexOf(ids[0]) : -1;
  const orderable = row && here.id !== "mine" && row.length > 1 && spot >= 0;
  const place = before => editLists("/order", { id: here.id, item: ids[0], before });
  showMenu(anchor, [
    "Add to",
    ...lists.map(l => { const on = has(l), fixed = on && l.id === "mine" && ids.some(own);
      return { n: l.n, icon: l.icon, checked: on, run: () => fixed ? toast("Links you added yourself always stay in My Channels. To delete one, open it and click Remove.")
        : on ? finish("/edit", { items: ids, from: l.id }, `Removed ${what} from ${l.n}`) : finish("/edit", { items: ids, to: l.id }, `Added ${what} to ${l.n}`) }; }),
    { n: "New List…", icon: "plus", run: () => nameList({ items: ids }) },
    ids.length <= 6 && "-",
    ids.length <= 6 && { n: many ? "Watch Together" : "Watch in Multiview", icon: "grid", run: () => { const chosen = ids.map(i => S.lists.live.byId.get(i)).filter(Boolean); endSelect(); multi.show(many ? chosen : [...chosen, ...(S.channel && S.channel.id !== ids[0] ? [S.channel] : [])]); } },
    canLeave && "Move to",
    ...(canLeave ? lists.filter(l => l.id !== here.id).map(l => ({ n: l.n, icon: "move", run: () => finish("/edit", { items: ids, from: here.id, to: l.id }, `Moved ${what} to ${l.n}`) })) : []),
    canLeave && { n: "New List…", icon: "plus", run: () => nameList({ items: ids, from: here.id }) },
    orderable && "-",
    orderable && spot > 0 && { n: "Move Up", icon: "prev", run: () => place(row[spot - 1]) },
    orderable && spot < row.length - 1 && { n: "Move Down", icon: "next", run: () => place(row[spot + 2]) },
    canLeave && "-",
    canLeave && { n: `Remove from ${here.n}`, icon: "trash", danger: true, run: () => finish("/edit", { items: ids, from: here.id }, `Removed ${what} from ${here.n}`) },
  ], at);
}
// Creates a list (optionally with channels in it), or renames one.
function nameList({ items = [], from, rename }) {
  const box = $("channelBox"), error = el("p", { className: "error", role: "alert" });
  const input = el("input", { name: "n", required: true, maxLength: 80, value: rename?.n || "", placeholder: "For example, News", autocomplete: "off" });
  const form = el("form", { onsubmit: async e => {
    e.preventDefault(); error.textContent = "";
    try {
      S.state = { ...S.state, ...await api("groups" + (rename ? "/rename" : ""), rename ? { id: rename.id, n: input.value } : { n: input.value, items, from }) };
      box.close(); endSelect(); renderCats(); filter(true);
      if (!rename && !items.length) choose(S.state.groups.at(-1).id);
      toast(rename ? "List renamed" : items.length ? `Added ${plural(items.length)} to ${input.value.trim()}` : "List created. Use the menu on any channel to add it here.");
    } catch (err) { error.textContent = err.message; }
  } }, el("h2", {}, rename ? "Rename List" : "New List"), items.length ? el("p", { className: "note" }, plural(items.length) + " will be added.") : "",
    el("div", { className: "group" }, el("label", {}, "Name", input)), error, el("button", { className: "primary wide" }, rename ? "Save" : "Create List"));
  box.replaceChildren(iconButton("close", "Close", () => box.close(), "round sheetClose"), form); box.showModal(); input.focus(); input.select();
}
$("listMenu").onclick = e => {
  const anchor = e.currentTarget, l = openList(); if (!l) return;
  showMenu(anchor, [{ n: "Rename List", icon: "pencil", run: () => nameList({ rename: l }) }, { n: "Delete List…", icon: "trash", danger: true, run: () => showMenu(anchor, [
    `Delete ${l.n}? The channels stay in Live TV.`, { n: "Delete List", icon: "trash", danger: true, run: async () => { if (await editLists("/delete", { id: l.id }, "List deleted")) choose("all"); } }, { n: "Cancel", icon: "close", run: () => {} }]) }]);
};

/* ---------- selecting several channels ---------- */
let lastPick = -1;
function endSelect() { if (!S.sel) return; S.sel = null; lastPick = -1; $("selBar").hidden = true; $("select").textContent = "Select"; draw(true); }
$("select").onclick = () => { if (S.sel) return endSelect(); S.sel = new Set(); $("select").textContent = "Done"; selBar(); draw(true); };
function selBar() {
  const n = S.sel.size, here = openList(), all = S.shown.length > 0 && S.shown.every(i => S.sel.has(i.id));
  const add = el("button", { className: "primary", disabled: !n, onclick: e => channelMenu([...S.sel], e.currentTarget) }, here ? "Add or Move…" : "Add to List…");
  $("selBar").replaceChildren(el("span", {}, n ? n.toLocaleString() + " selected" : "Choose channels", el("button", { className: "plain", onclick: () => { S.shown.forEach(i => all ? S.sel.delete(i.id) : S.sel.add(i.id)); selBar(); draw(true); } }, all ? "Select None" : "Select All")), add,
    n > 1 && n <= 6 ? el("button", { onclick: () => { const c = [...S.sel].map(i => S.lists.live.byId.get(i)).filter(Boolean); endSelect(); multi.show(c); } }, icon("grid"), "Watch Together") : "");
  $("selBar").hidden = false;
}
function toggleSelect(it, k, e) {
  const on = !S.sel.has(it.id), from = e?.shiftKey && lastPick >= 0 ? Math.min(lastPick, k) : k, to = e?.shiftKey && lastPick >= 0 ? Math.max(lastPick, k) : k;
  for (let i = from; i <= to; i++) { const id = S.shown[i].id; on ? S.sel.add(id) : S.sel.delete(id); nodes.get(i)?.setAttribute("aria-selected", String(on)); }
  lastPick = k; selBar();
}
function channelRow(it, k, y) {
  const row = el("div", { className: "chan" + (S.channel?.id === it.id ? " on" : ""), "data-id": it.id, style: `top:${y}px`, ...(S.sel ? { "aria-selected": String(S.sel.has(it.id)) } : {}),
    oncontextmenu: e => { e.preventDefault(); channelMenu(S.sel?.size ? [...S.sel] : [it.id], row, { x: e.clientX, y: e.clientY }); } },
    art("logo", it.i, it.n), el("div", { className: "name" }, it.n),
    ...(S.sel ? [el("div", { className: "tick" }, icon("check"))] : [starButton("live", it.id), iconButton("more", "Add to list", e => { e.stopPropagation(); channelMenu([it.id], e.currentTarget); }, "more")]));
  return press(row, e => S.sel ? toggleSelect(it, k, e) : playChannel(it));
}

/* ---------- home ---------- */
let shelfWatcher;
function renderHome(list, keep) {
  const type = S.tab, box = $("home"), at = keep ? box.scrollTop : 0;
  shelfWatcher?.disconnect();
  shelfWatcher = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { shelfWatcher.unobserve(e.target); e.target.fill(); } }), { root: box, rootMargin: "500px" });
  const shelf = (id, name, get) => {
    const row = el("div", { className: "row" }), move = d => row.scrollBy({ left: d * row.clientWidth * .8 });
    const s = el("section", { className: "shelf" }, el("header", {}, el("h2", {}, el("button", { title: "See all", onclick: () => choose(id) }, name, icon("right")))), row,
      iconButton("left", "Scroll back", () => move(-1), "arrow l"), iconButton("right", "Scroll on", () => move(1), "arrow r"));
    s.fill = () => row.append(...get().slice(0, 24).map(i => card(type, i)));
    shelfWatcher.observe(s); return s;
  };
  const cont = pick(continueIds(type)), fav = pick(favs(type)), byCat = new Map();
  for (const i of list.items) { let a = byCat.get(i.c); if (!a) byCat.set(i.c, a = []); if (a.length < 24) a.push(i); }
  const hero = keep && box.querySelector(".hero") || makeHero(type, list, cont[0]);
  box.replaceChildren(hero,
    ...(cont.length ? [shelf("cont", type === "series" ? "Recently Watched" : "Continue Watching", () => cont)] : []),
    ...(fav.length ? [shelf("fav", "Favourites", () => fav)] : []),
    ...groups(list).map(c => shelf(c.id, c.n, () => byCat.get(c.id))));
  box.scrollTop = at; if (!keep) animate(box);
}
function makeHero(type, list, recent) {
  const good = list.items.filter(i => i.i && +i.r >= 7).slice(0, 300), pool = good.length ? good : list.items.slice(0, 300);
  const it = recent || pool[Math.floor(Date.now() / 864e5) % pool.length];
  const text = el("p"), box = el("div", { className: "hero" }, el("div", { className: "txt" }, el("h2", {}, it.n), text,
    el("div", { className: "acts" }, el("button", { className: "primary", onclick: () => openDetail(it) }, icon("play"), recent ? "Continue" : "Watch"), starButton(type, it.id))));
  api(`info?type=${type}&id=${it.id}`).then(d => { text.textContent = d.plot; backdrop(box, d.backdrop, d.cover || it.i); }).catch(() => backdrop(box, "", it.i));
  return box;
}

// Channels the user added sit in front of the provider's own list.
function index(tab, data) {
  const mine = tab === "live" ? (S.state.custom || []).map(c => ({ id: c.id, n: c.n, c: "mine", i: c.i, page: c.page, kind: /\.ts$/i.test(c.url.split("?")[0]) ? "ts" : "hls" })) : [];
  data.items = [...mine, ...data.own]; data.byId = new Map(); data.counts = new Map();
  for (const i of data.items) { i.low = i.n.toLowerCase(); data.byId.set(i.id, i); data.counts.set(i.c, (data.counts.get(i.c) || 0) + 1); }
}
async function showTab(tab, refresh) {
  if (tab !== "live" && S.tab === "live") { player.stop(); S.channel = null; liveIdle(); }
  endSelect(); S.tab = tab; S.cat[tab] ??= tab === "live" ? "all" : "home";
  document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-current", String(b.dataset.tab === tab)));
  $("app").classList.toggle("isLive", tab === "live");
  $("search").value = ""; $("search").placeholder = "Search " + NAMES[tab];
  const epoch = S.epoch;
  if (refresh || !S.lists[tab]) {
    S.shown = []; delete S.lists[tab]; renderCats(); $("home").hidden = true; $("home").replaceChildren(); $("head").hidden = $("scroller").hidden = false; draw(true);
    $("title").textContent = NAMES[tab]; $("count").textContent = "";
    status("Loading your library. Large providers can take a minute.", null, true);
    try {
      const data = await api(`list?type=${tab}${refresh ? "&refresh=1" : ""}`);
      if (epoch !== S.epoch) return;
      data.own = data.items; data.categories.push({ id: "mine", n: "My Channels" });
      index(tab, data); S.lists[tab] = data;
    } catch (e) { if (S.tab === tab && epoch === S.epoch) status(e.message, () => showTab(tab, true)); return; }
    if (S.tab !== tab) return;
  }
  renderCats(); filter();
}

/* ---------- live ---------- */
function liveIdle() { $("liveStage").replaceChildren(el("div", { className: "hint" }, icon("tv"), "Choose a channel to start watching")); $("liveInfo").replaceChildren(); }
function playChannel(ch) {
  S.channel = ch;
  player.play({ type: "live", id: ch.id, title: ch.n, kind: ch.kind }, $("liveStage"));
  const guide = el("div", { className: "guide" });
  $("liveInfo").replaceChildren(el("div", { className: "top" }, art("logo", ch.i, ch.n), el("h2", {}, ch.n), starButton("live", ch.id)),
    el("div", { className: "extra" }, el("button", { onclick: e => channelMenu([ch.id], e.currentTarget) }, icon("list"), "Add to List"), !ch.kind ? "" : ch.page ? el("button", { onclick: () => window.open(ch.page, "_blank", "noopener") }, icon("globe"), "Official Website") : "", ch.kind ? removeButton(ch) : ""), guide);
  animate($("liveInfo"));
  document.querySelectorAll(".chan").forEach(c => c.classList.toggle("on", c.dataset.id === ch.id));
  loadGuide(ch, guide);
}
let guideTimer;
async function loadGuide(ch, box) {
  clearTimeout(guideTimer);
  if (ch.kind) return;
  let rows; try { rows = await api("epg?id=" + ch.id); } catch { rows = []; }
  if (S.channel !== ch) return;
  const now = Date.now() / 1000, t = s => new Date(s * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  rows = rows.filter(r => r.stop > now).sort((a, b) => a.start - b.start);
  const on = rows.find(r => r.start <= now), later = rows.filter(r => r.start > now);
  box.replaceChildren(...(on ? [el("div", { className: "now" }, el("strong", {}, on.title), bar((now - on.start) / (on.stop - on.start)), el("small", {}, `${t(on.start)} to ${t(on.stop)}`), on.desc ? el("p", {}, on.desc) : "")] : []),
    ...(later.length ? [el("div", { className: "later" }, ...later.map(r => el("div", {}, el("span", {}, t(r.start)), r.title)))] : []),
    ...(rows.length ? [] : [el("p", { className: "note" }, "No programme guide for this channel.")]));
  guideTimer = setTimeout(() => S.channel === ch && loadGuide(ch, box), rows.length ? 60000 : 600000);
}
function removeButton(ch) {
  const b = el("button", { className: "danger", onclick: () => {
    b.textContent = "Confirm Remove";
    b.onclick = async () => {
      try { S.state = { ...S.state, ...await api("channels/delete", { id: ch.id }) }; } catch (e) { return toast(e.message); }
      player.stop(); S.channel = null; liveIdle(); index("live", S.lists.live); renderCats(); filter(true);
    };
  } }, "Remove");
  return b;
}
$("addChannel").onclick = () => {
  const box = $("channelBox"), error = el("p", { className: "error", role: "alert" }), save = el("button", { className: "primary wide" }, "Add Channel");
  const field = (label, name, placeholder, required) => el("label", {}, label, el("input", { name, placeholder, required: !!required, autocomplete: "off", spellcheck: false }));
  const form = el("form", { onsubmit: async e => {
    e.preventDefault(); save.disabled = true; error.textContent = "";
    try {
      S.state = { ...S.state, ...await api("channels", Object.fromEntries(new FormData(form))) };
      box.close(); if (S.lists.live) { index("live", S.lists.live); choose("mine"); }
    } catch (err) { error.textContent = err.message; }
    save.disabled = false;
  } }, el("h2", {}, "Add Channel"), el("p", { className: "note" }, "Use a live stream link you are allowed to watch, usually ending in .m3u8 or .ts."),
    el("div", { className: "group" }, field("Name", "n", "Channel name", true), field("Link", "url", "https://", true), field("Logo link", "i", "Optional")), error, save);
  box.replaceChildren(iconButton("close", "Close", () => box.close(), "round sheetClose"), form); box.showModal();
};
function zap(step) {
  if (!S.channel || !S.shown.length) return;
  const at = S.shown.findIndex(c => c.id === S.channel.id), i = at < 0 ? 0 : (at + step + S.shown.length) % S.shown.length;
  const box = $("scroller"), y = i * 62;
  if (y < box.scrollTop || y > box.scrollTop + box.clientHeight - 66) { box.scrollTop = y - box.clientHeight / 2; draw(); }
  playChannel(S.shown[i]);
}

/* ---------- movies and series ---------- */
function seconds(text) {
  const p = String(text || "").match(/^(\d+):(\d+):(\d+)$/); if (p) return p[1] * 3600 + p[2] * 60 + +p[3];
  const m = String(text || "").match(/^(\d+)\s*(m|min|$)/i); return m ? m[1] * 60 : 0;
}
let detailFor;
async function openDetail(it, from) {
  const type = S.tab, box = $("detail"); detailFor = it;
  const banner = el("div", { className: "banner" }), poster = art("poster", it.i, it.n), meta = el("p", { className: "meta" }), body = el("div", { className: "body" }), eps = el("div");
  const acts = el("div", { className: "acts" });
  let item;
  if (type === "movie") {
    item = { type, id: it.id, ext: it.x, title: it.n };
    const p = progress(type, it.id), resume = p && !p.done && p.pos > 15;
    acts.append(el("button", { className: "primary", onclick: () => theatre(item) }, icon("play"), resume ? `Resume at ${clock(p.pos)}` : "Play"));
    if (resume) acts.append(el("button", { onclick: () => { p.pos = 0; theatre(item); } }, "Start Over"));
    if (S.state.vlc) acts.append(el("button", { onclick: () => openVlc(item) }, "Open in VLC"));
  }
  acts.append(starButton(type, it.id));
  const build = () => {
    box.replaceChildren(iconButton("close", "Close", () => box.close(), "round glass sheetClose"), banner,
      el("div", { className: "det" }, poster, el("div", { className: "side" }, el("h2", {}, it.n), meta, acts)), body);
    if (!box.open) box.showModal(); box.scrollTop = 0;
  };
  if (from && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    from.style.viewTransitionName = "art";
    const t = document.startViewTransition(() => { from.style.viewTransitionName = ""; poster.style.viewTransitionName = "art"; build(); });
    t.finished.finally(() => poster.style.viewTransitionName = "");
  } else build();
  body.append(el("p", { className: "meta" }, "Loading details…"));
  let d; try { d = await api(`info?type=${type}&id=${it.id}`); } catch (e) { if (detailFor === it) { body.replaceChildren(el("p", { className: "meta" }, e.message)); backdrop(banner, "", it.i); } return; }
  if (detailFor !== it) return;
  if (item) item.len = seconds(d.duration);
  backdrop(banner, d.backdrop, d.cover || it.i);
  meta.textContent = [d.date.slice(0, 4), d.genre, d.duration, +it.r > 0 && "Rated " + it.r].filter(Boolean).join("  ·  ");
  body.replaceChildren(...[d.plot && el("p", {}, d.plot), d.director && el("p", { className: "meta" }, "Director: " + d.director), d.cast && el("p", { className: "meta" }, "Cast: " + d.cast), eps].filter(Boolean));
  if (type === "series") episodes(it, d.seasons, eps, acts);
}
function episodes(series, seasons, box, acts) {
  if (!seasons.length) return box.replaceChildren(el("p", { className: "note" }, "The provider lists no episodes for this series."));
  const all = seasons.flatMap(s => s.episodes.map(e => ({ ...e, season: s.season })));
  const last = all.filter(e => progress("series", e.id)).sort((a, b) => progress("series", b.id).at - progress("series", a.id).at)[0];
  const play = e => {
    const after = all[all.indexOf(e) + 1], next = after && (() => play(after));
    theatre({ type: "series", id: e.id, ext: e.x, len: seconds(e.duration), series: series.id, title: `${series.n}, season ${e.season} episode ${e.num}`, next }, next);
  };
  const up = !last ? all[0] : progress("series", last.id).done ? all[all.indexOf(last) + 1] || last : last;
  acts.prepend(el("button", { className: "primary", onclick: () => play(up) }, icon("play"), `${last ? "Continue" : "Play"} S${up.season} E${up.num}`));
  const show = season => box.replaceChildren(
    el("div", { className: "seg" }, ...seasons.map(s => el("button", { "aria-current": String(s.season === season), onclick: () => show(s.season) }, s.season ? "Season " + s.season : "Specials"))),
    ...all.filter(e => e.season === season).map(e => { const p = progress("series", e.id);
      return el("button", { className: "ep", onclick: () => play(e) }, el("span", {}, e.num), el("span", {}, e.n || "Episode " + e.num, p && !p.done && p.dur ? bar(p.pos / p.dur) : ""),
        el("small", {}, p?.done ? "Watched" : e.duration), icon("play")); }));
  show(up.season);
}
function theatre(item, next) {
  $("detail").close(); $("theatre").hidden = false;
  player.play(item, $("theatreStage"), next || closeTheatre);
}
function closeTheatre() { if (document.fullscreenElement) document.exitFullscreen(); player.stop(); $("theatre").hidden = true; renderCats(); filter(true); }

/* ---------- accounts ---------- */
function showLogin(cancel) {
  player.stop(); $("app").hidden = true; $("login").hidden = false;
  $("loginForm").reset(); $("loginError").textContent = ""; $("loginCancel").hidden = !cancel;
  $("loginForm").elements.server.focus();
}
function enter(state) {
  S.state = { ...S.state, ...state }; S.epoch++; S.lists = {}; S.cat = {}; S.channel = null;
  player.stop(); liveIdle();
  if (!S.state.active) return showLogin(false);
  $("login").hidden = true; $("app").hidden = false;
  showTab(S.tab);
}
$("loginForm").onsubmit = async e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), go = $("loginGo");
  go.disabled = true; go.textContent = "Connecting…"; $("loginError").textContent = "";
  try { enter(await api("profiles", f)); e.target.reset(); } catch (err) { $("loginError").textContent = err.message; }
  go.disabled = false; go.textContent = "Connect";
};
$("loginCancel").onclick = () => enter({});
$("account").onclick = () => {
  const box = $("accountBox"), info = el("div", { className: "t" }, "Checking account…");
  const act = (path, id) => async () => { try { const s = await api(path, { id }); box.close(); enter(s); } catch (e) { toast(e.message); } };
  const key = (what, k) => el("div", {}, what, el("kbd", {}, k));
  box.replaceChildren(iconButton("close", "Close", () => box.close(), "round sheetClose"), el("h2", {}, "Settings"), el("h3", {}, "Accounts"),
    el("div", { className: "group" }, ...S.state.profiles.map(p => {
      const remove = el("button", { className: "danger", onclick: () => { remove.textContent = "Confirm"; remove.onclick = act("profiles/delete", p.id); } }, "Remove");
      return el("div", {}, el("div", { className: "t" }, p.name, el("small", {}, `${p.username} at ${p.server}`)),
        p.id === S.state.active ? el("small", {}, "In use") : el("button", { onclick: act("profiles/select", p.id) }, "Switch"), remove); }),
      el("div", {}, info), el("div", {}, el("button", { onclick: () => { box.close(); showLogin(true); } }, "Add Account"))),
    el("h3", {}, "Playback"),
    el("div", { className: "group" }, el("label", {}, el("div", { className: "t" }, "Anti-freeze buffer", el("small", {}, "Higher rides out worse connections, but channels start later.")),
      el("select", { onchange: e => { localStorage.reserve = e.target.value; if (S.channel) playChannel(S.channel); } },
        ...Object.entries(BUFFERS).map(([k, t]) => el("option", { value: k, selected: +k === reserve() }, t)))),
      el("label", {}, el("div", { className: "t" }, "Provider channels in Multiview", el("small", {}, "If channels stop or refuse to play together, choose fewer.")),
        el("select", { onchange: e => { localStorage.providerStreams = e.target.value; } }, ...[1, 2, 3].map(n => el("option", { value: n, selected: n === providerStreams() }, String(n)))))),
    el("h3", {}, "Keyboard shortcuts"),
    el("div", { className: "group" }, key("Play or pause", "Space"), key("Full screen", "F"), key("Mute", "M"), key("Change channel", "Page Up / Page Down"), key("Skip 10 seconds", "Left / Right"), key("Search", "Ctrl K")));
  box.showModal();
  api("account").then(a => info.replaceChildren(`Status: ${a.status || "Unknown"}`, el("small", {}, `${a.expires ? "Expires " + new Date(a.expires * 1000).toLocaleDateString([], { dateStyle: "long" }) : "No expiry date given"}. ${a.active} of ${a.max || "unknown"} connections in use.`)))
    .catch(e => info.textContent = e.message);
};

/* ---------- wiring ---------- */
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => showTab(b.dataset.tab));
$("refresh").onclick = () => showTab(S.tab, true);
document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } }));
let searchTimer; $("search").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(filter, 120); };
$("scroller").onscroll = () => draw();
new ResizeObserver(() => S.state && draw()).observe($("scroller"));
document.addEventListener("keydown", e => {
  if (e.ctrlKey && e.key.toLowerCase() === "k" && !$("app").hidden && $("theatre").hidden) { e.preventDefault(); return $("search").focus(); }
  if (multi.open) { if (!e.ctrlKey && !e.altKey && !document.querySelector(".menu")) multi.key(e, e.key.toLowerCase()); return; }
  const range = e.target.type === "range";
  if ((/INPUT|SELECT/.test(e.target.tagName) && !range) || e.ctrlKey || e.altKey || document.querySelector("dialog[open], .menu")) return;
  const v = player.video, big = !$("theatre").hidden || document.fullscreenElement, k = e.key.toLowerCase();
  const arrows = { arrowleft: () => seekBy(-10), arrowright: () => seekBy(10), arrowup: () => volumeBy(.05), arrowdown: () => volumeBy(-.05) };
  if (k === "pageup" || k === "pagedown") { if (S.tab === "live" && S.channel) { e.preventDefault(); zap(k === "pageup" ? -1 : 1); } return; }
  if (!v) return;
  if (big) wake();
  if (k === "f") toggleFull();
  else if (k === "m") v.muted = !v.muted;
  else if (k === "escape" && !$("theatre").hidden && !document.fullscreenElement) closeTheatre();
  else if (arrows[k] && big && !range) { e.preventDefault(); arrows[k](); }
  else if (k === " " && e.target.tagName !== "BUTTON" && e.target.getAttribute("role") !== "button") { e.preventDefault(); togglePlay(); }
});
addEventListener("pagehide", () => player.saveProgress());
setInterval(() => api("ping").catch(() => {}), 20000);
api("state").then(enter).catch(e => { document.body.append(el("p", { style: "padding:24px" }, e.message)); });
