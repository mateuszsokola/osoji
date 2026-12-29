// This osoji's version, the once-a-day check for a newer one, and upgrades of files an older osoji left in ~/.osoji.
// version.json: { format, checked, latest }. format: how many of the MIGRATIONS below these files have had.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { searches, shown, suggestions, markShown } from "./chat.ts";
import { CONFIG, HOME } from "./config.ts";

export const VERSION = (JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")) as { version: string }).version;

const FILE = path.join(HOME, "version.json");
const DAY = 24 * 60 * 60 * 1000;
type Saved = { format?: number; checked?: number; latest?: string };

function saved(): Saved {
  try {
    return (JSON.parse(readFileSync(FILE, "utf8")) as Saved | null) ?? {};
  } catch {
    return {};
  }
}

function replace(file: string, text: string) {
  writeFileSync(`${file}.${process.pid}.tmp`, text, { mode: 0o600 });
  renameSync(`${file}.${process.pid}.tmp`, file);
}

function save(change: Saved) {
  mkdirSync(HOME, { recursive: true });
  replace(FILE, JSON.stringify({ ...saved(), ...change }));
}

/**
 * Upgrades of saved files, oldest first. Only add to the end: the position is the format number.
 * Each must be safe to run twice and on a new, empty folder. One that could lose the user's data copies the file first.
 */
const MIGRATIONS: (() => void)[] = [
  // 1 (0.4.0): osoji before 0.3.0 could keep an X Client Secret here. Nothing reads it now. No copy: it is a secret.
  () => {
    if (!existsSync(CONFIG)) return;
    const text = readFileSync(CONFIG, "utf8");
    const kept = text.split("\n").filter((line) => !/^\s*(export\s+)?X_CLIENT_SECRET\s*=/.test(line)).join("\n");
    if (kept !== text) replace(CONFIG, kept);
  },
  // 2 (after 0.5.0): osoji did not save which lists the page had shown. The ones here now count as shown, so they do not pop up.
  () => {
    const old = { hit: searches()[0]?.at ?? "", sugg: suggestions().at ?? "" };
    if ((old.hit || old.sugg) && !shown().hit && !shown().sugg) markShown(old);
  },
];

/** Runs the upgrades these files have not had. Returns what went wrong, if anything; the next start tries again. */
export function migrate(): string | undefined {
  if (!existsSync(HOME)) return;
  // Files from a newer osoji have a higher number and are left alone.
  for (let n = saved().format ?? 0; n < MIGRATIONS.length; n++) {
    try {
      MIGRATIONS[n]();
      save({ format: n + 1 });
    } catch (e) {
      return `Could not upgrade the files in ${HOME} (step ${n + 1}): ${(e as Error).message}`;
    }
  }
}

const isVersion = (v: unknown): v is string => typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v);

export function newer(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  const i = x.findIndex((n, at) => n !== y[at]);
  return i >= 0 && x[i] > y[i];
}

/**
 * The newest osoji on npm when it is newer than this one. Asks npm at most once a day, also after a failed try, and
 * sends nothing about the user. Never throws and never installs. OSOJI_NO_UPDATE_CHECK=1 turns it off.
 */
export async function checkUpdate(): Promise<{ latest: string; say: string; next: string } | undefined> {
  if (process.env.OSOJI_NO_UPDATE_CHECK === "1") return;
  let { checked = 0, latest } = saved();
  const age = Date.now() - checked;
  if (!(age >= 0 && age < DAY)) {
    try {
      const res = await fetch(process.env.OSOJI_NPM_URL || "https://registry.npmjs.org/osoji/latest", { signal: AbortSignal.timeout(2_000) });
      const found = res.ok ? ((await res.json()) as { version?: unknown }).version : undefined;
      if (isVersion(found)) latest = found;
    } catch {} // offline: ask again tomorrow
    try {
      save({ checked: Date.now(), latest });
    } catch {} // a sandbox may block writing
  }
  if (!isVersion(latest) || !newer(latest, VERSION)) return;
  return {
    latest,
    say: `osoji ${latest} is out (you have ${VERSION}). Say “update osoji” to get it.`,
    next: `Only when the user says yes: run npx -y osoji@${latest} install, then ask them to restart this agent and run /osoji. Saved files are upgraded by themselves.`,
  };
}
