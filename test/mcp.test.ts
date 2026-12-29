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
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["archive_summary", "control_queue", "find_archives", "list_marked", "list_removed", "load_archive", "mark_for_removal", "open_app", "open_view", "queue_status", "remove_posts", "report_progress", "search_tweets", "set_batch_size", "show_cleanup", "show_results", "suggest", "unmark", "wait_for_feedback"]);
    for (const t of tools) for (const hint of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] as const) assert.equal(typeof t.annotations?.[hint], "boolean", `${t.name} has no ${hint}`);
    assert.equal(client.getServerVersion()?.version, JSON.parse(readFileSync("package.json", "utf8")).version);
    assert.equal((await run("archive_summary")).handle, "u");
    assert.equal((await run("search_tweets", { query: "HELLO" })).total, 1);
    const result = await run("mark_for_removal", { items: ["tweets:10", "tweets:99"] });
    assert.equal(result.ticked, 1);
    assert.equal(result.cost_to_remove, "about $0.01");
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
    // Asked in the terminal: no ask id. An empty list is an answer, too.
    assert.equal((await run("show_results", { query: "from the terminal", items: ["tweets:10"] })).shown, 1);
    assert.equal((await run("show_results", { query: "nothing", items: [] })).shown, 0);
    // A long list goes in one call, up to 2,000 posts.
    const long = (n: number) => Array.from({ length: n }, (_, i) => `tweets:${i + 10}`);
    assert.equal((await run("show_results", { query: "long", items: long(2000) })).shown, 1);
    assert.equal((await client.callTool({ name: "show_results", arguments: { query: "too long", items: long(2001) } })).isError, true);
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
