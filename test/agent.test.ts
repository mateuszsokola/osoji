import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The agent keeps listening while the page is open. Once the page has been closed for 15 minutes,
// poll tells it to stop, and a page opened later says it stopped listening.
test("agent: listens while the page is open, stops once it has been closed for 15 minutes", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
  process.env.DATA_DIR = path.join(dir, "out");
  mkdirSync(process.env.DATA_DIR);
  const chat = await import("../src/chat.ts");
  const { poll } = await import("../src/commands.ts");
  chat.hello({ pid: process.pid, name: "Claude Code" });
  assert.equal((await poll(0, { pid: process.pid })).status, "waiting", "the page just opened");
  assert.equal(chat.agentState().idle, false);
  // A hidden tab still polls about once a minute: 14 minutes ago is still open.
  writeFileSync(path.join(process.env.DATA_DIR, "page.json"), JSON.stringify({ at: Date.now() - 14 * 60_000 }));
  assert.equal((await poll(0, { pid: process.pid })).status, "waiting");
  writeFileSync(path.join(process.env.DATA_DIR, "page.json"), JSON.stringify({ at: Date.now() - 16 * 60_000 }));
  assert.equal((await poll(0, { pid: process.pid })).status, "stopped", "closed for 16 minutes");
  assert.deepEqual([chat.agentState().idle, chat.agentState().gone], [true, false], "stopped listening, but not gone");
  chat.hello({ pid: process.pid }); // /osoji or "keep listening" opens the page again
  assert.equal((await poll(0, { pid: process.pid })).status, "waiting");
  assert.equal(chat.agentState().idle, false);
});

// Without a process to watch (CLI), searching and answering show the agent is still there.
test("agent: a CLI agent that searches or answers is not gone", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
  process.env.DATA_DIR = path.join(dir, "out");
  mkdirSync(process.env.DATA_DIR);
  const chat = await import("../src/chat.ts");
  const put = (active: number) => writeFileSync(path.join(process.env.DATA_DIR!, "agent.json"), JSON.stringify({ seen: 7, heard: Date.now() - 600_000, active }));
  put(Date.now() - 300_000);
  assert.equal(chat.agentState().gone, true, "quiet for 5 minutes");
  put(Date.now() - 60_000);
  assert.deepEqual([chat.agentState().gone, chat.agentState().seen], [false, 7]);
});

// A tick on a post that was removed meanwhile must not use up one of the 50.
test("marks: removed or queued ticks do not count toward the 50", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
  process.env.DATA_DIR = path.join(dir, "out");
  mkdirSync(process.env.DATA_DIR);
  const keys = Array.from({ length: 50 }, (_, i) => `tweets:${i}`);
  writeFileSync(path.join(process.env.DATA_DIR, "marked.json"), JSON.stringify(Object.fromEntries(keys.map((k) => [k, "you"]))));
  writeFileSync(path.join(process.env.DATA_DIR, "removed.json"), JSON.stringify([{ key: "tweets:0", how: "removed", at: new Date().toISOString() }]));
  const { changeMarks } = await import("../src/marks.ts");
  const r = changeMarks(["tweets:99"], [], "you");
  assert.deepEqual(r.skipped, [], "the 50th tick fits");
  assert.equal(Object.keys(r.marks).length, 50);
  assert.equal(r.marks["tweets:0"], undefined, "the removed one is dropped");
});

test("work: the page hears what the agent does for a terminal ask, until it finishes or listens again", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
  process.env.DATA_DIR = path.join(dir, "out");
  mkdirSync(process.env.DATA_DIR);
  const chat = await import("../src/chat.ts");
  const { progress, poll } = await import("../src/commands.ts");
  chat.hello({ pid: process.pid });
  assert.equal(chat.work(), null);
  chat.logStep({ query: "crypto", found: 3 });
  assert.equal(chat.work()?.doing, "Searched \u201ccrypto\u201d", "a search alone is a sign of work");
  const start = chat.work()!.start;
  progress({ doing: "Reading your replies", done: 100, total: 2736 });
  chat.logStep({ query: "nft", found: 1 });
  const w = chat.work()!;
  assert.deepEqual([w.doing, w.done, w.total, w.start], ["Reading your replies", 100, 2736, start], "a search does not replace the agent's words");
  assert.ok(w.until - Date.now() > 9 * 60_000, "reading takes minutes without a call");
  chat.addSearch({ query: "x", keys: ["tweets:1"], at: new Date().toISOString() });
  assert.ok(chat.work()!.until - Date.now() <= 30_000, "after a result it ends soon, unless more is reported");
  progress({ finished: true });
  assert.equal(chat.work(), null);
  progress({ doing: "Again" });
  await poll(0, { pid: process.pid });
  assert.equal(chat.work(), null, "listening to the page: not working");
  assert.throws(() => progress({}), /Say what/);
});
