import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fixture } from "./fixture.ts";

test("MCP server searches, ticks, and answers the page's ask box", async () => {
  const { dir, env: vars } = fixture();
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["src/cli.ts", "mcp"], env: vars }));
  const run = async (name: string, args: Record<string, unknown> = {}) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  try {
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["archive_summary", "find_archives", "list_marked", "load_archive", "mark_for_removal", "open_app", "search_tweets", "show_results", "suggest", "unmark", "wait_for_feedback"]);
    assert.equal((await run("search_tweets", { query: "HELLO" })).total, 1);
    const result = await run("mark_for_removal", { items: ["tweets:10", "tweets:99"] });
    assert.equal(result.ticked, 1);
    assert.deepEqual(result.unknown, ["tweets:99"]);
    assert.equal((await run("list_marked")).items[0].marked, "ai");
    assert.equal((await run("unmark", { items: ["tweets:10"] })).ticked, 0);

    assert.equal((await run("wait_for_feedback", { seconds: 1 })).status, "waiting");
    writeFileSync(path.join(dir, "out", "asks.json"), JSON.stringify([{ id: 7, text: "old jokes" }]));
    assert.deepEqual((await run("wait_for_feedback", { seconds: 1 })).asks, [{ id: 7, text: "old jokes" }]);
    // An ask is delivered once.
    assert.equal((await run("wait_for_feedback", { seconds: 1 })).status, "waiting");
    assert.equal((await run("show_results", { query: "old jokes", items: ["tweets:10", "tweets:99"], ask: 7 })).shown, 1);
    assert.equal((await run("suggest", { items: { "tweets:10": "Says little" } })).suggested, 1);
    const saved = JSON.parse(readFileSync(path.join(dir, "out", "searches.json"), "utf8"));
    assert.deepEqual([saved[0].ask, saved[0].keys], [7, ["tweets:10"]]);
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
