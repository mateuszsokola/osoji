// The page's first-run setup: which step the user is on, so they can close the page and come back a day later.
import { rmSync } from "node:fs";
import path from "node:path";
import { archive } from "./archive.ts";
import { HOME, saveConfig } from "./config.ts";
import { dataFile, readData, writeData } from "./session.ts";

export const SETUP_STEPS = ["oask", "osteps", "owalk", "owhere", "olook", "opick", "oload", "oloaded", "onozip", "onotx", "osetup", "oconsole", "oclient", "oconn", "owait", "ook", "ofail", "owrong", "oready", "olater"];

// job: what the page last asked the agent to do, so it knows which answer is new.
// tour: the "How it works" video was shown once.
export type Setup = { at?: string; ticks: Record<string, boolean>; later?: boolean; done?: boolean; tour?: boolean; job?: { kind: "find" | "load"; at: number } };

export function setup(): Setup {
  const saved = readData<Setup>("setup.json");
  // An archive loaded before the page had setup: nothing to walk through.
  return saved ?? { ticks: {}, done: archive().items.length > 0 };
}

export function saveSetup(change: Partial<Record<keyof Setup, unknown>>): Setup {
  const next = { ...setup() };
  if (typeof change.at === "string" && SETUP_STEPS.includes(change.at)) next.at = change.at;
  if (change.ticks && typeof change.ticks === "object")
    next.ticks = Object.fromEntries(Object.entries(change.ticks as Record<string, unknown>).filter(([k, v]) => /^[a-z]\d{1,2}$/.test(k) && typeof v === "boolean")) as Record<string, boolean>;
  if (typeof change.later === "boolean") next.later = change.later;
  if (typeof change.done === "boolean") next.done = change.done;
  if (typeof change.tour === "boolean") next.tour = change.tour;
  if (change.job) next.job = change.job as Setup["job"];
  writeData("setup.json", next);
  return next;
}

// What starting over forgets. Not agent.json or session.json: the agent still needs to hear that the session closed.
const FORGET = ["asks", "auth", "checked", "cleanup", "cleanup-draft", "cleanup-picks", "found", "load", "marked", "removed", "searches", "setup", "shown", "steps", "suggestions", "work", "token", "view", "x-lost", "queue"];

/**
 * Start over: forget everything osoji saved, so the next /osoji opens "Got your X archive?".
 * Deletes only osoji's own copies: never the archive zip, a folder the user loaded, or anything on X.
 * The caller disconnects X first (that revokes the login on X's side).
 */
export function startOver() {
  saveConfig({ ARCHIVE_DIR: undefined, BATCH_SIZE: undefined });
  delete process.env.ARCHIVE_DIR;
  rmSync(path.join(HOME, "archive"), { recursive: true, force: true }); // the files osoji unpacked from the zip
  rmSync(path.join(HOME, "index.toon"), { force: true }); // the search index: it holds post text
  for (const name of FORGET) rmSync(dataFile(`${name}.json`), { force: true });
  rmSync(dataFile("removed.json.bak"), { force: true }); // the Removed list from before it had times
  writeData("session.json", { closed: Date.now() }); // no "Welcome back": there is nothing to come back to
}
