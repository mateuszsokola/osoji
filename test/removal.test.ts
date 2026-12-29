import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { fixture } from "./fixture.ts";
import { money, price } from "../web/rules.js";

type Answer = { action: "accept" | "decline" | "cancel"; content?: Record<string, string> };

/** The web app with a fake X, and an agent's app that answers osoji's question with `answer.now` (or cannot ask at all). */
async function setup(canAsk: boolean, queue?: unknown) {
  const { dir, env } = fixture();
  // 60 posts: more than one usual batch. The first keeps the fixture's id and text.
  writeFileSync(path.join(dir, "data", "tweets.js"), `window.YTD.x.part0 = ${JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ tweet: { id_str: String(i + 10), full_text: i ? `post ${i}` : "hello world", created_at: "Fri Jan 06 10:00:00 +0000 2012", favorite_count: "0", retweet_count: "0" } })))}`);
  const deleted: string[] = [];
  const x = http.createServer((req, res) => {
    const send = (v: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(v));
    if (req.method === "DELETE") return deleted.push(req.url!), send({ data: { deleted: true } });
    if (req.url === "/2/usage/credits") return send({ data: { total_balance: 5 } });
    if (req.url === "/2/users/me") return send({ data: { id: "1", username: "u", name: "N" } });
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => x.listen(0, "127.0.0.1", r));
  mkdirSync(env.DATA_DIR, { recursive: true });
  writeFileSync(path.join(env.DATA_DIR, "token.json"), JSON.stringify({ access: "a", refresh: "r", expires: Date.now() + 3600_000, me: { id: "1", username: "u", name: "N" } }));
  if (queue) writeFileSync(path.join(env.DATA_DIR, "queue.json"), JSON.stringify(queue));
  const vars = { ...env, DRY_RUN: "0", X_CLIENT_ID: "test-client", X_API_BASE_URL: `http://127.0.0.1:${(x.address() as { port: number }).port}`, PORT: String(20000 + Math.floor(Math.random() * 20000)) };
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: vars, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((r) => server.stderr.once("data", r));
  const client = new Client({ name: "test", version: "1" }, { capabilities: canAsk ? { elicitation: {} } : {} });
  const asked: string[] = [];
  const answer: { now: Answer } = { now: { action: "decline" } };
  if (canAsk) client.setRequestHandler(ElicitRequestSchema, (r) => (asked.push(r.params.message), answer.now));
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["src/cli.ts", "mcp"], env: vars }));
  const run = async (name: string, args: Record<string, unknown> = {}) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 50 && !ok(); i++) await new Promise((r) => setTimeout(r, 100));
  };
  const stop = async () => {
    await client.close();
    server.kill();
    x.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { deleted, asked, answer, run, until, stop };
}

test("cost: a repost costs a read more, and rounding never shows too little", () => {
  assert.equal(money(price(["tweets:1"])), "$0.01");
  assert.equal(money(price(["retweets:1"])), "$0.02");
  assert.equal(money(price(Array(502).fill("tweets:1"))), "$5.02");
  assert.equal(money(price(Array(3).fill("tweets:1"))), "$0.03", "no extra cent from float noise");
});

test("remove_posts: only DELETE typed by the user removes, after a warning with the cost", async () => {
  const a = await setup(true);
  try {
    const go = () => a.run("remove_posts", { items: ["tweets:10", "tweets:999"] });
    for (const no of [{ action: "decline" }, { action: "cancel" }, { action: "accept", content: { confirm: "yes" } }, { action: "accept", content: { confirm: "delete" } }] as Answer[]) {
      a.answer.now = no;
      assert.equal((await go()).status, "not_confirmed", JSON.stringify(no));
    }
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(a.deleted, [], "X was never asked");
    const [first, second] = a.asked[0].split("\n");
    assert.equal(first, "WARNING: removes 1 post from X. Cost: about $0.01.", "warning and cost first: an app may fold the rest away");
    assert.match(second, /^Posts and replies can never be restored\./);
    assert.match(a.asked[0], /hello world/);

    a.answer.now = { action: "accept", content: { confirm: "DELETE" } };
    const r = await go();
    assert.deepEqual([r.status, r.queued, r.cost, r.left_out], ["in_queue", 1, "about $0.01", ["tweets:999"]]);
    await a.until(() => a.deleted.length > 0);
    assert.deepEqual(a.deleted, ["/2/tweets/10"]);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal((await a.run("queue_status")).status, "finished");
    assert.equal((await a.run("list_removed")).items[0].key, "tweets:10");
    assert.equal((await go()).status, "nothing_to_remove");
  } finally {
    await a.stop();
  }
});

test("remove_posts: an app that cannot ask the user only gets the posts ticked", async () => {
  const a = await setup(false);
  try {
    const r = await a.run("remove_posts", { items: ["tweets:10"] });
    assert.deepEqual([r.status, r.ticked, r.cost], ["confirm_on_page", 1, "about $0.01"]);
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(a.deleted, []);
    assert.equal((await a.run("list_marked")).total, 1);
  } finally {
    await a.stop();
  }
});

test("control_queue: a paused queue goes on only after DELETE, with the cost; stop ticks the rest again", async () => {
  const paused = { items: [{ key: "tweets:10" }], done: 0, gone: 0, failed: [], wait: {}, paused: true, at: Date.now() };
  const a = await setup(true, paused);
  try {
    const status = await a.run("queue_status");
    assert.deepEqual([status.status, status.left, status.cost_left], ["paused", 1, "about $0.01"]);
    assert.equal((await a.run("control_queue", { action: "resume" })).status, "not_confirmed");
    assert.match(a.asked[0], /goes on removing 1 post[^]*Cost: about \$0\.01/);
    assert.deepEqual(a.deleted, []);
    a.answer.now = { action: "accept", content: { confirm: "DELETE" } };
    await a.run("control_queue", { action: "resume" });
    await a.until(() => a.deleted.length > 0);
    assert.deepEqual(a.deleted, ["/2/tweets/10"]);
  } finally {
    await a.stop();
  }
  const b = await setup(true, paused);
  try {
    assert.equal((await b.run("control_queue", { action: "stop" })).back_to_ticked, 1);
    assert.deepEqual([b.asked.length, b.deleted.length, (await b.run("list_marked")).total], [0, 0, 1], "stopping needs no question");
  } finally {
    await b.stop();
  }
});

test("batch size: 50 by default, any number after the user confirms, with a warning above 50", async () => {
  const a = await setup(true);
  const many = Array.from({ length: 51 }, (_, i) => `tweets:${i + 10}`);
  try {
    assert.equal((await a.run("archive_summary")).batch_limit, 50);
    assert.match((await a.run("remove_posts", { items: many })).error, /One batch is 50 now, and these are 51/);
    assert.equal(a.asked.length, 0);

    a.answer.now = { action: "accept", content: { confirm: "yes" } };
    assert.equal((await a.run("set_batch_size", { size: 500 })).status, "not_changed");
    assert.match(a.asked[0], /^\u26a0\ufe0f WARNING: one DELETE can then remove up to 500 posts\. Cost: about \$5\.00/);
    a.answer.now = { action: "accept", content: { confirm: "500" } };
    const r = await a.run("set_batch_size", { size: 500 });
    assert.deepEqual([r.status, r.batch_size], ["changed", 500]);
    assert.match(r.warning, /^\u26a0\ufe0f/);

    // The web app, already running, follows: it takes 51 in one confirm.
    a.answer.now = { action: "accept", content: { confirm: "DELETE" } };
    assert.equal((await a.run("remove_posts", { items: many })).queued, 51);
    assert.match(a.asked.at(-1)!, /^\u26a0\ufe0f BIG REMOVAL: removes 51 posts from X\. Cost: about \$0\.51\./);
    assert.match(a.asked.at(-1)!, /about 15 minutes/);

    const asked = a.asked.length;
    assert.equal((await a.run("set_batch_size", { size: 10 })).batch_size, 10);
    assert.equal(a.asked.length, asked, "a smaller batch needs no question");
  } finally {
    await a.stop();
  }
});

test("batch size: an app that cannot ask changes nothing above 50, and the user does it with setup", async () => {
  const a = await setup(false);
  try {
    const r = await a.run("set_batch_size", { size: 500 });
    assert.deepEqual([r.status, r.batch_size], ["not_changed", 50]);
    assert.match(r.next, /osoji setup --batch-size 500/);
  } finally {
    await a.stop();
  }
});
