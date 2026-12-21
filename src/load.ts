// The agent finds the user's X archive on this machine and loads it. The page never uploads anything.
import { existsSync, readdirSync, statSync } from "node:fs";
import { upgradeLog } from "./removed.ts";
import { homedir } from "node:os";
import path from "node:path";
import { archive } from "./archive.ts";
import { HOME, saveConfig } from "./config.ts";
import { buildIndex } from "./index.ts";
import { writeData } from "./session.ts";
import { extractArchive } from "./unzip.ts";

// Only these two folders, or a path the user gives.
export const PLACES = ["downloads", "desktop"] as const;
export type Place = (typeof PLACES)[number];
// X names its archive like twitter-2026-12-01-<hash>.zip; some people rename it.
const ZIP = /^(twitter|x)[-_].*\.zip$|archive.*\.zip$/i;

const isArchiveDir = (dir: string) => existsSync(path.join(dir, "data", "tweets.js"));

/** Zips and unzipped folders that look like an X archive, newest first. Looks one level deep, only in the folders the user agreed to. */
export function findArchives(where: Place[]) {
  if (!where.length) throw new Error(`Say where to look: ${PLACES.join(", ")}. Ask the user first.`);
  const places = where.map((p) => path.join(homedir(), p[0].toUpperCase() + p.slice(1)));
  const found: { path: string; kind: "zip" | "folder"; size_mb: number; modified: string }[] = [];
  for (const place of places) {
    let names: string[];
    try {
      names = readdirSync(place);
    } catch {
      continue;
    }
    for (const name of names) {
      const full = path.join(place, name);
      try {
        const st = statSync(full);
        if (st.isFile() && ZIP.test(name)) found.push({ path: full, kind: "zip", size_mb: Math.round(st.size / 1e6), modified: st.mtime.toISOString().slice(0, 10) });
        else if (st.isDirectory() && isArchiveDir(full)) found.push({ path: full, kind: "folder", size_mb: 0, modified: st.mtime.toISOString().slice(0, 10) });
      } catch {
        // unreadable entry: skip
      }
    }
  }
  found.sort((a, b) => b.modified.localeCompare(a.modified));
  // The page's setup shows the list; the user picks one there.
  writeData("found.json", { at: Date.now(), where, found });
  return found;
}

function use(dir: string) {
  saveConfig({ ARCHIVE_DIR: dir });
  process.env.ARCHIVE_DIR = dir;
  upgradeLog(); // an old Removed list gets its text from this archive
  const { items, profile } = archive();
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.section] = (counts[i.section] ?? 0) + 1;
  return { loaded: dir, handle: profile.handle, items: items.length, counts, index: buildIndex(), next: "The page shows the result and walks the user through the rest of setup. Say nothing in the terminal; call wait_for_feedback (CLI: poll) again. If the page is not open, open_app (CLI: osoji open) first." };
}

/** Loads an archive zip (only the needed files are unpacked into ~/.osoji/archive) or an unzipped folder. */
export async function loadArchive(where: string) {
  const full = path.resolve(where.replace(/^~(?=$|\/)/, homedir()));
  // The page's setup shows whether it worked.
  const file = path.basename(full);
  try {
    const result = await loadFrom(full);
    writeData("load.json", { at: Date.now(), ok: true, file });
    return result;
  } catch (e) {
    writeData("load.json", { at: Date.now(), ok: false, file, error: (e as Error).message, missing: !existsSync(full) });
    throw e;
  }
}

async function loadFrom(full: string) {
  if (!existsSync(full)) throw new Error(`Not found: ${full}`);
  if (statSync(full).isDirectory()) {
    if (!isArchiveDir(full)) throw new Error("No data/tweets.js in that folder. Give the X archive zip or its unzipped folder.");
    return use(full);
  }
  const target = path.join(HOME, "archive");
  await extractArchive(full, target);
  return use(target);
}
