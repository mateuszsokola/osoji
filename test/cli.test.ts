import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { decode } from "@toon-format/toon";
import { fixture, poster } from "./fixture.ts";

const runner = (env: Record<string, string>) => (...args: string[]) => decode(execFileSync(process.execPath, ["src/cli.ts", ...args], { env: { ...env, PATH: process.env.PATH } }).toString()) as any;

test("CLI searches and ticks, with TOON output", () => {
  const { dir, env } = fixture();
  const cli = runner(env);
  try {
    const found = cli("search", "HELLO");
    assert.equal(found.total, 1);
    assert.equal(found.items[0].key, "tweets:10");
    assert.equal(cli("mark", "tweets:10", "tweets:99").ticked, 1);
    assert.equal(cli("marked").items[0].marked, "ai");
    assert.equal(cli("summary").counts.tweets["2012"], 1);
    assert.equal(cli("poll", "--seconds", "0").status, "waiting");
    const bad = spawnSync(process.execPath, ["src/cli.ts", "mark", "nope"], { env });
    assert.equal(bad.status, 1);
    assert.match((decode(bad.stdout.toString()) as any).error, /section:id/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("setup --batch-size takes any number, warns above 50, and keeps the other settings", () => {
  const { dir, env } = fixture();
  const cli = runner({ ...env, DRY_RUN: undefined as unknown as string });
  try {
    cli("setup", "--client-id", "abc", "--dry-run");
    const big = cli("setup", "--batch-size", "750");
    assert.match(big.warning, /^\u26a0\ufe0f WARNING: one DELETE can then remove up to 750 posts/);
    assert.deepEqual([big.batch_size, big.dry_run, big.x_client_id], [750, true, "saved"]);
    const small = cli("setup", "--batch-size", "20");
    assert.deepEqual([small.batch_size, small.warning], [20, undefined]);
    assert.equal(spawnSync(process.execPath, ["src/cli.ts", "setup", "--batch-size", "0"], { env }).status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--version and -v print the package version", () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  for (const flag of ["--version", "-v"]) assert.equal(execFileSync(process.execPath, ["src/cli.ts", flag]).toString().trim(), version);
});

test("server serves the page and blocks other sites", async () => {
  const { dir, env } = fixture();
  const cli = runner(env);
  const port = String(20000 + Math.floor(Math.random() * 20000));
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: { ...env, PORT: port }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve) => server.stderr.once("data", resolve));
  const url = `http://127.0.0.1:${port}`;
  try {
    assert.match(await (await fetch(url)).text(), /<title>osoji<\/title>/);
    const state = (await (await fetch(`${url}/api/state`)).json()) as any;
    assert.equal(state.items.length, 1);
    assert.equal(state.dryRun, true);
    const post = await poster(url);
    const tick = (origin?: string) => post("/api/marks", { add: ["tweets:10"] }, origin ? { origin } : {});
    assert.equal((await tick("https://evil.example")).status, 403);
    assert.equal((await fetch(`${url}/api/marks`, { method: "POST", body: JSON.stringify({ add: ["tweets:10"] }) })).status, 403, "no token, no post");
    assert.deepEqual(((await (await tick(url)).json()) as any).marks, { "tweets:10": "you" });
    assert.equal((await post("/api/ask", { text: "hi" })).status, 409, "no agent listening");
    const long = "Keep my engineering posts.\n".repeat(400).trim(); // about 10,700 characters
    assert.equal((await post("/api/ask", { text: "x".repeat(20_001) })).status, 400, "over the limit");
    cli("poll", "--seconds", "0");
    assert.equal((await post("/api/ask", { text: long })).status, 200, "a long prompt is taken");
    assert.equal(cli("poll", "--seconds", "0").asks[0].text, long, "and reaches the agent whole");
    assert.equal((await post("/api/archive/upload", "x")).status, 404, "the page cannot upload");
    assert.equal((await fetch(`${url}/api/media?name=../../etc/passwd`)).status, 404);
    assert.equal((await post("/api/remove", { section: "tweets", id: "10" })).status, 200, "dry run only simulates");
    const live = (await (await fetch(`${url}/api/live`)).json()) as any;
    assert.deepEqual([live.marks, live.removed, live.loaded], [{}, [], 1], "dry run unticks but does not record a removal");
  } finally {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
