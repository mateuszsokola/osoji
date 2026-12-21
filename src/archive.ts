import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { parseYtd, toLike, toTweet } from "./parse.ts";
import { archiveDir } from "./config.ts";
import { readData, writeData } from "./session.ts";
import type { Item, Profile } from "./types.ts";

// Items come from one place: the user's unzipped X archive. The agent finds and loads it (`osoji load`).
export type Me = { id: string; username: string; name: string; avatar?: string };

type Loaded = { items: Item[]; media: Map<string, string>; profile: Profile; accountId?: string; dir?: string };

/** The archive's data folder, when ARCHIVE_DIR points at an unzipped archive. */
function dataDir() {
  const dir = archiveDir();
  return dir && existsSync(path.join(dir, "data", "tweets.js")) ? path.join(dir, "data") : undefined;
}

const EMPTY: Loaded = { items: [], media: new Map(), profile: { name: "Your account", handle: "" } };

function readArchive(dir: string): Loaded {
  // Only the files listed here are ever read: no DMs, IPs or phone numbers.
  const read = (name: string) => {
    // X splits big files into name.js, name-part1.js, name-part2.js ...
    const part = (f: string) => Number(/-part(\d+)\.js$/.exec(f)?.[1] ?? -1);
    const files = readdirSync(dir).filter((f) => f === `${name}.js` || (f.startsWith(`${name}-part`) && part(f) >= 0));
    return files.sort((a, b) => part(a) - part(b)).flatMap((f) => parseYtd(readFileSync(path.join(dir, f), "utf8")));
  };
  const media = new Map<string, string>();
  const byTweet = new Map<string, string[]>();
  for (const folder of ["tweets_media", "community_tweet_media"]) {
    const sub = path.join(dir, folder);
    if (!existsSync(sub)) continue;
    for (const name of readdirSync(sub)) {
      media.set(name, path.join(sub, name));
      const id = name.split("-")[0];
      byTweet.set(id, [...(byTweet.get(id) ?? []), name]);
    }
  }
  const longTexts = read("note-tweet").map((n) => n.noteTweet.core.text as string);
  const tweets = [...read("tweets").map((raw) => toTweet(raw, longTexts)), ...read("community-tweet").map((raw) => toTweet(raw, longTexts, true))];
  for (const t of tweets) t.media = byTweet.get(t.id) ?? [];
  // Only the id, name and handle are taken from account.js, never the email.
  const { accountId, username, accountDisplayName } = read("account")[0].account;
  const url: string | undefined = read("profile")[0]?.profile.avatarMediaUrl;
  const avatar = url && `${accountId}-${url.split("/").pop()}`;
  const file = avatar && path.join(dir, "profile_media", avatar);
  if (file && existsSync(file)) media.set(avatar, file);
  // verified.js holds only a yes or no for the account.
  const verified = read("verified")[0]?.verified?.verified === true;
  const profile = { name: accountDisplayName, handle: username, avatar: file && existsSync(file) ? avatar : undefined, ...(verified && { verified }) };
  return { items: [...tweets, ...read("like").map(toLike)], media, profile, accountId, dir: path.dirname(dir) };
}

/** Newest change time across tweets.js and its -partN files. */
export function tweetsMtime(dataFolder: string) {
  const files = readdirSync(dataFolder).filter((f) => /^tweets(-part\d+)?\.js$/.test(f));
  return Math.max(...files.map((f) => statSync(path.join(dataFolder, f)).mtimeMs));
}

let cache: { key: string; value: Loaded } | undefined;

/** The loaded archive, or an empty one. Re-reads when ARCHIVE_DIR changes. */
export function archive(): Loaded {
  const dir = dataDir();
  // A new zip unpacks into the same folder, so the file time is part of the key.
  const key = dir ? `${dir}|${tweetsMtime(dir)}` : "";
  if (cache?.key !== key) cache = { key, value: dir ? readArchive(dir) : EMPTY };
  return cache.value;
}

/** The account whose items are loaded. */
export function accountId(): string {
  const id = archive().accountId;
  if (!id) throw new Error("Load your X archive first");
  return id;
}

