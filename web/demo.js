// Demo mode (/?demo=1): the page talks to this made-up server instead of osoji, so nothing real is read and nothing reaches X.
// It exists to record the "How it works" video: see marketing/tour-kit.

// The same posts as samplePosts in marketing/tour-kit/app-tour.json (a test checks it).
export const SAMPLE = [
  ["Third coffee today. Send help.", "2019-03-14", 3, 12],
  ["Shipping the new release tonight.", "2024-08-14", 10, 40],
  ["Coffee is a personality, right?", "2016-05-14", 1, 4],
  ["Hot take: tabs over spaces.", "2015-02-14", 2, 9],
  ["Tried a new coffee place. 4/10, would not return.", "2021-10-14", 1, 2],
  ["Reading list for the weekend is too long again.", "2022-01-14", 5, 18],
  ["Morning run, then coffee, then emails. In that order.", "2018-07-14", 2, 6],
  ["Good docs are a gift to your future self.", "2023-04-14", 8, 31],
].map(([text, day, retweets, likes], i) => ({ id: `demo${i}`, section: "tweets", text, date: `${day}T09:00:00.000Z`, url: "#", likes, retweets, media: [] }));

const COFFEE = SAMPLE.filter((d) => /coffee/i.test(d.text)).map((d) => `tweets:${d.id}`);
const SEARCH_MS = 900; // the agent's search shows
const ANSWER_MS = 1800; // its answer opens
const EACH_MS = 1700; // one simulated removal

/** A made-up osoji. Returns a stand-in for fetch(); now is the clock, for tests. */
export function demoServer(now = Date.now) {
  const boot = now();
  let marks = {};
  let ask = null;
  let queue = null; // { keys, at }
  const removed = [];

  /** The queue as osoji would report it, worked out from the time that passed. */
  const queueNow = () => {
    if (!queue) return null;
    const total = queue.keys.length;
    const done = Math.min(total, Math.floor((now() - queue.at) / EACH_MS));
    for (const key of queue.keys.slice(0, done)) if (!removed.includes(key)) removed.push(key);
    const keys = queue.keys.slice(done);
    return { keys, now: keys[0] ?? null, left: keys.length, done, gone: 0, failed: [], unexplained: 0, credits: null, kinds: keys.length ? [{ kind: "posts", left: keys.length, until: null, cap: false }] : [], paused: false, at: queue.at, end: keys.length ? null : queue.at + total * EACH_MS };
  };
  const state = () => {
    const q = queueNow();
    const since = ask ? now() - ask.at : -1;
    return {
      app: "osoji",
      boot,
      listening: true,
      agent: { name: "Claude Code", gone: false, idle: false },
      items: SAMPLE,
      loaded: SAMPLE.length,
      profile: { name: "Sample User", handle: "sample" },
      marks: { ...marks },
      searches: since >= ANSWER_MS ? [{ ask: ask.id, query: "Posts about coffee", prompt: ask.text, keys: COFFEE, at: "demo" }] : [],
      steps: { ask: ask?.id ?? 0, steps: since >= SEARCH_MS ? [{ query: "coffee", found: COFFEE.length }] : [] },
      suggestions: { items: {} },
      removed: [...removed],
      queue: q,
      balance: null,
      max: 50,
      dryRun: true,
      connected: true,
      x: { connected: true, handle: "sample", clientId: true, checking: false, lost: null, checked: null },
      setup: { ticks: {}, done: true, tour: true },
      found: null,
      loading: null,
      auth: null,
    };
  };
  const reply = (url, body) => {
    switch (url) {
      case "/api/removed":
        return { items: [] };
      case "/api/marks":
        for (const k of body.remove ?? []) delete marks[k];
        for (const k of body.add ?? []) marks[k] = "you";
        return { marks: { ...marks } };
      case "/api/ask":
        ask = { id: (ask?.id ?? 0) + 1, text: body.text, at: now() };
        return { id: ask.id };
      case "/api/queue/add": {
        const left = queueNow()?.keys ?? [];
        const add = body.keys.filter((k) => !left.includes(k));
        queue = { keys: [...left, ...add], at: now() };
        for (const k of add) delete marks[k];
        return { added: add.length, queue: queueNow(), marks: { ...marks } };
      }
      case "/api/queue/close":
      case "/api/queue/stop":
        queue = null;
        return { queue: null, marks: { ...marks } };
      default:
        return { ok: true, ...state() };
    }
  };
  return async (url, options = {}) => new Response(JSON.stringify(reply(url, JSON.parse(options.body || "{}"))), { status: 200, headers: { "content-type": "application/json" } });
}
