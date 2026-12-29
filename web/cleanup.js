// The Cleanup view: how the agent sorted the posts, and Your call. One reason opens the normal list (S.mode "clean" in app.js).
// The user's Keep and Remove are saved on the server. Nothing here ticks a post or sends it to the queue.
const OK = "M5 12.500l4.500 4.500L19 7.500";
const Q = "M9.500 9a2.500 2.500 0 1 1 3.500 2.300c-.6.3-1 .9-1 1.600V14M12 17.500v.1";
const LOCK = "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3";
const DOWN = "M12 4v11M7.500 10.500L12 15l4.500-4.500M5 19h14";
const BACK = "M11 5l-7 7 7 7M4 12h16";
const CHEV = "M6 9l6 6 6-6";
const FOUND = 20;
export const CLEAN = "M4 20l7-7M14 4l6 6-7 7-6-6zM15.500 2.500l6 6";

/** One CSV cell. A text that a spreadsheet would run as a formula gets a quote mark in front. */
export const cell = (v) => {
  const t = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
};

export function createCleanup({ $, svg, esc, fmt, many, cost, say, post, by, gone, queued, card, sections, one, bin, agent, onPick, open, ask }) {
  let C = null; // what the server sent, or null
  let screen = "overview";
  let shown = ""; // the reason whose examples are open
  let last = []; // what Z takes back
  let f = { q: "", reason: "", year: "", n: FOUND };
  let drawn = "";

  const mine = (k) => C.picks[k];
  const place = (k) => (C ? (mine(k) ?? (C.remove[k] ? "remove" : C.call[k] ? "call" : C.kept.has(k) ? "keep" : null)) : null);
  const reasonOf = (k) => C.remove[k]?.reason ?? C.call[k]?.reason ?? C.own;
  const why = (k) => C.remove[k]?.why || C.call[k]?.why || "";
  const here = (k) => by(k) && !gone(k);
  const every = () => [...new Set([...Object.keys(C.remove), ...Object.keys(C.call), ...C.keep])].filter(here);
  const inReason = (r) => every().filter((k) => place(k) === "remove" && reasonOf(k) === r);
  const left = () => (C ? every().filter((k) => place(k) === "remove" && !queued(k)) : []); // what can still be picked, as everywhere
  const calls = () => Object.keys(C.call).filter(here).sort((a, b) => !!C.call[b].urgent - !!C.call[a].urgent || by(b).date.localeCompare(by(a).date));
  const open1 = () => calls().filter((k) => place(k) === "call" && !queued(k));
  const cut = (t, n = 160) => (t.length > n ? `${t.slice(0, n).trimEnd()}\u2026` : t);
  const flat = (k) => by(k).text.replace(/\s+/g, " ");
  const likes = (d) => (d.section === "likes" ? "" : d.likes == null ? "Likes not known" : `${fmt(d.likes)} like${d.likes === 1 ? "" : "s"}`);
  const groups = (keys, of) => {
    const m = new Map();
    for (const k of keys) m.set(of(k), [...(m.get(of(k)) ?? []), k]);
    return m;
  };
  const bar = (n, max) => `<span class="clbar" aria-hidden="true"><span style="width:${(n / max) * 100}%"></span></span>`;
  const meta = (parts) => `<span class="clwhy">${parts.filter(Boolean).map((p) => `<span>${esc(p)}</span>`).join('<span aria-hidden="true">\u00b7</span>')}</span>`;

  function panels(id) {
    const rows = (m) => {
      const max = Math.max(...[...m.values()].map((v) => v.length));
      return `<ul class="clyears">${[...m].map(([k, v]) => `<li><span>${k}</span>${bar(v.length, max)}<span>${fmt(v.length)}</span></li>`).join("")}</ul>`;
    };
    const go = left();
    if (!go.length) return "";
    const years = new Map([...groups(go, (k) => by(k).iso.slice(0, 4))].sort());
    const g = groups(go, (k) => by(k).section);
    const kinds = new Map(Object.entries(sections).filter(([s]) => g.has(s)).map(([s, name]) => [name, g.get(s)]));
    return `<section class="panel" aria-labelledby="clY${id}"><h2 id="clY${id}">To remove, by year</h2>${rows(years)}<p class="muted small">Years with none are left out.</p></section><section class="panel" aria-labelledby="clK${id}"><h2 id="clK${id}">To remove, by kind</h2>${rows(kinds)}</section>`;
  }

  function nextStep() {
    const c = open1();
    const urgent = c.filter((k) => C.call[k].urgent);
    const who = C.agent || agent();
    if (c.length)
      return `<h2 id="clN">Check ${many(c.length)} first</h2><p>${esc(who)} wasn\u2019t sure about ${c.length === 1 ? "this one" : "these"}. Decide before you remove anything.</p>${
        urgent.length
          ? `<p class="strong">${fmt(urgent.length)} ${urgent.length === 1 ? "is" : "are"} urgent: ${urgent.length === 1 ? "it" : "they"} may show private or security details.</p><ul class="clurg">${urgent.slice(0, 5).map((k) => `<li>${svg(LOCK, 18)}<span>\u201c${esc(cut(flat(k), 120))}\u201d \u00b7 ${by(k).shown}</span></li>`).join("")}${urgent.length > 5 ? `<li>${svg(LOCK, 18)}<span>and ${fmt(urgent.length - 5)} more</span></li>` : ""}</ul>`
          : ""
      }<div class="btns"><button class="btn primary" type="button" data-act="clcall" id="clGo">Check ${many(c.length)}</button></div>`;
    const top = reasons().find((r) => r.left.length);
    if (!top) return `<h2 id="clN">Nothing left to remove</h2><p>Everything here is kept, in the queue or already removed.</p>`;
    return `<h2 id="clN">Now pick what goes</h2><p>Open a reason, tick the posts you agree with, then press Remove.</p><div class="btns"><button class="btn primary" type="button" data-act="clreason" data-r="${esc(top.name)}" id="clGo">Open ${esc(top.name)}, ${many(top.left.length)}</button></div>`;
  }

  const reasons = () =>
    [...groups(every().filter((k) => place(k) === "remove"), reasonOf)]
      .map(([name, keys]) => ({ name, keys, left: keys.filter((k) => !queued(k)), what: C.reasons[name] ?? (name === C.own ? "Posts you sent here from Your call" : "") }))
      .sort((a, b) => b.left.length - a.left.length);

  function overview() {
    const go = left();
    const rs = reasons();
    const max = Math.max(1, ...rs.map((r) => r.left.length));
    const n = every().length;
    const who = esc(C.agent || agent());
    const day = new Date(C.at);
    const list = rs
      .map((r) => {
        const on = shown === r.name;
        const rp = r.left.filter((k) => k.startsWith("retweets:")).length;
        const wait = r.keys.length - r.left.length;
        const line = [r.what, rp && rp < r.left.length ? rp === 1 ? "1 of them a repost" : `${fmt(rp)} of them reposts` : "", wait ? `${fmt(wait)} in the queue` : ""].filter(Boolean).join(" \u00b7 ");
        return `<li class="clr"><div class="clrtop"><span class="stack"><strong>${esc(r.name)}</strong><span class="muted small">${esc(line)}</span></span><span class="clrn">${fmt(r.left.length)}</span></div>${bar(r.left.length, max)}
        <div class="clrrow"><span class="muted small">About ${cost(r.left)} to remove</span><span class="grow"></span><button class="link" type="button" aria-expanded="${on}" data-act="clex" data-r="${esc(r.name)}">${on ? "Hide" : "Show"} examples<span class="sr"> for ${esc(r.name)}</span></button><button class="btn outline sbtn" type="button" data-act="clreason" data-r="${esc(r.name)}">Open ${many(r.left.length)}<span class="sr">: ${esc(r.name)}</span></button></div>${
          on ? `<ul class="clex">${r.keys.slice(0, 3).map((k) => `<li class="quote"><span class="qt2">${esc(flat(k))}</span>${meta([why(k), by(k).shown, likes(by(k))])}</li>`).join("")}</ul>` : ""
        }</li>`;
      })
      .join("");
    const tile = (icon, name, count) => `<div class="tile"><dt>${svg(icon, 18)}${name}</dt><dd>${fmt(count)}</dd></div>`;
    const opt = (v, now) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(v)}</option>`;
    const years = [...new Set(every().map((k) => by(k).iso.slice(0, 4)))].sort().reverse();
    return `<div class="clhead"><span class="stack"><h1 id="hClean" tabindex="-1">Cleanup</h1><span class="muted small">You asked: \u201c${esc(C.title)}\u201d</span><span class="muted small">Sorted by ${who} on ${day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${day.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span></span><button class="btn outline sbtn" type="button" data-act="clcsv">${svg(DOWN, 18)}Download CSV</button></div>
    <div class="clwrap">
      <section class="clsec" aria-labelledby="clA"><h2 class="sr" id="clA">The answer</h2><dl class="tiles cltiles">${tile(OK, "Keep", every().filter((k) => place(k) === "keep").length)}${tile(bin, "Remove", go.length)}${tile(Q, "Your call", open1().length)}</dl>
        <p class="clsum">${who} read ${many(C.read ?? n)}.${go.length ? ` Removing ${go.length === 1 ? "it" : `all ${fmt(go.length)}`} would cost about ${cost(go)}.` : ""}</p></section>
      <section class="now clnext" aria-labelledby="clN">${nextStep()}</section>
      <section class="clsec" aria-labelledby="clF"><h2 id="clF">Find a post</h2><div class="clfind" role="search"><label class="sr" for="clQ">Search all sorted posts</label><input class="input" id="clQ" type="search" autocomplete="off" placeholder="Search all ${fmt(n)} sorted posts" value="${esc(f.q)}"><label class="sr" for="clR">Reason</label><span class="clselw"><select class="input clsel" id="clR"><option value="">Any reason</option>${rs.map((r) => opt(r.name, f.reason)).join("")}</select>${svg(CHEV, 18)}</span><label class="sr" for="clYr">Year</label><span class="clselw"><select class="input clsel" id="clYr"><option value="">Any year</option>${years.map((y) => opt(y, f.year)).join("")}</select>${svg(CHEV, 18)}</span></div><div id="clHits">${hits()}</div></section>
      ${rs.length ? `<section class="clsec" aria-labelledby="clW"><h2 id="clW">Why posts go</h2><p class="muted">${many(go.length)}, ${rs.length} ${rs.length === 1 ? "reason" : "reasons"}. Open a reason and tick the ones you agree with.</p><ul class="clreasons">${list}</ul></section>` : ""}
      ${C.limits.length ? `<section class="note cllim" aria-labelledby="clL"><span>${svg(Q, 20)}</span><div><h2 id="clL">What ${esc(C.agent || "your agent")} could not check</h2><ul>${C.limits.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div></section>` : ""}
      <div class="clside clsideinl">${panels("i")}</div>
    </div>`;
  }

  function found() {
    const q = f.q.trim().toLowerCase();
    if (!q && !f.reason && !f.year) return null;
    return every().filter((k) => (!q || by(k).text.toLowerCase().includes(q)) && (!f.reason || (place(k) === "remove" && reasonOf(k) === f.reason)) && (!f.year || by(k).iso.startsWith(f.year)));
  }
  function hits() {
    const all = found();
    if (!all) return "";
    const row = (k) => {
      const p = place(k);
      const now = queued(k) ? "In the queue" : p === "remove" ? `Remove: ${reasonOf(k)}` : p === "keep" ? "Keep" : "Your call";
      const to = p === "keep" ? "remove" : "keep";
      return `<li class="quote clhit"><span class="qt2">${esc(flat(k))}</span><span class="clhrow">${meta([now, by(k).shown, likes(by(k))])}${queued(k) || p === "call" ? "" : `<button class="link" type="button" data-act="clmove" data-k="${k}" data-to="${to}">Move to ${to === "keep" ? "Keep" : "Remove"}<span class="sr">: ${esc(cut(flat(k), 50))}</span></button>`}</span></li>`;
    };
    return `<p class="muted small clfn">${all.length ? `${many(all.length)} found` : "No posts match"}</p><ul class="clex">${all.slice(0, f.n).map(row).join("")}</ul>${all.length > f.n ? `<button class="btn outline sbtn clfm" type="button" data-act="clfindmore">Show ${Math.min(FOUND, all.length - f.n)} more</button>` : ""}`;
  }

  function call() {
    const all = calls();
    const todo = open1();
    const cur = todo[0];
    const item = (k) => {
      const d = by(k);
      const c = C.call[k];
      const p = place(k);
      if (queued(k)) return `<li class="cldone">${svg(bin, 20)}<strong>In the queue</strong><span class="grow">\u201c${esc(flat(k))}\u201d</span></li>`;
      if (p !== "call") return `<li class="cldone">${svg(p === "keep" ? OK : bin, 20)}<strong>${p === "keep" ? "Keep" : "Remove"}</strong><span class="grow">\u201c${esc(flat(k))}\u201d</span><button class="link" type="button" data-act="clundo" data-k="${k}">Undo<span class="sr">: ${esc(cut(flat(k), 50))}</span></button></li>`;
      const key = (t) => (k === cur ? ` <span class="kbd" aria-hidden="true">${t}</span>` : "");
      const name = `<span class="sr">: ${esc(cut(flat(k), 50))}</span>`;
      return `<li class="clcall${k === cur ? " cur" : ""}" data-k="${k}">${c.urgent ? `<span class="clurgtag">${svg(LOCK, 16)}Urgent</span>` : ""}${card(d)}
        <span class="muted small cllikes">${[one[d.section], likes(d)].filter(Boolean).join(" \u00b7 ")}</span>
        <p class="clunsure">${svg(Q, 20)}<span><strong>Why unsure:</strong> ${esc(c.why)}</span></p>
        <div class="clchoice"><button class="btn outline" type="button" data-act="clkeepit" data-k="${k}">${svg(OK, 18)}Keep${name}${key("K")}</button><button class="btn remove" type="button" data-act="clgo" data-k="${k}">${svg(bin, 18)}Remove${name}${key("R")}</button></div></li>`;
    };
    const done = all.length - todo.length;
    return `<div class="phead"><button class="backb" type="button" data-act="clback" aria-label="Back to the cleanup overview">${svg(BACK, 22)}</button><h1 class="ptitle" id="hClean" tabindex="-1">Your call</h1></div>
    <div class="clsub"><div class="clprog"><p><strong>${fmt(todo.length)} left</strong> of ${fmt(all.length)}.${todo.length ? " Nothing is chosen for you." : " All decided."}</p><span class="track" aria-hidden="true"><span class="fill" style="display:block;width:${(done / (all.length || 1)) * 100}%"></span></span></div>
      ${todo.some((k) => C.call[k].urgent) ? `<p class="muted small clfirst">${svg(LOCK, 14)}<span>Urgent posts come first. They may show private or security details.</span></p>` : ""}
      <p class="muted small stip">Keys: <span class="kbd">K</span> keep \u00b7 <span class="kbd">R</span> remove \u00b7 <span class="kbd">Z</span> undo</p></div>
    <ol class="clcalls">${all.map(item).join("")}</ol>
    ${todo.length ? "" : `<div class="clmore"><button class="btn primary" type="button" data-act="clback">Back to Cleanup</button></div>`}
    <p class="clmore">Remove only adds a post to the list to remove. Nothing goes until you confirm.</p>`;
  }

  const empty = () =>
    `<div class="clhead"><h1 id="hClean" tabindex="-1">Cleanup</h1></div><div class="center"><div class="stack gap"><p class="title">No cleanup yet</p><p class="muted">Ask ${esc(agent())} to go through your posts, for example for a professional profile. What to keep and what to remove shows here.</p></div><button class="btn primary" type="button" data-act="clask">Ask ${esc(agent())}</button></div>`;

  /** Draws the view. The focus and what is typed in the search stay. */
  function draw(force) {
    const html = !C ? empty() : screen === "call" ? call() : overview();
    if (html === drawn && !force) return;
    drawn = html;
    const a = document.activeElement;
    const box = $("clV");
    const had = box.contains(a) || $("clSide").contains(a);
    const at = had && { id: a.id, act: a.dataset.act, k: a.dataset.k, r: a.dataset.r, sel: a.id === "clQ" && [a.selectionStart, a.selectionEnd] };
    box.innerHTML = html;
    $("clSide").innerHTML = C && screen === "overview" ? panels("") : "";
    if (!at) return;
    const same = (at.id && $(at.id)) || [...box.querySelectorAll("[data-act]")].find((b) => b.dataset.act === at.act && b.dataset.k === at.k && b.dataset.r === at.r);
    (same || $("hClean")).focus({ preventScroll: true });
    if (at.sel && same) same.setSelectionRange(...at.sel);
  }

  async function load() {
    const res = await fetch("/api/cleanup").catch(() => null);
    if (!res?.ok) return false;
    take(await res.json());
    return true;
  }
  function take(c) {
    if (c?.id !== C?.id) (screen = "overview"), (shown = ""), (last = []), (f = { q: "", reason: "", year: "", n: FOUND });
    C = c && { ...c, kept: new Set(c.keep) };
  }
  /** Keep, Remove, or null to take it back. */
  async function pick(k, to, note = true) {
    const was = mine(k) ?? null;
    const res = await post("/api/cleanup/pick", { key: k, to }).catch(() => null);
    if (!res?.ok) return say("osoji isn\u2019t answering. Nothing changed."), false;
    const b = await res.json();
    take(b.cleanup);
    if (note) last.push([k, was]);
    onPick(b);
    return true;
  }
  async function decide(k, to, byKey) {
    if (!k || place(k) !== "call" || queued(k)) return;
    if (!(await pick(k, to))) return;
    const n = open1().length;
    say(`${to === "keep" ? "Kept" : "Added to the list to remove"}. ${n ? `${n} left` : "All decided"}`);
    const next = $("clV").querySelector(".clcall.cur");
    if (!byKey) (next?.querySelector(`[data-act=${to === "keep" ? "clkeepit" : "clgo"}]`) || $("hClean")).focus({ preventScroll: true });
    next?.scrollIntoView({ block: "nearest" });
  }
  async function undo(k) {
    if (!(await pick(k, null, false))) return;
    last = last.filter(([x]) => x !== k);
    say("Taken back");
    [...$("clV").querySelectorAll(".clcall")].find((li) => li.dataset.k === k)?.scrollIntoView({ block: "nearest" });
  }

  function csv() {
    const rows = every().map((k) => {
      const d = by(k);
      const p = place(k);
      return [k, sections[d.section], d.iso, { keep: "Keep", remove: "Remove", call: "Your call" }[p], p === "remove" ? reasonOf(k) : "", why(k), d.likes ?? "", d.url, d.text].map(cell).join(",");
    });
    const text = ["post,kind,date,decision,reason,why,likes,link,text", ...rows].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv" })); // the mark in front lets Excel read accents
    a.download = `osoji-cleanup-${C.at.slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    say("CSV saved to your downloads");
  }

  $("clV").addEventListener("input", (e) => {
    if (!["clQ", "clR", "clYr"].includes(e.target.id)) return;
    f = { q: $("clQ").value, reason: $("clR").value, year: $("clYr").value, n: FOUND };
    $("clHits").innerHTML = hits();
    drawn = "";
    const n = found()?.length;
    if (n !== undefined) say(n ? `${many(n)} found` : "No posts match");
  });

  return {
    load,
    draw,
    left,
    stamp: () => C?.stamp ?? null,
    has: () => !!C,
    screen: () => screen,
    go(s) {
      screen = s;
    },
    why,
    /** The rows of one reason: what is still to remove, plus those kept while this list is open. */
    rows: (r, kept) => every().filter((k) => reasonOf(k) === r && (place(k) === "remove" || kept.has(k))),
    what: (r) => C?.reasons[r] ?? "",
    pick,
    /** Undo of "Keep this": back to its reason, also for a post that came from Your call. */
    unkeep: (k) => pick(k, C.remove[k] ? null : "remove", false),
    keep: OK,
    back: BACK,
    /** K, R and Z on the current card. */
    key(e) {
      const k = e.key.toLowerCase();
      if (k === "z") return last.length ? void pick(...last.pop(), false).then((ok) => ok && say("Taken back")) : say("Nothing to take back");
      if (k === "k" || k === "r") return void decide(open1()[0], k === "k" ? "keep" : "remove", true);
    },
    acts: {
      clcall: () => open("call"),
      clback: () => open("overview"),
      clex(b) {
        shown = shown === b.dataset.r ? "" : b.dataset.r;
        draw();
      },
      clkeepit: (b) => decide(b.dataset.k, "keep"),
      clgo: (b) => decide(b.dataset.k, "remove"),
      clundo: (b) => undo(b.dataset.k),
      async clmove(b) {
        if (await pick(b.dataset.k, b.dataset.to)) say(`Moved to ${b.dataset.to === "keep" ? "Keep" : "Remove"}`);
      },
      clfindmore() {
        f.n += FOUND;
        $("clHits").innerHTML = hits();
      },
      clcsv: csv,
      clask: ask,
    },
  };
}
