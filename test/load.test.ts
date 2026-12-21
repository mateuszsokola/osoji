import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";
import { decode } from "@toon-format/toon";

/** A minimal zip (stored, no compression), enough to test loading without a zip tool. */
function zip(files: Record<string, string>) {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const n = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt32LE(crc32(data), 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(n.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, n);
    parts.push(head, n, data);
    offset += head.length + n.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

const ytd = (value: unknown) => `window.YTD.x.part0 = ${JSON.stringify(value)}`;
const tweet = (id: string, text: string) => ({ tweet: { id_str: id, full_text: text, created_at: "Fri Jan 06 10:00:00 +0000 2012", favorite_count: "0", retweet_count: "0" } });

test("the agent finds an archive zip on this machine and loads only the needed files", () => {
  const home = mkdtempSync(path.join(tmpdir(), "tc-load-"));
  const env = { HOME: home, OSOJI_HOME: path.join(home, ".tc"), PATH: process.env.PATH };
  const cli = (...args: string[]) => decode(execFileSync(process.execPath, ["src/cli.ts", ...args], { env }).toString()) as any;
  try {
    mkdirSync(path.join(home, "Downloads"));
    const tweets = Array.from({ length: 60 }, (_, i) => tweet(String(100 + i), `post ${i}`));
    const zipPath = path.join(home, "Downloads", "twitter-2026-12-01-abc.zip");
    writeFileSync(
      zipPath,
      zip({
        "data/account.js": ytd([{ account: { accountId: "1", username: "u", accountDisplayName: "U" } }]),
        "data/tweets.js": ytd(tweets),
        "data/like.js": ytd([{ like: { tweetId: "30", fullText: "liked" } }]),
        "data/direct-messages.js": ytd([{ secret: true }]),
      }),
    );
    writeFileSync(path.join(home, "Downloads", "notes.zip"), "not an archive");
    assert.throws(() => execFileSync(process.execPath, ["src/cli.ts", "find"], { env, stdio: "pipe" }), "must say where to look");
    assert.deepEqual(cli("find", "desktop").found ?? [], [], "looks only where asked");
    const found = cli("find", "downloads").found;
    assert.deepEqual(found.map((f: any) => f.path), [zipPath]);
    const loaded = cli("load", zipPath);
    assert.deepEqual([loaded.items, loaded.counts.tweets, loaded.counts.likes], [61, 60, 1]);
    assert.equal(existsSync(path.join(home, ".tc", "archive", "data", "direct-messages.js")), false, "DMs are skipped");
    const index = readFileSync(loaded.index.path, "utf8");
    assert.equal(loaded.index.rows, 61);
    assert.match(index, /"tweets:100",2012-01-06,0,post 0/, "one TOON row per item");
    assert.match(index, /"likes:30",/);
    assert.equal(cli("summary").counts.tweets["2012"], 60, "remembered for the next run");
    // A batch holds at most 50.
    const marked = cli("mark", ...tweets.map((t) => `tweets:${t.tweet.id_str}`));
    assert.deepEqual([marked.ticked, marked.skipped_over_limit], [50, 10]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a bad zip is refused and nothing is loaded", () => {
  const home = mkdtempSync(path.join(tmpdir(), "tc-bad-"));
  const env = { HOME: home, OSOJI_HOME: path.join(home, ".tc"), PATH: process.env.PATH };
  try {
    const bad = path.join(home, "x.zip");
    writeFileSync(bad, zip({ "data/tweets.js": ytd([tweet("1", "x")]), "../evil.js": "no" }));
    assert.throws(() => execFileSync(process.execPath, ["src/cli.ts", "load", bad], { env, stdio: "pipe" }));
    assert.equal(existsSync(path.join(home, "evil.js")), false);
    assert.equal(existsSync(path.join(home, ".tc", "archive")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("split archive files and verified.js are all read from a zip", () => {
  const home = mkdtempSync(path.join(tmpdir(), "tc-split-"));
  const env = { HOME: home, OSOJI_HOME: path.join(home, ".tc"), PATH: process.env.PATH };
  const cli = (...args: string[]) => decode(execFileSync(process.execPath, ["src/cli.ts", ...args], { env }).toString()) as any;
  try {
    const zipPath = path.join(home, "twitter-split.zip");
    writeFileSync(
      zipPath,
      zip({
        "data/account.js": ytd([{ account: { accountId: "1", username: "u", accountDisplayName: "U" } }]),
        "data/verified.js": ytd([{ verified: { verified: true } }]),
        "data/tweets.js": ytd([tweet("100", "a")]),
        "data/tweets-part1.js": ytd([tweet("101", "b")]),
        "data/tweets-part10.js": ytd([tweet("103", "d")]),
        "data/tweets-part2.js": ytd([tweet("102", "c")]),
        "data/like.js": ytd([{ like: { tweetId: "30", fullText: "x" } }]),
        "data/like-part1.js": ytd([{ like: { tweetId: "31", fullText: "y" } }]),
      }),
    );
    const loaded = cli("load", zipPath);
    assert.deepEqual([loaded.counts.tweets, loaded.counts.likes], [4, 2]);
    assert.ok(existsSync(path.join(home, ".tc", "archive", "data", "verified.js")), "verified.js is unpacked");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
