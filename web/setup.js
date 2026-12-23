// First-run setup: five steps, one screen at a time (look from design/osoji-prototype.html).
// The page never reads files: it asks the agent, which looks only in Downloads and Desktop or at a path the user gives.
// The page asks only for the X Client ID, never for API keys or the Client Secret.
const CALLBACK = "http://127.0.0.1:5317/api/auth/callback";
const STEPS = ["Get your archive", "Load your archive", "Set up removal", "Connect X", "Ready"];
const ICO = {
  here: "M3 5h18v14H3zM3 9.500h18",
  term: "M4 6l5 5-5 5M12 17h8",
  out: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  ok: "M4 12.500l5 5L20 6.500",
  no: "M6 6l12 12M18 6L6 18",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 7.800v.01",
  warn: "M12 4l9 16H3zM12 10v4M12 17v.01",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M19 5l-1.400 1.400M6.400 17.600L5 19",
  moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z",
  app: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.500 13v7M13 16.500h7",
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.500 9c-.5-1-1.500-1.500-2.500-1.500-1.500 0-2.500.8-2.500 2.200 0 3 5 1.600 5 4.600 0 1.400-1 2.200-2.500 2.200-1.200 0-2.200-.6-2.600-1.600M12 6v1.500M12 16.500V18",
  list: "M4 6h16M4 12h16M4 18h16",
};
// The walkthrough is a simple drawing, not a copy of X's screens.
const WALK = [
  ["Choose More", "More", 4],
  ["Choose Settings and privacy", "Settings and privacy", 3],
  ["Choose Your account", "Your account", 0],
  ["Choose Download an archive of your data", "Download an archive of your data", 2],
  ["Enter your password", "••••••••", 1],
  ["Choose Request archive. X needs about 24 hours", "Request archive", 2, "go"],
  ["Tomorrow: choose Download archive", "Download archive", 2, "go"],
  ["Leave the zip in Downloads or Desktop", "twitter-archive.zip", 1],
];
// Screens that wait for the agent or X are saved as the screen before them, so coming back never lands on a spinner.
const RESUME = { olook: "owhere", oload: "owhere", owait: "oconn" };

/**
 * h: helpers from app.js. $, svg, esc, post, say, setLook, agent() (its name), state() (the last /api/state or /api/live),
 * profile(), counts(), dryRun(), xGone() (the saved X app no longer exists), finish() (leave setup for the main page), connectX() (opens the X tab, false if blocked).
 */
export function createSetup(h) {
  const { $, svg, esc } = h;
  let at = "oask";
  let ticks = {};
  let later = false;
  let walk = false;
  let job = 0; // when the page last asked the agent or X for something
  let note = ""; // a problem to show on the current screen
  let WK = 0;
  let WP = false;
  let WT;

  const S = () => h.state();
  const loaded = () => (S().loaded ?? S().items?.length ?? 0) > 0;
  const client = () => !!S().x?.clientId;
  const xOn = () => !!S().x?.connected;
  const handle = () => h.profile()?.handle ?? "";
  const WHO = () => (handle() ? `@${esc(handle())}` : "your account");
  const SITE = () => (handle() ? `https://x.com/${esc(handle())}` : "https://x.com/your_handle");
  const AGENT = () => esc(h.agent()); // "Claude Code", "Codex" or "your agent"
  const Agent = () => AGENT()[0].toUpperCase() + AGENT().slice(1);

  const act = (a, t, c = "outline") => `<button class="btn ${c}" type="button" data-ob="${a}">${t}</button>`;
  const quiet = (a, t) => `<button class="plain blue" type="button" data-ob="${a}">${t}</button>`;
  const away = (u, t) => `<a class="btn outline" href="${u}" target="_blank" rel="noopener">${t}${svg(ICO.out, 16)}<span class="sr"> (opens in a new tab)</span></a>`;
  const copyB = (v, what) => `<button class="btn outline" type="button" data-copy="${v}" aria-label="Copy ${what}">Copy</button>`;
  const todo = (k, text, sub = "") => `<li><label><input class="box" type="checkbox" data-tick="${k}"${ticks[k] ? " checked" : ""}><span>${text}</span></label>${sub && `<div class="sub">${sub}</div>`}</li>`;
  const tip = (t, i = "info", c = "") => `<div class="note ${c}">${svg(ICO[i], 22)}<p>${t}</p></div>`;
  const row = (i, c, t, s = "", end = "") => `<li><span class="${c}">${i === "spin" ? '<span class="spin" style="display:block"></span>' : svg(ICO[i], 22)}</span><span class="stack"><strong>${t}</strong>${s && `<span class="muted small">${s}</span>`}</span>${end}</li>`;
  const DRY = () => (h.dryRun() ? tip("<strong>Dry run is on.</strong> You can go through every step, and nothing is deleted from X.", "info", "amber") : "");
  const fmt = (n) => n.toLocaleString("en-US");
  const vals = (pairs) => `<dl class="vals">${pairs.map(([t, v, copy]) => `<div class="val"><dt>${t}</dt><dd>${copy ? `<span class="mono">${v}</span>${copyB(v, copy)}` : v}</dd></div>`).join("")}</dl>`;
  const callback = () => `${vals([["Callback URL", CALLBACK, "callback URL"]])}<p class="muted small">It must match exactly. Use 127.0.0.1, not localhost.</p>`;
  // Long file names lose their middle, like Finder: twitter-2026-12-13…de20b5fd8969.zip. The full name is on hover and for screen readers.
  const fname = (n) =>
    n.length <= 36 ? esc(n) : `<span title="${esc(n)}"><span aria-hidden="true">${esc(n.slice(0, 18))}…${esc(n.slice(-16))}</span><span class="sr">${esc(n)}</span></span>`;
  const place = (p) => (/[\\/]Desktop[\\/]/.test(p) ? "On Desktop" : /[\\/]Downloads[\\/]/.test(p) ? "In Downloads" : "");

  // step, where things happen, title, lead, content, buttons (the first one is the main action)
  const OBS = {
    oask: { step: 1, where: "here", h: "Got your X archive?", lead: "It’s a zip file from X with your old posts and likes. osoji needs it to show them to you.", foot: () => act("yes", "Yes, I have the zip", "primary") + act("osteps", "No, show me how") },
    osteps: {
      step: 1,
      where: "x",
      h: "Ask X for your archive",
      lead: "X needs about 24 hours to prepare it. Ask today, come back tomorrow.",
      body: () => `<h2 id="td1">Today, on x.com</h2><ol class="todo" aria-labelledby="td1">${todo("a1", "Open x.com and choose <strong>More</strong>", away("https://x.com", "Open x.com"))}${todo("a2", "Choose <strong>Settings and privacy</strong>")}${todo("a3", "Choose <strong>Your account</strong>")}${todo("a4", "Choose <strong>Download an archive of your data</strong>")}${todo("a5", "Enter your password")}${todo("a6", "Choose <strong>Request archive</strong>")}</ol>
      <div><button class="btn outline" type="button" data-ob="walk" id="walkB" aria-expanded="${walk}" aria-controls="walk">${svg("M8 5l11 7-11 7z", 16)}${walk ? "Hide the walkthrough" : "Watch how"}</button></div><div id="walk"${walk ? "" : " hidden"}></div>
      <h2 id="td2">About 24 hours later</h2><ol class="todo" aria-labelledby="td2">${todo("b1", "X emails you. Go back to the same place and choose <strong>Download archive</strong>")}${todo("b2", "Leave the zip in <strong>Downloads</strong> or <strong>Desktop</strong>")}${todo("b3", "Come back here. If this page is closed, run:", `<div class="cmd"><code class="code">/osoji</code>${copyB("/osoji", "the /osoji command")}</div>`)}</ol>
      <p class="muted">You can close this page while you wait.</p>`,
      foot: () => act("owhere", "I have the zip now", "primary"),
    },
    owalk: { like: "osteps" },
    owhere: {
      step: 2,
      where: "here",
      h: "Where is your zip?",
      lead: () => `${Agent()} can look in your Downloads and Desktop folders. It looks nowhere else.`,
      body: () => `<div class="obbtns">${act("look", "Look in Downloads and Desktop", "primary")}</div><div class="orline">or</div>
      <form class="obform" data-form="path" novalidate><label class="field" for="obI">Path to the zip</label><input class="input" id="obI" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="obH obE"><p class="muted small" id="obH">For example: ~/Downloads/twitter-2026-12-01.zip</p><p class="err" id="obE" role="alert"></p><div><button class="btn outline" type="submit">Use this path</button></div></form>
      ${tip(`Posts that ${AGENT()} reads are sent to its AI provider.`)}`,
      foot: () => quiet("osteps", "I don’t have the zip yet"),
    },
    olook: {
      step: 2,
      where: "term",
      h: "Looking for your archive",
      lead: "This page moves on by itself.",
      body: () => `<ul class="sumup">${row("spin", "", "Downloads and Desktop", `${Agent()} is checking these two folders`)}</ul>${tip(`If ${AGENT()} asks for permission, allow it in the terminal.`, "term")}`,
      foot: () => act("owhere", "Cancel"),
    },
    opick: {
      step: 2,
      where: "here",
      h: "Which archive is yours?",
      lead: "These look like X archives. The newest one is picked for you.",
      body: () =>
        `<div class="picks" role="radiogroup" aria-label="Archives found">${(S().found?.found ?? [])
          .map((f, i) => {
            const name = f.path.split(/[\\/]/).pop();
            return `<label class="pick"><input class="rnat" type="radio" name="zip" value="${i}"${i ? "" : " checked"}><span class="rad"><span class="rdot"></span></span><span class="stack"><strong>${fname(name)}</strong><span class="muted small">${[place(f.path), i ? "" : "newest", f.kind === "folder" ? "unzipped folder" : ""].filter(Boolean).join(", ")}</span></span></label>`;
          })
          .join("")}</div>`,
      foot: () => act("load", "Load this archive", "primary") + quiet("owhere", "Mine isn’t here"),
    },
    oload: {
      step: 2,
      where: "term",
      h: "Loading your archive",
      lead: () => `${Agent()} is reading the zip on your computer. Keep the terminal open.`,
      body: () => `<ul class="sumup">${row("spin", "", "Reading posts, replies, reposts and likes")}</ul><p class="muted">Direct messages, emails and IP addresses are skipped.</p>`,
      foot: () => act("owhere", "Cancel"),
    },
    oloaded: {
      step: 2,
      where: "here",
      h: "Your archive is loaded",
      lead: () => `Here is what osoji found for ${WHO()}.`,
      body: () => {
        const c = h.counts();
        return `<dl class="tiles">${[["Posts", c.tweets], ["Replies", c.replies], ["Reposts", c.retweets], ["Likes", c.likes]].map(([a, b]) => `<div class="tile"><dt>${a}</dt><dd>${fmt(b ?? 0)}</dd></div>`).join("")}</dl>`;
      },
      foot: () => act("next3", "Continue", "primary") + quiet("owhere", "Load another archive"),
    },
    onozip: {
      step: 2,
      where: "here",
      bad: true,
      h: "No X archive found",
      lead: () => `${Agent()} looked in Downloads and Desktop, and nowhere else.`,
      body: () => `<ul class="sumup">${row("info", "dim", "Still waiting for X?", "X emails you when the zip is ready")}${row("info", "dim", "Saved somewhere else?", "Move it to Downloads, or give the path")}</ul>`,
      foot: () => act("look", "Look again", "primary") + act("path", "Give the path") + quiet("osteps", "How to get the archive"),
    },
    onotx: {
      step: 2,
      where: "here",
      bad: true,
      h: "That zip isn’t an X archive",
      lead: () => `${S().loading?.file ? fname(S().loading.file) : "That file"} has no X posts inside. Nothing was loaded.`,
      body: () => tip("Use the zip exactly as X gave it to you."),
      foot: () => act("owhere", "Choose another zip", "primary") + quiet("osteps", "How to get the archive"),
    },
    osetup: {
      step: 3,
      where: "here",
      h: "Do you want to remove posts too?",
      lead: "You can search and pick posts without this. To remove them, X needs two things from you.",
      body: () => `<ul class="sumup">${row("app", "dim", "Your own X app", "It gives osoji permission to remove your posts")}${row("coin", "dim", "Credits, paid to X", "About $0.01 per removal, $0.015 to undo a repost")}</ul>`,
      foot: () => act("oconsole", "Set up now", "primary") + act("later", "Later"),
    },
    oconsole: {
      step: 3,
      where: "console",
      h: "Create your X app",
      lead: "Do these four things at console.x.com. Keep this page open beside it.",
      body: () =>
        `${h.xGone() ? tip("Your old X app no longer exists. The new Client ID replaces the saved one.", "warn", "amber") : ""}<ol class="todo">${todo("c1", `Sign in as ${WHO()} and <strong>create an app</strong>`, away("https://console.x.com", "Open console.x.com"))}${todo("c2", "<strong>Buy credits</strong>. About $0.01 per removal, $0.015 to undo a repost")}${todo(
          "c3",
          "Open <strong>User authentication settings</strong> and enter:",
          `${vals([["App permissions", "Read and write"], ["Type of app", "Native app"], ["Callback URL", CALLBACK, "callback URL"], ["Website URL: your X profile", SITE(), "website URL"]])}<p class="muted small">The callback URL must match exactly. Use 127.0.0.1, not localhost.</p>`,
        )}${todo("c4", "Open <strong>Keys and Tokens</strong> and copy the <strong>Client ID</strong>")}</ol>`,
      foot: () => act("oclient", "I copied the Client ID", "primary") + act("later", "Later"),
    },
    oclient: {
      step: 3,
      where: "here",
      h: "Paste your Client ID",
      lead: "It tells X which app is asking. osoji needs only this one value.",
      body: () => `<form class="obform" id="cidF" data-form="cid" novalidate><label class="field" for="obI">Client ID</label><input class="input" id="obI" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="obH obE"><p class="muted small" id="obH">It stays on this computer.</p><p class="err" id="obE" role="alert"></p></form>
      <ul class="sumup">${row("ok", "good", "Client ID: paste it", "It is not secret")}${row("no", "nope", "API keys and Client Secret: never paste them", "Not here, and not in the terminal chat")}</ul>`,
      foot: () => '<button class="btn primary" type="submit" form="cidF">Save and continue</button>' + act("later", "Later") + quiet("oconsole", "Back to the X app steps"),
    },
    oconn: {
      step: 4,
      where: "here",
      h: "Connect your X account",
      lead: () => `X opens in a new tab. Sign in as ${WHO()} and approve osoji.`,
      body: () => tip("Use the same account as your archive. Otherwise X can’t remove the posts."),
      foot: () => act("conn", "Connect X", "primary") + act("later", "Later"),
    },
    owait: {
      step: 4,
      where: "x",
      h: "Waiting for X",
      lead: "Approve osoji in the X tab. This page moves on by itself.",
      body: () => `<ul class="sumup">${row("spin", "", "Waiting for your approval", "In the X tab")}</ul>`,
      foot: () => act("conn", "Open the X tab again", "primary") + act("oconn", "Cancel") + quiet("ofail", "X shows an error"),
    },
    ook: { step: 4, where: "here", good: true, h: () => `Connected as ${WHO()}`, lead: "osoji can now remove posts, but only the ones you pick and confirm.", foot: () => act("oready", "Continue", "primary") },
    ofail: {
      step: 4,
      where: "console",
      bad: true,
      h: "X refused the sign-in",
      lead: "Most often the callback URL in your X app doesn’t match the one osoji uses. Nothing was removed.",
      body: () => `<h2 id="fx">Fix it at console.x.com</h2><ol class="todo" aria-labelledby="fx">${todo("f1", "Open <strong>User authentication settings</strong>", away("https://console.x.com", "Open console.x.com"))}${todo("f2", "Replace the callback URL with this one:", callback())}${todo("f3", "Check that the type of app is <strong>Native app</strong>")}${todo("f4", "Save, then try again here")}</ol>`,
      foot: () => act("conn", "Try again", "primary") + act("later", "Later"),
    },
    // Not in the prototype: the user signed in to X as someone else. osoji kept nothing and cancelled that sign-in on X.
    owrong: {
      step: 4,
      where: "x",
      bad: true,
      h: "That’s a different X account",
      lead: () => `You signed in as @${esc(S().auth?.as ?? "another account")}, but this archive belongs to ${WHO()}. osoji can only remove posts from the account in the archive, so it didn’t keep that sign-in.`,
      body: () => `<ol class="todo">${todo("w1", `On x.com, switch to ${WHO()}, or sign out first`, away("https://x.com", "Open x.com"))}${todo("w2", "Come back here and connect again")}</ol>${tip("Nothing was removed.")}`,
      foot: () => act("conn", "Connect again", "primary") + act("later", "Later"),
    },
    oready: {
      step: 5,
      where: "here",
      good: true,
      h: "You’re ready",
      lead: "Search, pick posts and practise removing them.",
      body: () => `<ul class="sumup">${row("ok", "good", "Archive loaded", WHO())}${row("ok", "good", "X connected", WHO())}</ul>${DRY()}`,
      foot: () => act("browse", "Browse my posts", "primary"),
    },
    olater: {
      step: 5,
      where: "here",
      good: true,
      h: "You can start browsing",
      lead: "Search and pick posts now. Your picks stay when you set up removal later.",
      body: () => `<ul class="sumup">${row("ok", "good", "Archive loaded", WHO())}${row("info", "dim", "Removal not set up", "You need it only to remove posts", act("next3", "Set up"))}</ul>${DRY()}`,
      foot: () => act("browse", "Browse my posts", "primary"),
    },
  };
  const WHERE = { here: ["here", "This page"], term: ["term", () => `${Agent()}, in your terminal`], x: ["out", "x.com"], console: ["out", "console.x.com"] };
  const SPOT = { here: "You’re on this page", term: () => `${Agent()} is working`, x: "Do this on x.com", console: "Do this at console.x.com" };
  const val = (v) => (typeof v === "function" ? v() : v || "");

  // Steps open only once the ones they need are done.
  const reach = (n) => n < 3 || (n === 3 ? loaded() : n === 4 ? client() : loaded());
  const stepTo = (n) => [null, "oask", loaded() ? "oloaded" : "owhere", client() ? "oconsole" : "osetup", xOn() ? "ook" : "oconn", xOn() ? "oready" : "olater"][n];
  function stepB(t, n, now) {
    const done = [now > 1 || loaded(), loaded(), client(), xOn(), false][n - 1];
    const can = reach(n);
    const on = n === now;
    return `<li><button class="obstep${on ? " on" : ""}${done ? " ok" : ""}" type="button" data-step="${n}"${on ? ' aria-current="step"' : ""}${can ? "" : ' aria-disabled="true"'}><span class="obn" aria-hidden="true">${done && !on ? svg(ICO.ok, 18) : n}</span><span class="stack"><strong><span class="sr">Step ${n}: </span>${t}</strong>${done && !on ? '<span class="sr"> Done</span>' : can ? "" : '<span class="sr"> Not open yet</span>'}</span></button></li>`;
  }

  // A step that needs something not done yet goes back to where that thing is done.
  function fix(id) {
    const o = OBS[OBS[id]?.like || id];
    if (!o) return loaded() ? "oloaded" : "oask";
    if (o.step >= 3 && !loaded()) return "oask";
    if (["oconn", "owait", "ofail", "owrong", "ook"].includes(id) && !client()) return "osetup";
    if (["oconn", "owait"].includes(id) && xOn()) return "ook";
    if (id === "ook" && !xOn()) return "oconn";
    if (id === "oready" && !xOn()) return "olater";
    return id;
  }

  const save = () => h.post("/api/setup", { at: RESUME[at] ?? at, ticks, later }).catch(() => null);

  function go(id, focus = true) {
    clearTimeout(WT);
    const o = OBS[OBS[id].like || id];
    if (id !== at) note = ""; // a problem belongs to the screen it was shown on
    at = id;
    walk = id === "owalk";
    document.querySelector(".shell").hidden = $("closed").hidden = true;
    $("ob").hidden = false;
    const look = document.documentElement.dataset.look === "dark";
    const head = `<div class="obhead"><span class="where${o.where === "here" ? "" : " away"}">${svg(ICO[WHERE[o.where][0]], 18)}${val(SPOT[o.where])}</span>${o.bad ? `<span class="badge warnb">${svg(ICO.warn, 28)}</span>` : o.good ? `<span class="big">${svg(ICO.ok, 28)}</span>` : ""}<h1 tabindex="-1" id="obT">${val(o.h)}</h1><p class="lead">${val(o.lead)}</p></div>`;
    const warn = note ? tip(note, "warn", "amber") : "";
    $("ob").className = "ob";
    $("ob").innerHTML = `<nav class="obnav" aria-label="Setup steps"><div class="obtop"><div class="logo">${document.querySelector(".nav .logo").innerHTML}</div><button class="iconb" type="button" data-ob="looks" id="obLook" aria-label="${look ? "Light mode" : "Dark mode"}">${svg(look ? ICO.sun : ICO.moon, 24)}</button></div><ol class="obsteps">${STEPS.map((t, i) => stepB(t, i + 1, o.step)).join("")}</ol><p class="obcount" aria-hidden="true">Step ${o.step} of ${STEPS.length}: ${STEPS[o.step - 1]}</p>${loaded() && o.step < 5 ? `<button class="look" type="button" data-ob="browse">${svg(ICO.list, 24)}<span>Browse my posts</span></button>` : ""}</nav><main class="obmain">${head}${warn}${val(o.body)}<div class="obbtns">${o.foot()}</div></main><aside class="obside" aria-label="Where things happen"><div class="panel"><h2>Where things happen</h2><ul class="who">${[
      ["here", "Shows the next step"],
      ["term", "Loads your archive"],
      ["x", "Gives you the archive, asks for approval"],
      ["console", "Lets osoji remove posts"],
    ]
      .map(([k, d]) => `<li${k === o.where ? ' class="on" aria-current="true"' : ""}>${svg(ICO[WHERE[k][0]], 20)}<span class="stack"><strong>${val(WHERE[k][1])}</strong><span class="muted small">${d}</span></span></li>`)
      .join("")}</ul></div></aside>`;
    document.title = `Step ${o.step} of ${STEPS.length}: ${$("obT").textContent} · osoji`;
    if (walk) {
      WK = 0;
      WP = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      walkDraw();
    } else scrollTo(0, 0);
    if (focus) (walk ? $("walkB") : $("obT")).focus({ preventScroll: true });
    save();
  }
  const show = (id, focus) => go(fix(id), focus);
  const problem = (t) => {
    note = t;
    go(at);
  };
  const obErr = (t) => {
    $("obE").textContent = t;
    $("obI").setAttribute("aria-invalid", "true");
    $("obI").focus();
  };
  const notListening = () => `${Agent()} isn’t listening. Go back to the terminal and run <strong>/osoji</strong>, then try again.`;

  // Ask the agent to do something; the answer arrives with the next poll.
  async function askAgent(url, body, wait) {
    note = "";
    const res = await h.post(url, body).catch(() => null);
    if (res?.status === 409) return problem(notListening());
    if (!res?.ok) {
      const e = await res?.json().catch(() => null);
      return url.endsWith("load") && $("obI") ? obErr(e?.error ?? "That didn’t work. Try again.") : problem(e?.error ?? "osoji isn’t answering. Is it still running?");
    }
    job = Date.now() - 1000;
    go(wait);
  }

  const OBA = {
    yes: () => show(loaded() ? "oloaded" : "owhere"),
    look: () => askAgent("/api/setup/find", {}, "olook"),
    load: () => {
      const pick = document.querySelector('input[name="zip"]:checked');
      askAgent("/api/setup/load", { pick: Number(pick?.value ?? 0) }, "oload");
    },
    path: () => {
      go("owhere");
      $("obI").focus();
    },
    next3: () => show(xOn() ? "oready" : client() ? "oconn" : "osetup"),
    later: () => {
      later = true;
      go("olater");
    },
    conn: () => {
      note = "";
      job = Date.now() - 1000;
      if (!h.connectX()) return problem("Your browser blocked the X tab. Allow pop-ups for this page, then try again.");
      go("owait");
    },
    walk: () => {
      const y = scrollY;
      go(walk ? "osteps" : "owalk", false);
      if (!walk) scrollTo(0, y);
      else $("walkB").scrollIntoView({ block: "start" });
      $("walkB").focus({ preventScroll: true });
    },
    looks: () => {
      h.setLook(document.documentElement.dataset.look === "dark" ? "light" : "dark", true);
      go(at, false);
      $("obLook").focus();
    },
    wplay: () => {
      if (!WP && WK === WALK.length - 1) WK = 0;
      WP = !WP;
      walkDraw("wplay");
    },
    wback: () => {
      WP = false;
      WK = Math.max(0, WK - 1);
      walkDraw("wback", true);
    },
    wnext: () => {
      WP = false;
      WK = Math.min(WALK.length - 1, WK + 1);
      walkDraw("wnext", true);
    },
    browse: async () => {
      await h.post("/api/setup", { done: true, at: RESUME[at] ?? at, later: later || !xOn() }).catch(() => null);
      close();
      h.finish();
    },
  };

  function walkDraw(focus, told) {
    clearTimeout(WT);
    const [t, label, spot, goes] = WALK[WK];
    const last = WK === WALK.length - 1;
    const old = document.querySelector(".wcur");
    const from = old ? old.style.top : "";
    $("walk").innerHTML = `<div class="walk" role="group" aria-label="Walkthrough"><div class="wstage" role="img" aria-label="Drawing: ${t}"><div class="wbar"><i></i><i></i><i></i><span>${last ? "Downloads" : "x.com"}</span></div><div class="wrows">${[38, 52, 44, 60, 34].map((w, i) => (i === spot ? `<div class="wrow hit ${goes || ""}">${label}</div>` : `<div class="wrow"><b style="width:${w}%"></b></div>`)).join("")}</div><span class="wcur" style="top:${from || "200px"}"><svg class="icon" width="26" height="26" viewBox="0 0 24 24" fill="currentColor" stroke="#8b98a5" stroke-width="1.500" aria-hidden="true"><path d="M4 2l15 11-6.500 1L9 21z"></path></svg></span></div>
    <div class="wcap"><div class="dots" aria-hidden="true">${WALK.map((_, i) => `<span class="dot${i <= WK ? " on" : ""}"></span>`).join("")}</div><p><span class="muted">${WK + 1} of ${WALK.length}</span> <strong>${t}</strong></p><div class="btns"><button class="btn outline" type="button" data-ob="wplay">${WP ? "Pause" : last ? "Play again" : "Play"}</button><button class="btn outline" type="button" data-ob="wback"${WK ? "" : " disabled"}>Back</button><button class="btn outline" type="button" data-ob="wnext"${last ? " disabled" : ""}>Next</button></div></div></div>`;
    const c = document.querySelector(".wcur");
    void c.offsetTop;
    c.style.top = 50 + spot * 40 + 14 + "px";
    if (goes) c.style.left = "30%";
    if (focus) {
      const b = document.querySelector(`[data-ob=${focus}]`);
      (b.disabled ? document.querySelector("[data-ob=wplay]") : b).focus({ preventScroll: true });
    }
    if (told) h.say(`${WK + 1} of ${WALK.length}. ${t}`);
    if (WP)
      WT = setTimeout(() => {
        const f = document.activeElement?.dataset.ob;
        const k = f && f[0] === "w" && f !== "walk" ? f : "";
        if (last) WP = false;
        else WK++;
        walkDraw(k);
      }, 3000);
  }

  // If the browser blocks copying, select the text so the shortcut works.
  async function copyText(b) {
    let ok = true;
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
    } catch {
      ok = false;
      const n = b.parentElement.querySelector(".mono,.code");
      const r = document.createRange();
      r.selectNodeContents(n);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }
    const t = ok ? "Copied" : /Mac|iPhone|iPad/.test(navigator.platform) ? "Press ⌘C" : "Press Ctrl+C";
    b.textContent = t;
    h.say(t);
    setTimeout(() => (b.textContent = "Copy"), 2500);
  }

  $("ob").addEventListener("click", (e) => {
    const c = e.target.closest("[data-copy]");
    if (c) return copyText(c);
    const s = e.target.closest("[data-step]");
    if (s) {
      const n = +s.dataset.step;
      return reach(n) ? show(stepTo(n)) : h.say("Not open yet");
    }
    const b = e.target.closest("[data-ob]");
    if (!b) return;
    const a = b.dataset.ob;
    OBA[a] ? OBA[a]() : show(a);
  });
  $("ob").addEventListener("change", (e) => {
    const t = e.target.dataset.tick;
    if (!t) return;
    ticks[t] = e.target.checked;
    save();
  });
  $("ob").addEventListener("input", (e) => {
    if (e.target.id !== "obI") return;
    $("obE").textContent = "";
    e.target.removeAttribute("aria-invalid");
  });
  $("ob").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = $("obI").value.trim();
    if (e.target.dataset.form === "path") {
      if (!v) return obErr("Enter the path to your zip.");
      if (!/\.zip$/i.test(v)) return obErr("This path doesn’t end in .zip. Check it and try again.");
      return askAgent("/api/setup/load", { path: v }, "oload");
    }
    if (!v) return obErr("Paste your Client ID first.");
    const res = await h.post("/api/x/client-id", { id: v }).catch(() => null);
    if (!res?.ok) return obErr((await res?.json().catch(() => null))?.error ?? "osoji isn’t answering. Is it still running?");
    await h.refresh();
    show("oconn");
  });

  function close() {
    clearTimeout(WT);
    $("ob").hidden = true;
    $("ob").innerHTML = "";
    document.title = "osoji";
    document.querySelector(".shell").hidden = false;
  }

  return {
    active: () => !$("ob").hidden,
    /** Opens setup at a saved or given step. */
    open(id, saved = {}, focus = true) {
      ticks = saved.ticks ?? ticks;
      later = saved.later ?? later;
      show(id ?? "oask", focus);
    },
    /** Called with every poll: moves on when the agent or X has answered. */
    live() {
      if ($("ob").hidden) return;
      const s = S();
      if (at === "olook" && s.found?.at >= job) return go(s.found.found.length ? "opick" : "onozip");
      if (at === "oload" && s.loading?.at >= job) {
        if (s.loading.ok && loaded()) return go("oloaded");
        if (s.loading.ok) return; // the page is still reading the new archive
        if (s.loading.missing) {
          go("owhere");
          return obErr("osoji can’t find a file at that path. Check it and try again.");
        }
        return go("onotx");
      }
      if (at === "owait" && xOn()) return go("ook");
      if (at === "owait" && s.auth?.at >= job) {
        if (s.auth.error === "wrong") return go("owrong");
        if (s.auth.error !== "denied") return go("ofail");
        go("oconn");
        return problem("You cancelled on X. Nothing changed.");
      }
      if ((at === "olook" || at === "oload") && s.listening === false && s.agent?.gone) problem(notListening());
    },
    /** Signing in from the main page did not work: show why here. */
    authFailed(error) {
      job = 0;
      show(error === "wrong" ? "owrong" : "ofail");
    },
  };
}
