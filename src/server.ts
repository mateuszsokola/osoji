// The local web app: one static page plus a small JSON API. Listens on 127.0.0.1 only.
import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { accountId, archive } from "./archive.ts";
import { checkTicked } from "./alive.ts";
import { lastFor, logRemoval, removed, removedList, sourceOf, upgradeLog } from "./removed.ts";
import { addToQueue, awayNews, checkCredits, closeQueue, goneOnX, kick, kindOf, pauseQueue, queue, queueActive, queueState, recoverQueue, removeKey, resumeCredits, seenNow, stopQueue, takeOut, watchCredits } from "./queue.ts";
import { agentState, ask, endSession, forgetSearches, goView, listening, markShown, pageHere, searches, shown, steps, suggestions, takeBack, work } from "./chat.ts";
import { ASK_MAX } from "../web/rules.js";
import { cleanupStamp, forPage, pick } from "./cleanup.ts";
import { BUILD, PORT, batchSize, dryRun, forgetClientId, saveConfig } from "./config.ts";
import { changeMarks, marks } from "./marks.ts";
import { dataFile, readData, writeData } from "./session.ts";
import { SETUP_STEPS, saveSetup, setup, startOver } from "./setup.ts";
import { REDIRECT_URI, authorizeUrl, random } from "./oauth2.ts";
import { LoginRefused, NoCredits, RateLimited, XError, balance, clientId, connected, disconnect, loadMe, remove, requestTokens, revoke, saveTokens, watchLogin, xState, clearLost, again } from "./x.ts";

const WEB = path.join(import.meta.dirname, "..", "web");
const PAGES: Record<string, [string, string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/setup.js": ["setup.js", "text/javascript; charset=utf-8"],
  "/rules.js": ["rules.js", "text/javascript; charset=utf-8"],
  "/cleanup.js": ["cleanup.js", "text/javascript; charset=utf-8"],
  "/tour.js": ["tour.js", "text/javascript; charset=utf-8"],
  "/demo.js": ["demo.js", "text/javascript; charset=utf-8"],
  "/app.css": ["app.css", "text/css; charset=utf-8"],
  "/logo.svg": ["logo.svg", "image/svg+xml"],
  "/favicon.svg": ["favicon.svg", "image/svg+xml"],
  "/fonts/instrument-serif.woff2": ["fonts/instrument-serif.woff2", "font/woff2"],
};
// Shown in the tab X sent back to. It closes itself when the browser allows it.
const CONNECTED = `<!doctype html><meta charset="utf-8"><title>osoji</title><link rel="icon" href="/logo.svg"><body style="font:16px -apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0"><div style="text-align:center"><img src="/logo.svg" width="56" height="56" alt=""><h1 style="font-size:22px">Connected to X</h1><p>Go back to the osoji tab. You can close this one.</p></div><script>setTimeout(() => window.close(), 800)</script></body>`;
const MEDIA: Record<string, string> = { jpg: "image/jpeg", png: "image/png", gif: "image/gif", mp4: "video/mp4" };
const LOCAL = /^(127\.0\.0\.1|localhost):\d+$/;
// A new token each time the app starts. The page gets it inside its HTML; other websites cannot read it, so they cannot post.
const TOKEN = randomBytes(18).toString("base64url");
// Changes each time the server starts, so an open page knows to reload and pick up the new token.
const BOOT = Date.now();

type Reply = { status: number; type: string; body: string | Buffer; headers?: Record<string, string | string[]> };

const json = (value: unknown, status = 200): Reply => ({ status, type: "application/json", body: JSON.stringify(value) });
const text = (body: string, status = 200): Reply => ({ status, type: "text/plain; charset=utf-8", body });
const page = (body: string): Reply => ({ status: 200, type: "text/html; charset=utf-8", body });
const redirect = (to: string, cookie?: string): Reply => ({ status: 302, type: "text/plain", body: "", headers: { location: to, ...(cookie && { "set-cookie": cookie }) } });

async function readJson(req: IncomingMessage) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000_000) throw new Error("Body too large");
  }
  return JSON.parse(body || "{}");
}

const cookie = (req: IncomingMessage, name: string) =>
  req.headers.cookie
    ?.split(";")
    .map((c) => c.trim().split("="))
    .find(([k]) => k === name)?.[1];

// What the page polls every few seconds: things the agent can change.
// setup: the page's saved step. found and loading: what the agent found and loaded for it. auth: the last X sign-in that did not work.
const liveState = () => ({
  app: "osoji",
  build: BUILD,
  pid: process.pid,
  boot: BOOT,
  listening: listening(),
  agent: agentState(),
  marks: marks(),
  searches: searches(),
  steps: steps(),
  work: work(),
  suggestions: suggestions(),
  shown: shown(),
  view: goView(),
  cleanup: cleanupStamp(),
  removed: removed(),
  queue: queueState(),
  balance: balance(),
  loaded: archive().items.length,
  dryRun: dryRun(),
  max: batchSize(),
  x: xState(),
  setup: setup(),
  found: readData("found.json") ?? null,
  loading: readData("load.json") ?? null,
  auth: readData("auth.json") ?? null,
});
const authFailed = (error: string, as?: string) => writeData("auth.json", { at: Date.now(), error, ...(as && { as }) });

async function route(req: IncomingMessage, url: URL): Promise<Reply> {
  const at = `${req.method} ${url.pathname}`;
  if (req.method === "GET" && PAGES[url.pathname]) {
    const [file, type] = PAGES[url.pathname];
    const body = await readFile(path.join(WEB, file));
    return { status: 200, type, body: file === "index.html" ? body.toString().replace("%TOKEN%", TOKEN) : body };
  }
  switch (at) {
    case "GET /api/state": {
      const { items, profile } = archive();
      return json({ ...liveState(), items, profile, connected: connected(), accountHandle: profile.handle, back: takeBack(), away: awayNews() });
    }
    case "GET /api/live":
      // Ticks can come from the page or the agent, so ticked tweets are checked from here.
      checkTicked();
      seenNow();
      pageHere();
      return json(liveState());
    case "POST /api/marks": {
      const { add = [], remove = [] } = await readJson(req);
      const known = new Set(archive().items.map((i) => `${i.section}:${i.id}`));
      return json(changeMarks(add.filter((k: string) => known.has(k)), remove, "you"));
    }
    case "POST /api/ask": {
      const { text: message } = await readJson(req);
      if (typeof message !== "string" || !message.trim() || message.trim().length > ASK_MAX) return json({ error: `Ask in 1 to ${ASK_MAX.toLocaleString("en-US")} characters` }, 400);
      if (!listening()) return json({ error: "Your AI agent is not listening" }, 409);
      return json(ask(message.trim()));
    }
    case "POST /api/logout": {
      // Selection and recent prompts are already on disk. Tell the agent, then stop: the page no longer needs the app.
      // over: start over, which includes disconnecting X.
      const { forget, over } = await readJson(req);
      if (forget === true || over === true) {
        await disconnect();
        forgetClientId();
      }
      if (forget === true || over === true) stopQueue();
      endSession();
      if (over === true) startOver();
      // The queue keeps going after log out: the server stays until it is done (see stopWhenAgentGone).
      if (!queueActive()) setTimeout(() => process.exit(0), 300).unref();
      return json({ ok: true });
    }
    case "POST /api/shown": {
      const { hit, sugg, view } = await readJson(req);
      const time = (v: unknown) => v === undefined || v === "" || (typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v));
      if (!time(hit) || !time(sugg) || !time(view)) return json({ error: "Send times" }, 400);
      markShown({ hit, sugg, view });
      return json({ shown: shown() });
    }
    case "GET /api/cleanup":
      return json(forPage());
    case "POST /api/cleanup/pick": {
      const { key, to } = await readJson(req);
      if (typeof key !== "string" || (to !== "keep" && to !== "remove" && to !== null)) return json({ error: "Send a post, and keep, remove or null" }, 400);
      if (!pick(key, to)) return json({ error: "Not in this cleanup" }, 404);
      if (to === "keep") changeMarks([], [key], "you"); // a kept post does not stay ticked
      return json({ cleanup: forPage(), marks: marks() });
    }
    case "POST /api/searches/forget": {
      const { at, all } = await readJson(req);
      if (all !== true && typeof at !== "string") return json({ error: "Say which search" }, 400);
      forgetSearches(all === true ? undefined : at);
      return json({ searches: searches() });
    }
    case "GET /api/media": {
      const name = url.searchParams.get("name") ?? "";
      const file = archive().media.get(name); // lookup, never a path from the request
      if (!file) return text("Not found", 404);
      return { status: 200, type: MEDIA[name.split(".").pop()!] ?? "application/octet-stream", body: await readFile(file) };
    }
    case "POST /api/remove": {
      const { section, id } = await readJson(req);
      // Only ids that are in the loaded data can be removed.
      const item = archive().items.find((i) => i.section === section && i.id === id);
      if (!item) return json({ error: "Unknown item" }, 400);
      if (dryRun()) {
        changeMarks([], [`${section}:${id}`], "you");
        return json({ ok: true, dryRun: true });
      }
      // Disconnected while removing: stop the batch, keep the ticks.
      if (!connected()) return json({ error: "X is not connected", code: "not_connected" }, 401);
      const key = `${section}:${id}`;
      try {
        const r = await removeKey(key);
        changeMarks([], [key], "you");
        return json(r === "already" ? { ok: true, already: true } : { ok: true });
      } catch (e) {
        if (e instanceof RateLimited) return json({ error: e.message, retryAt: e.retryAt }, 429);
        // X refused the saved login: this post was not touched. The page stops the batch and offers Reconnect X.
        if (e instanceof LoginRefused) return json({ error: e.message, code: "x_refused", why: e.why }, 401);
        return json({ error: e instanceof Error ? e.message : "Failed" }, 502);
      }
    }
    case "POST /api/queue/add": {
      // What the user confirmed in the page: at most one batch at a time.
      const { keys } = await readJson(req);
      if (!Array.isArray(keys) || !keys.length || keys.length > batchSize() || keys.some((k) => typeof k !== "string")) return json({ error: `Add 1 to ${batchSize()} items` }, 400);
      if (!dryRun() && !connected()) return json({ error: "X is not connected", code: "not_connected" }, 401);
      const added = addToQueue(keys);
      return json({ added, queue: queueState(), marks: marks() });
    }
    case "POST /api/queue/take": {
      const { key } = await readJson(req);
      if (typeof key !== "string" || !takeOut(key)) return json({ error: "osoji is removing it already", code: "in_flight" }, 409);
      return json({ queue: queueState() });
    }
    case "POST /api/queue/pause": {
      const { paused } = await readJson(req);
      pauseQueue(paused === true);
      return json({ queue: queueState() });
    }
    case "POST /api/queue/resume": {
      await resumeCredits(); // asks X once
      return json({ queue: queueState(), balance: balance() });
    }
    case "POST /api/balance": {
      await checkCredits();
      return json({ balance: balance(), queue: queueState() });
    }
    case "POST /api/queue/stop": {
      const back = stopQueue();
      return json({ back, queue: queueState(), marks: marks() });
    }
    case "POST /api/queue/close": {
      const { retry } = await readJson(req);
      const added = closeQueue(retry === true);
      return json({ added, queue: queueState() });
    }
    case "GET /api/removed":
      return json({ items: removedList() });
    case "POST /api/again": {
      // "Like again" / "Repost again" from the Removed list. Only for an item whose newest entry is an unlike or an undone repost.
      const { key } = await readJson(req);
      const last = typeof key === "string" ? lastFor(key) : undefined;
      if (!last || (last.how !== "unliked" && last.how !== "undone")) return json({ error: "Only likes and reposts can be redone" }, 400);
      const [section, id] = key.split(":");
      const source = section === "retweets" ? sourceOf(key) : undefined;
      if (section === "retweets" && !source) return json({ error: "osoji doesn\u2019t know the original post" }, 400);
      if (dryRun()) return json({ ok: true, dryRun: true }); // never written to the list
      if (!connected()) return json({ error: "X is not connected", code: "not_connected" }, 401);
      // The queue's own limit for this kind: wait with it.
      const until = queue()?.wait[kindOf(key)] ?? 0;
      if (until > Date.now()) return json({ error: "X limit", retryAt: until }, 429);
      try {
        await again(section as "likes" | "retweets", id, accountId(), source);
        logRemoval(key, section === "likes" ? "liked_again" : "reposted_again", source ? { source } : {});
        return json({ ok: true, at: new Date().toISOString() });
      } catch (e) {
        if (e instanceof RateLimited) return json({ error: e.message, retryAt: e.retryAt }, 429);
        if (e instanceof LoginRefused) return json({ error: e.message, code: "x_refused", why: e.why }, 401);
        if (e instanceof NoCredits) return json({ error: "Your X account is out of credits. Add credits in the X console, then try again.", code: "no_credits" }, 402);
        if (await goneOnX(e, source ?? id)) return json({ error: "This post no longer exists on X", code: "gone" }, 404);
        return json({ error: "X didn\u2019t respond. Try again." }, 502);
      }
    }
    case "GET /api/auth/login": {
      // The cookie must be set on the same host X redirects back to.
      const home = new URL(REDIRECT_URI).host;
      if (req.headers.host !== home) return redirect(`http://${home}/api/auth/login`);
      if (!xState().clientId) return redirect("/?x=key");
      rmSync(dataFile("auth.json"), { force: true });
      const state = random();
      const verifier = random();
      return redirect(authorizeUrl(clientId(), state, verifier), `x-oauth=${state}.${verifier}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600`);
    }
    case "GET /api/auth/callback": {
      const [state, verifier] = cookie(req, "x-oauth")?.split(".") ?? [];
      const code = url.searchParams.get("code");
      const clear = "x-oauth=; HttpOnly; Path=/api/auth; Max-Age=0";
      if (!state || url.searchParams.get("state") !== state || !code) {
        const why = url.searchParams.get("error") === "access_denied" ? "denied" : "failed";
        authFailed(why);
        return redirect(`/?x=${why}`, clear);
      }
      const tokens = await requestTokens({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: verifier }).catch(() => null);
      if (!tokens) {
        authFailed("failed");
        return redirect("/?x=failed", clear);
      }
      // Never keep access to any account other than the one the loaded data belongs to.
      const me = await loadMe(tokens.access).catch(() => null);
      if (!me) {
        // Without the account we can't check it, so keep nothing.
        await Promise.all([revoke(tokens.refresh), revoke(tokens.access)]).catch(() => {});
        authFailed("failed");
        return redirect("/?x=failed", clear);
      }
      const loaded = archive().accountId;
      if (!loaded || me.id !== loaded) {
        await Promise.all([revoke(tokens.refresh), revoke(tokens.access)]);
        authFailed(loaded ? "wrong" : "failed", me.username);
        return redirect(loaded ? `/?x=wrong&as=${encodeURIComponent(me.username)}` : "/?x=failed", clear);
      }
      saveTokens({ ...tokens, me });
      kick(); // a queue that waited for the login goes on
      void checkCredits();
      rmSync(dataFile("auth.json"), { force: true });
      // This tab was opened for X. The osoji tab sees the change on its next poll.
      return { ...page(CONNECTED), headers: { "set-cookie": clear } };
    }
    case "POST /api/setup": {
      const { at, ticks, later, done, tour } = await readJson(req);
      if (at !== undefined && !SETUP_STEPS.includes(at)) return json({ error: "Unknown step" }, 400);
      return json({ setup: saveSetup({ at, ticks, later, done, tour }) });
    }
    case "POST /api/setup/find": {
      // The page never looks at files. It asks the agent, which looks only in Downloads and Desktop.
      if (!listening()) return json({ error: "Your AI agent is not listening" }, 409);
      saveSetup({ job: { kind: "find", at: Date.now() } });
      ask('[osoji] Setup: the user pressed "Look in Downloads and Desktop" in the page. Call find_archives with where ["downloads", "desktop"] now (CLI: osoji find downloads desktop). Ask nothing in the terminal: the page shows what you find. Then poll again.');
      return json({ ok: true });
    }
    case "POST /api/setup/load": {
      const { pick, path: typed } = await readJson(req);
      const found = readData<{ found: { path: string }[] }>("found.json")?.found ?? [];
      const where = Number.isInteger(pick) ? found[pick]?.path : typeof typed === "string" ? typed.trim() : "";
      if (!where || where.length > 1000 || /[\n\r]/.test(where)) return json({ error: "Give the path to the zip" }, 400);
      if (!listening()) return json({ error: "Your AI agent is not listening" }, 409);
      saveSetup({ job: { kind: "load", at: Date.now() } });
      ask(`[osoji] Setup: the user chose this X archive in the page: ${JSON.stringify(where)}. Call load_archive with exactly this path (CLI: osoji load <path>). Look nowhere else and ask nothing in the terminal: the page shows the result. Then poll again.`);
      return json({ ok: true });
    }
    case "POST /api/x/client-id": {
      // Only the Client ID, which is not secret. Never API keys or the Client Secret.
      const { id } = await readJson(req);
      if (typeof id !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(id.trim())) return json({ error: "That doesn’t look like a Client ID. Copy it again from Keys and Tokens." }, 400);
      saveConfig({ X_CLIENT_ID: id.trim() });
      clearLost();
      return json({ ok: true, x: xState() });
    }
    case "POST /api/x/disconnect": {
      const { forget } = await readJson(req);
      await disconnect();
      if (forget === true) forgetClientId();
      stopQueue(); // without X the queue can't go on: its items are selected again
      return json({ ok: true, x: xState(), marks: marks() });
    }
  }
  return text("Not found", 404);
}

/** One part of a video. Safari plays nothing without this, and Chrome needs it to jump to a place. */
function part(reply: Reply, range = ""): Reply {
  if (reply.status !== 200 || !reply.type.startsWith("video/")) return reply;
  const size = reply.body.length;
  const headers = { ...reply.headers, "accept-ranges": "bytes" };
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(range) ?? [];
  if (!a && !b) return { ...reply, headers };
  const from = a ? Number(a) : Math.max(0, size - Number(b)); // "-500" is the last 500 bytes
  const to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  if (from > to) return { status: 416, type: "text/plain", body: "", headers: { ...headers, "content-range": `bytes */${size}` } };
  return { ...reply, status: 206, body: reply.body.slice(from, to + 1), headers: { ...headers, "content-range": `bytes ${from}-${to}/${size}` } };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host ?? "";
  const origin = req.headers.origin;
  // Blocks DNS rebinding and other sites posting to the API.
  const foreign = origin !== undefined && origin !== `http://${host}`;
  let reply: Reply;
  const tokenless = req.method !== "GET" && req.headers["x-osoji"] !== TOKEN;
  if (!LOCAL.test(host) || (req.method !== "GET" && foreign) || tokenless) reply = text("Forbidden", 403);
  else {
    try {
      reply = part(await route(req, new URL(req.url ?? "/", `http://${host}`)), req.headers.range);
    } catch (e) {
      reply = json({ error: e instanceof Error ? e.message : "Failed" }, 500);
    }
  }
  res.writeHead(reply.status, { "content-type": reply.type, "cache-control": "no-store", ...reply.headers });
  res.end(reply.body);
}

// The page can't do anything without an agent, so the server stops once its agent is gone:
// 30 seconds after the agent's process ends, or after AWAY_MS with no agent process to watch (CLI, or none ever).
const AWAY_MS = Number(process.env.OSOJI_AWAY_MS) || 15 * 60_000;
const DEAD_MS = Math.min(30_000, AWAY_MS);

function stopWhenAgentGone(server: http.Server) {
  let since = 0;
  const timer = setInterval(() => {
    const { gone, dead } = agentState();
    // A running queue keeps the server alive, also after log out or with the agent gone. One that waits for the user does not.
    const busy = queueActive() && !queue()?.paused && !queue()?.credits;
    if (!gone || busy) return void (since = 0);
    since ||= Date.now();
    if (Date.now() - since >= (dead ? DEAD_MS : AWAY_MS)) {
      clearInterval(timer);
      console.error("osoji: the agent is gone, stopping. Run /osoji to start again.");
      server.close();
      server.closeAllConnections();
    }
  }, Math.min(5000, AWAY_MS / 4));
  timer.unref();
}

export function startServer(port = PORT): Promise<http.Server> {
  const server = http.createServer((req, res) => void handle(req, res));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      stopWhenAgentGone(server);
      watchLogin();
      upgradeLog(); // a Removed list from before it had times and text
      watchCredits();
      void checkCredits().then(recoverQueue); // a queue saved before osoji stopped goes on
      resolve(server);
    });
  });
}
