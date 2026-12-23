import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import http from "node:http";
import test from "node:test";
import { fixture, poster } from "./fixture.ts";

// A fake X on localhost: sign-in, "who am I", revoke and delete. Tests never call the real X.
// refresh: how X answers a renewal ("ok", "ended": access removed, "gone": the app was deleted). del: the status of a delete.
// unlike/like: the status X answers with; gone: post ids its public embed link says no longer exist.
async function fakeX(userId: string, mode: { refresh?: "ok" | "ended" | "gone"; del?: number; unlike?: number; like?: number; gone?: string[]; balance?: number } = {}) {
  const revoked: string[] = [];
  const calls: string[] = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const send = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    calls.push(`${req.method} ${req.url?.split("?")[0]}${body && !req.url?.includes("oauth2") ? " " + body : ""}`);
    if (req.url?.startsWith("/oembed")) {
      const id = /status%2F(\d+)/.exec(req.url)?.[1] ?? "";
      return mode.gone?.includes(id) ? res.writeHead(404).end() : send({ html: "<blockquote></blockquote>" });
    }
    // unlike 429: X's limit for likes, with its reset time in an hour.
    if (req.method === "DELETE" && req.url?.startsWith(`/2/users/${userId}/likes/`))
      return mode.unlike === 429 ? res.writeHead(429, { "x-rate-limit-reset": String(Math.floor(Date.now() / 1000) + 3600) }).end("{}") : mode.unlike ? res.writeHead(mode.unlike).end("{}") : send({ data: { liked: false } });
    if (req.method === "POST" && req.url === `/2/users/${userId}/likes`) return mode.like ? res.writeHead(mode.like).end("{}") : send({ data: { liked: true } });
    if (req.url === "/2/oauth2/token") {
      const refresh = new URLSearchParams(body).get("grant_type") === "refresh_token" ? (mode.refresh ?? "ok") : "ok";
      if (refresh === "ended") return res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: "invalid_request", error_description: "Value passed for the token was invalid." }));
      if (refresh === "gone") return res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: "unauthorized_client", error_description: "Missing valid authorization header" }));
      return send({ access_token: "acc", refresh_token: "ref", expires_in: 7200 });
    }
    if (req.method === "DELETE" && req.url?.startsWith("/2/tweets/")) return mode.del ? res.writeHead(mode.del, { "content-type": "application/json" }).end(mode.del === 402 ? '{"title":"CreditsDepleted"}' : "{}") : send({ data: { deleted: true } });
    if (req.url === "/2/usage/credits") return mode.balance === undefined ? res.writeHead(401).end("{}") : send({ data: { total_balance: mode.balance, prepaid_balance: mode.balance, free_balance: 0, free_grants: [] } });
    if (req.url === "/2/users/me") return send({ data: { id: userId, username: userId === "1" ? "u" : "someone_else", name: "N" } });
    if (req.url === "/2/oauth2/revoke") {
      revoked.push(new URLSearchParams(body).get("token")!);
      return send({ revoked: true });
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, revoked, calls, close: () => server.close() };
}

// A login saved on an earlier day, so the check at start has something to ask X about.
const OLD_LOGIN = { access: "old", refresh: "old-ref", expires: 0, me: { id: "1", username: "u", name: "N" } };

async function app(extra: Record<string, string>, saved?: unknown, prep?: (vars: Record<string, string>) => void) {
  const { DRY_RUN: _, ...env } = fixture().env; // the default: removal is real once X is connected
  prep?.(env);
  if (saved) {
    mkdirSync(env.DATA_DIR, { recursive: true });
    writeFileSync(path.join(env.DATA_DIR, "token.json"), JSON.stringify(saved));
  }
  const port = String(20000 + Math.floor(Math.random() * 20000));
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: { ...env, PORT: port, ...extra }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve) => server.stderr.once("data", resolve));
  const url = `http://127.0.0.1:${port}`;
  const post = await poster(url);
  const live = async () => (await (await fetch(`${url}/api/live`)).json()) as any;
  // What X's redirect looks like after the user approves osoji.
  const callback = () => fetch(`${url}/api/auth/callback?state=s&code=c`, { headers: { cookie: "x-oauth=s.v" }, redirect: "manual" });
  return { url, env, post, live, callback, stop: () => server.kill() };
}

test("not connected: ticking works, removing is refused, the page saves only a real-looking Client ID", async () => {
  const a = await app({});
  try {
    assert.equal((await a.post("/api/marks", { add: ["tweets:10"] })).status, 200);
    const res = await a.post("/api/remove", { section: "tweets", id: "10" });
    assert.equal(res.status, 401);
    assert.equal(((await res.json()) as any).code, "not_connected");
    const first = await a.live();
    assert.equal(first.agent.gone, true, "no agent has ever connected: the page says so");
    const x = first.x;
    assert.deepEqual(x, { connected: false, handle: null, clientId: false, checking: false, lost: null, checked: null });
    assert.equal((await a.post("/api/x/client-id", { id: "sk-secret with spaces" })).status, 400, "not a Client ID");
    const saved = await a.post("/api/x/client-id", { id: "M1M5R3BMVy13QmpScXkzTUt5OE46MTpjaQ" });
    assert.deepEqual(((await saved.json()) as any).x, { connected: false, handle: null, clientId: true, checking: false, lost: null, checked: null });
    assert.deepEqual((await a.live()).marks, { "tweets:10": "you" }, "the tick survives");
  } finally {
    a.stop();
  }
});

test("xurl's CLIENT_ID variable counts as a saved Client ID", async () => {
  const a = await app({ CLIENT_ID: "from-xurl" });
  try {
    assert.equal((await a.live()).x.clientId, true);
  } finally {
    a.stop();
  }
});

test("wrong account: the token is revoked and not kept", async () => {
  const x = await fakeX("999");
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base });
  try {
    const res = await a.callback();
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/?x=wrong&as=someone_else");
    // The osoji tab learns about it on its next poll and shows the wrong-account step.
    const auth = (await a.live()).auth;
    assert.deepEqual([auth.error, auth.as], ["wrong", "someone_else"]);
    assert.deepEqual(x.revoked.sort(), ["acc", "ref"]);
    assert.equal((await a.live()).x.connected, false);
  } finally {
    a.stop();
    x.close();
  }
});

test("disconnect during removing: the next removal stops, the selection is kept", async () => {
  const x = await fakeX("1");
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base });
  try {
    assert.match(await (await a.callback()).text(), /Connected to X/);
    const { checked, ...x1 } = (await a.live()).x;
    assert.deepEqual(x1, { connected: true, handle: "u", clientId: true, checking: false, lost: null });
    assert.ok(Date.now() - checked < 60_000, "signing in counts as checked");
    await a.post("/api/marks", { add: ["tweets:10"] });
    assert.equal((await a.post("/api/x/disconnect", { forget: false })).status, 200);
    assert.deepEqual(x.revoked.sort(), ["acc", "ref"], "both tokens cancelled on X");
    const res = await a.post("/api/remove", { section: "tweets", id: "10" });
    assert.equal(res.status, 401);
    const after = await a.live();
    assert.equal(after.x.connected, false);
    assert.deepEqual(after.marks, { "tweets:10": "you" });
  } finally {
    a.stop();
    x.close();
  }
});

test("log out: the app stops, the agent is told once, the selection comes back", async () => {
  const { env } = fixture();
  const start = async () => {
    const port = String(20000 + Math.floor(Math.random() * 20000));
    const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: { ...env, PORT: port }, stdio: ["ignore", "ignore", "pipe"] });
    await new Promise((resolve) => server.stderr.once("data", resolve));
    return { url: `http://127.0.0.1:${port}`, server };
  };
  const first = await start();
  const post = await poster(first.url);
  await post("/api/marks", { add: ["tweets:10"] });
  assert.equal((await post("/api/logout", {})).status, 200);
  await new Promise((resolve) => first.server.once("exit", resolve));
  // The agent's next poll hears about it, then goes back to waiting.
  const said = execFileSync(process.execPath, ["src/cli.ts", "poll", "--seconds", "1"], { env, encoding: "utf8" });
  assert.match(said, /closed/);
  assert.doesNotMatch(execFileSync(process.execPath, ["src/cli.ts", "poll", "--seconds", "1"], { env, encoding: "utf8" }), /closed/);
  const again = await start();
  try {
    const state = (await (await fetch(`${again.url}/api/state`)).json()) as any;
    assert.equal(state.back, true, "welcome back");
    assert.deepEqual(state.marks, { "tweets:10": "you" });
    assert.equal(((await (await fetch(`${again.url}/api/state`)).json()) as any).back, false, "only once");
  } finally {
    again.server.kill();
  }
});

test("setup: the page asks the agent to find and load the archive, and saves its step", async () => {
  const a = await app({});
  try {
    assert.equal((await a.post("/api/setup/find", {})).status, 409, "nobody is listening");
    assert.equal((await a.post("/api/setup", { at: "nowhere" })).status, 400);
    const step = await a.post("/api/setup", { at: "osteps", ticks: { a1: true, bad: "x" } });
    assert.deepEqual(((await step.json()) as any).setup.ticks, { a1: true });
    assert.equal((await a.live()).setup.at, "osteps");
    // The agent listens (what wait_for_feedback does), the page asks, the agent hears exactly what to do.
    execFileSync(process.execPath, ["src/cli.ts", "poll", "--seconds", "1"], { env: a.env });
    assert.equal((await a.post("/api/setup/find", {})).status, 200);
    assert.match(execFileSync(process.execPath, ["src/cli.ts", "poll", "--seconds", "1"], { env: a.env, encoding: "utf8" }), /find_archives.*downloads.*desktop/);
    assert.equal((await a.post("/api/setup/load", { path: "" })).status, 400);
    assert.equal((await a.post("/api/setup/load", { path: "~/Downloads/twitter-1.zip" })).status, 200);
    assert.match(execFileSync(process.execPath, ["src/cli.ts", "poll", "--seconds", "1"], { env: a.env, encoding: "utf8" }), /twitter-1\.zip.*load_archive/);
  } finally {
    a.stop();
  }
});

test("the server stops by itself when no agent is there", async () => {
  const { env } = fixture();
  const port = String(20000 + Math.floor(Math.random() * 20000));
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: { ...env, PORT: port, OSOJI_AWAY_MS: "400" }, stdio: ["ignore", "ignore", "pipe"] });
  const code = await new Promise((resolve) => {
    const t = setTimeout(() => (server.kill(), resolve("still running")), 8000);
    server.once("exit", (c) => (clearTimeout(t), resolve(c)));
  });
  assert.equal(code, 0);
});

test("one agent at a time: a second live session is refused", async () => {
  const { env } = fixture();
  Object.assign(process.env, env);
  const { writeData } = await import("../src/session.ts");
  const { otherAgent } = await import("../src/chat.ts");
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 5000)"]);
  try {
    writeData("agent.json", { seen: 0, heard: Date.now(), pid: other.pid, name: "Codex" });
    assert.equal(otherAgent(process.pid), "Codex", "another live session that polled just now");
    assert.equal(otherAgent(other.pid), null, "the same session");
    writeData("agent.json", { seen: 0, heard: Date.now() - 600_000, pid: other.pid, name: "Codex" });
    assert.equal(otherAgent(process.pid), null, "quiet for 10 minutes: can be taken over");
  } finally {
    other.kill();
  }
});

test("setup page shows the same X callback the server uses", async () => {
  const { REDIRECT_URI } = await import("../src/oauth2.ts");
  const page = (await import("node:fs")).readFileSync("web/setup.js", "utf8");
  assert.ok(page.includes(`"${REDIRECT_URI}"`));
});

test("each agent search is logged for the page, per ask", async () => {
  const { env } = fixture();
  Object.assign(process.env, env);
  const { writeData } = await import("../src/session.ts");
  const chat = await import("../src/chat.ts");
  const cmd = await import("../src/commands.ts");
  await cmd.loadArchive(env.ARCHIVE_DIR);
  writeData("agent.json", { seen: 111, heard: Date.now() });
  cmd.search({ query: "hello" });
  cmd.search({ query: "hello", offset: 30 }); // paging the same search is not a new step
  cmd.search({ section: "retweets", from: "2012-01-01", max_likes: 3 });
  assert.deepEqual(chat.steps(), { ask: 111, steps: [{ query: "hello", found: 1 }, { query: "reposts, 2012-01-01 to now, 3 likes or fewer", found: 0 }] });
  writeData("agent.json", { seen: 222, heard: Date.now() });
  cmd.search({});
  assert.deepEqual(chat.steps(), { ask: 222, steps: [{ query: "all posts", found: 1 }] }, "a new ask starts a new log");
});

/** Polls the page's view of X until it settles. "checked" is a time: the tests see only whether it is set. */
async function xWhen(a: { live: () => Promise<any> }, done: (x: any) => boolean) {
  for (let i = 0; i < 40; i++) {
    const { x } = await a.live();
    if (done(x)) return { ...x, checked: x.checked !== null };
    await new Promise((r) => setTimeout(r, 100));
  }
  const { x } = await a.live();
  return { ...x, checked: x.checked !== null };
}

test("login check at start: X refused the login, so the page says so and keeps the Client ID", async () => {
  const x = await fakeX("1", { refresh: "ended" });
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, OLD_LOGIN);
  try {
    assert.deepEqual(await xWhen(a, (s) => !s.checking), { connected: false, handle: null, clientId: true, checking: false, lost: "ended", checked: false });
    const res = await a.post("/api/remove", { section: "tweets", id: "10" });
    assert.equal(((await res.json()) as any).code, "not_connected", "nothing is sent to X");
  } finally {
    a.stop();
    x.close();
  }
});

test("login check at start: the X app is gone; a new Client ID clears it", async () => {
  const x = await fakeX("1", { refresh: "gone" });
  const a = await app({ X_API_BASE_URL: x.base }, OLD_LOGIN);
  try {
    await a.post("/api/x/client-id", { id: "M1M5R3BMVy13QmpScXkzTUt5OE46MTpjaQ" });
    // The server may have checked before the Client ID existed: the next start does it again.
  } finally {
    a.stop();
  }
  const b = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, OLD_LOGIN);
  try {
    assert.equal((await xWhen(b, (s) => !s.checking)).lost, "gone");
    const saved = await b.post("/api/x/client-id", { id: "M1M5R3BMVy13QmpScXkzTUt5OE46MTpjaQ" });
    assert.equal(((await saved.json()) as any).x.lost, null);
  } finally {
    b.stop();
    x.close();
  }
});

test("login check at start: X not answering is not a lost login", async () => {
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: "http://127.0.0.1:9" }, OLD_LOGIN);
  try {
    assert.deepEqual(await xWhen(a, (s) => !s.checking), { connected: true, handle: "u", clientId: true, checking: false, lost: null, checked: false }, "no answer: not checked");
  } finally {
    a.stop();
  }
});

test("login check at start: X renewed the login, so the tick stays", async () => {
  const x = await fakeX("1");
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, OLD_LOGIN);
  try {
    assert.deepEqual(await xWhen(a, (s) => !s.checking), { connected: true, handle: "u", clientId: true, checking: false, lost: null, checked: true }, "renewed: checked just now");
  } finally {
    a.stop();
    x.close();
  }
});

test("X refuses the login while removing: nothing removed, the tick is kept, the page is told why", async () => {
  const x = await fakeX("1", { del: 401 });
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base });
  try {
    await a.callback();
    await a.post("/api/marks", { add: ["tweets:10"] });
    const res = await a.post("/api/remove", { section: "tweets", id: "10" });
    assert.equal(res.status, 401);
    assert.deepEqual([((await res.json()) as any).code, (await a.live()).x.lost], ["x_refused", "ended"]);
    const after = await a.live();
    assert.deepEqual([after.marks, after.removed], [{ "tweets:10": "you" }, []]);
  } finally {
    a.stop();
    x.close();
  }
});

test("log out and start over: osoji forgets what it saved, never the user's own files", async () => {
  const x = await fakeX("1");
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base });
  const home = a.env.OSOJI_HOME;
  const data = a.env.DATA_DIR;
  try {
    await a.callback();
    await a.post("/api/marks", { add: ["tweets:10"] });
    mkdirSync(path.join(home, "archive"), { recursive: true }); // what osoji unpacks from a zip
    writeFileSync(path.join(home, "config.env"), `ARCHIVE_DIR="${home}"\nX_CLIENT_ID="test-client"\nDRY_RUN="1"\n`);
    assert.equal((await a.post("/api/logout", { over: true })).status, 200);
    assert.deepEqual(x.revoked.sort(), ["acc", "ref"], "the login is cancelled on X");
    for (let i = 0; i < 20 && existsSync(path.join(data, "token.json")); i++) await new Promise((r) => setTimeout(r, 100));
    for (const f of ["token.json", "marked.json", "setup.json"]) assert.equal(existsSync(path.join(data, f)), false, f);
    assert.equal(existsSync(path.join(home, "archive")), false);
    assert.equal(readFileSync(path.join(home, "config.env"), "utf8"), 'DRY_RUN="1"\n', "archive and Client ID forgotten, other settings kept");
    assert.equal(existsSync(path.join(home, "data", "tweets.js")), true, "the archive the user loaded stays");
  } finally {
    a.stop();
    x.close();
  }
});

// Two liked posts beside the fixture's one post.
const withLikes = (vars: Record<string, string>) =>
  writeFileSync(path.join(vars.ARCHIVE_DIR, "data", "like.js"), `window.YTD.like.part0 = ${JSON.stringify([{ like: { tweetId: "20", fullText: "nice post" } }, { like: { tweetId: "21", fullText: "deleted post" } }])}`);
const list = async (url: string) => ((await (await fetch(`${url}/api/removed`)).json()) as any).items;

test("Removed list: removals are logged, a refused one counts only when X's embed link says it is gone", async () => {
  const x = await fakeX("1", { unlike: 403, gone: ["21"] });
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base, X_OEMBED_URL: `${x.base}/oembed` }, undefined, withLikes);
  try {
    await a.callback();
    assert.equal((await a.post("/api/remove", { section: "tweets", id: "10" })).status, 200);
    // X refuses the unlike for 21: its embed link says the post is gone, so it is done, not failed.
    const gone = await a.post("/api/remove", { section: "likes", id: "21" });
    assert.deepEqual([gone.status, ((await gone.json()) as any).already], [200, true]);
    // X refuses the unlike for 20 and the post is still there: a real failure, not logged.
    assert.equal((await a.post("/api/remove", { section: "likes", id: "20" })).status, 502);
    const items = await list(a.url);
    assert.deepEqual(items.map((e: any) => [e.key, e.how]), [["likes:21", "already_gone"], ["tweets:10", "removed"]], "newest first");
    assert.equal(items[1].text, "hello world");
    assert.match(items[1].at, /^\d{4}-/);
    assert.deepEqual((await a.live()).removed.sort(), ["likes:21", "tweets:10"]);
    // Like again is only for an unlike.
    assert.equal((await a.post("/api/again", { key: "tweets:10" })).status, 400);
    assert.equal((await a.post("/api/again", { key: "likes:21" })).status, 400, "already gone: nothing to like again");
  } finally {
    a.stop();
    x.close();
  }
});

test("Like again: X likes it again, and the item leaves the Removed list", async () => {
  const x = await fakeX("1");
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, undefined, withLikes);
  try {
    await a.callback();
    assert.equal((await a.post("/api/remove", { section: "likes", id: "20" })).status, 200);
    assert.deepEqual((await list(a.url)).map((e: any) => e.how), ["unliked"]);
    assert.equal((await a.post("/api/again", { key: "likes:20" })).status, 200);
    assert.ok(x.calls.includes('POST /2/users/1/likes {"tweet_id":"20"}'));
    assert.deepEqual(await list(a.url), []);
    assert.deepEqual((await a.live()).removed, [], "back under Likes");
  } finally {
    a.stop();
    x.close();
  }
});

test("Removed list from before it had times: converted once, the old file kept as removed.json.bak", async () => {
  let data = "";
  const a = await app({}, undefined, (vars) => {
    data = vars.DATA_DIR;
    mkdirSync(data, { recursive: true });
    writeFileSync(path.join(data, "removed.json"), JSON.stringify(["tweets:10", "tweets:99"]));
  });
  try {
    assert.equal(readFileSync(path.join(data, "removed.json.bak"), "utf8"), '["tweets:10","tweets:99"]');
    const saved = JSON.parse(readFileSync(path.join(data, "removed.json"), "utf8"));
    assert.deepEqual(saved.map((e: any) => [e.key, e.how, e.at, e.text]), [["tweets:10", "removed", null, "hello world"], ["tweets:99", "removed", null, ""]]);
    assert.deepEqual((await a.live()).removed.sort(), ["tweets:10", "tweets:99"]);
  } finally {
    a.stop();
  }
});

// ---- The removal queue: the server works through it, not the page or the agent.
const until = async <T>(get: () => Promise<T>, ok: (v: T) => boolean, ms = 8000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await get();
    if (ok(v) || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
};

test("queue: confirmed items leave the selection, the server removes them one by one and logs each", async () => {
  const x = await fakeX("1");
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, undefined, withLikes);
  try {
    await a.callback();
    await a.post("/api/marks", { add: ["tweets:10", "likes:20"] });
    const res = await a.post("/api/queue/add", { keys: ["tweets:10", "likes:20"] });
    assert.equal(res.status, 200);
    assert.deepEqual(((await res.json()) as any).marks, {}, "queued items are no longer selected");
    const q = (await until(a.live, (l) => !!l.queue?.end)).queue;
    assert.deepEqual([q.done, q.left, q.failed], [2, 0, []]);
    assert.deepEqual((await list(a.url)).map((e: any) => e.key).sort(), ["likes:20", "tweets:10"]);
    // Seen: the result is cleared.
    await a.post("/api/queue/close", {});
    assert.equal((await a.live()).queue, null);
  } finally {
    a.stop();
    x.close();
  }
});

test("queue: items in the queue cannot be ticked again", async () => {
  const x = await fakeX("1", { unlike: 429 });
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, undefined, withLikes);
  try {
    await a.callback();
    await a.post("/api/queue/add", { keys: ["likes:20"] });
    await until(a.live, (l) => !!l.queue?.kinds?.[0]?.until); // the like waits for X
    const res = await a.post("/api/marks", { add: ["likes:20", "tweets:10"] });
    assert.deepEqual(Object.keys(((await res.json()) as any).marks), ["tweets:10"], "Select all skips the queued like");
  } finally {
    a.stop();
    x.close();
  }
});

test("queue: one kind waits for X's limit while the others go on", async () => {
  const x = await fakeX("1", { unlike: 429 });
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, undefined, withLikes);
  try {
    await a.callback();
    await a.post("/api/queue/add", { keys: ["likes:20", "likes:21", "tweets:10"] });
    const q = (await until(a.live, (l) => l.queue?.done === 1)).queue;
    assert.equal(q.done, 1, "the post went through");
    assert.deepEqual(q.keys.sort(), ["likes:20", "likes:21"]);
    const likes = q.kinds.find((k: any) => k.kind === "likes");
    assert.ok(likes.until > Date.now() + 50 * 60_000, "likes wait for X's reset time");
    assert.equal(q.end, null);
    // Like again shares the wait.
    assert.equal(x.calls.filter((c) => c.startsWith("DELETE /2/users/1/likes")).length, 1, "no retries before the reset");
  } finally {
    a.stop();
    x.close();
  }
});

test("queue: a lost login stops everything, nothing is lost, reconnecting goes on", async () => {
  const mode: { del?: number } = { del: 401 };
  const x = await fakeX("1", mode);
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base }, undefined, withLikes);
  try {
    await a.callback();
    await a.post("/api/queue/add", { keys: ["tweets:10", "likes:20"] });
    const l = await until(a.live, (v) => v.x.lost === "ended");
    assert.equal(l.x.lost, "ended");
    assert.equal(l.queue.left, 2, "both still queued");
    assert.equal(l.queue.failed.length, 0, "a lost login is not a failed item");
    // Reconnect X: the queue goes on by itself.
    delete mode.del;
    await a.callback();
    const q = (await until(a.live, (v) => !!v.queue?.end)).queue;
    assert.deepEqual([q.done, q.failed], [2, []]);
  } finally {
    a.stop();
    x.close();
  }
});

test("queue: no X credits stops everything, nothing fails, Resume asks X once and goes on when it can", async () => {
  const mode: { del?: number; unlike?: number } = { del: 402 };
  const x = await fakeX("1", mode);
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base, X_OEMBED_URL: `${x.base}/oembed` }, undefined, withLikes);
  const deletes = () => x.calls.filter((c) => c.startsWith("DELETE")).length;
  try {
    await a.callback();
    await a.post("/api/queue/add", { keys: ["tweets:10", "likes:20"] });
    let q = (await until(a.live, (v) => !!v.queue?.credits)).queue;
    assert.ok(q.credits.at);
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(deletes(), 1, "the whole queue stopped at the first 402, likes too");
    q = (await a.live()).queue;
    assert.deepEqual([q.left, q.done, q.failed, q.now, q.credits.still], [2, 0, [], null, undefined]);
    // Adding more works, and still asks X nothing.
    await a.post("/api/queue/add", { keys: ["likes:21"] });
    await a.post("/api/queue/pause", { paused: false });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(deletes(), 1);
    // Resume, still no credits: one question, everything kept.
    q = ((await (await a.post("/api/queue/resume", {})).json()) as any).queue;
    assert.deepEqual([deletes(), q.left, q.failed], [2, 3, []]);
    assert.ok(q.credits.still >= q.credits.at);
    // Credits added.
    delete mode.del;
    q = ((await (await a.post("/api/queue/resume", {})).json()) as any).queue;
    assert.equal(q.credits, null);
    q = (await until(a.live, (v) => !!v.queue?.end)).queue;
    assert.deepEqual([q.done, q.failed], [3, []]);
  } finally {
    a.stop();
    x.close();
  }
});

test("queue: X refuses although there is a balance: the spending cap, not the credits; the balance is shared with the page", async () => {
  const mode: { del?: number; balance?: number } = { del: 402, balance: 8 };
  const x = await fakeX("1", mode);
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base, X_OEMBED_URL: `${x.base}/oembed` }, undefined, withLikes);
  try {
    assert.equal((await a.live()).balance, null, "not connected: no balance");
    await a.callback();
    await a.post("/api/queue/add", { keys: ["tweets:10"] });
    const l = await until(a.live, (v) => !!v.queue?.credits);
    assert.deepEqual([l.queue.credits.cap, l.balance.total, l.queue.failed], [true, 8, []]);
    // The next reading says 0: now it is the credits.
    mode.balance = 0;
    const b = (await (await a.post("/api/balance", {})).json()) as any;
    assert.equal(b.balance.total, 0);
    const q = ((await (await a.post("/api/queue/resume", {})).json()) as any).queue;
    assert.deepEqual([q.credits.cap, q.left], [false, 1]);
    delete mode.balance; // X refuses to tell: not a lost login
    assert.equal(((await (await a.post("/api/balance", {})).json()) as any).balance.total, null);
    assert.equal((await a.live()).x.connected, true);
  } finally {
    a.stop();
    x.close();
  }
});

for (const [name, bal] of [["no balance", 0], ["a balance", 4.2], ["a refused balance check", undefined]] as const)
  test(`queue: at start with ${name}`, async () => {
    const x = await fakeX("1", { balance: bal });
    const saved = { items: [{ key: "tweets:10" }, { key: "likes:20" }], done: 1, gone: 0, failed: [], wait: {}, at: Date.now() };
    const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base, X_OEMBED_URL: `${x.base}/oembed` }, OLD_LOGIN, (v) => {
      withLikes(v);
      mkdirSync(v.DATA_DIR, { recursive: true });
      writeFileSync(path.join(v.DATA_DIR, "queue.json"), JSON.stringify(saved));
    });
    const deletes = () => x.calls.filter((c) => c.startsWith("DELETE")).length;
    try {
      const l = await until(a.live, (v) => !!v.queue?.end || !!v.queue?.credits);
      assert.ok(x.calls.includes("GET /2/usage/credits"));
      assert.equal(l.x.connected, true, "never a lost login");
      if (bal === 0) {
        await new Promise((r) => setTimeout(r, 700));
        assert.deepEqual([deletes(), l.queue.left, l.queue.failed], [0, 2, []], "stopped before trying anything");
      } else assert.deepEqual([l.queue.done, l.queue.credits], [3, null], "goes on");
    } finally {
      a.stop();
      x.close();
    }
  });

test("queue: a failed item keeps X's code; one from before codes counts as unexplained", async () => {
  const x = await fakeX("1", { unlike: 403 });
  const saved = { items: [{ key: "likes:20" }], done: 0, gone: 0, failed: ["tweets:10"], wait: {}, at: Date.now() };
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base, X_OEMBED_URL: `${x.base}/oembed` }, OLD_LOGIN, (v) => {
    withLikes(v);
    mkdirSync(v.DATA_DIR, { recursive: true });
    writeFileSync(path.join(v.DATA_DIR, "queue.json"), JSON.stringify(saved));
  });
  try {
    const q = (await until(a.live, (l) => !!l.queue?.end)).queue;
    assert.deepEqual([q.failed, q.unexplained], [["tweets:10", "likes:20"], 1]);
  } finally {
    a.stop();
    x.close();
  }
});

test("queue: Stop selects the items again, Take out is refused once sent", async () => {
  const a = await app({ DRY_RUN: "1" }, undefined, withLikes);
  try {
    const add = await a.post("/api/queue/add", { keys: ["tweets:10", "likes:20", "likes:21"] });
    assert.equal(add.status, 200);
    const stop = (await (await a.post("/api/queue/stop", {})).json()) as any;
    const back = Object.keys(stop.marks).length + (stop.queue?.done ?? 0);
    assert.ok(back >= 2, "unsent items are selected again");
    assert.equal((await a.post("/api/queue/take", { key: "likes:21" })).status, 409, "not in the queue any more");
  } finally {
    a.stop();
  }
});

test("queue: saved before a crash, it goes on after a restart; an item that was being sent and is gone counts as removed", async () => {
  const x = await fakeX("1", { gone: ["10"] });
  let vars: Record<string, string> = {};
  const saved = { items: [{ key: "tweets:10", flight: true }, { key: "likes:20" }], done: 5, gone: 0, failed: [], wait: {}, at: Date.now() - 60_000 };
  const a = await app({ X_CLIENT_ID: "test-client", X_API_BASE_URL: x.base, X_OEMBED_URL: `${x.base}/oembed` }, OLD_LOGIN, (v) => {
    vars = v;
    withLikes(v);
    mkdirSync(v.DATA_DIR, { recursive: true });
    writeFileSync(path.join(v.DATA_DIR, "queue.json"), JSON.stringify(saved));
  });
  try {
    const q = (await until(a.live, (l) => !!l.queue?.end)).queue;
    assert.deepEqual([q.done, q.left], [7, 0]);
    assert.equal(x.calls.filter((c) => c.startsWith("DELETE /2/tweets/10")).length, 0, "not removed twice");
    assert.ok(existsSync(path.join(vars.DATA_DIR, "queue.json")));
  } finally {
    a.stop();
    x.close();
  }
});
