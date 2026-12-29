// The osoji page. Plain JS, no build step. Ported from the design prototype.
// Data comes from the archive the agent loaded; ticks, saved searches and suggestions live on disk,
// so the CLI, the MCP server and this page share them. Removal goes through the X API, one batch per confirm (50 unless the user changed it).
import { createSetup } from "/setup.js";
import { createTour } from "/tour.js";
import { demoServer } from "/demo.js";
import { CLEAN, createCleanup } from "/cleanup.js";
import { PRICE, READ, VIEWS, BIG, MUTE, askCount, canRemove, money, needsConfirm, verb } from "/rules.js";

const $ = (id) => document.getElementById(id);

// A hello for anyone who opens the console: the raccoon from the npm placeholder, face grey, mask blue.
(() => {
  const F = "color:#8b98a5;font-family:monospace", M = "color:#1d8fe8;font-family:monospace";
  const art = [
    ["          /\\           /\\"],
    ["         /  \\_________/  \\      ", "✦"],
    ["        /  /\\         /\\  \\"],
    ["       /                   \\"],
    ["      /   ", ".----.   .----.", "   \\"],
    ["     |  ", "/███ ● ██V██ ● ███\\", "  |"],
    ["     |  ", "\\██████/   \\██████/", "  |"],
    ["      \\  ", "'----'", "  ▼  ", "'----'", "  /"],
    ["       '.       \\_/       .'"],
    ["         '-.___________.-'"],
  ];
  const text = art.map((l) => l.map((s) => "%c" + s).join("")).join("\n");
  const styles = art.flatMap((l) => l.map((_, i) => (i % 2 ? M : F)));
  console.log(
    `${text}\n\n%cosoji%c  declutter your digital past\n%chttps://osoji.sh`,
    ...styles,
    "color:#1d8fe8;font:bold 16px monospace",
    "color:#8b98a5;font-family:monospace",
    "color:#1d8fe8;font-family:monospace",
  );
})();

const fmt = (n) => n.toLocaleString("en-US");
const PAGE = 100;
const KIND = { tweets: "Posts", replies: "Replies", retweets: "Reposts", community: "Community", likes: "Likes" };
const ONE = { tweets: "Post", replies: "Reply", retweets: "Repost", community: "Community post", likes: "Like" };
const ICON = {
  tweets: "M4 5h16v11H11l-4 4v-4H4z",
  community: "M3 4h12v9H9.500L6 16v-3H3zM18.500 9H21v8h-2.500v3L15 17h-3.500",
  replies: "M10 6L4 12l6 6M4 12h10c4 0 6 2 6 6",
  retweets: "M4 9l3-3 3 3M7 6v9a3 3 0 0 0 3 3h3M20 15l-3 3-3-3M17 18V9a3 3 0 0 0-3-3h-3",
  likes: "M12 20S4 15 4 9.500A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.500C20 15 12 20 12 20z",
};
const ICO = { x: "M6 6l12 12M18 6L6 18", heart: ICON.likes, rt: ICON.retweets, bin: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" };
const XICO = "M10 13.500a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.700-5.700L12 6.600M14 10.500a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300";
const PEOPLE = "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.500 2.800-6 6.500-6s6.500 2.500 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.200.8 3.500 2.800 3.500 5.500";
const DOTS = '<svg class="icon dots3" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="19" cy="12" r="2"></circle></svg>';
const CHECK = '<svg class="icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#0f1419" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.500 8.500l3 3 6-7"></path></svg>';
const svg = (p, n = 18) => `<svg class="icon" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"></path></svg>`;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Like X: links show their display_url, t.co links that stand for the post's own media or quote are hidden, @names and #tags are coloured.
const rich = (t, d = {}) => {
  const links = new Map((d.links ?? []).map((l) => [l.url, l.display]));
  const cut = new Set(d.cut ?? []);
  return esc(t)
    .replace(/https?:\/\/\S+|(?<!\w)@\w{1,15}|(?<![&\w])#[A-Za-z]\w*/g, (m) => {
      if (cut.has(m)) return "";
      const shown = links.has(m) ? esc(links.get(m)) : m.replace(/^https?:\/\//, "");
      return `<span class="tlink">${shown}</span>`;
    })
    .trimEnd();
};
const mediaUrl = (name) => esc(`/api/media?name=${encodeURIComponent(name)}`);
/** Keys, or a count plus how many of them are reposts. */
const cost = (x, reposts = 0) => {
  const keys = Array.isArray(x) ? x : null;
  const r = keys ? keys.filter((k) => k.startsWith("retweets:")).length : reposts;
  return money((keys ? keys.length : x) * PRICE + r * READ);
};
const qReposts = () => Q?.kinds.find((k) => k.kind === "reposts")?.left ?? 0;
const many = (n) => (n === 1 ? "1 post" : `${fmt(n)} posts`);
const hhmm = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = document.querySelector('meta[name="osoji"]').content;
// Demo mode (/?demo=1) records the "How it works" video: a made-up server in the page answers, so nothing real is read or changed.
const DEMO = new URLSearchParams(location.search).get("demo") === "1";
const send = DEMO ? demoServer() : (url, options) => fetch(url, options);
if (DEMO) document.documentElement.classList.add("demo");
const post = (url, body) => send(url, { method: "POST", headers: { "content-type": "application/json", "x-osoji": TOKEN }, body: JSON.stringify(body) });
const say = (t) => {
  $("live").textContent = "";
  setTimeout(() => ($("live").textContent = t), 30);
};

// ---- data ----

let D = { items: [], profile: {}, connected: false, dryRun: true, max: 50, x: { connected: false, handle: null, clientId: false } };
let byKey = {};
let MAX = 50;
let marks = {}; // key -> "you" | "ai"
let removed = new Set(); // removed from X (kept on disk)
const gone = new Set(); // removed in a dry run: hidden until the page reloads
let searches = []; // [{ask, query, keys, at}], newest first
let sugg = { items: {} }; // {ask, items: {key: why}}
let Y0 = 2012;
let MON = 180;
const GAP = 12;
const THIS_YEAR = new Date().getUTCFullYear();
const mIdx = (iso) => (+iso.slice(0, 4) - Y0) * 12 + +iso.slice(5, 7) - 1;
const mName = (m) => new Date(Date.UTC(Y0, m, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

function prepare(state) {
  D = state;
  byKey = {};
  for (const i of state.items) {
    const key = `${i.section}:${i.id}`;
    const video = i.media.some((m) => m.endsWith(".mp4"));
    byKey[key] = {
      ...i,
      key,
      iso: i.date.slice(0, 10),
      shown: new Date(i.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(+i.date.slice(0, 4) !== THIS_YEAR && { year: "numeric" }) }),
      kind: video || i.mtype === "video" || i.mtype === "gif" ? "video" : i.media.length || i.mtype ? "image" : "",
    };
  }
  const years = state.items.map((i) => +i.date.slice(0, 4));
  const last = Math.max(new Date().getUTCFullYear(), ...years);
  Y0 = Math.min(last - 1, ...years);
  MON = (last - Y0 + 1) * 12;
  apply(state);
}

/** Takes what the agent or another tab may have changed. */
function apply(state) {
  MAX = state.max ?? 50;
  if (!pending) marks = state.marks;
  const before = removed;
  removed = new Set(state.removed);
  if ("balance" in state) setBal(state.balance);
  if (S.view === "list")
    for (const k of removed) if (!before.has(k) && qKeys.has(k) && [...$("rows").children].some((li) => li.dataset.id === k)) S.here.add(k);
  searches = state.searches;
  sugg = state.suggestions;
  if ("queue" in state) {
    qNews(Q, state.queue);
    setQueue(state.queue);
  }
  if (state.agent?.name) AGENT = state.agent.name;
  if (state.x) {
    const was = D.x?.connected;
    D.x = state.x;
    D.connected = state.x.connected;
    // Signed in from the X tab, or the agent saved a Client ID: leave the waiting state.
    if (S.xw === "x" && D.x.connected) {
      S.xw = null;
      const m = qOn() ? `Connected as @${D.x.handle} again. The queue goes on.` : `Connected as @${D.x.handle}. You can remove posts now.`;
      S.view === "list" ? toast(m) : say(m);
    } else if (was && !D.x.connected && !D.x.lost) toast("X disconnected. Your selection is kept.", true);
    xHeard();
    drawChecked();
  }
}

const isGone = (key) => removed.has(key) || gone.has(key);
const all = () => Object.values(byKey).filter((d) => !isGone(d.key));
// After Remove the user stays on the list (HANDOFF "After Remove", "Queued posts in the lists").
// S.here: rows removed while the list was open; they show "Removed" until the list opens again.
// S.stay: a post sent by its own bin keeps its row, so the next bin does not slide under the mouse.
// S.showQ: "Show" brings queued posts back in every list, until "Hide" or the page opens again.
const isHere = (key) => S.here.has(key);
const moved = (key) => S.mode === "clean" && S.kept.has(key); // "Keep this" on a reason: the row says so until the list opens again
const canPick = (key) => !inQ(key) && !isHere(key) && !moved(key);
const hiddenQ = (key) => inQ(key) && !S.showQ && !S.stay.has(key);
const sections = () => Object.keys(KIND).filter((k) => k !== "community" || all().some((d) => d.section === k));
function counts() {
  const c = Object.fromEntries(Object.keys(KIND).map((k) => [k, 0]));
  for (const d of all()) if (!inQ(d.key)) c[d.section]++; // every count means "can still be picked"
  return c;
}
const selected = () => Object.keys(marks).filter((k) => byKey[k] && !isGone(k));
const suggested = () => Object.keys(sugg.items).filter((k) => byKey[k] && !isGone(k));

// ---- ticks (saved on the server; capped at MAX) ----

let pending = 0;
let writes = Promise.resolve();
function change(add, remove) {
  for (const k of remove) delete marks[k];
  for (const k of add) if (!marks[k] && selected().length < MAX) marks[k] = "you";
  pending++;
  writes = writes.then(async () => {
    const res = await post("/api/marks", { add, remove }).catch(() => null);
    if (--pending === 0 && res?.ok) {
      marks = (await res.json()).marks;
      sync();
    }
  });
  sync();
}

// ---- view state ----

let S = { view: "empty", lost: false, closed: false, misses: 0, xw: null, xerr: null, ptab: "all", tab: "tweets", mode: "all", hits: null, f: { a: 0, b: 180, media: "all", sort: "new" }, ai: "idle", askId: null, askAt: 0, dropped: new Set(), newHit: null, snap: [], ask: [], single: false, batch: [], n: 0, ok: 0, wait: "", stopped: false, fails: [], rows: PAGE, showQ: false, stay: new Set(), here: new Set(), added: 0, clean: "", kept: new Set() };
let anchor = null;

const ranged = () => S.f.a > 0 || S.f.b < MON;
const filtered = () => ranged() || S.f.media !== "all";

/** The rows of this list. withQueued: also the queued posts that are hidden. */
function visible(withQueued) {
  const f = S.f;
  const keep = (k) => byKey[k] && (!isGone(k) || isHere(k)) && (withQueued || !hiddenQ(k));
  if (S.mode === "sel") return S.snap.filter(keep).map((k) => byKey[k]);
  const hits = S.mode === "hits" ? new Set(S.hits.keys) : S.mode === "clean" ? new Set(clean.rows(S.clean, S.kept)) : null;
  const r = Object.values(byKey).filter(
    (d) => keep(d.key) && (hits ? hits.has(d.key) : S.mode === "sugg" ? sugg.items[d.key] : d.section === S.tab) && mIdx(d.iso) >= f.a && mIdx(d.iso) < f.b && (f.media === "all" || d.kind === f.media),
  );
  const by = { new: (a, b) => b.date.localeCompare(a.date), old: (a, b) => a.date.localeCompare(b.date), few: (a, b) => (a.likes ?? 0) - (b.likes ?? 0), most: (a, b) => (b.likes ?? 0) - (a.likes ?? 0) };
  return r.sort(by[f.sort]);
}

// ---- drawing ----

const root = document.documentElement;
function setLook(v, keep) {
  root.dataset.look = v;
  $("lookT").textContent = v === "dark" ? "Light mode" : "Dark mode";
  if (keep)
    try {
      localStorage.setItem("tc-look", v);
    } catch {}
  tour.look();
}

// ---- X login: osoji asks X when the app starts and every 15 to 60 minutes. D.x.lost: "ended" or "gone" once X refused. ----
const WARNP = "M12 4l9 16H3zM12 10v4M12 17v.01";
const XWHY = { ended: "X no longer accepts osoji’s login.", gone: "The X app with this Client ID no longer exists." };
const xWhy = () => XWHY[D.x?.lost] ?? "";
const xFix = () => (D.x?.lost === "gone" ? "Get new Client ID" : "Reconnect X");
const posts = (n) => `${n} ${n === 1 ? "post" : "posts"}`;
let xTold = false; // a lost login is announced once, and again only after X worked in between
function xHeard() {
  if (D.x.connected) xTold = false;
  if (!D.x.lost || xTold) return;
  xTold = true;
  const n = selected().length;
  say(`${xWhy()} ${n ? `Your ${posts(n)} stay selected.` : "You can keep browsing."}`);
}
/** "X login ended": only after Remove or a trash icon, when nothing was removed yet. */
let xBack = null;
function xAsk() {
  const n = selected().length;
  xBack = document.activeElement;
  $("xlT").textContent = D.x.lost === "gone" ? "X app not found" : "X login ended";
  $("xlS").textContent = xWhy();
  $("xlN").textContent = S.view === "removed" ? "Nothing changed." : n ? `Nothing was removed. Your ${posts(n)} stay selected.` : "Nothing was removed.";
  $("xlB").textContent = xFix();
  $("xl").hidden = false;
  shut(true);
  $("xlT").focus({ preventScroll: true });
}
/** "Also start over" includes disconnecting X, so that tick comes with it and is locked. */
function drawBye() {
  const over = $("byO").checked;
  const n = selected().length;
  const p = searches.length;
  if (over && !drawBye.was) {
    drawBye.k = $("byK").checked;
    $("byK").checked = true;
  }
  if (!over && drawBye.was) $("byK").checked = !!drawBye.k;
  drawBye.was = over;
  $("byK").disabled = over;
  $("byKL").querySelector(".muted").textContent = over ? "Included in starting over." : "Next time you connect X again.";
  const q = qOn() ? ($("byK").checked ? ` The queue stops, ${fmt(Q.left)} left.` : Q.credits ? ` ${fmt(Q.left)} wait in the queue for X credits.` : ` The queue keeps going, ${fmt(Q.left)} left.`) : "";
  $("byS").textContent = `This ends the session in ${AGENT}.` + q + (over ? "" : kept(n, p) && " Your " + kept(n, p));
  const x = D.x.connected || D.x.clientId || D.x.lost;
  const li = (i, c, t) => `<li><span class="${c}">${svg(i, 18)}</span><span>${t}</span></li>`;
  const NO = "M6 6l12 12M18 6 6 18";
  $("byF").hidden = !over;
  $("byF").innerHTML = over
    ? `<div><strong>osoji forgets</strong><ul>${li(NO, "nope", "The loaded archive")}${n ? li(NO, "nope", `${posts(n).replace("post", "selected post")}`) : ""}${p ? li(NO, "nope", `${p} recent ${p === 1 ? "prompt" : "prompts"}`) : ""}${removed.size ? li(NO, "nope", "The Removed list") : ""}${x ? li(NO, "nope", "X login and Client ID") : ""}</ul></div><div><strong>What stays</strong><ul>${li(CHK, "good", "Your posts on X")}${li(CHK, "good", "The archive zip on your computer")}</ul></div>`
    : "";
  $("byeB").textContent = over ? "Log out and start over" : "Log out";
  $("byeB").className = "btn wide " + (over ? "danger" : "solid");
}

function drawShell() {
  $("dry").hidden = !D.dryRun || DEMO; // the popup around the video says it is a demo
  const p = D.profile ?? {};
  $("acct").hidden = !p.handle;
  drawAccount();
  $("years").innerHTML = Array.from({ length: Math.ceil(MON / 24) }, (_, i) => `<span class="yr${i % 2 ? " odd" : ""}" style="left:${((i * 24) / MON) * 100}%">${Y0 + i * 2}</span>`).join("");
}

// The profile row: a tick before the handle once X is connected.
function drawAccount() {
  const p = D.profile ?? {};
  const x = D.x ?? {};
  // Checking: a small ring, only while the app asks X at start. Lost: the reason replaces the handle.
  const mark = !x.connected ? "" : x.checking ? '<span class="awspin xring" aria-hidden="true"></span>' : `<span class="xok">${svg(CHK, 16)}</span>`;
  const line = x.lost ? `<span class="xerr">${svg(WARNP, 15)}<span>${x.lost === "gone" ? "X app not found" : "X login ended"}</span></span>` : `${mark}@${esc(p.handle ?? "")}`;
  $("acctB").innerHTML = `${me()}<span class="stack"><strong>${esc(p.name ?? "")}</strong><span class="muted small acs">${line}</span></span>${DOTS}`;
  $("acctB").setAttribute("aria-label", `Account menu for @${p.handle ?? ""}${x.lost ? `, ${x.lost === "gone" ? "X app not found" : "X login ended"}` : x.checking ? ", checking X" : x.connected ? ", X connected" : ""}`);
  $("logoutB").textContent = `Log out @${p.handle ?? ""}`;
  drawChecked();
}

/** Hover on the profile row: when X last said yes to the login. Updated with every poll, so "ago" stays true. */
function drawChecked() {
  const t = D.x?.connected && D.x.checked;
  if (!t) return $("acctB").removeAttribute("title");
  const m = Math.floor((Date.now() - t) / 60_000);
  $("acctB").title = `Checked with X ${m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`}`;
}

// Browsing uses the archive and needs no sign-in. Removing needs the X account (OAuth). Stage 2 adds waiting and disconnect.
// The agent that opened osoji, as it told the app: "Claude Code" or "Codex".
let AGENT = "your agent";
const Agent = () => AGENT[0].toUpperCase() + AGENT.slice(1);
function drawX() {
  const k = `${D.x.connected}|${D.x.handle}|${D.x.checking}|${D.x.lost}|${D.dryRun}|${!!D.items.length}|${S.xw}|${S.xerr}`;
  if ($("xslot").dataset.k === k) return;
  $("xslot").dataset.k = k;
  const had = document.activeElement?.closest("#xslot")?.id;
  const wait = (title, sub) => `<div class="xon">${svg(XICO, 24)}<span class="stack"><strong>${title}</strong><span class="muted small">${sub}</span><button class="link xlink" type="button" data-act="stopx" id="xstop">Cancel</button></span></div>`;
  // Connected: nothing here; the profile row shows the tick. The only way out is Log out.
  $("xslot").innerHTML =
    !D.items.length || D.x.connected
      ? ""
      : S.xw === "x"
        ? wait("Waiting for X", "Approve osoji in the X tab.")
        : S.xerr
          ? `<div class="xon"><span class="bad">${svg(XICO, 24)}</span><span class="stack"><strong>${esc(S.xerr.title)}</strong><span class="muted small">${esc(S.xerr.text)}</span><button class="link xlink" type="button" data-act="connect" id="xconn">Try again</button></span></div>`
          : D.x.lost
            ? `<div class="xon xbad">${svg(WARNP, 24)}<span class="stack"><span>${xWhy()}</span><button class="btn solid" type="button" data-act="connect" id="xconn">${xFix()}</button></span></div>`
          : `<button class="look" type="button" data-act="connect" id="xconn">${svg(XICO, 24)}<span class="stack"><span>Connect X account</span>${D.dryRun ? '<span class="muted small">Dry run: nothing is deleted</span>' : ""}</span></button>`;
  drawAccount();
  if (had) $("xslot").querySelector("button")?.focus();
}

function clNav() {
  const on = S.view === "cleanup" || (S.view === "list" && S.mode === "clean");
  const n = clean.left().length;
  return `<a class="navlink${on ? " on" : ""}" href="#cleanup"${on ? ' aria-current="page"' : ""}>${svg(CLEAN, 24)}<span>Cleanup</span>${n ? `<span class="ncount">${fmt(n)}</span>` : ""}</a>`;
}
function drawNav() {
  drawX();
  const busy = false; // never locked: the queue runs on its own
  const none = S.view === "empty";
  const c = counts();
  const had = document.activeElement?.getAttribute("href");
  const onResume = document.activeElement?.id === "crRn";
  $("links").innerHTML = sections()
    .map((k) => {
      const on = S.view === "list" && S.mode === "all" && S.tab === k;
      return `<a class="navlink${on ? " on" : ""}${busy && !on ? " wait" : ""}" href="#${k}"${on ? ' aria-current="page"' : ""}${busy ? ' aria-disabled="true"' : ""}>${svg(ICON[k], 24)}<span>${KIND[k]}</span>${none ? "" : `<span class="ncount">${fmt(c[k])}</span>`}</a>`;
    })
    .join("") +
    (none ? "" : `<a class="navlink${S.view === "people" ? " on" : ""}${busy ? " wait" : ""}" href="#people"${S.view === "people" ? ' aria-current="page"' : ""}${busy ? ' aria-disabled="true"' : ""}>${svg(PEOPLE, 24)}<span>People</span></a>` +
        clNav() + `<a class="navlink${S.view === "removed" ? " on" : ""}${busy ? " wait" : ""}" href="#removed"${S.view === "removed" ? ' aria-current="page"' : ""}${busy ? ' aria-disabled="true"' : ""}>${svg(ICO.bin, 24)}<span>Removed</span>${removed.size ? `<span class="ncount">${fmt(removed.size)}</span>` : ""}</a>` + qNav());
  if (had) $("links").querySelector(`[href="${had}"]`)?.focus();
  else if (onResume) $("crRn")?.focus({ preventScroll: true });
}

function drawTime() {
  const N = MON / 3;
  const w = 592 / N;
  const live = Array(N).fill(0);
  for (const d of (S.mode === "all" ? all().filter((d) => d.section === S.tab) : S.mode === "hits" ? S.hits.keys.map((k) => byKey[k]).filter((d) => d && !isGone(d.key)) : S.mode === "clean" ? visible() : suggested().map((k) => byKey[k])).filter((d) => !inQ(d.key))) {
    const q = Math.floor(mIdx(d.iso) / 3);
    if (q >= 0 && q < N) live[q]++;
  }
  const top = Math.max(1, ...live);
  $("bars").innerHTML = live
    .map((c, i) => {
      const h = c ? Math.max(3, (c / top) * 50) : 0;
      const m = i * 3;
      const on = m >= S.f.a && m < S.f.b;
      return `<rect x="${(i * w + 1).toFixed(1)}" y="${(56 - h).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${h.toFixed(1)}" style="fill:${on ? "#1d9bf0" : "var(--barline)"}"><title>${mName(m)}: ${c}</title></rect>`;
    })
    .join("");
  const { a, b } = S.f;
  const pc = (m) => (m / MON) * 100 + "%";
  $("win").style.left = pc(a);
  $("win").style.width = pc(b - a);
  $("gA").style.left = pc(a);
  $("gB").style.left = pc(b);
  $("range").textContent = `${mName(a)} – ${mName(b - 1)}`;
  $("alldates").hidden = !ranged();
  for (const [id, v, lo, hi, m] of [["gA", a, 0, b - GAP, a], ["gB", b, a + GAP, MON, b - 1]]) {
    const g = $(id);
    g.setAttribute("aria-valuemin", lo);
    g.setAttribute("aria-valuemax", hi);
    g.setAttribute("aria-valuenow", v);
    g.setAttribute("aria-valuetext", mName(m));
  }
}

function setRange(a, b) {
  a = Math.max(0, Math.min(MON - GAP, Math.round(a / 3) * 3));
  b = Math.max(a + GAP, Math.min(MON, Math.round(b / 3) * 3)); // whole bars (quarters)
  if (a === S.f.a && b === S.f.b) return;
  S.f.a = a;
  S.f.b = b;
  S.rows = PAGE;
  drawList();
  if (innerWidth > 1290) scrollTo(0, 0);
}
const sayRange = () => say(`${$("range").textContent}. ${told}`);

// The box grows with the text, like X's composer.
function grow() {
  const q = $("q");
  q.style.height = "auto";
  if (q.scrollHeight) q.style.height = Math.min(S.ai === "busy" ? 122 : 420, Math.max(44, q.scrollHeight)) + "px"; // app.css keeps it under half the window
}
const asked = (h) => h.prompt ?? h.query;
const whoOf = (h) => /@(\w{1,15})/.exec(`${asked(h)} ${h.query}`)?.[1];
// Two looks for one box: a composer at home, X's search pill once there are results.
function drawFind() {
  if (S.aw?.end === "done" && !S.hits) awClear();
  const log = !!S.aw && S.aw.end !== "done";
  document.querySelectorAll("[data-ai]").forEach((e) => (e.hidden = e.dataset.ai !== S.ai));
  const res = S.mode === "hits" && !!S.hits;
  const busy = S.ai === "busy";
  const v = $("q").value.trim();
  const changed = v !== (res ? asked(S.hits) : "");
  const count = askCount(v.length);
  const ready = !busy && v !== "" && changed && !count.over;
  if (count.over && !$("askN").classList.contains("over")) say(count.text);
  $("askN").textContent = count.text;
  $("askN").className = "askn" + (count.over ? " over" : "");
  $("askN").hidden = !count.text || busy || (res && !changed);
  $("form").className = "ask" + (res ? " res" : "") + (res && changed ? " dirty" : "");
  $("tabs").className = "tabs" + (res ? " low" : "");
  $("backB").hidden = !res;
  if (res !== ($("form").nextElementSibling === $("tabs"))) res ? $("form").after($("tabs")) : $("form").before($("tabs"));
  $("askIcon").innerHTML = res && whoOf(S.hits) ? face(whoOf(S.hits)) : STAR;
  $("findB").disabled = !ready;
  $("findB").className = "btn " + (ready ? "primary" : "post");
  $("findB").hidden = busy;
  $("stopfind").hidden = !busy;
  $("q").readOnly = busy || S.aw?.end === "cancelled";
  document.querySelectorAll(".tip").forEach((t) => (t.hidden = res));
  $("askRow").hidden = log || (res && !busy && !ready);
  drawAw();
  grow();
}

// ---- what the agent is doing ----
// osoji logs each search the agent runs (steps.json), so every line here is a fact: the query, how many posts
// matched, the time. The agent's thinking is never shown. S.aw.end: "", "done", "cancelled", "none" or "gone".
const CHK = "M4 12.500l5 5L20 6.500";
const PLUGX = "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-6 6 6 6 0 0 1-6-6zM12 17v4M3 3l18 18";
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? "" : w === "search" ? "es" : w === "match" ? "es" : "s"}`;
const awSecs = (a) => Math.max(0, Math.floor(((a.stop ?? Date.now()) - a.start) / 1000));
// "Posts read" adds up the matches, so one post can count twice.
const readN = (a) => a.steps.reduce((n, x) => n + x.found, 0);
const awFold = document.createElement("div");
awFold.className = "awfold";
let AT, AX;
const stepRow = (x) => `<li class="awstep"><span class="awmark" aria-hidden="true">${svg(CHK, 16)}</span><span class="awq"><span class="sr">Searched </span>“${esc(x.query)}”</span><span class="awn">${plural(x.found, "post")}</span></li>`;
// The last 4 searches, the rest behind "+N earlier", then what is happening now.
function stepList(a, all) {
  const hide = all || a.more ? 0 : Math.max(0, a.steps.length - 4);
  const more = a.steps.length > 4 && !all ? `<li><button class="awmore" type="button" data-act="awmore" aria-expanded="${!!a.more}">${hide ? `+${hide} earlier` : "Show fewer"}</button></li>` : "";
  const now = a.end ? "" : `<li class="awstep"><span class="awmark" aria-hidden="true"><span class="awspin"></span></span><span class="awq muted">${a.steps.length ? `Reading ${plural(readN(a), "match")}…` : "Waiting for the first search…"}</span></li>`;
  return `<ol class="awsteps" aria-label="Searches so far">${more}${a.steps.slice(hide).map(stepRow).join("")}${now}</ol>`;
}
function awHtml(a) {
  const head = (icon, text, btn) => `<div class="awhead">${icon}<span class="awsay"><strong>${text}</strong><span class="awt" role="timer" aria-label="Time">${clock(awSecs(a))}</span></span>${btn}</div>`;
  const btn = (act, t, c = "outline") => `<button class="btn ${c}" type="button" data-act="${act}">${t}</button>`;
  if (a.end === "gone") return head(`<span class="awwarn">${svg(PLUGX, 20)}</span>`, `${a.agent} disconnected`, btn("awcopy", "Copy /osoji")) + stepList(a) + "<p>Run <strong>/osoji</strong> again in your terminal. Nothing was removed.</p>";
  if (a.end === "cancelled") return head("", "Cancelled", "") + stepList(a);
  if (a.end === "none") return head("", "Nothing matched", btn("awagain", "Ask differently", "primary")) + stepList(a) + '<p class="muted">Try other words, or ask about a person.</p>';
  return head("", `${a.agent} is working`, btn("stopfind", "Cancel")) + stepList(a) + (awSecs(a) >= 120 ? '<p class="muted">Still working. You can keep browsing, or cancel.</p>' : "");
}
function drawAw() {
  const a = S.aw;
  const inBox = !!a && a.end !== "done";
  const had = $("aw").contains(document.activeElement) && document.activeElement.dataset.act;
  $("aw").hidden = !inBox;
  if (inBox) {
    $("aw").innerHTML = awHtml(a);
    const b = had && $("aw").querySelector(`[data-act=${had}]`);
    if (b) b.focus({ preventScroll: true });
  }
  awFold.remove();
  if (a?.end === "done" && S.hits) {
    $("form").after(awFold);
    foldAw();
  }
}
function foldAw() {
  const a = S.aw;
  awFold.innerHTML = `<button class="awline" type="button" data-act="awopen" aria-expanded="${!!a.open}"><span class="awmark" aria-hidden="true">${svg(CHK, 16)}</span><span>${plural(a.steps.length, "search")} · ${plural(readN(a), "post")} read · ${clock(awSecs(a))}</span>${svg(a.open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6", 16)}</button>${a.open ? stepList(a, true) : ""}`;
}
// The clock changes only its own text, so nothing is announced and focus stays put.
function awTick(on) {
  clearInterval(AT);
  if (!on) return;
  AT = setInterval(() => {
    const a = S.aw;
    if (!a || a.end) return clearInterval(AT);
    const t = awSecs(a);
    if (t === 120) drawAw();
    else $("aw").querySelector(".awt")?.replaceChildren(clock(t));
  }, 1000);
}
/** Work asked for in the terminal (GET /api/live > work). The page's own asks have their own view in the box. */
let TW = null;
function drawWork() {
  const w = S.ai === "busy" || S.lost ? null : TW;
  const el = $("tw");
  if (!w) return el.hidden || ((el.hidden = true), (el.innerHTML = ""));
  const n = w.total ? `${fmt(Math.min(w.done ?? 0, w.total))} of ${fmt(w.total)}` : w.done ? fmt(w.done) : "";
  const pct = w.total ? Math.min(100, ((w.done ?? 0) / w.total) * 100) : 0;
  const at = clock(Math.max(0, Math.floor((Date.now() - w.start) / 1000)));
  const html = `<div class="twhead"><span class="awspin" aria-hidden="true"></span><strong>${esc(Agent())} is working</strong><span class="awt" role="timer" aria-label="Time"></span></div><span class="twdo muted">${esc(w.doing)}${n ? ` \u00b7 ${n}` : ""}</span>${w.total ? `<div class="track" role="progressbar" aria-label="${esc(w.doing)}" aria-valuemin="0" aria-valuemax="${w.total}" aria-valuenow="${Math.min(w.done ?? 0, w.total)}"><div class="fill" style="width:${pct}%"></div></div>` : ""}`;
  // Only a change redraws, so the ring keeps turning.
  if (drawWork.was !== html || el.hidden) el.innerHTML = drawWork.was = html;
  el.querySelector(".awt").textContent = at;
  if (el.hidden) say(`${Agent()} is working. ${w.doing}`);
  el.hidden = false;
}
setInterval(drawWork, 1000);

function awStart() {
  awClear();
  S.aw = { agent: Agent(), start: Date.now(), steps: [], end: "" };
  awTick(true);
}
function awEnd(end) {
  awTick(false);
  S.aw.end = end;
  S.aw.stop = Date.now();
  S.ai = "idle";
  S.askId = null;
}
function awClear() {
  clearTimeout(AX);
  awTick(false);
  S.aw = null;
  awFold.remove();
}
/** New searches from the live state: shown at once, each announced once. */
function awLive(state) {
  const a = S.aw;
  if (!a || a.end || !S.askId || state.steps?.ask !== S.askId) return;
  const fresh = state.steps.steps.slice(a.steps.length);
  if (!fresh.length) return;
  a.steps = state.steps.steps;
  drawAw();
  say(fresh.map((x) => `Searched “${x.query}”, ${plural(x.found, "post")}`).join(". "));
}

const TRY = [
  ["What should I remove?", "Your agent suggests posts"],
  ["Find my posts about crypto", "Ask about a topic"],
  ["Find my near-duplicate posts", "Ask about a kind of post"],
];
function drawRecent() {
  const any = searches.length > 0;
  $("rcT").textContent = any ? "Recent" : "Try asking";
  $("rcClear").hidden = !any;
  const who = ranked("all")[0]?.who;
  const tries = who ? [TRY[0], TRY[1], [`Find all my interactions with @${who}`, "Ask about a person"]] : TRY;
  $("rcList").innerHTML = any
    ? searches
        .map((h, i) => {
          const n = h.keys.filter((k) => byKey[k] && !isGone(k) && !inQ(k)).length;
          return `<div class="rec"><button class="recgo" type="button" data-go="${i}" title="${esc(asked(h))}">${face(whoOf(h))}<span class="rectext"><span class="rectitle">${esc(h.query)}</span><span class="muted small">${n} found</span></span></button><button class="recx" type="button" data-forget="${i}" aria-label="Remove ${esc(h.query)} from recent">${svg(ICO.x, 20)}</button></div>`;
        })
        .join("")
    : tries.map(([q, w]) => `<div class="rec"><button class="recgo" type="button" data-ask="${esc(q)}">${face(/@(\w+)/.exec(q)?.[1])}<span class="rectext"><span class="rectitle">${esc(q)}</span><span class="muted small">${w}</span></span></button></div>`).join("");
}
function openRecent() {
  if (S.ai === "busy" || $("q").value.trim() !== (S.mode === "hits" && S.hits ? asked(S.hits) : "")) return closeRecent();
  drawRecent();
  $("recent").hidden = false;
}
const closeRecent = () => ($("recent").hidden = true);

// ---- one post, laid out like a post on X ----
const BADGE = '<svg class="icon" width="17" height="17" viewBox="0 0 24 24" role="img" aria-label="Verified"><circle cx="12" cy="12" r="10" fill="#1d9bf0"></circle><path d="M7.500 12.500l3 3 6-6.500" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
const SHARE = "M12 15V3.500M7.500 8L12 3.500 16.500 8M4 14.500V20h16v-5.500";
const OUT = "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6";
const PAUSE = "M2 1h3v10H2zM7 1h3v10H7z";
const PLAY = "M2 1l9 5-9 5z";
const heart = (f) => `<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="${f ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="${ICON.likes}"></path></svg>`;
const mini = (p) => `<svg class="icon" width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="${p}"></path></svg>`;
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const dot = '<span aria-hidden="true">·</span>';
const me = () => {
  const p = D.profile ?? {};
  const initials = (p.name ?? "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return p.avatar ? `<img class="avatar" src="${mediaUrl(p.avatar)}" alt="" width="40" height="40">` : `<span class="avatar" aria-hidden="true">${esc(initials)}</span>`;
};
const myName = () => `<span class="name">${esc(D.profile.name ?? "")}</span>${D.profile.verified ? BADGE : ""}<span class="hand">@${esc(D.profile.handle ?? "")}</span>${DEMO ? '<span class="smp">Sample</span>' : ""}`;
// What the post says: reposts without "RT @name:".
const said = (d) => (d.section === "retweets" ? d.text.replace(/^RT @\w+: ?/, "") : d.text);
// Liked posts come with no link data in the archive. Like X, hide a t.co link at the very end: it usually stands for the post's photo or quote.
const likeCut = (d) => {
  const end = /\S\s+(https?:\/\/t\.co\/\w+)\s*$/.exec(d.text)?.[1]; // keep it when it is all the post says
  return end ? { ...d, cut: [...(d.cut ?? []), end] } : d;
};

// Full width, natural shape. GIFs loop muted with a pause button and no player controls; videos show their first frame.
function mediaOf(d) {
  const files = d.media;
  // The archive names media it did not save: show a placeholder.
  if (!files.length) return d.mtype ? `<span class="mbox">${svg(d.mtype === "photo" ? "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4" : "M7 5l12 7-12 7z", 34)}<span class="sr">${d.mtype === "photo" ? "Image" : d.mtype === "gif" ? "GIF" : "Video"} not in your archive</span></span>` : "";
  const vid = files.find((m) => m.endsWith(".mp4"));
  if (vid && d.mtype === "gif") {
    const still = calmMotion();
    return `<div class="mwrap"><video class="mpic" src="${mediaUrl(vid)}" muted loop playsinline preload="metadata"${still ? "" : " autoplay"} aria-label="GIF"></video><span class="mtags"><button class="mtag gifb" type="button" aria-label="${still ? "Play" : "Pause"} GIF"><span>${mini(still ? PLAY : PAUSE)}</span></button><span class="mtag">GIF</span></span></div>`;
  }
  if (vid) return `<video class="mpic" src="${mediaUrl(vid)}#t=0.1" controls preload="metadata" playsinline aria-label="Video"></video>`;
  const pics = files.slice(0, 4);
  if (pics.length === 1) return `<img class="mpic" src="${mediaUrl(pics[0])}" alt="Photo from this post" loading="lazy">`;
  return `<div class="mgrid n${pics.length}">${pics.map((m) => `<span class="mcell"><img src="${mediaUrl(m)}" alt="Photo from this post" loading="lazy"></span>`).join("")}</div>`;
}

// Your own quoted post shows inside the card; anyone else's is a small link card.
function quoteOf(d) {
  const q = d.quote;
  if (!q) return "";
  const own = byKey[`tweets:${q.id}`] ?? byKey[`replies:${q.id}`] ?? byKey[`community:${q.id}`];
  if (own)
    return `<a class="qcard own" href="${esc(q.url)}" target="_blank" rel="noopener"><span class="meta">${me()}${myName()}${dot}<span>${own.shown}</span></span><span class="text">${rich(own.text, own)}</span><span class="sr"> (opens on X)</span></a>`;
  return `<a class="qcard" href="${esc(q.url)}" target="_blank" rel="noopener">${face(q.handle)}<span class="stack qtext"><strong>@${esc(q.handle)}</strong><span class="muted small">Quoted post. Not in your archive</span></span>${svg(OUT, 17)}<span class="sr"> (opens on X)</span></a>`;
}

// X's four places: the AI's reason (X shows replies here, the archive has none), reposts, likes, then share.
const hint = (why) =>
  why
    ? `<span class="metric ai" title="${esc(why)}">${STAR.replace(/width="\d+" height="\d+"/, 'width="18" height="18"')}<span class="sr">Suggested: </span><span>${esc(why)}</span></span>`
    : `<span class="metric ai idle" aria-hidden="true">${STAR.replace(/width="\d+" height="\d+"/, 'width="18" height="18"')}</span>`;
const idle = (i) => `<span class="metric idle" aria-hidden="true">${i}</span>`;
const metric = (i, n, what) => `<span class="metric">${svg(i)}<span class="sr">${what} ${n || 0}</span>${n ? `<span aria-hidden="true">${fmt(n)}</span>` : ""}</span>`;

function body(d, kind, log) {
  const rt = d.section === "retweets";
  const liked = d.section === "likes";
  const author = rt && d.author && d.author.handle.toLowerCase() !== (D.profile.handle ?? "").toLowerCase() ? d.author : null;
  const av = author ? face(author.handle) : liked ? `<span class="avatar" aria-hidden="true">${svg("M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.600-6 8-6s8 2 8 6", 20)}</span>` : me();
  const name = liked ? '<span class="name">Someone else</span>' : author ? `<span class="name">${esc(author.name)}</span><span class="hand">@${esc(author.handle)}</span>` : myName();
  const open = `<a class="openx" aria-label="Open on X" title="Open on X" href="${esc(d.url)}" target="_blank" rel="noopener">${svg(SHARE, 19)}</a>`;
  const foot = log
    ? logFoot(d, log)
    : (isHere(d.key) ? `<span class="metric fins">${HOW[{ likes: "unliked", retweets: "undone" }[d.section] ?? "removed"][0]}</span>` : inQ(d.key) ? `<a class="metric inqs" href="#queue"><span>In the queue<span class="sr">, see queue</span></span>${svg("M9 6l6 6-6 6", 14)}</a>` : hint(S.mode === "clean" ? clean.why(d.key) : sugg.items[d.key])) +
    (liked
      ? idle(svg(ICO.rt)) + `<span class="metric"><button class="undo l" type="button" title="Unlike" aria-label="Unlike">${heart(true)}<span aria-hidden="true">1+</span></button></span>`
      : rt
        ? `<span class="metric"><button class="undo x" type="button" title="Undo repost" aria-label="Undo repost">${svg(ICO.rt)}<span aria-hidden="true">1+</span></button></span>` + idle(heart(false))
        : metric(ICO.rt, d.retweets, "Reposts") + metric(ICO.heart, d.likes, "Likes"));
  const above = rt ? `<span class="above">${svg(ICO.rt, 16)}<span>You reposted</span></span>` : d.section === "community" && (kind || log) ? `<span class="above">${svg(ICON.community, 16)}<span>In a Community</span></span>` : "";
  const keepIt = S.view === "list" && S.mode === "clean" && !log && canPick(d.key) ? `<div class="clacts"><span class="clwhym" aria-hidden="true">${STAR}<span>${esc(clean.why(d.key))}</span></span><button class="clkeep" type="button" data-act="clkeep" data-k="${d.key}">${svg(clean.keep, 16)}Keep this<span class="sr">: ${esc(d.text.slice(0, 50))}</span></button></div>` : "";
  return `<div class="pbox">${above}<div class="pcols">${av}<div class="body"><span class="meta">${name}${d.shown ? `${dot}<span>${d.shown}</span>` : ""}${kind ? `<span class="kind">${dot} ${ONE[d.section]}</span>` : ""}</span><span class="text">${rich(said(d), d.section === "likes" ? likeCut(d) : d)}</span>${mediaOf(d)}${quoteOf(d)}<span class="foot">${foot}${open}</span></div></div>${keepIt}</div>`;
}

// ---- Removed: what X confirmed as gone (GET /api/removed), newest first. A failed item never gets here. ----
const HOW = { removed: ["Removed", () => svg(ICO.bin)], unliked: ["Unliked", () => heart(false)], undone: ["Repost undone", () => svg(ICO.rt)], already_gone: ["Already gone on X \u00b7", () => svg(CHK)] };
// Likes and reposts can come back while the original post exists: the status icon is the button. Posts and replies can't.
const AGAIN = { unliked: ["Like again", "Liking again\u2026", "Liked again", "l", () => heart(true)], undone: ["Repost again", "Reposting again\u2026", "Reposted again", "x", () => svg(ICO.rt)] };
const RPAGE = 50;
let LOG = []; // the list as the server last sent it
let logSeen = -1; // removed.size when LOG was fetched: a change fetches again
let logErr = false; // the list could not be loaded (for example a server older than this page)
const AG = {}; // Like again / Repost again in progress, done or failed, per key
const rmTime = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const rmKey = (t) => new Date(t).toLocaleDateString("en-CA");
function rmDay(at) {
  if (!at) return "Earlier";
  const k = rmKey(at);
  const now = Date.now();
  if (k === rmKey(now)) return "Today";
  if (k === rmKey(now - 864e5)) return "Yesterday";
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(k.slice(0, 4) === rmKey(now).slice(0, 4) ? {} : { year: "numeric" }) });
}
/** The archive's copy of the item when it has one; otherwise what the log saved. */
function logItem(e) {
  if (byKey[e.key]) return byKey[e.key];
  const shown = e.date ? new Date(e.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(+e.date.slice(0, 4) !== THIS_YEAR && { year: "numeric" }) }) : "";
  return { key: e.key, id: e.key.split(":")[1], section: e.kind, text: e.text || "Text not in your archive", shown, url: e.url, likes: e.likes, author: e.author, media: [], kind: "" };
}
const canAgain = (e) => e.how === "unliked" || (e.how === "undone" && !!e.source);
function logFoot(d, e) {
  const g = AGAIN[e.how];
  const s = AG[e.key];
  const at = (t) => `<time datetime="${esc(t)}">${rmTime(t)}</time>`;
  const was = `${HOW[e.how][0]}${e.at ? " " + at(e.at) : ""}`.replace(/ \u00b7$/, "");
  const two = (a, b) => `<span class="stack"><span>${a}</span><span class="gone">${b}</span></span>`;
  const btn = (inner, busy) => `<button class="againb" type="button" data-again="${esc(e.key)}"${busy ? ' aria-disabled="true"' : ""} aria-label="${g[0]}" title="${g[0]}">${inner}</button>`;
  const how =
    s?.s === "work"
      ? `<span class="rmhow">${btn('<span class="awspin"></span>', true)}<span>${g[1]}</span></span>`
      : s?.s === "ok"
        ? `<span class="rmhow ${g[3]}"><span class="againi">${g[4]()}</span><span>${g[2]} ${at(s.at)}</span></span>`
        : s?.s === "fail"
          ? `<span class="rmhow"><span class="againi">${HOW[e.how][1]()}</span>${two(was, "This post no longer exists on X")}</span>`
          : g && canAgain(e)
            ? `<span class="rmhow">${btn(HOW[e.how][1]())}${s?.s === "retry" ? two(was, esc(s.msg)) : `<span>${was}</span>`}</span>`
            : `<span class="rmhow"><span class="againi">${HOW[e.how][1]()}</span><span>${was}</span></span>`;
  return how + (d.likes ? metric(ICO.heart, d.likes, "Likes") : "");
}
// Community posts are posts: they sit under Posts here.
const RKIND = () => ({ all: "All", tweets: KIND.tweets, replies: KIND.replies, retweets: KIND.retweets, likes: KIND.likes });
const rmOf = (k) => (k === "all" ? LOG : LOG.filter((e) => (e.kind === "community" ? "tweets" : e.kind) === k));
const rmWords = (n, k) =>
  `${fmt(n)} ${k === "all" ? "removed" : k === "likes" ? (n === 1 ? "like" : "likes") + " removed" : k === "retweets" ? (n === 1 ? "repost" : "reposts") + " undone" : k === "replies" ? (n === 1 ? "reply" : "replies") + " removed" : (n === 1 ? "post" : "posts") + " removed"}`;
async function loadRemoved() {
  const res = await send("/api/removed").catch(() => null);
  logErr = !res?.ok;
  if (!logErr) {
    LOG = (await res.json()).items;
    logSeen = removed.size;
  }
  if (S.view === "removed") drawRemoved();
}
function drawRemoved() {
  const k = S.rtab ?? "all";
  const v = rmOf(k);
  const n = v.length;
  const total = LOG.length;
  const waiting = logSeen < 0 && removed.size > 0; // not loaded yet: never say "Nothing removed yet"
  const ico = (i, w) => `${i}<span class="sr">${w}</span>`;
  const out = ico(svg(SHARE, 18), "Open on X");
  const lk = ico(heart(false), "Like again");
  const rp = ico(svg(ICO.rt), "Repost again");
  const tabs = Object.entries(RKIND());
  $("rmTabs").innerHTML = tabs.map(([t, label]) => `<button class="seg${t === k ? " on" : ""}" type="button" data-rtab="${t}" aria-pressed="${t === k}"><span>${label}</span><span class="num">${fmt(rmOf(t).length)}</span></button>`).join("");
  $("rmTabs").hidden = $("rmTop").hidden = !total;
  $("rmNone").hidden = n > 0;
  $("rmList").hidden = !n;
  $("rmNoneT").textContent = total ? `No ${RKIND()[k].toLowerCase()} here` : logErr ? "Couldn\u2019t load the list" : waiting ? "Loading\u2026" : "Nothing removed yet";
  $("rmNoneS").textContent = total ? "" : logErr ? `Quit ${Agent()} and start it again, then run /osoji. Nothing was lost.` : waiting ? "" : "What you remove will be listed here.";
  const today = v.filter((e) => rmDay(e.at) === "Today").length;
  const cost1 = "About $0.01 each, and it counts toward X\u2019s limits.";
  const p = (t) => `<p class="muted rmnote">${t}</p>`;
  const gone = `${out} shows \u201cThis post doesn\u2019t exist\u201d on X.`;
  $("rmN").textContent = rmWords(n, k);
  $("rmSub").textContent = [today && `${fmt(today)} today`, n - today && `${fmt(n - today)} earlier`].filter(Boolean).join(", ");
  $("rmSub").hidden = !n;
  $("rmNote").innerHTML =
    k === "likes"
      ? p(`Only your like is gone. ${out} opens the original post.`) + p(`${lk} likes it again. ${cost1}`)
      : k === "retweets"
        ? p(`Only your repost is gone. ${out} opens the original post.`) + p(`${rp} reposts it again, as a new repost. ${cost1}`)
        : k === "all"
          ? p(`Posts and replies: no undo. ${gone}`) + p(`Likes and reposts: ${lk} or ${rp} brings yours back. ${cost1}`)
          : p(`No undo. ${gone}`);
  const shown = Math.min(n, S.logN ?? RPAGE);
  const days = [];
  v.slice(0, shown).forEach((e) => {
    const t = rmDay(e.at);
    const g = days[days.length - 1];
    g && g[0] === t ? g[1].push(e) : days.push([t, [e]]);
  });
  $("rmList").innerHTML =
    days.map(([t, es]) => `<section aria-label="${t}"><h2 class="rmday"><span>${t}</span><span class="num muted">${fmt(v.filter((e) => rmDay(e.at) === t).length)}</span></h2><ul class="list">${es.map((e) => `<li class="tw still" data-log="${esc(e.key)}">${body(logItem(e), false, e)}</li>`).join("")}</ul></section>`).join("") +
    (shown < n ? `<div class="rmmore"><span class="muted">${fmt(shown)} of ${fmt(n)} shown</span><button class="btn outline" type="button" data-act="rmmore" id="rmMore">Show ${Math.min(RPAGE, n - shown)} more</button></div>` : "");
}
function rmRow(key) {
  const li = $("rmList").querySelector(`[data-log="${CSS.escape(key)}"]`);
  const e = LOG.find((x) => x.key === key);
  if (!li || !e) return;
  const had = li.contains(document.activeElement);
  li.innerHTML = body(logItem(e), false, e);
  if (had) (li.querySelector(".againb") || li.querySelector(".openx")).focus({ preventScroll: true });
}
// The answer comes from X. The row says so for 4 seconds, then leaves; the item is back under Likes or Reposts.
async function againDo(key) {
  const e = LOG.find((x) => x.key === key);
  const g = e && AGAIN[e.how];
  if (!g || AG[key]?.s === "work" || AG[key]?.s === "ok") return;
  if (!D.x.connected && !D.dryRun) return D.x.lost ? xAsk() : acts.connect();
  AG[key] = { s: "work" };
  rmRow(key);
  const res = await post("/api/again", { key }).catch(() => null);
  const b = await res?.json().catch(() => ({}));
  if (res?.status === 401) {
    delete AG[key];
    rmRow(key);
    if (b?.code === "x_refused") {
      D.x = { ...D.x, connected: false, checking: false, lost: b.why === "gone" ? "gone" : "ended" };
      xTold = true;
      sync();
      return xAsk();
    }
    return acts.connect();
  }
  if (res?.ok && b.dryRun) {
    delete AG[key];
    rmRow(key);
    return toast(DEMO ? "Demo: nothing changed on X." : "Dry run: nothing changed on X.");
  }
  if (res?.ok) {
    AG[key] = { s: "ok", at: b.at ?? new Date().toISOString() };
    rmRow(key);
    removed.delete(key);
    drawNav();
    say(`${g[2]}. It is back under ${KIND[e.kind]}.`);
    setTimeout(() => {
      const rows = [...$("rmList").querySelectorAll("[data-log]")];
      const li = rows.find((r) => r.dataset.log === key);
      const i = rows.indexOf(li);
      const had = li?.contains(document.activeElement);
      LOG = LOG.filter((x) => x !== e);
      logSeen = removed.size;
      delete AG[key];
      if (S.view !== "removed") return;
      drawRemoved();
      if (had) {
        const left = $("rmList").querySelectorAll("[data-log]");
        const r = left[Math.min(i, left.length - 1)];
        (r ? r.querySelector(".againb,.openx") : $("hRemoved")).focus({ preventScroll: true });
      }
    }, 4000);
    return;
  }
  if (b?.code === "gone") {
    AG[key] = { s: "fail" };
    rmRow(key);
    return say("This post no longer exists on X");
  }
  AG[key] = { s: "retry", msg: b?.code === "no_credits" ? "No X credits. Add some in the X console." : res?.status === 429 && b.retryAt ? `Waits until ${hhmm(b.retryAt)}` : "X didn\u2019t respond. Try again." };
  rmRow(key);
  say(AG[key].msg);
}

// ---- the removal queue: osoji's server works through it, also with this tab closed (GET /api/live > queue) ----
const CLOCKP = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2";
const PAUSEP = "M9 5v14M15 5v14";
const QWIN = 50; // X: about 50 per 15 minutes for each kind
const QK = { posts: ["Posts and replies", "Removing now", "tweets"], likes: ["Likes", "Unliking now", "likes"], reposts: ["Reposts", "Undoing now", "retweets"] };
let Q = null; // the server's queue, or null
let qKeys = new Set();
let qAway = null; // { n, ms }: removed while the page was closed, shown once
let qSeen = false; // the result was shown: leaving the queue clears it
const qOn = () => !!Q && !Q.end;
const inQ = (k) => qKeys.has(k);
const span = (ms) => {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
};
const resumes = (t) => (rmKey(t) !== rmKey(Date.now()) ? `tomorrow ${hhmm(t)}` : hhmm(t));
function setQueue(q) {
  Q = q;
  qKeys = new Set(q?.keys ?? []);
}
/** run, wait (every kind waits for X), paused, login (X refused the login), credits (X has none left), down (osoji not running), done. */
function qMode() {
  if (!Q) return null;
  if (Q.end) return "done";
  if (S.down) return "down";
  if (!D.dryRun && !D.x.connected) return "login";
  if (Q.credits) return "credits";
  if (Q.paused) return "paused";
  return Q.kinds.length && Q.kinds.every((k) => k.until) ? "wait" : "run";
}
/** About how long the rest takes: each kind does 50, then waits for X's next window. */
function qEta() {
  const now = Date.now();
  const ms = Math.max(0, ...Q.kinds.map((k) => (k.until ? k.until - now : 0) + Math.max(0, Math.ceil(k.left / QWIN) - 1) * 15 * 60000 + Math.min(k.left, QWIN) * 2000));
  return ms < 2 * 60000 ? "a few minutes" : `about ${span(ms)}`;
}
const qText = (k) => byKey[k]?.text ?? "Text not in your archive";
function qLine(m) {
  const w = Q.kinds.find((k) => k.until);
  const short = (k) => QK[k.kind][0].replace("Posts and replies", "Posts");
  return {
    done: [Q.failed.length ? `${Q.failed.length} not removed` : "See the result", "Done"],
    down: ["osoji isn\u2019t running", "Stopped"],
    login: ["X login ended", "Stopped"],
    credits: Q.credits?.cap
      ? [`${BAL?.total ? `Balance ${usd(BAL.total)}. ` : ""}Check the spending cap.`, "X refuses removals"]
      : [Q.credits?.still ? `Still no credits at ${hhmm(Q.credits.still)}` : `Stopped at ${hhmm(Q.credits?.at)}. Nothing is lost.`, "No X credits"],
    paused: ["Nothing runs now", "Paused"],
    wait: [balShort() ? `Credits cover about ${fmt(balCovers())}` : `Starts at ${w ? resumes(w.until) : ""}`, "Waiting"],
    run: [balShort() ? `Credits cover about ${fmt(balCovers())}` : w ? `${short(w)} wait until ${resumes(w.until)}` : qEta().replace(/^./, (c) => c.toUpperCase()), "Removing"],
  }[m];
}
const qIcon = (m) => ({ run: '<span class="qring"></span>', wait: svg(CLOCKP, 24), paused: svg(PAUSEP, 24), done: `<span class="good">${svg(CHK, 24)}</span>` })[m] || `<span class="amb">${svg(WARNP, 24)}</span>`;
const qSee = (m) => `<span class="qsee"><span>${m === "done" ? "See result" : "See queue"}</span>${svg("M9 6l6 6-6 6", 16)}</span>`;
function qNav() {
  if (!Q) return "";
  const m = qMode();
  const [line, word] = qLine(m);
  const on = S.view === "queue";
  if (m === "credits")
    return `<div class="qcred"><a class="qcl" href="#queue"${on ? ' aria-current="page"' : ""}><span class="qico" aria-hidden="true">${svg(CARD, 24)}</span><span class="qt"><span class="q1"><span>${word}</span><span class="ncount rmn">${fmt(Q.left)}<span class="sr"> left</span></span></span><span class="qsub">${line}</span>${on ? "" : qSee(m)}</span></a>${on ? "" : `<div class="qcbtns">${crBtn("crRn", "primary")}</div>`}</div>`;
  return `<a class="navlink qnav${on ? " on" : ""}" href="#queue"${on ? ' aria-current="page"' : ""}><span class="qico" aria-hidden="true">${qIcon(m)}</span><span class="qt"><span class="q1"><span>${word}</span>${m === "done" ? "" : `<span class="ncount rmn">${fmt(Q.left)}<span class="sr"> left</span></span>`}</span><span class="qsub">${line}</span>${on ? "" : qSee(m)}</span></a>`;
}
function qStrip() {
  const b = $("qStrip");
  const c = $("crStrip");
  const m = qMode();
  c.hidden = m !== "credits";
  b.hidden = !m || !c.hidden;
  if (!c.hidden) {
    const word = qLine(m)[1];
    const had = c.contains(document.activeElement) && document.activeElement.dataset.act;
    c.innerHTML = `<span class="qico" aria-hidden="true">${svg(CARD, 24)}</span><button class="crwhy" type="button" data-act="queue"><strong>${word} \u00b7 ${fmt(Q.left)} left</strong><span class="qsub">${qLine(m)[0]}</span>${qSee(m)}</button>${crBtn("crRs", "primary")}`;
    if (had) c.querySelector(`[data-act=${had}]`).focus({ preventScroll: true });
  }
  if (b.hidden) return;
  const [line, word] = qLine(m);
  b.innerHTML = `<span class="qico" aria-hidden="true">${qIcon(m)}</span><span class="qt"><strong>${word}${m === "done" ? "" : ` \u00b7 ${fmt(Q.left)} left`}</strong><span class="qsub">${line}</span></span>${qSee(m)}`;
}
function drawQueue() {
  const box = $("qV");
  const had = box.contains(document.activeElement) && document.activeElement.dataset.act;
  if (!Q) {
    box.innerHTML = '<div class="qtop"><div class="stack"><p class="title">Nothing in the queue</p><p class="muted">Tick posts and remove them to start.</p></div></div>';
    return;
  }
  const m = qMode();
  const btn = (a, t, c = "outline") => `<button class="btn ${c}" type="button" data-act="${a}">${t}</button>`;
  const see = btn("seeremoved", "See what was removed");
  const more = btn("home", "Pick more posts", "primary");
  const dn = `${fmt(Q.done)} done`;
  const t = (title, ...sub) => `<div class="stack"><p class="title">${title}</p>${sub.filter(Boolean).map((x) => `<p>${x}</p>`).join("")}</div>`;
  const badge = (p) => `<span class="badge warnb">${svg(p, 28)}</span>`;
  const btns = (...b) => `<div class="btns">${b.join("")}</div>`;
  const total = Q.left + Q.done;
  const bar = `<div class="progress"><div class="track" role="progressbar" aria-label="Removed" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${Q.done}" aria-valuetext="${Q.done} of ${total}"><div class="fill" style="width:${(Q.done / (total || 1)) * 100}%"></div></div></div>`;
  const nowKey = Q.now ?? Q.keys.find((k) => !Q.kinds.find((x) => x.kind === kindOf(k))?.until);
  const now = nowKey ? `<div class="now"><span class="muted small">Now</span><span class="text">${esc(qText(nowKey))}</span></div>` : "";
  const price = cost(Q.left, qReposts());
  const eta = qEta();
  const toGo = balOn() ? `${eta} to go` : `${eta} and ${eta.startsWith("about") ? "" : "about "}${price} to go`;
  const bal = balLine(m);
  const close = '<p class="muted">You can close this tab. osoji keeps going while this computer is awake.</p>';
  const left = `${fmt(Q.left)} left`;
  const row = (k) => {
    const [label, ing, sec] = QK[k.kind];
    const run = !k.until && m === "run";
    const st = m === "credits" ? [svg(PAUSEP, 16), "Waits for credits"] : m === "login" ? [svg(PAUSEP, 16), "Waits for X"] : m === "paused" ? [svg(PAUSEP, 16), "Paused"] : m === "down" ? [svg(PAUSEP, 16), "Stopped"] : run ? ['<span class="awspin"></span>', ing] : [svg(CLOCKP, 16), k.cap ? `X\u2019s daily limit. Continues ${resumes(k.until).replace(" ", " at ")}` : `Waits until ${resumes(k.until)}`];
    return `<li class="qrow">${svg(ICON[sec], 24)}<span class="stack"><strong>${label}</strong><span class="qst${run ? " go" : ""}"><span aria-hidden="true">${st[0]}</span><span>${st[1]}</span></span></span><span class="qleft">${fmt(k.left)}<span class="sr"> left</span></span></li>`;
  };
  const rows = `<ul class="qrows" aria-label="By kind">${Q.kinds.map(row).join("")}</ul>${m === "run" || m === "wait" ? `<p class="muted small qnote">X allows about ${QWIN} per 15 minutes for each kind. osoji waits by itself.</p>` : ""}`;
  const away = qAway && m !== "done" && m !== "credits" ? `<div class="qaway"><span>${fmt(qAway.n)} removed while you were away (${span(qAway.ms)})</span><button class="link" type="button" data-act="seeremoved">See them</button></div>` : "";
  const failed = Q.failed.length;
  const old = Q.unexplained > 3; // failed before osoji knew "no credits": that may be why
  const at = box.contains(document.activeElement) && document.activeElement.id;
  const onLink = box.contains(document.activeElement) && document.activeElement.tagName === "A";
  box.innerHTML =
    away +
    {
      run: () => `<div class="qtop">${t(left, `${dn}, ${toGo}`)}${bar}${bal}${now}${btns(more, btn("qpause", "Pause"), btn("qstop", "Stop"), away ? "" : see)}${close}</div>${rows}`,
      wait: () => `<div class="qtop">${t(`Starts again at ${resumes(Math.min(...Q.kinds.map((k) => k.until)))}`, `${left}, ${dn}, ${toGo}`)}${bar}${bal}${btns(more, btn("qpause", "Pause"), btn("qstop", "Stop"), see)}${close}</div>${rows}`,
      paused: () => `<div class="qtop">${t("Paused", `${left}, ${dn}, about ${price} to go`)}${bar}${btns(btn("qresume", "Resume", "primary"), btn("home", "Pick more posts"), btn("qstop", "Stop"), see)}<p class="muted">Everything stays in the queue until you resume.</p></div>${rows}`,
      login: () => `<div class="qtop">${badge(WARNP)}${t(D.x.lost === "gone" ? "X app not found" : "X login ended", xWhy())}${bar}<p><strong>${left}, ${dn}, about ${price} to go.</strong> Nothing is lost. The queue goes on by itself once you reconnect.</p>${btns(S.xw === "x" ? '<button class="btn off" type="button" disabled>Waiting for X\u2026</button>' : `<button class="btn primary" type="button" data-act="connect" id="qX">${xFix()}</button>`, btn("qstop", "Stop"), see)}</div>${rows}`,
      credits: () => `<div class="qtop">${badge(CARD)}${Q.credits.cap ? t("X refuses removals", crCap("A spending cap in the X console may be stopping it, or a top-up is still on its way.")) : t("Out of X credits", `X stopped removing at ${hhmm(Q.credits.at)}. Your X developer account has no credits left.`)}${bar}<p><strong>${left}, ${dn}, about ${price} to go.</strong> ${crSafe()}</p>${bal}${crStill()}${crSteps("crRq")}${btns(btn("qstop", "Stop"), see)}<p class="muted">osoji can\u2019t add credits for you. X charges about $0.01 per removal and $0.015 per undone repost.</p></div>${rows}`,
      down: () => `<div class="qtop">${badge(PLUGX)}${t("osoji isn\u2019t running", "The computer slept or osoji was closed.")}<p><strong>${left}, about ${price} to go.</strong> The queue is saved. It goes on after you run:</p><div class="cmd"><code class="code">/osoji</code><button class="btn outline" type="button" data-act="copy">Copy</button></div></div>`,
      done: () =>
        `<div class="qtop"><span class="big">${svg(CHK, 28)}</span>${t(`${fmt(Q.done)} removed`, `It took ${span(Q.end - Q.at)} and cost about ${cost(Q.done)}.`, Q.gone ? `<span class="muted">${Q.gone} ${Q.gone === 1 ? "was" : "were"} already gone on X.</span>` : "", D.dryRun ? `<span class="muted">This was a ${DEMO ? "demo" : "dry run"}, so nothing was deleted on X.</span>` : "")}${failed ? `<div class="failed"><span class="bad">${failed} ${failed === 1 ? "was" : "were"} not removed. ${failed === 1 ? "It is" : "They are"} still on X.</span>${Q.failed.slice(0, 3).map((k) => `<span class="text">${esc(qText(k))}</span>`).join("")}${failed > 3 ? `<span class="muted">and ${fmt(failed - 3)} more</span>` : ""}${old ? `<div class="crold">${svg(CARD, 20)}<span>Many may have failed because your X account was out of credits. Add credits in the X console first, then try them again.</span></div>` : ""}</div>` : ""}${btns(failed ? btn("qretry", `Try ${fmt(failed)} again`, "primary") : btn("qmore", "Pick more posts", "primary"), old ? crGo("outline") : "", see, failed && !old ? btn("qmore", "Pick more posts") : "")}</div>`,
    }[m]();
  if (m === "done") qSeen = true;
  if (at && $(at)) $(at).focus({ preventScroll: true });
  else if (onLink) (box.querySelector("a.btn") || $("hQueue")).focus({ preventScroll: true });
  else if (had) (box.querySelector(`[data-act=${{ qpause: "qresume", qresume: "qpause" }[had] || had}]`) || box.querySelector(`[data-act=${had}]`) || $("hQueue")).focus({ preventScroll: true });
}
const kindOf = (k) => (k.startsWith("likes:") ? "likes" : k.startsWith("retweets:") ? "reposts" : "posts");
function qDraw() {
  if (S.view === "queue") drawQueue();
  drawNav();
  qStrip();
  if (!$("cr").hidden) qMode() === "credits" ? crFill() : crShut();
}

// ---- X credit balance: X's last reading with its time. osoji does not guess in between, and X never tells the spending cap ----
let BAL = null; // { at, total, prepaid, free, expires }; total null: X didn't share it
let balTold = false; // "not enough" is announced once
const OKP = "M5 12.500l4.500 4.500L19 7.500";
const usd = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const balOn = () => !!BAL && !D.dryRun && D.x.connected;
const price1 = (k) => PRICE + (k.startsWith("retweets:") ? READ : 0);
const priceOf = (keys) => keys.reduce((a, k) => a + price1(k), 0);
const lacks = (total) => balOn() && BAL.total != null && BAL.total + 1e-9 < total;
const balShort = () => qOn() && lacks(priceOf(Q.keys));
/** How many of the next items the balance pays for. */
function balCovers() {
  let left = BAL.total + 1e-9;
  let n = 0;
  for (const k of Q.keys) {
    left -= price1(k);
    if (left < 0) break;
    n++;
  }
  return n;
}
function setBal(b) {
  BAL = b;
  if (!$("acmenu").hidden) balMenu();
}
const balBtn = () => `<button class="link" type="button" data-act="bcheck" id="balC"${S.balBusy ? ' aria-disabled="true"' : ""}>${S.balBusy ? "Checking\u2026" : "Check again"}</button>`;
function balLine(m) {
  if (!balOn() || !Q || Q.end) return "";
  const at = `Checked ${hhmm(BAL.at)}`;
  const price = priceOf(Q.keys);
  if (m === "credits")
    return `<p class="muted small balc">${BAL.total == null || Q.credits.cap ? at : `Balance ${usd(BAL.total)}, checked ${hhmm(BAL.at)}${BAL.total > 0 ? (balShort() ? `. It covers about ${fmt(balCovers())}: press Resume.` : ". That\u2019s enough: press Resume.") : ""}`} \u00b7 ${balBtn()}</p>`;
  if (BAL.total == null) return `<div class="qbal none"><p class="b1"><span>About ${usd(price)} to go \u00b7 Balance not available</span></p><p class="b2">X didn\u2019t share the balance. Removing still works. ${balBtn()}</p></div>`;
  if (balShort())
    return `<div class="qbal short"><p class="b1">${svg(WARNP, 20)}<span>About ${usd(price)} to go \u00b7 Balance ${usd(BAL.total)}, not enough</span></p><p class="b2">It covers about ${fmt(balCovers())} more posts. About ${usd(price - BAL.total)} is missing. osoji keeps removing until the credits run out, and nothing is lost.</p><div class="btns">${crGo()}</div><p class="b2">${at} \u00b7 ${balBtn()}</p></div>`;
  return `<div class="qbal"><p class="b1">${svg(OKP, 20)}<span>About ${usd(price)} to go \u00b7 Balance ${usd(BAL.total)}, enough</span></p><p class="b2">About ${usd(BAL.total - price)} left after \u00b7 ${at} \u00b7 ${balBtn()}</p></div>`;
}
/** The confirm popup: can the balance pay for these, and for what is already queued? */
function balPop(keys) {
  const el = $("bal2");
  el.innerHTML = "";
  if (!balOn() || BAL.total == null) return;
  const q = qOn() ? Q.left : 0;
  const total = priceOf([...(q ? Q.keys : []), ...keys]);
  if (!lacks(total)) return void (el.innerHTML = `<p class="muted">Balance ${usd(BAL.total)}, checked ${hhmm(BAL.at)}. Enough for ${q ? "these and the queue" : keys.length === 1 ? "this" : "these"}.</p>`);
  $("join").hidden = true;
  const then = Q?.credits && q ? "they wait in the queue until X has credits" : "osoji removes until the credits run out";
  el.innerHTML = `<div class="note amber">${svg(WARNP, 20)}<span><strong>Balance ${usd(BAL.total)}, not enough.</strong> ${q ? `With the ${fmt(q)} already in the queue this is about ${usd(total)}, about` : "This costs about"} ${usd(total - BAL.total)} more than your balance. You can still add them: ${then}, and nothing is lost.</span></div>`;
}
function balMenu() {
  const e = $("acBal");
  e.hidden = !balOn();
  if (e.hidden) return;
  const until = BAL.expires && new Date(BAL.expires).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  e.innerHTML = `<span class="muted small">X credits \u00b7 checked ${hhmm(BAL.at)}</span>${BAL.total == null ? '<span class="strong">X didn\u2019t share the balance</span>' : `<span class="amt">${usd(BAL.total)}</span>`}${BAL.free > 0 ? `<dl><dt>Paid</dt><dd>${usd(BAL.prepaid ?? 0)}</dd><dt>Free</dt><dd>${usd(BAL.free)}${until ? `, expires ${until}` : ""}</dd></dl>` : ""}`;
}
/** Asks X again: by hand, or when the Queue page opens and the last reading is over a minute old. */
async function balCheck(hand) {
  if (S.balBusy || D.dryRun || !D.x.connected) return;
  if (!hand && BAL && Date.now() - BAL.at < 60_000) return;
  const was = BAL?.at;
  if (hand) (S.balBusy = true), qDraw();
  const res = await post("/api/balance", {}).catch(() => null);
  const b = res?.ok ? await res.json().catch(() => null) : null;
  S.balBusy = false;
  if (b) {
    setBal(b.balance);
    qNews(Q, b.queue);
    setQueue(b.queue);
  }
  qDraw();
  if (hand) say(!b || !BAL || BAL.at === was ? "X didn\u2019t answer. Try again." : BAL.total == null ? "X didn\u2019t share the balance." : `Balance ${usd(BAL.total)}, ${balShort() ? "not enough for the rest of the queue" : "checked again"}.`);
  balNews(hand);
}
/** Said once, when the balance stops being enough. */
function balNews(quiet) {
  const m = qMode();
  const short = balShort() && (m === "run" || m === "wait");
  if (short && !balTold && !quiet) say(`The balance, ${usd(BAL.total)}, covers about ${fmt(balCovers())} of ${fmt(Q.left)}. About ${usd(priceOf(Q.keys) - BAL.total)} is missing. Removing goes on until the credits run out.`);
  balTold = short;
}

// ---- no X credits: X bills removals to the user's own developer account. The server stopped the whole queue; Resume asks X once ----
const CARD = "M3 6.500h18v11H3zM3 10.500h18M7 14.500h4";
const EXTP = "M14 4h6v6M20 4l-9 9M18 14v5H5V6h5";
const CRSTILL = "A top-up can take a few minutes to arrive. If it has been longer, check whether a spending cap is set in the X console.";
let crTold = 0; // the stop the popup was shown for: once per stop and per page open
let crBack = null;
const crSafe = () => (Q.failed.length ? "Nothing is lost." : "Nothing failed and nothing is lost.");
const crGo = (c = "primary") => `<a class="btn ${c}" href="https://console.x.com" target="_blank" rel="noopener">Open X console ${svg(EXTP, 18)}<span class="sr"> (opens in a new tab)</span></a>`;
const crBtn = (id, c = "outline") => `<button class="btn ${S.crBusy ? "off" : c}" type="button"${S.crBusy ? ' aria-disabled="true"' : ""} data-act="cresume" id="${id}">${S.crBusy ? "Asking X\u2026" : "Resume"}</button>`;
const crSteps = (id) => `<ol class="crsteps"><li><span class="obn" aria-hidden="true">1</span><span class="stack"><span>${Q.credits?.cap ? "Check the spending cap" : "Add credits"} in the X developer console.</span>${crGo()}</span></li><li><span class="obn" aria-hidden="true">2</span><span class="stack"><span>Come back and press Resume.</span>${crBtn(id)}</span></li></ol>`;
const crStill = () => (Q.credits?.still ? `<div class="note amber"><span>${svg(WARNP, 20)}</span><span><strong>X still ${Q.credits.cap ? "refuses" : "says no credits"} (${hhmm(Q.credits.still)}).</strong> ${CRSTILL}</span></div>` : "");
const crCap = (why) => `X stopped removing at ${hhmm(Q.credits.at)}${BAL?.total ? `, although your balance is ${usd(BAL.total)}` : ""}. ${why}`;
function crFill() {
  const a = document.activeElement;
  const had = $("cr").contains(a) && (a.id || (a.tagName === "A" && "a"));
  $("crI").innerHTML = svg(CARD, 28);
  $("crA").hidden = !qAway;
  $("crA").textContent = qAway ? `While the page was closed, osoji removed ${fmt(qAway.n)}.` : "";
  $("crT").textContent = Q.credits.cap ? "X refuses removals" : "Your X account is out of credits";
  $("crS").textContent = Q.credits.cap ? crCap("A spending cap may be set, or a top-up is still on its way. Nothing is lost.") : `X stopped removing at ${hhmm(Q.credits.at)}. ${crSafe()}`;
  $("crN").textContent = `${fmt(Q.left)} ${Q.left === 1 ? "waits" : "wait"} in the queue, about ${cost(Q.left, qReposts())}.${balOn() && BAL.total != null && !Q.credits.cap ? ` Balance ${usd(BAL.total)}, checked ${hhmm(BAL.at)}.` : ""}`;
  $("crB").innerHTML = crStill() + crSteps("crRp");
  if (had) (had === "a" ? $("crB").querySelector("a") : $(had))?.focus({ preventScroll: true });
}
/** Another popup is open: that one first. */
const crBlocked = () => S.closed || ["lost", "veil", "bye", "xl", "qs", "vid", "try"].some((id) => !$(id).hidden) || S.view === "empty" || setupUI.active();
function crOpen() {
  if (qMode() !== "credits" || crBlocked() || !$("cr").hidden) return;
  crTold = Q.credits.at;
  crBack = document.activeElement;
  menu(false);
  closeRecent();
  crFill();
  $("cr").hidden = false;
  shut(true);
  $("crT").focus({ preventScroll: true });
}
function crShut() {
  if ($("cr").hidden) return;
  $("cr").hidden = true;
  shut(false);
  const b = crBack?.isConnected ? crBack : crBack?.id && $(crBack.id); // a redraw may have replaced it
  (b && b !== document.body && b.getClientRects().length ? b : $(H[S.view])).focus({ preventScroll: true });
}
/** Opens the popup once for each time X ran out of credits. */
const crCheck = () => qMode() === "credits" && crTold !== Q.credits.at && crOpen();
async function crTry() {
  if (S.crBusy) return;
  S.crBusy = true;
  qDraw();
  const b = await qPost("/api/queue/resume");
  S.crBusy = false;
  qDraw();
  if (!b || !Q) return;
  const m = qMode();
  if (m === "credits") {
    if (S.view !== "queue" && $("cr").hidden) (crTold = 0), crOpen(); // behind another popup: crCheck opens it later
    return say(`X still ${Q.credits.cap ? "refuses removals" : "says no credits"}. ${CRSTILL}`);
  }
  if (m !== "login") say(Q.left ? `Removing again. ${fmt(Q.left)} left.` : "Queue finished.");
}
/** Announces only what matters: a kind starts or stops waiting, the queue finishes. Never single removals. */
function qNews(was, q) {
  if (!was || !q) return;
  // X refused the login: amber, until closed or until X is connected again.
  const lost = !D.dryRun && D.x && !D.x.connected && D.x.lost;
  if (lost && !q.end && !qNews.lost) {
    qNews.lost = true;
    if (S.view === "list") notify({ t: `Removing stopped, ${fmt(q.left)} left. ${D.x.lost === "gone" ? "X app not found." : "X login ended."}`, see: "See queue", warn: true, stay: true });
  }
  if (!lost && qNews.lost) {
    qNews.lost = false;
    if ($("toast").classList.contains("limit") && $("toast").textContent.startsWith("Removing stopped")) $("toast").hidden = true;
  }
  for (const k of q.kinds) {
    const before = was.kinds.find((x) => x.kind === k.kind);
    if (k.until && !before?.until) say(`${QK[k.kind][0]} wait until ${resumes(k.until)}`);
    if (!k.until && before?.until) say(`${QK[k.kind][0]} go on`);
  }
  // The popup reads the stop out. On other tabs' Resume, or when it can't open yet, nothing is said twice.
  if (!q.credits && was.credits && !S.crBusy && q.left) say(`Removing again. ${fmt(q.left)} left.`);
  if (q.end && !was.end) {
    const f = q.failed.length;
    const t = `Removed ${many(q.done)}.${f ? ` ${f} ${f === 1 ? "was" : "were"} not removed.` : ""}`;
    if (S.view !== "list") return say(`Queue finished. ${t}`);
    const m = { t, see: "See result", warn: !!f, stay: !!f };
    // The first-time note stays until read: it takes the result in place. A message that just appeared gets 2 seconds.
    const b = $("toast");
    if (!b.hidden && b.querySelector(".msub")) {
      b.querySelector(".mtext").firstElementChild.textContent = t;
      const s = b.querySelector(".msee");
      if (s) s.textContent = "See result";
      return say(t);
    }
    clearTimeout(toast.w);
    toast.w = setTimeout(() => notify(m), b.hidden ? 0 : Math.max(0, 2000 - (Date.now() - toast.at)));
  }
}
/** Confirmed items go into the queue. The first batch opens it; later ones keep the user on the list. */
async function enqueue(keys, single = false) {
  const was = qOn();
  const res = await post("/api/queue/add", { keys }).catch(() => null);
  const b = await res?.json().catch(() => ({}));
  if (!res) return toast("osoji isn\u2019t answering. Nothing was removed.", true);
  if (res.status === 401) return toast("Connect X first, then you can remove posts.", true);
  if (!res.ok) return toast(b.error ?? "Nothing was added.", true);
  marks = b.marks;
  setQueue(b.queue);
  qSeen = false;
  anchor = null;
  if (S.view !== "list") qDraw();
  else if (single) {
    S.stay.add(keys[0]);
    keepPlace(() => sync());
    nextPick(keys, true);
  } else if (S.showQ) {
    sync();
    nextPick(keys);
  } else {
    S.added = S.mode === "sel" ? b.added : 0;
    const li = keepPlace(() => drawList(true));
    (li?.querySelector("input:not(:disabled)") || $("hList")).focus({ preventScroll: true });
  }
  qDraw();
  const first = !bgTold();
  const t = `${what(b.added, actOf(keys)).replace(/^./, (c) => c.toUpperCase())} added.`;
  notify({ t: (was ? `${t} ${fmt(Q.left)} in the queue.` : t) + (Q.credits ? " They wait for X credits." : ""), sub: first ? BGTEXT : "", see: "See queue", ok: first ? "Got it" : "" });
}
async function qPost(url, body = {}) {
  const res = await post(url, body).catch(() => null);
  const b = await res?.json().catch(() => ({}));
  if (!res?.ok) {
    toast(b?.error ?? "osoji isn\u2019t answering.", true);
    return null;
  }
  if (b.marks) marks = b.marks;
  if ("balance" in b) setBal(b.balance);
  setQueue(b.queue ?? null);
  return b;
}
/** The clock on a queued row: out of the queue, unless osoji is already sending it to X. */
async function takeOut(key) {
  const res = await post("/api/queue/take", { key }).catch(() => null);
  const b = await res?.json().catch(() => ({}));
  if (res?.status === 409) return toast("osoji is removing it already.", true);
  if (!res?.ok) return toast("osoji isn\u2019t answering.", true);
  const i = [...$("rows").children].findIndex((l) => l.dataset.id === key);
  setQueue(b.queue);
  drawList();
  qDraw();
  ($("rows").children[i]?.querySelector("input") || $("hList")).focus();
  say("Taken out of the queue");
}
/** The result was seen and the user moved on: the server forgets it. */
function qLeave() {
  if (Q?.end && qSeen) {
    setQueue(null);
    qSeen = false;
    post("/api/queue/close", {}).catch(() => {});
  }
}

const rowSt = (k) => (inQ(k) ? "q" : isHere(k) ? "h" : "");
const rowInner = (d) =>
  `${inQ(d.key) ? `<button class="unq" type="button" title="Take out of the queue">${svg(CLOCKP, 22)}</button>` : isHere(d.key) ? `<span class="finm" aria-hidden="true">${svg(CHK, 20)}</span>` : ""}<label class="tick"><input class="native" type="checkbox"><span class="circle">${CHECK}</span></label><div class="slot"></div><button class="bin" type="button">${svg(ICO.bin, 20)}</button>`;
function rowNames(li, d) {
  li.querySelector("input").setAttribute("aria-label", `${d.text.slice(0, 120)}, ${d.shown}`);
  li.querySelector(".bin").setAttribute("aria-label", `Remove: ${d.text.slice(0, 60)}`);
  li.querySelector(".unq")?.setAttribute("aria-label", `Take out of the queue: ${d.text.slice(0, 60)}`);
}
/** Redraws the list but keeps the post the user was looking at at the same height (Safari does not do this by itself). */
function keepPlace(draw) {
  const top = $("tabs").getBoundingClientRect().bottom;
  const rows = [...$("rows").children];
  const leaves = (li) => hiddenQ(li.dataset.id);
  const seen = rows.filter((li) => li.getBoundingClientRect().bottom > top + 20);
  const a = seen.find((li) => !leaves(li) && li.getBoundingClientRect().top < innerHeight - $("bar").offsetHeight);
  const next = a || seen.find((li) => !leaves(li)) || [...rows].reverse().find((li) => !leaves(li));
  const id = next?.dataset.id;
  const y = a ? a.getBoundingClientRect().top : Math.max(top, 0);
  draw();
  const n = id && [...$("rows").children].find((li) => li.dataset.id === id);
  if (n) scrollBy(0, n.getBoundingClientRect().top - y);
  return n;
}
/** Focus goes on to the next post that can still be picked, on the same kind of control. */
function nextPick(keys, single) {
  const l = [...$("rows").children];
  const at = Math.max(...keys.map((k) => l.findIndex((li) => li.dataset.id === k)));
  const ok = (li) => canPick(li.dataset.id);
  const n = l.slice(at + 1).find(ok) || l.slice(0, Math.max(at, 0)).reverse().find(ok);
  (n?.querySelector(single ? ".bin" : "input:not(:disabled)") || $("hList")).focus({ preventScroll: true });
}
// The strip above the list (HANDOFF "List strip"): on the left only what the tabs don't say, on the right the queued toggle and the list's button.
const EYE = "M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z";
const EYEOFF = "M3 3l18 18M10.600 6.100A10.900 10.900 0 0 1 12 6c6.400 0 10 6 10 6a17.800 17.800 0 0 1-3.200 3.900M6.600 6.600C3.900 8.400 2 12 2 12s3.600 6 10 6c1.900 0 3.500-.5 4.900-1.200M9.900 9.900a3 3 0 0 0 4.200 4.200";
const TIPS = 10; // the Shift-click tip goes away after this many ticks, or the first range
let ticked = 0;
try {
  if (!DEMO) ticked = Number(localStorage.getItem("osoji-ticks")) || 0;
} catch {}
function tipSeen(range) {
  if (ticked >= TIPS) return;
  ticked = range ? TIPS : ticked + 1;
  try {
    if (!DEMO) localStorage.setItem("osoji-ticks", ticked);
  } catch {}
}
let told = ""; // the same line for screen readers: with the count, which the tab only shows
function drawStrip(pick) {
  const n = pick.length;
  const all = S.mode === "hits" ? S.hits.keys.filter((k) => byKey[k] && canPick(k) && !isGone(k)).length : S.mode === "sugg" ? suggested().filter(canPick).length : S.mode === "clean" ? n : counts()[S.tab];
  const match = filtered() && S.mode !== "sel" ? `<strong>${fmt(n)}</strong> of ${fmt(all)} match` : "";
  const total = cost(pick.map((d) => d.key));
  let left = "";
  if (S.mode === "sel") {
    left = selected().length ? "From all tabs. Untick any you want to keep." : "From all tabs.";
    told = `${selected().length} selected. ${left}`;
  } else if (S.mode === "hits") {
    left = `<strong>\u201c${esc(S.hits.query)}\u201d</strong>${match && ` \u00b7 ${match}`}`;
    told = `${match ? `${fmt(n)} of ${fmt(all)} match` : `${fmt(n)} found`}. About ${total} to remove.`;
  } else if (S.mode === "clean") {
    told = `${many(n)} to pick from. About ${total} to remove.`;
  } else if (S.mode === "sugg") {
    left = match || (n ? `Removing all costs about ${total}` : "");
    told = `${match ? `${fmt(n)} of ${fmt(all)} match` : `${fmt(n)} your agent would remove`}. About ${total}.`;
  } else {
    left = match || (S.tab === "community" ? "Some may already be gone from X." : "");
    told = match ? `${fmt(n)} of ${fmt(all)} match` : `${fmt(n)} to pick from. ${left}`.trim();
  }
  // Nothing to add: the tip (with a mouse, until learned), then an empty row. On a phone the toggle takes that place.
  const weak = !left;
  if (weak && ticked < TIPS && (S.mode === "all" || S.mode === "clean")) left = '<span class="stip">Tip: <span class="kbd">Shift</span>-click picks a range</span>';
  if ($("sub").innerHTML !== left) $("sub").innerHTML = left;
  // Only when this list, with its filters, has queued posts.
  const q = S.mode === "sel" || !visible().length ? 0 : visible(true).filter((d) => inQ(d.key)).length;
  const shown = q > 0 && !visible(true).some((d) => hiddenQ(d.key));
  const b = $("qShow");
  b.hidden = !q;
  b.setAttribute("aria-pressed", shown);
  if (q) b.innerHTML = `${svg(shown ? EYE : EYEOFF, 18)}<span>${shown ? "Hide" : "Show"} ${fmt(q)} queued ${q === 1 ? "post" : "posts"}</span>`;
  $("sub").parentElement.classList.toggle("one", weak && (q > 0 || !$("pickAll").hidden));
}
function drawList(keep) {
  if (!keep) (S.here.clear(), S.stay.clear(), S.kept.clear());
  const v = visible();
  $("hList").textContent = S.mode === "hits" ? `Results for ${S.hits.query}` : S.mode === "sugg" ? "Suggested by AI" : S.mode === "sel" ? "Selected" : S.mode === "clean" ? S.clean : KIND[S.tab];
  const cl = S.mode === "clean";
  $("tabs").hidden = cl;
  $("clTop").hidden = !cl;
  $("clTop").parentElement.classList.toggle("clean", cl);
  drawTime();
  drawFind();
  const shown = v.slice(0, S.rows);
  $("rows").innerHTML = shown.map((d) => moved(d.key) ? movedRow(d) : `<li class="tw" data-id="${esc(d.key)}" data-st="${rowSt(d.key)}">${rowInner(d)}</li>`).join("");
  shown.forEach((d, i) => moved(d.key) || rowNames($("rows").children[i], d));
  $("more").hidden = v.length <= S.rows;
  $("more").textContent = `Show ${Math.min(PAGE, v.length - S.rows)} more (${fmt(v.length - S.rows)} left)`;
  const noHits = S.mode === "hits" && !S.hits.keys.length;
  const someone = ranked("all")[0]?.who;
  $("noneT").textContent = noHits ? `No results for “${S.hits.query}”` : S.mode === "sel" ? "Nothing selected yet" : S.mode === "sugg" ? "No suggestions here" : filtered() ? "No posts match these filters" : "Nothing left here";
  $("noneS").textContent = noHits ? `Try other words${someone ? `, or ask about a person, like @${someone}` : ""}.` : S.mode === "sel" ? "Tick posts to collect them here." : S.mode === "sugg" ? "Ask your agent: What should I remove?" : "";
  $("noneB").hidden = noHits || S.mode === "sel" || !filtered();
  const qn = S.mode === "sel" ? 0 : visible(true).filter((d) => inQ(d.key)).length;
  const allQ = !v.length && qn > 0;
  const sent = !v.length && S.mode === "sel" && S.added > 0 && !!Q;
  $("noneQ").hidden = !allQ;
  $("noneP").hidden = !sent;
  if (allQ) {
    $("noneT").textContent = qn === 1 ? "It is in the queue" : `All ${fmt(qn)} are in the queue`;
    $("noneS").textContent = "Nothing left to pick here.";
    $("noneB").hidden = true;
  }
  if (sent) {
    $("noneT").textContent = `${many(S.added)} added to the queue`;
    $("noneS").textContent = "Nothing is selected now.";
  }
  $("rows").hidden = !v.length;
  $("none").hidden = !!v.length;
  $("form").hidden = S.mode === "sel" || cl;
  side();
  $("clearf").hidden = !filtered();
  sync();
}

/** "Keep this" on a reason: a line in place of the row, with Undo. */
const movedRow = (d) => `<li class="clmoved" data-id="${esc(d.key)}">${svg(clean.keep, 20)}<span class="grow">Moved to Keep: \u201c${esc(d.text.replace(/\s+/g, " "))}\u201d</span><button class="link" type="button" data-act="clunkeep" data-k="${esc(d.key)}">Undo</button></li>`;
/** The heading of one cleanup reason, above the normal list. */
function clTop(pick) {
  const what = clean.what(S.clean);
  const html = `<div class="phead"><button class="backb" type="button" data-act="clback" aria-label="Back to the cleanup overview">${svg(clean.back, 22)}</button><strong class="ptitle" aria-hidden="true">${esc(S.clean)}</strong></div><div class="clsub"><p><strong>${many(pick.length)}</strong>${what ? ` \u00b7 ${esc(what)}` : ""}</p><p class="muted small">${pick.length ? `About ${cost(pick.map((d) => d.key))} to remove all. ` : ""}Tick the ones you agree with. Keep this moves a post to Keep.</p></div>`;
  if (clTop.html === html) return;
  const had = $("clTop").contains(document.activeElement);
  $("clTop").innerHTML = clTop.html = html;
  if (had) $("clTop").querySelector(".backb").focus({ preventScroll: true });
}

function sync() {
  if (S.view !== "list") return drawNav();
  const n = selected().length;
  const full = n >= MAX;
  for (const li of $("rows").children) {
    const id = li.dataset.id;
    if (li.classList.contains("clmoved")) continue;
    // The row joined or left the queue, or was removed: change it where it is. Nothing moves.
    if (li.dataset.st !== rowSt(id)) {
      const had = li.contains(document.activeElement);
      li.innerHTML = rowInner(byKey[id]);
      li.dataset.st = rowSt(id);
      rowNames(li, byKey[id]);
      if (had) (li.querySelector(".unq") || li.querySelector(".openx"))?.focus({ preventScroll: true });
    }
    const on = !!marks[id];
    const off = full && !on;
    const box = li.querySelector("input");
    const c = li.querySelector(".circle");
    box.checked = on;
    box.disabled = off || !canPick(id);
    off ? box.setAttribute("aria-describedby", "limit") : box.removeAttribute("aria-describedby");
    li.className = "tw" + (on ? " on" : "") + (inQ(id) ? " inq" : "") + (isHere(id) ? " fin" : "");
    c.className = "circle" + (on ? " on" : off ? " no" : "");
    c.firstElementChild.toggleAttribute("hidden", !on);
    const k = `${S.mode}|${S.mode === "clean" ? clean.why(id) : (sugg.items[id] ?? "")}|${rowSt(id)}`;
    const b = li.querySelector(".tick").nextElementSibling;
    if (b.dataset.key !== k) {
      const t = document.createElement("div");
      t.innerHTML = body(byKey[id], S.mode !== "all");
      t.firstElementChild.dataset.key = k;
      b.replaceWith(t.firstElementChild);
    }
  }
  const v = visible();
  const pick = v.filter((d) => canPick(d.key)); // queued and removed rows cannot be ticked
  const allOn = pick.length > 0 && (pick.every((d) => marks[d.key]) || (full && pick.slice(0, MAX).every((d) => marks[d.key])));
  const c = counts();
  $("pickAll").hidden = !["sugg", "hits", "clean"].includes(S.mode) || !pick.length;
  $("pickAll").textContent = allOn ? "Unselect all" : pick.length > MAX ? `Select first ${MAX}` : `Select all ${pick.length}`;
  $("mAll").textContent = S.mode === "hits" ? "Results" : KIND[S.tab];
  $("nAll").textContent = S.mode === "hits" ? fmt(S.hits.keys.filter((k) => byKey[k] && !isGone(k) && !inQ(k)).length) : fmt(c[S.tab]);
  drawStrip(pick);
  $("nSugg").textContent = suggested().length;
  $("nSel").textContent = n;
  document.querySelectorAll("[data-mode]").forEach((b) => {
    const on = b.dataset.mode === (S.mode === "hits" ? "all" : S.mode);
    b.className = "seg" + (on ? " on" : "");
    b.setAttribute("aria-pressed", on);
  });
  $("time").hidden = S.mode === "sel" || S.mode === "clean";
  if (S.mode === "clean") clTop(pick);
  $("limit").hidden = !full;
  $("limit").textContent = `${MAX} per batch. Remove these, then pick the next`;
  $("nsel").textContent = `${n} selected`;
  $("nof").textContent = `${n} / ${MAX}`;
  $("nof").hidden = n > MAX; // after Stop: more than one batch is selected again
  $("cost").textContent = n ? `About ${cost(selected())}` : "";
  $("clear").hidden = !n;
  const needX = !D.x.connected && !D.dryRun;
  const lost = needX && D.x.lost;
  $("connectB").hidden = !needX || !n;
  $("connectB").disabled = !!S.xw;
  $("connectB").className = "btn " + (S.xw ? "off" : "primary");
  $("connectB").textContent = S.xw === "x" ? "Waiting for X…" : lost === "gone" ? "Set up X to remove" : lost ? "Reconnect X to remove" : "Connect X to remove";
  // Below 820 px the nav scrolls away, so the bar says why.
  $("xnote").hidden = !lost || !n;
  $("xnote").textContent = xWhy();
  $("toRemove").hidden = needX && !!n;
  $("toRemove").disabled = !n;
  $("toRemove").className = "btn " + (n ? "remove" : "off");
  const w = n ? actOf(selected()) : S.mode === "all" ? (ACT[S.tab] ?? ACT.other) : ACT.other;
  $("toRemove").textContent = qOn() ? `Add ${Math.min(n, MAX) || ""} to queue`.replace("  ", " ") : n > MAX ? `${w.verb} first ${MAX}` : label(w, n);
  drawNav();
}

// ---- ask your agent ----

async function ask(text) {
  S.ai = "busy";
  awStart();
  drawFind();
  say(`${Agent()} is working`);
  const res = await post("/api/ask", { text }).catch(() => null);
  const body = await res?.json().catch(() => ({}));
  if (!res?.ok) {
    S.ai = res?.status === 409 ? "offline" : "failed";
    awClear();
    $("askErr").textContent = body?.error ?? "Could not reach the app";
    drawFind();
    return say(S.ai === "offline" ? "Your agent isn’t listening to this page. Ask in its terminal instead." : $("askErr").textContent);
  }
  S.askId = body.id;
  S.askAt = Date.now();
}

/** Called after each live update: opens the agent's answer to the pending ask. */
function answered() {
  if (S.ai !== "busy" || !S.askId) return;
  const hit = searches.find((s) => s.ask === S.askId);
  if (hit) {
    if (S.aw && !hit.keys.length) {
      awEnd("none");
      drawFind();
      return say(`Nothing matched. ${plural(S.aw.steps.length, "search")}.`);
    }
    S.askId = null;
    S.ai = "idle";
    if (S.aw) awEnd("done");
    return openHits(hit);
  }
  if (sugg.ask === S.askId) {
    S.askId = null;
    S.ai = "idle";
    awClear();
    $("q").value = "";
    setMode("sugg");
    return say(`Suggested by AI. ${told}`);
  }
  // Once the agent has the ask, a long one can take a while: the page waits until it answers or the user cancels.
  if ((LIVE.agent?.seen ?? 0) < S.askId && Date.now() - S.askAt > 5 * 60e3) {
    S.askId = null;
    S.ai = "failed";
    awClear();
    $("askErr").textContent = "No answer from your agent yet. Check it is still running.";
    drawFind();
  }
}

/** Results nobody asked for on this page: the user asked in the terminal. They open by themselves on the plain list;
 *  over a draft, open results or another view a message offers them instead. newsAt: the newest ones already handled.
 *  The server keeps it (shown.json), so a list that came before this page loaded is still news, and one shown before is not. */
let newsAt = { hit: "", sugg: "", view: "" };
const newest = () => ({ hit: searches[0]?.at ?? "", sugg: sugg.at ?? "", view: LIVE.view?.at ?? "" });
let newsKept = JSON.stringify(newsAt); // what the server has
/** Saved once the user can see it: on the list view, where a message waits too, and in a tab that is not behind another. */
function newsKeep() {
  const now = JSON.stringify(newsAt);
  if (DEMO || now === newsKept || S.view !== "list" || document.visibilityState !== "visible") return;
  newsKept = now;
  post("/api/shown", newsAt).catch(() => {});
}
document.addEventListener("visibilitychange", newsKeep);
/** After a load: only what came from the terminal is news, the newest first. Answers to asks from the page stay in Recent. */
function newsLoad(state) {
  const { hit, sugg: picks, view = "" } = state.shown ?? newest(); // an older server does not say: nothing pops up
  newsAt = { hit: hit > newsAt.hit ? hit : newsAt.hit, sugg: picks > newsAt.sugg ? picks : newsAt.sugg, view: view > newsAt.view ? view : newsAt.view };
  newsKept = JSON.stringify(newsAt);
  // An address like /#selected opens that view, once: a later reload starts on the list as always.
  const at = location.hash.slice(1);
  const wanted = VIEWS.includes(at) && !(LIVE.view?.at > newsAt.view) ? at : "";
  if (VIEWS.includes(at)) history.replaceState(null, "", location.pathname + location.search);
  news(true);
  if (wanted) viewNow(wanted);
}
/** In the middle of something: a draft, an ask, setup or a dialog. */
const inHand = () => S.ai === "busy" || $("q").value.trim() !== (S.mode === "hits" && S.hits ? asked(S.hits) : "") || !$("veil").hidden || document.querySelector(".shell").inert;
const VIEW_NAME = { posts: "your posts", suggested: "Suggested", selected: "Selected", recent: "your recent lists", queue: "the queue", removed: "Removed", cleanup: "the cleanup" };
/** The agent's open_view. It only navigates, and focus goes to the view's heading, never to a button. */
function viewNow(v) {
  if (inHand()) {
    S.newView = v;
    return notify({ t: `${Agent()} wants to show you ${VIEW_NAME[v]}.`, see: "Show", act: "seeview", stay: true });
  }
  acts.seeview(null, v);
}
function news(loaded) {
  const was = newsAt;
  const now = newest();
  newsAt = { hit: now.hit > was.hit ? now.hit : was.hit, sugg: now.sugg > was.sugg ? now.sugg : was.sugg, view: now.view > was.view ? now.view : was.view };
  // Answers to this page's own ask are opened by answered(); cancelled ones stay in Recent.
  const mine = (ask) => ask && (loaded || ask === S.askId || S.dropped.has(ask));
  let hit = now.hit > was.hit && !mine(searches[0].ask) && searches[0].keys.length ? searches[0] : null;
  const picks = now.sugg > was.sugg && !mine(sugg.ask) && Object.keys(sugg.items).length;
  if (loaded && !hit) hit = searches.find((s) => s.at > was.hit && !s.ask && s.keys.length) ?? null;
  if (loaded && hit && picks && now.sugg > hit.at) hit = null;
  newsKeep();
  // The newest wins: a view asked for after a list opens over it.
  if (now.view > was.view && now.view > (hit?.at ?? "") && !(picks && now.sugg > now.view)) return viewNow(LIVE.view.view);
  if (!hit && !picks) return;
  const free = S.view === "list" && S.mode === "all" && S.ai !== "busy" && !$("q").value.trim() && $("veil").hidden && !document.querySelector(".shell").inert;
  if (free) return hit ? openHits(hit) : acts.seesugg();
  if (hit) S.newHit = hit;
  notify({ t: hit ? `${Agent()} found “${hit.query}”.` : `${Agent()} suggested posts.`, see: "Show", act: hit ? "seehit" : "seesugg", stay: true });
}

function openHits(h) {
  closeRecent();
  $("q").value = asked(h);
  $("q").blur();
  S.hits = h;
  S.mode = "hits";
  S.f.a = 0;
  S.f.b = MON;
  S.f.media = "all";
  S.rows = PAGE;
  pills();
  anchor = null;
  show("list", false);
  scrollTo(0, 0);
  say($("hList").textContent + ". " + told);
}

function closeSearch() {
  if (S.mode === "hits" || S.hits) $("q").value = "";
  S.hits = null;
}
function setMode(m, keep) {
  if (S.mode === "hits" && m !== "hits" && m !== "sel" && m !== "sugg") {
    S.hits = null;
    $("q").value = "";
  }
  S.mode = m;
  if (m === "sel") S.snap = selected();
  S.rows = PAGE;
  anchor = null;
  show("list", !keep);
}

// ---- removing ----

let muted = 0;
let back = null;
const asks = (n) => needsConfirm(n, muted);

// Likes are unliked and reposts undone; anything else, or a mix, is removed.
const ACT = {
  likes: { verb: "Unlike", ing: "Unliking", ed: "Unliked", note: "The post itself stays on X.", dry: "Dry run: your likes stay on X." },
  retweets: { verb: "Undo", ing: "Undoing", ed: "Undid", note: "The original post stays on X.", dry: "Dry run: your reposts stay on X." },
  other: { verb: "Remove", ing: "Removing", ed: "Removed", note: "Removed posts can’t be restored.", dry: "Dry run: they stay on X." },
};
const actOf = (keys) => {
  const k = new Set(keys.map((x) => byKey[x]?.section));
  return (k.size === 1 && ACT[[...k][0]]) || ACT.other;
};
const what = (n, w) => (w === ACT.retweets ? (n === 1 ? "1 repost" : `${fmt(n)} reposts`) : w === ACT.likes ? (n === 1 ? "1 like" : `${fmt(n)} likes`) : many(n));
// Button text: "Unlike 3", "Undo 2 reposts", "Remove 5".
const label = (w, n) => verb([w === ACT.likes ? "likes" : w === ACT.retweets ? "retweets" : "tweets"], n);

function arm() {
  const ok = canRemove(S.ask.length, $("word").value);
  const b = $("remove");
  b.disabled = !ok;
  b.className = "btn " + (ok ? "danger" : "off");
  b.textContent = qOn() ? `Add ${S.ask.length} to queue` : label(actOf(S.ask), S.ask.length);
}

function popup(keys, single) {
  S.ask = keys;
  S.single = single;
  const n = keys.length;
  const big = n > BIG;
  const w = actOf(keys);
  $("ct").textContent = w === ACT.retweets ? (n === 1 ? "Undo this repost?" : `Undo ${n} reposts?`) : n === 1 ? `${w.verb} this post?` : `${w.verb} ${many(n)}?`;
  $("quote").hidden = n !== 1;
  $("quote").textContent = byKey[keys[0]].text;
  // Each item costs the same unless reposts (a read and a delete) are mixed with the rest.
  const same = new Set(keys.map((k) => k.startsWith("retweets:"))).size === 1;
  $("cost2").textContent = n === 1 || !same ? `About ${cost(keys)}` : `About ${cost(keys)} (${cost(keys.slice(0, 1))} each)`;
  $("note").textContent = D.dryRun ? (DEMO ? w.dry.replace("Dry run", "Demo") : w.dry) : w.note;
  if (qOn()) $("ct").textContent = `Add ${what(n, w)} to the queue?`;
  $("join").hidden = !qOn();
  if (qOn()) $("join").textContent = `${fmt(Q.left)} are already in the queue, about ${cost(Q.left + n, qReposts() + S.ask.filter((k) => k.startsWith("retweets:")).length)} together. You can take ${n === 1 ? "it" : "any of them"} out before ${n === 1 ? "it is" : "they are"} removed.`;
  balPop(keys);
  $("word").value = "";
  $("wordBox").hidden = !big;
  $("snoozeBox").hidden = big;
  $("mute").checked = false;
  arm();
  back = document.activeElement;
  $("veil").hidden = false;
  shut(true);
}

function closePopup(focus) {
  $("veil").hidden = true;
  shut(false);
  if (focus && back?.isConnected) back.focus();
}

function drawMute() {
  const on = Date.now() < muted;
  $("snooze").hidden = !on;
  if (on) $("snoozeT").textContent = `Not asking until ${hhmm(muted)}`;
}
setInterval(drawMute, 15000);

/** A short note above the selection bar. warn: amber, for things that need the user (not a success). */
/** One message above the selection bar; the newest replaces the old one. It never takes focus, and is announced.
 *  It leaves after 6 seconds, but not while the mouse or focus is on it. A first-time note or a warning stays until closed. */
function notify({ t, sub = "", see = "", act = "queue", warn = false, ok = "", stay = false }) {
  const b = $("toast");
  const had = b.contains(document.activeElement);
  clearTimeout(toast.t);
  clearTimeout(toast.w);
  toast.at = Date.now();
  toast.stay = !!(sub || stay);
  b.className = "msgbar " + (warn ? "limit" : "okstrip");
  b.innerHTML = `<span class="mtext"><span>${esc(t)}</span>${sub ? `<span class="msub">${esc(sub)}</span>` : ""}</span><span class="macts">${see ? `<button class="msee" type="button" data-act="${act}">${see}</button>` : ""}${ok ? `<button class="btn outline" type="button" data-act="gotit">${ok}</button>` : toast.stay ? `<button class="mx" type="button" data-act="gotit" aria-label="Close">${svg(ICO.x, 20)}</button>` : ""}</span>`;
  b.hidden = false;
  say([t, sub].filter(Boolean).join(" "));
  if (had) $("hList").focus({ preventScroll: true });
  if (!toast.stay) fade();
}
function fade() {
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    const b = $("toast");
    if (b.matches(":hover") || b.contains(document.activeElement)) return fade();
    b.hidden = true;
    qTidy();
  }, 6000);
}
function toast(t, warn) {
  notify({ t, warn });
}
const BGTEXT = "osoji removes them in the background. Keep picking, or close this tab.";
const bgTold = () => {
  if (DEMO) return true;
  try {
    return !!localStorage.getItem("osoji-bg");
  } catch {
    return false;
  }
};
const bgRead = () => {
  try {
    localStorage.setItem("osoji-bg", "1");
  } catch {}
};
/** A small clean job needs no lasting "Done": its nav line leaves with the message. Bigger ones, or with a failure, stay until opened. */
function qTidy() {
  if (Q?.end && Q.done <= BIG && !Q.failed.length && S.view !== "queue") {
    qSeen = true;
    qLeave();
    qDraw();
  }
}

function one(key) {
  if (!D.x.connected && !D.dryRun) return D.x.lost ? xAsk() : toast("Connect X first, then you can remove posts.", true);
  if (asks(1)) {
    popup([key], true);
    $("cancelB").focus();
  } else enqueue([key], true);
}


// ---- views ----

const H = { cleanup: "hClean", queue: "hQueue", removed: "hRemoved", list: "hList", people: "hPeople", empty: "hEmpty" };
function show(view, focus = true) {
  if (view !== "queue") qLeave();
  S.view = view;
  document.querySelectorAll("main [data-view]").forEach((e) => (e.hidden = e.dataset.view !== view));
  side();
  closeRecent();
  if (view === "list") drawList(), newsKeep();
  if (view === "cleanup") clean.draw(true);
  if (view === "people") drawPeople();
  if (view === "removed") (removed.size === logSeen ? drawRemoved() : (drawRemoved(), loadRemoved()));
  if (view === "queue") drawQueue(), void balCheck(false);
  qStrip();
  drawNav();
  if (focus) {
    scrollTo(0, 0);
    $(H[view]).focus({ preventScroll: true });
    // On a phone the menu sits above: these views start at their own heading.
    if ((view === "queue" || view === "removed" || view === "cleanup") && innerWidth <= 820) $(H[view]).closest(".view").scrollIntoView();
  }
}

function toggle(key, shift) {
  const v = visible().map((d) => d.key).filter(canPick);
  const on = !marks[key];
  let keys = [key];
  if (shift && anchor && v.includes(anchor)) {
    const a = v.indexOf(anchor);
    const b = v.indexOf(key);
    keys = v.slice(Math.min(a, b), Math.max(a, b) + 1);
  }
  if (on) tipSeen(keys.length > 1);
  anchor = key;
  on ? change(keys.filter((k) => !marks[k]), []) : change([], keys);
  const n = selected().length;
  say(n >= MAX ? `${n} of ${MAX} selected. ${MAX} per batch. Remove these, then pick the next` : `${n} of ${MAX} selected. About ${cost(selected())}`);
}

const clearFilters = () => {
  S.f = { a: 0, b: MON, media: "all", sort: S.f.sort };
  S.rows = PAGE;
  pills();
  drawList();
};

function pills() {
  for (const r of document.querySelectorAll(".rnat")) {
    r.checked = r.value === (r.name === "media" ? S.f.media : S.f.sort);
    r.nextElementSibling.className = "rad" + (r.checked ? " on" : "");
    r.nextElementSibling.firstElementChild.hidden = !r.checked;
  }
  // Below 1290 px the filters sit behind this icon; it turns blue when one is on.
  const on = S.f.media !== "all" || S.f.sort !== "new";
  $("filtB").classList.toggle("on", on);
  $("filtB").setAttribute("aria-label", on ? "Search filters, on" : "Search filters");
}

// The filters popup below 1290 px.
function filters(open) {
  const sd = $("side");
  sd.classList.toggle("open", open);
  if (open) {
    sd.setAttribute("role", "dialog");
    sd.setAttribute("aria-modal", "true");
    sd.setAttribute("aria-labelledby", "ft");
    $("filtD").focus();
  } else {
    for (const a of ["role", "aria-modal", "aria-labelledby"]) sd.removeAttribute(a);
  }
}

// The right column: filters and "Most interactions" next to the list; nothing on other screens.
function side() {
  const list = S.view === "list";
  $("sidein").hidden = !(list || S.view === "people");
  $("clSide").hidden = !(S.view === "cleanup" && clean.screen() === "overview");
  $("panel").hidden = !list || S.mode === "sel" || S.mode === "clean";
  $("ppl").hidden = S.mode === "sel" || S.mode === "clean" || S.view === "people";
  drawTop();
}

// ---- people: who you reply to, repost and mention most, counted over the archive minus what is removed or in the queue ----
const PWORD = { replies: ["reply", "replies"], retweets: ["repost", "reposts"], likes: ["like", "likes"], tweets: ["mention", "mentions"], community: ["mention", "mentions"] };
function people(kind) {
  const me = (D.profile?.handle ?? "").toLowerCase();
  const m = new Map();
  for (const d of all()) {
    // The archive doesn't say who wrote a liked post, so likes count the @names in their text.
    if (kind !== "all" && d.section !== kind) continue;
    if (inQ(d.key)) continue; // queued posts leave the counts at once, like in the lists
    const names = new Set();
    if (d.replyTo) names.add(d.replyTo);
    for (const x of d.text.match(/@\w{1,15}\b/g) ?? []) names.add(x.slice(1));
    const seen = new Set();
    for (const who of names) {
      const w = who.toLowerCase();
      if (w === me || seen.has(w)) continue;
      seen.add(w);
      if (!m.has(w)) m.set(w, { who, n: 0, by: {}, last: d, keys: [] });
      const p = m.get(w);
      p.n++;
      p.by[d.section] = (p.by[d.section] ?? 0) + 1;
      p.keys.push(d.key);
      if (d.date > p.last.date) p.last = d;
    }
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.last.date.localeCompare(a.last.date));
}
const STAR = '<svg class="icon" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round" aria-hidden="true"><path d="M11 4l1.800 5.200L18 11l-5.200 1.800L11 18l-1.800-5.200L4 11l5.200-1.800zM19 15.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z"></path></svg>';
const HUES = ["#6b3fd4", "#0b64a8", "#04724d", "#a81024", "#8a4b00"];
// The archive has no pictures of other people, so a person gets initials on a colour.
const initials = (w) => ((w.match(/[A-Z0-9]/g) ?? []).length > 1 ? w.match(/[A-Z0-9]/g).slice(0, 2).join("") : w.slice(0, 2).toUpperCase());
const face = (w) => (w ? `<span class="face who" style="background:${HUES[[...w].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length]}" aria-hidden="true">${esc(initials(w))}</span>` : `<span class="face" aria-hidden="true">${STAR}</span>`);
const split = (p) => Object.keys(PWORD).filter((k) => p.by[k]).map((k) => `${p.by[k]} ${PWORD[k][p.by[k] > 1 ? 1 : 0]}`).join(" · ");
const viewB = (p, k) => `<button class="btn solid" type="button" data-person="${esc(p.who)}" data-kind="${k}" aria-label="View ${k === "all" ? "interactions" : PWORD[k][1]} with @${esc(p.who)}">View</button>`;
let PCACHE = null;
const ranked = (k) => {
  const sig = `${k}|${D.items.length}|${removed.size}|${gone.size}|${[...qKeys].join()}`;
  if (PCACHE?.sig !== sig) PCACHE = { sig, v: people(k) };
  return PCACHE.v;
};
function drawTop() {
  if ($("ppl").hidden) return;
  const top = ranked("all").slice(0, 3);
  $("ppl").hidden = !top.length;
  $("pplL").innerHTML = top.map((p) => `<div class="mini">${face(p.who)}<div class="pmain"><span class="pname">@${esc(p.who)}</span><span class="muted small">${p.n} interactions</span></div>${viewB(p, "all")}</div>`).join("");
}
function drawPeople() {
  const k = S.ptab;
  const v = ranked(k).slice(0, 20);
  $("psub").textContent = { all: "Most interactions", replies: "You reply to most", retweets: "You repost most", likes: "You like most" }[k];
  document.querySelectorAll("[data-ptab]").forEach((b) => {
    const on = b.dataset.ptab === k;
    b.className = "seg" + (on ? " on" : "");
    b.setAttribute("aria-pressed", on);
  });
  const clean = (t) => t.replace(/^RT @\w+: /, "").replace(/^(@\w+\s+)+/, "").replace(/https:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  $("plist").innerHTML = v.map((p) => `<li class="prow">${face(p.who)}<div class="pmain"><span class="pname">@${esc(p.who)}</span><span class="muted">${split(p)}</span><span class="plast">${esc(clean(p.last.text))}</span></div>${viewB(p, k)}</li>`).join("");
  $("pnone").hidden = !!v.length;
}
// "View" opens everything with that person, found in the archive here (no agent needed).
function person(who, k) {
  filters(false);
  const p = ranked(k).find((x) => x.who === who) ?? people(k).find((x) => x.who === who);
  if (!p) return;
  openHits({ query: `@${who}`, keys: p.keys, at: `person:${who}:${k}` });
}

function menu(open) {
  balMenu();
  $("acmenu").hidden = !open;
  $("acctB").setAttribute("aria-expanded", open);
}

const acts = {
  filters() {
    filters(true);
  },
  filtdone() {
    filters(false);
    $("filtB").focus({ preventScroll: true });
  },
  acct() {
    menu($("acmenu").hidden);
    if (!$("acmenu").hidden) $("setupB").focus();
  },
  logout() {
    menu(false);
    if (S.xw) acts.stopx();
    const n = selected().length;
    $("byS").textContent = `This ends the session in ${AGENT}.` + (!qOn() ? "" : Q.credits ? ` ${fmt(Q.left)} wait in the queue for X credits.` : ` The queue keeps going, ${fmt(Q.left)} left.`) + (kept(n, searches.length) && " Your " + kept(n, searches.length));
    $("byK").checked = $("byO").checked = false;
    drawBye.was = false;
    $("byKL").hidden = !D.x.connected && !D.x.clientId && !D.x.lost;
    $("byeB").disabled = false;
    drawBye();
    $("stayB").hidden = false;
    $("bye").hidden = false;
    shut(true);
    $("stayB").focus();
  },
  stay() {
    $("bye").hidden = true;
    shut(false);
    $("acctB").focus();
  },
  async endsession() {
    const over = $("byO").checked;
    const forget = over || $("byK").checked;
    S.closed = true; // no more polling: the app is about to stop
    $("byeB").textContent = "Closing session…";
    $("byeB").disabled = true;
    $("stayB").hidden = true;
    say("Closing session");
    const keeps = kept(selected().length, searches.length);
    await post("/api/logout", { forget, over }).catch(() => null);
    $("bye").hidden = true;
    shut(false);
    $("clS").textContent = `You can close this tab and return to ${AGENT}.`;
    $("clK").textContent = over
      ? "osoji forgot your archive copy, ticked posts, searches, Removed list and X login. Your posts on X and the archive zip are untouched."
      : (keeps && "Your " + keeps) + (forget ? (keeps ? " " : "") + "X is disconnected and your Client ID is forgotten." : "");
    $("clK").hidden = !$("clK").textContent;
    document.querySelector(".shell").hidden = true;
    $("closed").hidden = false;
    scrollTo(0, 0);
    $("hClosed").focus();
  },
  // Browsers let a page close its own tab only in some cases. If it is still open, show the shortcut instead.
  closetab() {
    window.close();
    setTimeout(() => {
      $("closeB").hidden = true;
      $("closeH").hidden = false;
      $("closeH").textContent = `Your browser kept this tab open. Press ${/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘W" : "Ctrl+W"} to close it.`;
      $("hClosed").focus();
    }, 300);
  },
  copy(b) {
    navigator.clipboard?.writeText("/osoji").catch(() => {});
    b.textContent = "Copied";
    say("Copied");
    setTimeout(() => (b.textContent = "Copy"), 2000);
  },
  async reconnect() {
    $("reB").textContent = "Checking…";
    $("reB").disabled = true;
    await tick();
    if (!S.lost) return;
    $("reB").textContent = "Try again";
    $("reB").disabled = false;
    say(`${Agent()} is still not connected`);
  },
  people() {
    filters(false);
    show("people");
  },
  seeremoved() {
    S.rtab = "all";
    S.logN = RPAGE;
    filters(false);
    show("removed");
  },
  rmmore() {
    const at = $("rmList").querySelectorAll(".tw").length;
    S.logN = (S.logN ?? RPAGE) + RPAGE;
    drawRemoved();
    const li = $("rmList").querySelectorAll(".tw")[at];
    (li ? li.querySelector(".openx") : $("rmMore"))?.focus({ preventScroll: true });
    say(`${$("rmList").querySelectorAll(".tw").length} shown`);
  },
  connect() {
    S.xerr = null;
    // The X app is gone: a new Client ID first. The old one stays until the new one is saved.
    if (D.x.lost === "gone") return setupUI.open("oconsole");
    // No Client ID yet: the setup steps ask for it.
    if (!D.x.clientId) return setupUI.open("osetup");
    // X opens in its own tab; this page keeps the selection and waits.
    S.xwAt = Date.now() - 1000;
    if (!connectX()) return toast("Your browser blocked the X tab. Allow pop-ups for this page, then try again.", true);
    S.xw = "x";
    sync();
    say("Waiting for X. Approve osoji in the X tab.");
  },
  setup() {
    menu(false);
    setupUI.open(D.x.connected ? "oready" : "olater", LIVE.setup);
  },
  xlgo() {
    $("xl").hidden = true;
    shut(false);
    acts.connect();
  },
  xlno() {
    $("xl").hidden = true;
    shut(false);
    if (xBack?.isConnected) xBack.focus();
  },
  stopx() {
    S.xw = null;
    sync();
    $("xconn")?.focus();
    say("Cancelled");
  },
  cleanup() {
    filters(false);
    clOpen("overview");
  },
  clreason(b) {
    closeSearch();
    S.clean = b.dataset.r;
    S.f = { a: 0, b: MON, media: "all", sort: "new" };
    pills();
    setMode("clean");
    if (innerWidth <= 820) $("clTop").scrollIntoView();
  },
  async clkeep(b) {
    const k = b.dataset.k;
    S.kept.add(k); // first, so the row is not dropped when the list redraws
    if (!(await clean.pick(k, "keep", false))) return S.kept.delete(k);
    say("Moved to Keep");
    clRow(k, "clunkeep");
  },
  async clunkeep(b) {
    const k = b.dataset.k;
    if (!(await clean.unkeep(k))) return;
    S.kept.delete(k);
    say("Taken back");
    clRow(k, "clkeep");
  },
  home() {
    setMode("all");
  },
  seehit() {
    $("toast").hidden = true;
    if (S.ai === "busy") acts.stopfind();
    awClear();
    openHits(S.newHit);
  },
  seeview(_, v = S.newView) {
    $("toast").hidden = true;
    filters(false);
    if (v === "queue") return acts.queue();
    if (v === "removed") return acts.seeremoved();
    if (v === "cleanup") return acts.cleanup();
    if (v === "posts") S.tab = "tweets";
    setMode({ selected: "sel", suggested: "sugg" }[v] ?? "all");
    if (v !== "recent") return say(`${$("hList").textContent}. ${told}`);
    if (!$("q").readOnly) $("q").value = ""; // Recent shows only over an empty box
    $("q").focus();
    openRecent();
    if (!searches.length) $("rcT").textContent = "Nothing in Recent yet. Try asking";
  },
  seesugg() {
    $("toast").hidden = true;
    if (S.view !== "list") show("list", false);
    setMode("sugg");
    say(`Suggested by AI. ${told}`);
  },
  closefind() {
    if (S.askId) S.dropped.add(S.askId);
    S.askId = null;
    S.ai = "idle";
    S.hits = null;
    $("q").value = "";
    closeRecent();
    setMode("all", true);
    $("q").focus();
    say("Search closed");
  },
  async forgetall() {
    await post("/api/searches/forget", { all: true }).catch(() => null);
    searches = [];
    $("q").focus();
    openRecent();
    say("Recent prompts cleared");
  },
  selected() {
    setMode("sel");
  },
  all() {
    const v = visible().filter((d) => canPick(d.key));
    if ($("pickAll").textContent === "Unselect all") change([], v.map((d) => d.key));
    else change(v.filter((d) => !marks[d.key]).slice(0, MAX - selected().length).map((d) => d.key), []);
    say(`${selected().length} of ${MAX} selected. About ${cost(selected())}`);
  },
  confirm() {
    const keys = selected().slice(0, MAX);
    if (!keys.length) return;
    if (!asks(keys.length)) return enqueue(keys);
    popup(keys);
    (keys.length > BIG ? $("word") : $("cancelB")).focus();
  },
  cancel() {
    closePopup(true);
    say("Cancelled. Nothing removed.");
  },
  askagain() {
    muted = 0;
    drawMute();
    $("look").focus();
    say("Asking before each removal again");
  },
  clear() {
    change([], selected());
    say("Nothing selected");
    $("hList").focus();
  },
  clearf() {
    if ($("side").classList.contains("open")) filters(false);
    clearFilters();
    say("Filters cleared");
    $("hList").focus();
  },
  alldates() {
    setRange(0, MON);
    sayRange();
    $("gA").focus();
  },
  stopfind() {
    if (S.askId) S.dropped.add(S.askId);
    if (S.aw) {
      awEnd("cancelled");
      AX = setTimeout(() => {
        if (S.aw?.end !== "cancelled") return;
        awClear();
        $("q").value = "";
        drawFind();
      }, 4000);
    }
    S.askId = null;
    S.ai = "idle";
    drawFind();
    $("q").focus();
    say("Search cancelled");
  },
  awmore() {
    S.aw.more = !S.aw.more;
    drawAw();
  },
  awopen() {
    S.aw.open = !S.aw.open;
    foldAw();
    awFold.querySelector("button").focus({ preventScroll: true });
  },
  awcopy() {
    navigator.clipboard?.writeText("/osoji").catch(() => {});
    toast("Copied /osoji");
  },
  awagain() {
    awClear();
    drawFind();
    $("q").focus();
    $("q").select();
  },
  remove() {
    if ($("mute").checked && S.ask.length <= BIG) {
      muted = Date.now() + MUTE;
      drawMute();
    }
    const keys = S.ask;
    const single = S.single;
    closePopup(false);
    enqueue(keys, single);
  },
  queue() {
    if (!$("toast").hidden && $("toast").querySelector(".msub")) bgRead();
    $("toast").hidden = true;
    filters(false);
    show("queue");
  },
  gotit() {
    const b = $("toast");
    if (b.querySelector(".msub")) bgRead();
    b.hidden = true;
    $("hList").focus({ preventScroll: true });
    qTidy();
  },
  showq() {
    const n = visible(true).filter((d) => inQ(d.key)).length;
    const was = visible(true).some((d) => hiddenQ(d.key));
    S.showQ = was;
    keepPlace(() => drawList(true));
    ($("qShow").hidden ? $("hList") : $("qShow")).focus({ preventScroll: true });
    say(was ? `${fmt(n)} queued ${n === 1 ? "post" : "posts"} shown` : `${fmt(n)} queued ${n === 1 ? "post" : "posts"} hidden. ${told}`);
  },
  async qpause() {
    if (await qPost("/api/queue/pause", { paused: true })) qDraw(), say("Paused");
  },
  cresume: () => void crTry(),
  bcheck: () => void balCheck(true),
  crno: crShut,
  async qresume() {
    if (await qPost("/api/queue/pause", { paused: false })) qDraw(), say("The queue goes on");
  },
  qstop() {
    const n = Q?.left ?? 0;
    $("qsS").textContent = `${fmt(n)} ${n === 1 ? "item leaves" : "items leave"} the queue and ${n === 1 ? "stays" : "stay"} selected.`;
    back = document.activeElement;
    $("qs").hidden = false;
    shut(true);
    $("qsC").focus();
  },
  qkeep() {
    $("qs").hidden = true;
    shut(false);
    back?.focus();
  },
  async qstopped() {
    $("qs").hidden = true;
    shut(false);
    if (!(await qPost("/api/queue/stop"))) return;
    setMode("sel");
    toast(`Stopped. ${fmt(selected().length)} still selected.`);
  },
  async qretry() {
    const b = await qPost("/api/queue/close", { retry: true });
    qSeen = false;
    if (b) b.added ? qDraw() : setMode("all");
  },
  qmore() {
    qLeave();
    S.hits = null;
    setMode("all");
  },
  more() {
    S.rows += PAGE;
    drawList();
  },
};

// ---- cleanup: the agent's sorted posts (cleanup.js). One reason is this list, in mode "clean". ----
const clOpen = (screen) => {
  closeSearch();
  clean.go(screen);
  show("cleanup");
};
/** After Keep this or Undo: redraws, and puts the focus on the other button of the same row. */
function clRow(k, act) {
  drawList(true);
  [...$("rows").querySelectorAll(`[data-act=${act}]`)].find((b) => b.dataset.k === k)?.focus({ preventScroll: true });
}
const clean = createCleanup({
  $,
  svg,
  esc,
  fmt,
  many,
  cost,
  say,
  post,
  by: (k) => byKey[k],
  gone: isGone,
  queued: (k) => inQ(k),
  sections: KIND,
  one: ONE,
  bin: ICO.bin,
  agent: Agent,
  // A liked post is someone else's; a repost keeps its "RT @name", so neither reads as the user's own words.
  card: (d) => `<div class="pcols">${d.section === "likes" ? `<span class="avatar" aria-hidden="true">${svg(ICO.heart, 20)}</span>` : me()}<div class="body"><span class="meta">${d.section === "likes" ? '<span class="name">Someone else</span>' : myName()}${d.shown ? `${dot}<span>${d.shown}</span>` : ""}</span><span class="text">${rich(d.text, d.section === "likes" ? likeCut(d) : d)}</span>${mediaOf(d)}${quoteOf(d)}</div></div>`,
  onPick(b) {
    if (!pending) marks = b.marks;
    if (S.view === "cleanup") clean.draw();
    drawNav();
  },
  open: clOpen,
  ask() {
    setMode("all");
    $("q").value = "Go through all my posts and sort them for a professional profile";
    $("q").focus();
    drawFind();
  },
});
Object.assign(acts, clean.acts);
document.addEventListener("keydown", (e) => {
  if (S.view !== "cleanup" || clean.screen() !== "call" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.target.closest?.("input, select, textarea") || document.querySelector(".shell").inert || crBlocked()) return;
  if (/^[krz]$/i.test(e.key)) clean.key(e);
});

// ---- events ----

$("look").addEventListener("click", () => {
  setLook(root.dataset.look === "dark" ? "light" : "dark", true);
  say(root.dataset.look === "dark" ? "Dark mode on" : "Light mode on");
});
$("rows").addEventListener("mousedown", (e) => {
  if (e.shiftKey) e.preventDefault();
});
$("rows").addEventListener("click", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  const gif = e.target.closest(".gifb");
  if (gif) {
    const v = gif.closest(".mwrap").querySelector("video");
    v.paused ? v.play() : v.pause();
    gif.setAttribute("aria-label", `${v.paused ? "Play" : "Pause"} GIF`);
    gif.firstElementChild.innerHTML = mini(v.paused ? PLAY : PAUSE);
    return;
  }
  if (e.target.closest(".inqs")) return e.preventDefault(), acts.queue(); // never ticks or takes out
  if (e.target.closest("a, video, [data-act]") || li.classList.contains("clmoved")) return;
  if (li.classList.contains("inq")) return e.target.closest(".unq") ? takeOut(li.dataset.id) : undefined;
  if (e.target.closest(".bin, .undo")) return one(li.dataset.id);
  if (e.target.closest("label") && e.target.tagName !== "INPUT") return;
  if (selected().length >= MAX && !marks[li.dataset.id]) {
    if (e.target.tagName === "INPUT") e.preventDefault();
    return say(`${MAX} per batch. Remove these, then pick the next`);
  }
  if (e.target.tagName !== "INPUT" && String(getSelection())) return;
  toggle(li.dataset.id, e.shiftKey);
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) return acts[b.dataset.act](b);
  const l = e.target.closest("#links a");
  if (l) {
    e.preventDefault();
    if (S.view === "removing" || S.view === "empty") return;
    const t = l.getAttribute("href").slice(1);
    if (t === "people") return show("people");
    if (t === "removed") return acts.seeremoved();
    if (t === "queue") return acts.queue();
    if (t === "cleanup") return acts.cleanup();
    S.tab = t;
    return setMode("all");
  }
  const ag = e.target.closest("[data-again]");
  if (ag) return void againDo(ag.dataset.again);
  const rt = e.target.closest("[data-rtab]");
  if (rt) {
    S.rtab = rt.dataset.rtab;
    S.logN = RPAGE;
    drawRemoved();
    $("rmTabs").querySelector(".on").focus({ preventScroll: true });
    return say($("rmN").textContent);
  }
  const pt = e.target.closest("[data-ptab]");
  if (pt) {
    S.ptab = pt.dataset.ptab;
    drawPeople();
    return say($("psub").textContent);
  }
  const pv = e.target.closest("[data-person]");
  if (pv) return person(pv.dataset.person, pv.dataset.kind);
  const g = e.target.closest("[data-mode]");
  if (g) {
    setMode(g.dataset.mode === "all" && S.hits ? "hits" : g.dataset.mode, true);
    return say(`${$("hList").textContent}. ${told}`);
  }
});
$("side").addEventListener("keydown", (e) => {
  if (!$("side").classList.contains("open")) return;
  if (e.key === "Escape") return acts.filtdone();
  if (e.key !== "Tab") return;
  const f = [...$("sidein").querySelectorAll("input:checked,button:not([hidden])")].filter((x) => x.offsetParent);
  if (e.shiftKey && document.activeElement === f[0]) {
    e.preventDefault();
    f.at(-1).focus();
  } else if (!e.shiftKey && document.activeElement === f.at(-1)) {
    e.preventDefault();
    f[0].focus();
  }
});
$("side").addEventListener("mousedown", (e) => {
  if (e.target === $("side") && $("side").classList.contains("open")) {
    e.preventDefault();
    acts.filtdone();
  }
});
// On phones the selection bar is fixed to the bottom: keep room for it under the list.
new ResizeObserver(() => root.style.setProperty("--barh", $("bar").offsetHeight + "px")).observe($("bar"));
$("panel").addEventListener("change", (e) => {
  const r = e.target.closest(".rnat");
  if (!r) return;
  if (r.name === "media") S.f.media = r.value;
  else S.f.sort = r.value;
  S.rows = PAGE;
  pills();
  drawList();
  say(r.name === "media" ? told : "Sorted");
});
document.addEventListener("mousedown", (e) => {
  if (!$("acmenu").hidden && !e.target.closest(".acct")) menu(false);
});
$("bye").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("byeB").disabled) acts.stay();
});
$("byO").addEventListener("change", drawBye);
$("xl").addEventListener("keydown", (e) => {
  if (e.key === "Escape") acts.xlno();
});
$("cr").addEventListener("keydown", (e) => {
  if (e.key === "Escape") return crShut();
  if (e.key !== "Tab") return;
  const f = [...$("crM").querySelectorAll("a,button")];
  const a = document.activeElement;
  const to = e.shiftKey ? (a === f[0] || !f.includes(a)) && f.at(-1) : a === f.at(-1) && f[0];
  if (to) e.preventDefault(), to.focus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("acmenu").hidden) {
    menu(false);
    $("acctB").focus();
  }
});
$("q").addEventListener("input", () => {
  if (S.aw && (S.aw.end === "none" || S.aw.end === "gone")) awClear();
  if (S.ai !== "busy") S.ai = "idle";
  drawFind();
  openRecent();
});
$("q").addEventListener("focus", openRecent);
$("q").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("form").requestSubmit();
  }
});
$("form").addEventListener("focusout", (e) => {
  if (!$("form").contains(e.relatedTarget)) setTimeout(() => !$("form").contains(document.activeElement) && closeRecent(), 0);
});
// Keeps focus in the box while a row is pressed, so the list does not close first (Safari does not focus buttons).
$("recent").addEventListener("mousedown", (e) => e.preventDefault());
$("form").addEventListener("keydown", (e) => {
  if ($("recent").hidden) return;
  if (e.key === "Escape") {
    e.stopPropagation();
    return closeRecent();
  }
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const go = [...$("rcList").querySelectorAll(".recgo")];
  const at = go.indexOf(document.activeElement.closest(".rec")?.querySelector(".recgo"));
  const to = at + (e.key === "ArrowDown" ? 1 : -1);
  e.preventDefault();
  to < 0 ? $("q").focus() : go[Math.min(to, go.length - 1)].focus();
});
$("form").addEventListener("click", async (e) => {
  const t = e.target.closest("[data-ask]");
  if (t && S.ai !== "busy") {
    closeRecent();
    $("q").value = t.dataset.ask;
    return ask(t.dataset.ask);
  }
  const g = e.target.closest("[data-go]");
  if (g) return openHits(searches[g.dataset.go]);
  const x = e.target.closest("[data-forget]");
  if (x) {
    const h = searches[x.dataset.forget];
    searches = searches.filter((s) => s !== h);
    $("q").focus();
    openRecent();
    say(`${h.query} removed from recent`);
    await post("/api/searches/forget", { at: h.at }).catch(() => null);
  }
});
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (S.ai === "busy" || askCount(q.length).over) return;
  q ? ask(q) : $("q").focus();
});

// History bar: drag a handle to resize, the window to move, or the track to draw a new range. A click picks two years there.
$("plot").addEventListener("pointerdown", (e) => {
  if (e.button) return;
  e.preventDefault();
  const box = $("plot").getBoundingClientRect();
  const at = (x) => Math.max(0, Math.min(MON, ((x - box.left) / box.width) * MON));
  const m0 = at(e.clientX);
  const { a, b } = S.f;
  const g = e.target.closest(".grip");
  const mode = g ? g.id : e.target.id === "win" && ranged() ? "move" : "new";
  let moved = false;
  if (g) g.focus({ preventScroll: true });
  const mv = (ev) => {
    const m = at(ev.clientX);
    if (Math.abs(ev.clientX - e.clientX) > 3) moved = true;
    if (!moved) return;
    if (mode === "gA") setRange(Math.min(m, S.f.b - GAP), S.f.b);
    else if (mode === "gB") setRange(S.f.a, Math.max(m, S.f.a + GAP));
    else if (mode === "move") {
      const w = b - a;
      const n = Math.max(0, Math.min(MON - w, a + Math.round(m - m0)));
      setRange(n, n + w);
    } else setRange(Math.min(m, m0), Math.max(m, m0));
  };
  const up = () => {
    removeEventListener("pointermove", mv);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", up);
    if (!moved && mode === "new") {
      const n = Math.max(0, Math.min(MON - 24, Math.round(m0 - 12)));
      setRange(n, n + 24);
      moved = true;
    }
    if (moved) sayRange();
  };
  addEventListener("pointermove", mv);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
});
for (const id of ["gA", "gB"]) {
  $(id).addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -3, ArrowDown: -3, ArrowRight: 3, ArrowUp: 3, PageDown: -12, PageUp: 12, Home: -MON, End: MON }[e.key];
    if (!d) return;
    e.preventDefault();
    id === "gA" ? setRange(Math.min(S.f.a + d, S.f.b - GAP), S.f.b) : setRange(S.f.a, Math.max(S.f.b + d, S.f.a + GAP));
  });
}
$("word").addEventListener("input", arm);
$("veil").addEventListener("keydown", (e) => {
  if (e.key === "Escape") return acts.cancel();
  if (e.key === "Enter" && e.target.id === "word") {
    e.preventDefault();
    if (!$("remove").disabled) acts.remove();
  }
  if (e.key === "Tab") {
    const f = [...$("modal").querySelectorAll("input,button")].filter((x) => !x.disabled && x.getClientRects().length);
    const a = f[0];
    const z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) {
      e.preventDefault();
      z.focus();
    } else if (!e.shiftKey && document.activeElement === z) {
      e.preventDefault();
      a.focus();
    }
  }
});
$("veil").addEventListener("mousedown", (e) => {
  if (e.target === $("veil")) {
    e.preventDefault();
    acts.cancel();
  }
});

// ---- start and stay in step with the agent ----

// X sends the user back with ?x=… when signing in did not work.
function fromX() {
  const p = new URLSearchParams(location.search);
  const x = p.get("x");
  if (!x) return;
  history.replaceState(null, "", "/");
  const me = D.profile?.handle ?? "";
  S.xerr = {
    wrong: { title: "Wrong X account", text: `You signed in as @${p.get("as") ?? "another account"}, but this archive is @${me}. Sign out on x.com, then connect as @${me}.` },
    denied: { title: "Not connected", text: "You cancelled on X. Nothing changed." },
    failed: { title: "Could not connect", text: "X did not finish signing in. Try again." },
    key: { title: "No Client ID yet", text: `Ask ${AGENT} to set up removal.` },
  }[x] ?? null;
  if (S.xerr) toast(`${S.xerr.title}. ${S.xerr.text}`, true);
}

// What survives log out: selected posts and recent prompts.
const kept = (n, p) => (n || p ? `${n ? `${n} selected ${n === 1 ? "post" : "posts"}` : ""}${n && p ? " and " : ""}${p ? "recent prompts" : ""} ${n === 1 && !p ? "is" : "are"} saved for next time.` : "");
function shut(on) {
  document.querySelector(".shell").inert = on;
}

// The agent went away, or the app stopped answering. Removing pauses; picks and progress stay on the page.
function lose(on) {
  if (on === S.lost) return;
  S.lost = on;
  if (on && S.ai === "busy" && S.aw) {
    awEnd("gone");
    drawFind();
    return say(`${S.aw.agent} disconnected. Run /osoji again in your terminal. Nothing was removed.`);
  }
  if (on) {
    menu(false);
    closeRecent();
    if (!$("veil").hidden) closePopup();
    $("bye").hidden = true;
    if (!$("cr").hidden) crShut(), (crTold = 0); // this popup comes first; the other opens again after reconnecting
    tour.close();
    if (S.xw) S.xw = null;
    if (S.ai === "busy") S.ai = "idle";
    const n = selected().length;
    $("loT").textContent = on === "idle" ? `${Agent()} stopped listening` : `${Agent()} disconnected`;
    $("loS").textContent = qOn() ? (S.down ? `${fmt(Q.left)} are still in the queue. They go on after /osoji.` : Q.credits ? `${fmt(Q.left)} wait in the queue for X credits.` : `The queue keeps going, ${fmt(Q.left)} left.`) : n ? `Your ${n} selected ${n === 1 ? "post is" : "posts are"} still here.` : "Nothing was removed.";
    $("loH").textContent = on === "idle" ? `Go back to ${AGENT} and say \u201ckeep listening\u201d, or run` : `Go back to ${AGENT} and run`;
    $("reB").textContent = "Try again";
    $("reB").disabled = false;
    $("lost").hidden = false;
    shut(true);
    $("loT").focus();
    return say(`${$("loT").textContent}. ${$("loS").textContent}`);
  }
  $("lost").hidden = true;
  shut(false);
  toast(`${Agent()} is back.`);
}

// ---- "How it works" ----
const tour = createTour({
  $,
  svg,
  esc,
  say,
  shut,
  agent: () => AGENT,
  home: () => $(H[S.view]),
  shown() {
    if (!tourDue) return;
    tourDue = false;
    post("/api/setup", { tour: true }).catch(() => {});
  },
});
Object.assign(acts, tour.acts);
let tourDue = false; // not shown yet: opens once, after setup
/** Another popup is open or about to open: that one first. */
const tourBlocked = () => crBlocked() || !$("cr").hidden || !!S.xw || !!LIVE.agent?.gone || !!LIVE.agent?.idle;
/** The popups that open by themselves, most important first. */
function popups() {
  crCheck();
  if (tourDue && !tourBlocked()) tour.open();
}
/** Whether the video still has to open once. Before 0.3 the browser kept the answer: moved to the app's settings here. */
function tourAsk(state) {
  let seen = state.setup?.tour;
  try {
    if (!seen && localStorage.getItem("osoji-tour")) {
      seen = true;
      post("/api/setup", { tour: true }).then((res) => res.ok && localStorage.removeItem("osoji-tour"), () => {});
    }
  } catch {}
  tourDue = !seen;
}

// The last state from the app, for the setup steps.
let LIVE = {};
const connectX = () => !!window.open("/api/auth/login", "_blank");
const setupUI = createSetup({
  $,
  svg,
  esc,
  post,
  say,
  setLook,
  agent: () => AGENT,
  state: () => LIVE,
  profile: () => D.profile,
  counts: () => counts(),
  dryRun: () => !!D.dryRun,
  xGone: () => D.x?.lost === "gone",
  connectX,
  refresh: async () => {
    const res = await send("/api/live").catch(() => null);
    if (res?.ok) {
      LIVE = await res.json();
      apply(LIVE);
    }
  },
  finish: () => begin(LIVE, true),
});

async function load() {
  const state = await (await send("/api/state")).json();
  LIVE = state;
  prepare(state);
  if (state.cleanup) await clean.load();
  drawShell();
  // First run, or setup not finished: one step at a time. A day later the page opens at the same step.
  if (setupUI.active()) return setupUI.live();
  if (!state.items.length || !state.setup?.done) return setupUI.open(state.setup?.at, state.setup, false);
  begin(state);
}

/** The main page, after setup. */
function begin(state, fresh) {
  S.tab = sections().find((k) => counts()[k]) ?? "tweets";
  S.f = { a: 0, b: MON, media: "all", sort: "new" };
  pills();
  fromX();
  qAway = state.away ?? null;
  tourAsk(state);
  if (Q) {
    show("queue", !!fresh); // running, waiting or finished while the page was closed
    if (!state.agent?.gone && !state.agent?.idle) popups();
    newsLoad(state);
    return;
  }
  show("list", false);
  if (fresh) $("hList").focus();
  if (state.back) {
    const n = selected().length;
    toast(n ? `Welcome back. Your ${n} selected ${n === 1 ? "post is" : "posts are"} still here.` : searches.length ? "Welcome back. Your recent prompts are still here." : "Welcome back.");
  }
  popups();
  newsLoad(state);
}

let lastLive = "";
async function tick() {
  if (S.closed) return;
  const res = await send("/api/live").catch(() => null);
  if (S.closed) return;
  if (!res?.ok) {
    // Two misses in a row: the app stopped.
    if (++S.misses >= 2) {
      S.down = true; // osoji itself is gone, not only the agent
      if (S.view === "queue" && Q) return qDraw(); // the queue says so in place
      lose(true);
    }
    return;
  }
  S.misses = 0;
  if (S.down) (S.down = false), qDraw();
  const state = await res.json();
  // A new server (the agent ran /osoji again): reload for its new token. Picks are saved on disk.
  if (S.boot && state.boot !== S.boot) return location.reload();
  S.boot = state.boot;
  LIVE = state;
  if (state.agent?.name) AGENT = state.agent.name;
  awLive(state); // before lose(), so the last searches still show when the agent is gone
  // An agent that stopped listening can still be asked in its terminal, so only setup, which needs it, stops for that.
  lose(state.agent?.gone ? "gone" : state.agent?.idle && setupUI.active() ? "idle" : false);
  if (TW && !state.work) say(`${Agent()} finished`);
  TW = state.work ?? null;
  drawWork();
  $("q").placeholder = TW ? `${Agent()} is busy, results open here` : state.agent?.idle ? `Ask in ${AGENT}, results open here` : "What posts should I find?";
  if (state.loaded !== D.items.length) return load(); // the agent loaded an archive
  if (setupUI.active()) {
    apply(state);
    return setupUI.live();
  }
  // Signing in from the X tab did not work: the setup steps say why.
  if (S.xw === "x" && state.auth?.at >= S.xwAt && !state.x.connected) {
    S.xw = null;
    if (state.auth.error === "denied") toast("You cancelled on X. Nothing changed.", true);
    else setupUI.authFailed(state.auth.error);
  }
  const seen = JSON.stringify([state.marks, state.searches, state.suggestions, state.removed, state.x, state.queue, state.balance, state.max, state.view, state.cleanup]);
  if (seen === lastLive) return popups(), answered();
  lastLive = seen;
  if (S.hits) S.hits = state.searches.find((s) => s.at === S.hits.at) ?? S.hits;
  // Ticked tweets the server found already deleted on X (checked through X's public embed link).
  const already = state.removed.filter((k) => !removed.has(k) && marks[k]);
  const sorted = (state.cleanup ?? null) !== clean.stamp() && (await clean.load());
  apply(state);
  if (S.view === "cleanup") clean.draw();
  qDraw();
  if (already.length) toast(already.length === 1 ? "1 ticked post was already deleted on X. Hidden." : `${already.length} ticked posts were already deleted on X. Hidden.`);
  drawNav();
  if (S.view === "list") {
    const focus = document.activeElement;
    const list = JSON.stringify([state.searches, state.suggestions]);
    S.mode === "all" || S.mode === "sel" || (list === tick.list && !(sorted && S.mode === "clean")) ? sync() : drawList(true);
    tick.list = list;
    if (focus?.isConnected) focus.focus({ preventScroll: true });
    drawFind();
  }
  // Removals and the queue change who is on top: redraw only when the ranking changed.
  if (S.view === "people") {
    const sig = PCACHE?.sig;
    ranked(S.ptab);
    if (PCACHE.sig !== sig) drawPeople();
  }
  drawTop();
  popups();
  balNews();
  news();
  answered();
}

setLook(root.dataset.look || "light");
load().then(() => setInterval(tick, DEMO ? 300 : 2000));
