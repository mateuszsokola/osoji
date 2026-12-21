// The Removed list (removed.json): every item X confirmed as removed, or said no longer exists. A JSON array, newest last.
// Never written in a dry run, for a failed item or by the tutorial. The newest entry per key decides: after "Like again"
// or "Repost again" the item is back under Likes or Reposts.
// Files from before the list existed hold plain keys ("tweets:1001"); upgradeLog() turns them into entries without a time.
import { copyFileSync, existsSync } from "node:fs";
import { archive } from "./archive.ts";
import { dataFile, readData, writeData } from "./session.ts";
import type { Item, Section } from "./types.ts";

export type How = "removed" | "unliked" | "undone" | "already_gone" | "liked_again" | "reposted_again";
export type Removal = {
  key: string;
  kind: Section;
  text: string;
  date: string;
  likes?: number;
  author?: { name: string; handle: string };
  url: string;
  /** ISO time X confirmed it; null for entries from before the list existed. */
  at: string | null;
  how: How;
  /** Reposts: the original post, needed to repost it again. */
  source?: string;
};

const FILE = "removed.json";
const BACK = new Set<How>(["liked_again", "reposted_again"]);

/** What a removal of this kind is called. */
export const howOf = (section: string): How => (section === "likes" ? "unliked" : section === "retweets" ? "undone" : "removed");

const items = () => new Map(archive().items.map((i) => [`${i.section}:${i.id}`, i]));

function entry(key: string, how: How, at: string | null, item: Item | undefined, extra: Partial<Removal> = {}): Removal {
  const [kind, id] = key.split(":");
  return { key, kind: kind as Section, text: item?.text ?? "", date: item?.date ?? "", likes: item?.likes, author: item?.author, url: item?.url ?? `https://x.com/i/web/status/${id}`, at, how, ...extra };
}

function raw(): (string | Removal)[] {
  const r = readData<unknown>(FILE);
  return Array.isArray(r) ? (r as (string | Removal)[]) : [];
}

/** The log, with old plain keys shown as entries without a time. */
function log(): Removal[] {
  const all = raw();
  if (!all.some((r) => typeof r === "string")) return all as Removal[];
  const map = items();
  return all.map((r) => (typeof r === "string" ? entry(r, howOf(r.split(":")[0]), null, map.get(r)) : r));
}

/**
 * Turns a log from before the Removed list into entries, once, with text, date and link from the archive.
 * Keeps the old file as removed.json.bak. Waits until an archive is loaded, since the text comes from it.
 */
export function upgradeLog() {
  if (!raw().some((r) => typeof r === "string") || !archive().items.length) return;
  if (!existsSync(dataFile(`${FILE}.bak`))) copyFileSync(dataFile(FILE), dataFile(`${FILE}.bak`));
  writeData(FILE, log());
}

/** Records one item X just confirmed (or said is already gone). */
export function logRemoval(key: string, how: How, extra: Partial<Removal> = {}) {
  writeData(FILE, [...log(), entry(key, how, new Date().toISOString(), items().get(key), extra)]);
}

/** The newest entry for each key, oldest first. */
function latest(): Removal[] {
  const map = new Map<string, Removal>();
  for (const e of log()) {
    map.delete(e.key); // so a key that comes back moves to the end
    map.set(e.key, e);
  }
  return [...map.values()];
}

/** Keys that are removed now. */
export const removed = (): string[] => latest().filter((e) => !BACK.has(e.how)).map((e) => e.key);

/** What the Removed list shows: newest first; entries without a time last. */
export function removedList(): Removal[] {
  const now = latest().filter((e) => !BACK.has(e.how));
  return [...now.filter((e) => e.at).reverse(), ...now.filter((e) => !e.at).reverse()];
}

/** The newest entry for a key, if any. */
export const lastFor = (key: string) => latest().find((e) => e.key === key);

/** The original post of a repost, if osoji saw it when undoing the repost. */
export const sourceOf = (key: string) => [...log()].reverse().find((e) => e.key === key && e.source)?.source;
