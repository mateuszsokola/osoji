import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/**
 * Which code this process runs: the size and time of each file next to this one (src/ from source, dist/ from npx).
 * The server reports it; an agent that finds a server on other code replaces it, so an update takes effect.
 */
export function buildNow() {
  const src = path.dirname(fileURLToPath(import.meta.url));
  // The code next to this file, and the page in ../web (served from disk, but an open page only reloads for a new server).
  return [src, path.join(src, "..", "web")]
    .map((dir) => {
      try {
        return readdirSync(dir)
          .filter((f) => /\.(ts|mjs|js|html|css)$/.test(f))
          .sort()
          .map((f) => {
            const s = statSync(path.join(dir, f));
            return `${f}:${s.size}:${Math.floor(s.mtimeMs)}`;
          })
          .join("|");
      } catch {
        return "";
      }
    })
    .join("#");
}
/** The files this process started with. buildNow() differs once osoji was updated on disk. */
export const BUILD = buildNow();

// Settings and data live outside the package, so `npx` runs keep them.
export const HOME = process.env.OSOJI_HOME || path.join(homedir(), ".osoji");

// The tool used to be called tweet-cleaner. Move its folder once, and point saved paths at the new one.
const OLD_HOME = path.join(homedir(), ".tweet-cleaner");
if (!process.env.OSOJI_HOME && !existsSync(HOME) && existsSync(OLD_HOME)) {
  renameSync(OLD_HOME, HOME);
  const file = path.join(HOME, "config.env");
  if (existsSync(file)) writeFileSync(file, readFileSync(file, "utf8").split(OLD_HOME).join(HOME), { mode: 0o600 });
}
export const CONFIG = path.join(HOME, "config.env");
export const KEYS = ["ARCHIVE_DIR", "X_CLIENT_ID", "DRY_RUN", "BATCH_SIZE"] as const;

const fromFile = new Set<string>();
const read = (): Record<string, string | undefined> => (existsSync(CONFIG) ? parseEnv(readFileSync(CONFIG, "utf8")) : {});

// Keys the caller set in the environment; those win over config.env.
const pinned = new Set<string>();

/** Fills process.env from config.env; variables already set win. */
export function loadConfig() {
  for (const key of KEYS) if (process.env[key] !== undefined && !fromFile.has(key)) pinned.add(key);
  for (const [key, value] of Object.entries(read())) {
    if (process.env[key] !== undefined) continue;
    process.env[key] = value;
    fromFile.add(key);
  }
  process.env.DATA_DIR ||= path.join(HOME, "data");
}

export function saveConfig(changes: Partial<Record<(typeof KEYS)[number], string>>) {
  const next = { ...read(), ...changes };
  const lines = KEYS.filter((k) => next[k] !== undefined).map((k) => {
    if (/["\n]/.test(next[k]!)) throw new Error(`${k} must not contain quotes or new lines`);
    return `${k}="${next[k]}"`;
  });
  mkdirSync(HOME, { recursive: true });
  writeFileSync(CONFIG, `${lines.join("\n")}\n`, { mode: 0o600 });
}

/** The archive folder. Read from config.env each time, so the web server sees an archive the agent loads later. */
export const archiveDir = () => (pinned.has("ARCHIVE_DIR") ? process.env.ARCHIVE_DIR : (read().ARCHIVE_DIR ?? process.env.ARCHIVE_DIR));

/** X allows about 50 deletions per 15 minutes, so one batch is 50 unless the user changes it. */
export const DEFAULT_BATCH = 50;
/** At most this many items per batch, so per confirm. Read from config.env each time: the user can change it while the web server runs. */
export const batchSize = () => {
  const n = Number(pinned.has("BATCH_SIZE") ? process.env.BATCH_SIZE : read().BATCH_SIZE);
  return Number.isSafeInteger(n) && n > 0 ? n : DEFAULT_BATCH;
};

// Removal is real once X is connected. DRY_RUN=1 only simulates it: for tests and trying the app out.
export const dryRun = () => process.env.DRY_RUN === "1";

/** The X Client ID, read from config.env each time (the agent saves it while the server runs). Never printed. */
// CLIENT_ID is what X's own CLI (xurl) reads, so a user who set it up for xurl needs nothing more. X_CLIENT_ID wins.
export const clientIdSetting = () => (pinned.has("X_CLIENT_ID") ? process.env.X_CLIENT_ID : (read().X_CLIENT_ID ?? (fromFile.has("X_CLIENT_ID") ? undefined : process.env.X_CLIENT_ID))) || process.env.CLIENT_ID || undefined;

/** Deletes the X Client ID from this computer. The app itself stays in the user's X developer account. */
export function forgetClientId() {
  saveConfig({ X_CLIENT_ID: undefined });
  if (fromFile.has("X_CLIENT_ID")) delete process.env.X_CLIENT_ID;
}

// 5317: in no common tool's default range (not 3000, AirPlay's 5000, Vite's 5173 or Postgres's 5432).
// X sign-in returns to this exact port, so the X app's callback URL names it.
export const DEFAULT_PORT = 5317;
export const PORT = Number(process.env.PORT) || DEFAULT_PORT;
export const APP_URL = `http://127.0.0.1:${PORT}`;
