import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fixture, poster } from "./fixture.ts";

/** A pretend publish.twitter.com: tweet 10 is gone, 20 exists, anything else fails. */
async function fakeX() {
  const asked: string[] = [];
  const server = http.createServer((req, res) => {
    const id = new URL(new URL(req.url!, "http://x").searchParams.get("url")!).pathname.split("/").pop()!;
    asked.push(id);
    res.writeHead(id === "10" ? 404 : id === "20" ? 200 : 500).end("{}");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/oembed`, asked, close: () => server.close() };
}

test("oEmbed answers: 200 live, 404 gone, anything else unknown", async () => {
  const x = await fakeX();
  process.env.X_OEMBED_URL = x.url;
  try {
    const { lookup } = await import("../src/alive.ts");
    assert.deepEqual([await lookup("20"), await lookup("10"), await lookup("30")], ["live", "gone", undefined]);
  } finally {
    delete process.env.X_OEMBED_URL;
    x.close();
  }
});

test("a ticked tweet already deleted on X is recorded as removed and unticked, and the answer is cached", async () => {
  const x = await fakeX();
  const { dir, env } = fixture();
  const port = String(20000 + Math.floor(Math.random() * 20000));
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: { ...env, X_OEMBED_URL: x.url, PORT: port }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve) => server.stderr.once("data", resolve));
  const url = `http://127.0.0.1:${port}`;
  const live = async () => (await (await fetch(`${url}/api/live`)).json()) as any;
  try {
    await (await poster(url))("/api/marks", { add: ["tweets:10"] });
    let state = await live();
    for (let i = 0; i < 30 && !state.removed.length; i++) {
      await new Promise((r) => setTimeout(r, 100));
      state = await live();
    }
    assert.deepEqual([state.removed, state.marks], [["tweets:10"], {}]);
    const checked = JSON.parse(readFileSync(path.join(dir, "out", "checked.json"), "utf8"));
    assert.equal(checked["tweets:10"].state, "gone");
    await live();
    assert.equal(x.asked.length, 1, "asked once, not on every poll");
  } finally {
    server.kill();
    x.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
