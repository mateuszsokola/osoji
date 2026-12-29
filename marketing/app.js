// Runs the real page (web/) inside a scene, with a made-up server and a clock the scene controls.
// Nothing reaches osoji or X. Sample data only. render.sh serves web/ at the root, like osoji does.
//   const app = await App.mount(hostElement, state)   state: overrides for /api/state
//   await app.to(t)      moves the page's clock to t seconds (timers and polls run in order)
//   app.state            what the page sees on its next poll; app.on[url] = (body) => reply for a POST
const BASE = Date.UTC(2026, 11, 21, 10, 0, 0);
const settle = () => new Promise((r) => setTimeout(r, 0));

/** Replaces the clock, timers, fetch and window.open inside the page. Runs before the page's own code. */
function shim(base) {
  const Real = Date;
  let now = base;
  let id = 1;
  const jobs = new Map();
  window.Date = class extends Real {
    constructor(...a) {
      a.length ? super(...a) : super(now);
    }
    static now() {
      return now;
    }
  };
  const add = (f, ms, every) => (jobs.set(id, { f, at: now + ms, every }), id++);
  window.setTimeout = (f, ms = 0) => add(f, Math.max(0, ms));
  // The page polls every 2 s; in a short GIF the answer should show at once.
  window.setInterval = (f, ms) => add(f, ms === 2000 ? 200 : ms, ms === 2000 ? 200 : ms);
  window.clearTimeout = window.clearInterval = (n) => jobs.delete(n);
  window.advance = async (to, settle) => {
    for (;;) {
      const next = [...jobs].filter(([, j]) => j.at <= base + to).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [n, j] = next;
      now = Math.max(now, j.at);
      j.every ? (j.at += j.every) : jobs.delete(n);
      j.f();
      for (let i = 0; i < 3; i++) await settle();
    }
    now = base + to;
  };
  window.fetch = async (url, o = {}) => new Response(JSON.stringify(parent.App.current.answer(url, o)), { status: 200, headers: { "content-type": "application/json" } });
  window.open = () => ({});
  localStorage.setItem("tc-look", "dark");
  localStorage.setItem("osoji-tour", "1");
  localStorage.setItem("osoji-bg", "1");
}

window.App = {
  current: null,
  async mount(host, state) {
    const app = {
      state: { app: "osoji", boot: "demo", listening: true, agent: { name: "Claude Code", gone: false, idle: false }, marks: {}, searches: [], steps: { ask: 0, steps: [] }, suggestions: { items: {} }, removed: [], queue: null, balance: null, items: [], profile: {}, max: 50, dryRun: false, x: { connected: true, handle: "sampleuser", clientId: true, checking: false, lost: null, checked: null }, setup: { ticks: {}, done: true }, found: null, loading: null, auth: null, ...state },
      on: {},
      cleanup: null, // what the agent sorted; state.cleanup is its stamp
      answer(url, o) {
        if (url === "/api/removed") return { items: [] };
        if (url === "/api/cleanup") return this.cleanup;
        if (o.method !== "POST") return { ...this.state, loaded: this.state.items.length, connected: this.state.x.connected };
        const body = JSON.parse(o.body || "{}");
        if (url === "/api/marks") {
          for (const k of body.remove ?? []) delete this.state.marks[k];
          for (const k of body.add ?? []) this.state.marks[k] = "you";
          return { marks: this.state.marks };
        }
        return this.on[url]?.(body) ?? { ok: true };
      },
      async to(t) {
        await this.win.advance(Math.round(t * 1000), settle);
        await settle();
      },
      $: (sel) => app.win.document.querySelector(sel),
    };
    App.current = app;
    const f = document.createElement("iframe");
    f.style.cssText = "border:0;display:block;transform-origin:0 0";
    host.append(f);
    app.frame = f;
    app.win = f.contentWindow;
    const html = (await (await fetch("/web/index.html")).text()).replace("<head>", `<head><script>(${shim})(${BASE})</script><style>*,*::before,*::after{transition:none!important;animation:none!important}html{scrollbar-width:none}.nav{scrollbar-width:none!important}</style>`);
    const d = f.contentDocument;
    d.open();
    d.write(html);
    d.close();
    // The page's modules load over HTTP: wait until it has drawn the main view or a setup step.
    while (!app.$("#nsel")?.textContent && !app.$("#obT")) await new Promise((r) => setTimeout(r, 50));
    for (let i = 0; i < 20; i++) await settle();
    return app;
  },
  /** Shows the page at a given size inside the host. */
  size(app, w, h, scale) {
    Object.assign(app.frame.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${scale})` });
    app.scale = scale;
  },
};

// ---- sample data ----
const TEXTS = ["Shipping a small side project this weekend.", "Coffee first, code later.", "Hot take: most meetings could be a short doc.", "Finally fixed the bug. It was a typo.", "New laptop day.", "Reading more books this year. Week one: done.", "Wrote a tiny script that saves me an hour a week.", "Long walk, no phone. Recommended.", "Tabs or spaces? Yes.", "My code works and I have no idea why.", "Deleted 400 lines today. Best commit in months.", "Learning to cook one new thing a week."];
const CRYPTO = [["Bought the top again. This time it's different.", "2022-01-15", 4], ["Down 80% but still holding.", "2022-06-18", 1], ["If you're not in crypto by now, good luck catching up.", "2021-04-14", 1], ["Sold my car for a JPEG. No regrets.", "2021-08-22", 0], ["Bitcoin to 500k by Christmas. Screenshot this.", "2021-10-02", 2], ["Explained DeFi to my family at dinner. They left.", "2021-11-09", 4], ["My portfolio is a rollercoaster with no brakes.", "2022-05-11", 3], ["Who needs a pension when you have a cold wallet?", "2021-05-03", 0]];
const FRIENDS = ["sample_ana", "sample_dev", "sample_leo"];
// Busy years and quiet ones, like a real account.
const wave = (x) => x + 0.035 * Math.sin(x * 21) + 0.012 * Math.sin(x * 57);
function sampleItems() {
  const items = [];
  const day = (i, n) => new Date(Date.UTC(2026, 10, 28) - clamp(wave(i / n)) * 10 * 365 * 864e5).toISOString();
  const add = (section, id, text, date, likes = 0, more = {}) => items.push({ id: String(id), section, text, date, url: `https://x.com/i/status/${id}`, likes, retweets: likes > 9 ? 2 : 0, media: [], ...more });
  for (let i = 0; i < 2106; i++) add("tweets", 10000 + i, TEXTS[i % 12], day(i, 2106), (i * 7 + 5) % 32);
  CRYPTO.forEach(([text, date, likes], i) => add("tweets", 90000 + i, text, `${date}T09:00:00.000Z`, likes));
  for (let i = 0; i < 5227; i++) {
    const who = i % 41 === 0 ? FRIENDS[0] : i % 67 === 0 ? FRIENDS[1] : i % 83 === 0 ? FRIENDS[2] : `sample_${i % 900}`;
    add("replies", 20000 + i, `@${who} ${TEXTS[(i + 3) % 12]}`, day(i, 5227), i % 5, { replyTo: who });
  }
  for (let i = 0; i < 149; i++) add("retweets", 30000 + i, `RT @sample_dev: ${TEXTS[i % 12]}`, day(i, 149), 0, { author: { name: "Sample Dev", handle: "sample_dev" } });
  for (let i = 0; i < 1884; i++) add("likes", 40000 + i, TEXTS[(i + 5) % 12], day(i, 1884));
  return items;
}
const SAMPLE = { name: "Sample User", handle: "sampleuser" };
