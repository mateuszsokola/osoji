import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fixture, poster } from "./fixture.ts";

const post = (id: string) => ({ tweet: { id_str: id, full_text: `post ${id}`, created_at: "Sun Apr 02 10:00:00 +0000 2023", favorite_count: "0", retweet_count: "0" } });

test("cleanup: parts wait for the last one, the user's picks stay, and nothing is ticked but by the user", async () => {
  const { dir, env } = fixture();
  writeFileSync(path.join(dir, "data", "tweets.js"), `window.YTD.x.part0 = ${JSON.stringify(["1", "2", "3", "4"].map(post))}`);
  const vars = { ...env, PORT: String(20000 + Math.floor(Math.random() * 20000)) };
  const url = `http://127.0.0.1:${vars.PORT}`;
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: vars, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((r) => server.stderr.once("data", r));
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["src/cli.ts", "mcp"], env: vars }));
  const run = async (args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name: "show_cleanup", arguments: args })).content as { text: string }[])[0].text);
  const get = async (at: string) => (await (await fetch(`${url}${at}`)).json()) as any;
  try {
    assert.match((await run({ keep: ["tweets:1"] })).error, /title/);
    assert.equal(await get("/api/cleanup"), null);
    const first = await run({ title: "Tidy up", remove: [{ reason: "Old", what: "Out of date", items: { "tweets:1": "Old", "tweets:2": "Old", "tweets:99": "Unknown" } }], more: true });
    assert.deepEqual([first.remove, first.cost_to_remove, first.unknown], [2, "about $0.02", ["tweets:99"]]);
    assert.deepEqual([await get("/api/cleanup"), (await get("/api/live")).view], [null, null], "the page waits for the last part");
    // A post sent again moves: it is in one list only.
    const all = await run({ keep: ["tweets:2"], your_call: { "tweets:3": { why: "Not sure", urgent: true } }, limits: ["Videos"], add: true });
    assert.deepEqual([all.remove, all.keep, all.your_call, all.urgent], [1, 1, 1, 1]);
    const live = await get("/api/live");
    assert.deepEqual([live.view.view, live.marks, live.queue], ["cleanup", {}, null]);

    const send = await poster(url);
    const pick = (key: unknown, to: unknown) => send("/api/cleanup/pick", { key, to });
    assert.equal((await pick("tweets:4", "remove")).status, 404, "not in this cleanup");
    assert.equal((await pick("tweets:3", "delete")).status, 400);
    assert.equal((await fetch(`${url}/api/cleanup/pick`, { method: "POST", body: "{}" })).ok, false, "needs the page's token");
    assert.deepEqual(((await (await pick("tweets:3", "remove")).json()) as any).cleanup.picks, { "tweets:3": "remove" });
    assert.deepEqual((await get("/api/live")).marks, {}, "Remove in Your call does not tick");
    await send("/api/marks", { add: ["tweets:1"] });
    assert.deepEqual(((await (await pick("tweets:1", "keep")).json()) as any).marks, {}, "a kept post is not ticked any more");
    assert.deepEqual((await get("/api/cleanup")).picks, { "tweets:3": "remove", "tweets:1": "keep" });

    // Adding to it keeps the picks; a new cleanup starts clean.
    await run({ keep: ["tweets:4"], add: true });
    assert.equal(Object.keys((await get("/api/cleanup")).picks).length, 2);
    await run({ title: "Again", keep: ["tweets:4"] });
    assert.deepEqual((await get("/api/cleanup")).picks, {});

    writeFileSync(path.join(dir, "bad.json"), JSON.stringify({ title: "x", remove: [{ items: {} }] }));
    const bad = spawnSync(process.execPath, ["src/cli.ts", "cleanup", path.join(dir, "bad.json")], { env: vars });
    assert.equal(bad.status, 1);
    assert.match(bad.stdout.toString(), /each reason needs a name/);
  } finally {
    await client.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cleanup CSV: quotes, and a text that looks like a formula stays text", async () => {
  const { cell } = (await import(path.resolve("web/cleanup.js"))) as { cell(v: unknown): string };
  assert.deepEqual([cell('say "hi"'), cell("=HYPERLINK(1)"), cell("@you"), cell(3), cell(null)], ['"say ""hi"""', '"\'=HYPERLINK(1)"', '"\'@you"', '"3"', '""']);
});
