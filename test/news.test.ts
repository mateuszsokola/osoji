import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { decode } from "@toon-format/toon";
import { fixture, poster } from "./fixture.ts";

// Lists and suggestions the agent sends for an ask in the terminal, in the real page: needs a local Chrome (or CHROME=<path>).
// Chrome reaches 127.0.0.1 only, and removal is a dry run.
const CHROME = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const opts = { skip: CHROME ? false : "no Chrome on this computer" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let chrome: ChildProcess;
let profile: string;
let devtools: string;
before(async () => {
  if (!CHROME) return;
  profile = mkdtempSync(path.join(tmpdir(), "tc-chrome-"));
  chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  devtools = await new Promise((resolve, reject) => {
    let log = "";
    chrome.stderr!.on("data", (d) => {
      const port = /127\.0\.0\.1:(\d+)/.exec((log += d))?.[1];
      if (port) resolve(`http://127.0.0.1:${port}`);
    });
    chrome.once("exit", () => reject(new Error(`Chrome did not start: ${log}`)));
  });
});
after(async () => {
  if (!chrome) return;
  const ended = new Promise((r) => chrome.once("exit", r));
  chrome.kill();
  await ended;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** osoji with one sample post and a listening agent. files: what an earlier run left in the data folder. */
async function osoji(files: Record<string, unknown> = {}) {
  const { dir, env } = fixture();
  const vars: Record<string, string> = { ...env, NO_OPEN: "1", PORT: String(20000 + Math.floor(Math.random() * 20000)) };
  const url = `http://127.0.0.1:${vars.PORT}`;
  mkdirSync(env.DATA_DIR);
  const put = (name: string, value: unknown) => writeFileSync(path.join(env.DATA_DIR, `${name}.json`), JSON.stringify(value));
  put("setup", { ticks: {}, done: true, tour: true });
  put("agent", { seen: 0, heard: Date.now(), pid: process.pid, name: "Claude Code" });
  for (const [name, value] of Object.entries(files)) put(name, value);
  let server: ChildProcess;
  const start = async () => {
    server = spawn(process.execPath, ["src/cli.ts", "server"], { env: vars, stdio: ["ignore", "ignore", "pipe"] });
    await new Promise((r) => server.stderr!.once("data", r));
  };
  const stop = async () => {
    const ended = new Promise((r) => server.once("exit", r));
    server.kill();
    await ended;
  };
  await start();
  const cli = (...args: string[]) => execFileSync(process.execPath, ["src/cli.ts", ...args], { env: vars });
  return { url, cli, put, vars, start, stop, restart: async () => (await stop(), await start()), end: async () => (await stop(), rmSync(dir, { recursive: true, force: true })) };
}

const connect = async (url: string) => {
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  return ws;
};

/** Opens the page in its own window, so pages do not hide each other. sees: what the user has in front of them. */
async function open(url: string) {
  const browser = await connect(((await (await fetch(`${devtools}/json/version`)).json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl);
  const made = new Promise<string>((r) => browser.addEventListener("message", (e) => r(JSON.parse(String(e.data)).result.targetId), { once: true }));
  browser.send(JSON.stringify({ id: 1, method: "Target.createTarget", params: { url, newWindow: true } }));
  const id = await made;
  browser.close();
  const ws = await connect(`${devtools.replace("http", "ws")}/devtools/page/${id}`);
  let n = 0;
  const run = <T>(expression: string) =>
    new Promise<T>((resolve) => {
      const call = ++n;
      const hear = (e: MessageEvent) => {
        const m = JSON.parse(String(e.data));
        if (m.id !== call) return;
        ws.removeEventListener("message", hear);
        resolve(m.result?.result?.value);
      };
      ws.addEventListener("message", hear);
      ws.send(JSON.stringify({ id: call, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
    });
  type Sees = { list: string; message: string; view: string };
  const sees = () =>
    run<Sees>(`(() => {
      const at = (id) => document.getElementById(id);
      const seen = (e) => !!e && e.offsetParent !== null;
      return { list: at("hList")?.textContent ?? "", message: seen(at("toast")) ? at("toast").textContent : "", view: [...document.querySelectorAll("main [data-view]")].find((e) => !e.hidden)?.dataset.view ?? "" };
    })()`);
  const until = async (ok: (s: Sees) => boolean, what: string) => {
    for (let i = 0; i < 60; i++) {
      const s = await sees();
      if (s && ok(s)) return s;
      await wait(100);
    }
    assert.fail(`${what}. The page shows ${JSON.stringify(await sees())}`);
  };
  await until((s) => s.view === "list" || s.view === "queue", "the page loads");
  /** After the next poll: nothing opened by itself, nothing offered. */
  const quiet = async (what: string) => {
    await wait(3000);
    const s = await sees();
    assert.deepEqual([s.list, s.message], ["Posts", ""], what);
  };
  const close = async () => (ws.close(), void (await fetch(`${devtools}/json/close/${id}`)));
  return { run, until, quiet, close };
}

// What the page shows for each view: the heading, or the list under the ask box.
const VIEW = `(() => {
  const view = [...document.querySelectorAll("main [data-view]")].find((e) => !e.hidden)?.dataset.view;
  if (view !== "list") return view;
  return document.getElementById("recent").hidden ? document.getElementById("hList").textContent : "Recent: " + document.getElementById("rcT").textContent;
})()`;

const old = (at: string) => ({ searches: [{ query: "old list", keys: ["tweets:10"], at }], suggestions: { items: { "tweets:10": "Says little" }, at } });
// Paused, so it still has work when the page opens.
const QUEUE = { items: [{ key: "tweets:11" }], done: 0, gone: 0, failed: [], wait: {}, paused: true, at: Date.now() };

describe("news from the terminal", { concurrency: true }, () => {
  test("a list sent before the page loads opens once, also after a reload or a restart", opts, async () => {
    const app = await osoji();
    try {
      app.cli("show", "older one", "tweets:10");
      app.cli("show", "crypto", "tweets:10");
      let page = await open(app.url);
      await page.until((s) => s.list === "Results for crypto", "the newest list opens");
      await wait(300);
      await page.close();
      page = await open(app.url);
      await page.quiet("a reload does not open it again");
      await page.close();
      await app.restart();
      page = await open(app.url);
      await page.quiet("nor does a new osoji");
      app.cli("show", "live one", "tweets:10");
      await page.until((s) => s.list === "Results for live one", "a list sent while the page is open opens, as before");
      app.cli("show", "second live one", "tweets:10");
      await page.until((s) => /found “second live one”.*Show/.test(s.message) && s.list === "Results for live one", "over open results it is offered, as before");
      await page.close();
    } finally {
      await app.end();
    }
  });

  test("suggestions sent before the page loads open once, and the newest of both wins", opts, async () => {
    const app = await osoji();
    try {
      app.cli("show", "crypto", "tweets:10");
      app.cli("suggest", "tweets:10=Says little");
      let page = await open(app.url);
      await page.until((s) => s.list === "Suggested by AI", "suggestions open");
      await wait(300);
      await page.close();
      page = await open(app.url);
      await page.quiet("a reload opens neither again");
      await page.close();
    } finally {
      await app.end();
    }
  });

  test("an osoji tab in the background does not use up a list: the tab in front still opens it", opts, async () => {
    const app = await osoji();
    const look = (v: string) => `Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "${v}" }); document.dispatchEvent(new Event("visibilitychange"))`;
    try {
      const behind = await open(app.url);
      await behind.run(look("hidden"));
      app.cli("show", "crypto", "tweets:10");
      await behind.until((s) => s.list === "Results for crypto", "the tab behind gets it first");
      await wait(300);
      let front = await open(app.url);
      await front.until((s) => s.list === "Results for crypto", "the tab in front opens it too");
      await front.close();
      app.cli("show", "nfts", "tweets:10");
      await behind.until((s) => /found “nfts”/.test(s.message), "offered behind");
      await behind.run(look("visible"));
      await wait(300);
      front = await open(app.url);
      await front.quiet("once the user looked at that tab, it is not news any more");
      await front.close();
      await behind.close();
    } finally {
      await app.end();
    }
  });

  for (const [name, send, says] of [
    ["list", ["show", "crypto", "tweets:10"], /Claude Code found “crypto”.*Show/],
    ["suggestions", ["suggest", "tweets:10=Says little"], /Claude Code suggested posts.*Show/],
  ] as const)
    test(`${name} sent before the page loads on the Queue: a Show message waits on the list`, opts, async () => {
      const app = await osoji({ queue: QUEUE });
      const back = `document.querySelector('[data-view=queue] [data-act=home]').click()`;
      try {
        app.cli(...send);
        let page = await open(app.url);
        await wait(2500);
        assert.equal(await page.run("document.querySelector('[data-view=queue]').hidden"), false, "the Queue stays open");
        await page.close();
        page = await open(app.url); // never seen, so it still counts as new
        await page.run(back);
        await page.until((s) => says.test(s.message) && s.list === "Posts", "the message is there");
        await wait(300);
        await page.close();
        page = await open(app.url);
        await page.run(back);
        await page.quiet("offered once is enough");
        await page.close();
      } finally {
        await app.end();
      }
    });

  test("a list sent before the page loads waits behind the first tour", opts, async () => {
    const app = await osoji({ setup: { ticks: {}, done: true } });
    try {
      app.cli("show", "crypto", "tweets:10");
      const page = await open(app.url);
      await page.until((s) => /found “crypto”.*Show/.test(s.message) && s.list === "Posts", "offered, not opened");
      await page.close();
    } finally {
      await app.end();
    }
  });

  test("lists from before the update, and answers to asks from the page, do not pop up", opts, async () => {
    const app = await osoji(old("2026-12-01T10:00:00.000Z"));
    try {
      let page = await open(app.url);
      await page.quiet("old lists stay in Recent");
      await page.close();
      app.cli("show", "asked on the page", "tweets:10", "--ask", "7");
      page = await open(app.url);
      await page.quiet("an answer to an ask from the page stays in Recent");
      await page.close();
    } finally {
      await app.end();
    }
  });

  test("open_view: each view opens once, says what is in it, and changes nothing", opts, async () => {
    const app = await osoji({ marked: { "tweets:10": "ai" } });
    const go = (view: string) => decode(app.cli("open", "--view", view).toString()) as any;
    try {
      const page = await open(app.url);
      const shows = async (what: string) => {
        for (let i = 0; i < 40; i++) {
          if ((await page.run(VIEW)) === what) return;
          await wait(100);
        }
        assert.fail(`${what}, but the page shows ${await page.run(VIEW)}`);
      };
      const r = go("selected");
      assert.deepEqual([r.view, r.count, r.cost_to_remove, r.url, r.copy], ["selected", 1, "about $0.01", `${app.url}/#selected`, "dry run: nothing is deleted on X"]);
      await shows("Selected");
      assert.equal(await page.run("document.activeElement.id"), "hList", "focus is on the heading, so Enter removes nothing");
      assert.equal(go("removed").count, 0);
      await shows("removed");
      assert.equal(go("queue").count, 0);
      await shows("queue");
      assert.equal(await page.run("document.querySelector('#qV .title').textContent"), "Nothing in the queue");
      assert.equal(go("suggested").count, 0);
      await shows("Suggested by AI");
      assert.equal(go("recent").count, 0);
      await shows("Recent: Nothing in Recent yet. Try asking");
      assert.equal(go("posts").count, 1);
      await shows("Posts");
      const live = (await (await fetch(`${app.url}/api/live`)).json()) as any;
      assert.deepEqual([live.marks, live.queue, live.removed], [{ "tweets:10": "ai" }, null, []], "still ticked, nothing queued or removed");
      await page.close();
      const again = await open(app.url);
      await again.quiet("a reload starts on the list as always");
      await again.close();
    } finally {
      await app.end();
    }
  });

  test("open_view: before the page loads, by address, and over a draft", opts, async () => {
    const app = await osoji({ marked: { "tweets:10": "ai" } });
    try {
      app.cli("open", "--view", "selected");
      let page = await open(app.url);
      await page.until((s) => s.list === "Selected", "a view asked for before the page loads");
      await wait(300);
      await page.close();
      page = await open(`${app.url}/#selected`);
      await page.until((s) => s.list === "Selected", "the address opens it");
      assert.equal(await page.run("location.hash"), "");
      await page.close();
      page = await open(`${app.url}/#nonsense`);
      await page.quiet("an unknown address is just the page");
      await page.run(`(() => { const q = document.getElementById("q"); q.value = "half a question"; q.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      app.cli("open", "--view", "selected");
      await page.until((s) => /wants to show you Selected.*Show/.test(s.message) && s.list === "Posts", "a draft is not interrupted");
      await page.run(`document.querySelector("#toast [data-act=seeview]").click()`);
      await page.until((s) => s.list === "Selected", "Show takes them there");
      assert.equal(await page.run("document.getElementById('q').value"), "half a question", "the draft stays");
      await page.close();
    } finally {
      await app.end();
    }
  });

  test("open_view: starts a stopped app, takes only its own names, and copies do not mix", async () => {
    const [app, other] = [await osoji(), await osoji()];
    try {
      const bad = spawnSync(process.execPath, ["src/cli.ts", "open", "--view", "https://evil.example"], { env: app.vars });
      assert.equal(bad.status, 1);
      assert.match((decode(bad.stdout.toString()) as any).error, /Unknown view .*Use one of: posts, suggested, selected/);
      await app.stop();
      const r = decode(app.cli("open", "--view", "queue").toString()) as any;
      const live = async (url: string) => (await (await fetch(`${url}/api/live`)).json()) as any;
      const now = await live(app.url);
      process.kill(now.pid);
      while (await fetch(app.url).catch(() => null)) await wait(50); // its port is free again
      assert.deepEqual([r.view, now.view.view], ["queue", "queue"]);
      assert.equal((await live(other.url)).view, null, "the other copy hears nothing");
      await app.start();
    } finally {
      await app.end();
      await other.end();
    }
  });

  test("cleanup: opens by itself, Remove in Your call ticks nothing, a wrong key does nothing", opts, async () => {
    const app = await osoji();
    try {
      const page = await open(app.url);
      app.put("in", { title: "Tidy up", your_call: { "tweets:10": { why: "Not sure", urgent: true, reason: "Old news" } } });
      app.cli("cleanup", path.join(app.vars.DATA_DIR, "in.json"));
      await page.until((s) => s.view === "cleanup", "the page opens the cleanup by itself");
      assert.match(await page.run("document.getElementById('clV').innerText"), /Check 1 post first[^]*1 is urgent/);
      const press = (k: string) => page.run(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "${k}", bubbles: true }))`);
      await press("r");
      await wait(300);
      const saved = async () => (await (await fetch(`${app.url}/api/cleanup`)).json()) as any;
      assert.deepEqual((await saved()).picks, {}, "the keys work only in Your call");
      await page.run("document.querySelector('[data-act=clcall]').click()");
      await press("r");
      await wait(500);
      assert.deepEqual((await saved()).picks, { "tweets:10": "remove" });
      await page.run("document.querySelector('.clmore [data-act=clback]').click()");
      await page.run("document.querySelector('.clreasons [data-act=clreason]').click()");
      await page.until((s) => s.view === "list" && s.list === "Old news", "one reason is the normal list");
      assert.equal(await page.run("document.querySelectorAll('#rows input:checked').length + '|' + document.querySelectorAll('#rows .clkeep').length"), "0|1");
      const live = (await (await fetch(`${app.url}/api/live`)).json()) as any;
      assert.deepEqual([live.marks, live.queue, live.removed], [{}, null, []]);
      await page.close();
    } finally {
      await app.end();
    }
  });

  test("the server keeps the newest shown, takes only times, and starting over forgets it", async () => {
    const app = await osoji();
    try {
      const post = await poster(app.url);
      const shown = async () => ((await (await fetch(`${app.url}/api/live`)).json()) as any).shown;
      assert.deepEqual(await shown(), { hit: "", sugg: "", view: "" });
      const [a, b] = ["2026-12-01T10:00:00.000Z", "2026-12-02T10:00:00.000Z"];
      await post("/api/shown", { hit: b, sugg: "" });
      await post("/api/shown", { hit: a, sugg: a }); // another tab that is behind
      assert.deepEqual(await shown(), { hit: b, sugg: a, view: "" });
      assert.equal((await post("/api/shown", { hit: "zzz" })).status, 400);
      await post("/api/logout", { over: true });
      await app.restart();
      assert.deepEqual(await shown(), { hit: "", sugg: "", view: "" });
    } finally {
      await app.end();
    }
  });
});
