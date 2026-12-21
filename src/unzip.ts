// Unpacks an X archive zip the agent found on this machine. Only the files the app uses are extracted: no DMs, IPs or phone numbers.
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";

const WANTED = [/^data\/(tweets|like|account|profile|verified|note-tweet|community-tweet)(-part\d+)?\.js$/, /^data\/(tweets_media|community_tweet_media|profile_media)\/(?!\.\.?$)[^/\\]+$/];
const MAX_FILE = 500e6;

export function extractArchive(zip: string, target: string): Promise<{ files: number }> {
  return new Promise((resolve, reject) => {
    yauzl.open(zip, { lazyEntries: true, autoClose: true }, (err, z) => {
      if (err) return reject(new Error("That file is not a zip archive"));
      const tmp = `${target}.tmp`;
      rmSync(tmp, { recursive: true, force: true });
      mkdirSync(tmp, { recursive: true });
      const fail = (e: Error) => {
        rmSync(tmp, { recursive: true, force: true });
        reject(e);
      };
      let files = 0;
      z.on("error", fail);
      z.on("end", () => {
        if (!existsSync(path.join(tmp, "data", "tweets.js"))) return fail(new Error("No data/tweets.js in this zip. Use the archive X sent you."));
        rmSync(target, { recursive: true, force: true });
        renameSync(tmp, target);
        resolve({ files });
      });
      z.on("entry", (entry: yauzl.Entry) => {
        const name: string = entry.fileName;
        // Names are matched against fixed patterns, so nothing can be written outside the target.
        if (!WANTED.some((r) => r.test(name)) || entry.uncompressedSize > MAX_FILE) return z.readEntry();
        z.openReadStream(entry, (e, stream) => {
          if (e) return fail(e);
          const dest = path.join(tmp, name);
          mkdirSync(path.dirname(dest), { recursive: true });
          pipeline(stream, createWriteStream(dest)).then(() => {
            files++;
            z.readEntry();
          }, fail);
        });
      });
      z.readEntry();
    });
  });
}
