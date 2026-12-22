import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { SAMPLE, demoServer } from "../web/demo.js";
import { stepAt, timeLeft, timeline } from "../web/rules.js";
import { fixture, poster } from "./fixture.ts";

const kit = JSON.parse(readFileSync("marketing/tour-kit/app-tour.json", "utf8"));

test("demo mode shows exactly the kit's sample posts and simulates the queue", async () => {
  assert.deepEqual(SAMPLE.map((d) => ({ text: d.text, date: d.date.slice(0, 10), reposts: d.retweets, likes: d.likes })), kit.samplePosts);
  let now = 1000;
  const send = demoServer(() => now);
  const call = async (url: string, body?: unknown) => (await (await send(url, body ? { method: "POST", body: JSON.stringify(body) } : {})).json()) as any;
  const { id } = await call("/api/ask", { text: "Find my posts about coffee" });
  assert.deepEqual((await call("/api/live")).searches, [], "the answer takes a moment");
  now += 2000;
  const [hit] = (await call("/api/live")).searches;
  assert.equal(hit.ask, id);
  assert.equal(hit.keys.length, 4);
  const keys = hit.keys.slice(0, 2);
  assert.equal(Object.keys((await call("/api/marks", { add: keys })).marks).length, 2);
  const added = await call("/api/queue/add", { keys });
  assert.deepEqual([added.added, added.queue.left, added.marks], [2, 2, {}]);
  now += 10_000;
  const end = await call("/api/live");
  assert.deepEqual([end.queue.done, end.queue.left, end.removed], [2, 0, keys]);
  assert.ok(end.queue.end);
});

test("the timeline and the countdown follow the video", () => {
  const cues = [0.5, 8, 13, 22];
  assert.deepEqual([0, 7.9, 8, 14, 23].map((t) => stepAt(cues, t)), [0, 0, 1, 2, 3]);
  assert.deepEqual(timeline(cues, 3, 10.5, 25), [{ width: 8, full: 1 }, { width: 5, full: 0.5 }, { width: 12, full: 0 }]);
  assert.deepEqual([timeLeft(0, 24.8), timeLeft(24.7, 24.8), timeLeft(24.8, 24.8), timeLeft(0, 75)], ["0:25 left", "0:01 left", "0:00 left", "1:15 left"]);
});

test("the tour videos are on the website, not in the npm package", () => {
  const { files } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.ok(!files.some((f: string) => f.startsWith("site")));
  assert.equal(existsSync("web/tour"), false);
  assert.match(readFileSync("web/tour.js", "utf8"), /"https:\/\/osoji\.sh\/tour"/);
  for (const look of ["light", "dark"]) {
    for (const ext of ["mp4", "webm", "jpg", "vtt"]) assert.ok(existsSync(`site/tour/tour-${look}.${ext}`), `${look} ${ext}`);
    assert.equal(JSON.parse(readFileSync(`site/tour/tour-${look}.cues.json`, "utf8")).length, 4);
  }
});

test("the server sends the archive's videos in parts and remembers that the tour was shown", async () => {
  const { dir, env } = fixture();
  const file = readFileSync("site/tour/tour-light.mp4");
  mkdirSync(`${dir}/data/tweets_media`);
  writeFileSync(`${dir}/data/tweets_media/10-a.mp4`, file);
  const port = String(20000 + Math.floor(Math.random() * 20000));
  const server = spawn(process.execPath, ["src/cli.ts", "server"], { env: { ...env, PORT: port }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve) => server.stderr.once("data", resolve));
  const url = `http://127.0.0.1:${port}`;
  try {
    const get = (range: string) => fetch(`${url}/api/media?name=10-a.mp4`, { headers: { range } });
    const some = await get("bytes=2-5");
    assert.equal(some.status, 206);
    assert.equal(some.headers.get("content-range"), `bytes 2-5/${file.length}`);
    assert.deepEqual(Buffer.from(await some.arrayBuffer()), file.subarray(2, 6));
    assert.deepEqual(Buffer.from(await (await get("bytes=-3")).arrayBuffer()), file.subarray(-3));
    assert.equal((await (await get("bytes=0-")).arrayBuffer()).byteLength, file.length);
    assert.equal((await get(`bytes=${file.length}-`)).status, 416);
    const post = await poster(url);
    const setup = async () => ((await (await fetch(`${url}/api/live`)).json()) as any).setup;
    assert.equal((await setup()).tour, undefined);
    await post("/api/setup", { tour: true });
    assert.deepEqual([(await setup()).tour, (await setup()).done], [true, true]);
    await post("/api/logout", { over: true });
    assert.equal(existsSync(`${env.DATA_DIR}/setup.json`), false, "start over shows it again");
  } finally {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
