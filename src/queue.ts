// The removal queue (queue.json). The page adds what the user confirmed; this server, never the agent, works through it,
// one item at a time, also with the page closed. Each kind (posts and replies, likes, reposts) has its own X limit:
// when one waits, the others go on. Saved before every call to X, so a crash never removes an item twice.
import { accountId, archive } from "./archive.ts";
import { lookup } from "./alive.ts";
import { dryRun } from "./config.ts";
import { marks } from "./marks.ts";
import { howOf, logRemoval, sourceOf } from "./removed.ts";
import { readData, writeData } from "./session.ts";
import type { Section } from "./types.ts";
import { LoginRefused, NoCredits, RateLimited, XError, connected, readBalance, remove } from "./x.ts";

export type Kind = "posts" | "likes" | "reposts";
export const KINDS: Kind[] = ["posts", "likes", "reposts"];
export const kindOf = (key: string): Kind => (key.startsWith("likes:") ? "likes" : key.startsWith("retweets:") ? "reposts" : "posts");

type Queue = {
  items: { key: string; flight?: boolean }[];
  /** Handled: removed, or already gone on X. */
  done: number;
  gone: number;
  failed: string[];
  /** X's code for each failed item (0: X gave none). Items that failed before osoji kept codes have no entry. */
  codes?: Record<string, number>;
  /** X has no credits left: everything waits for Resume. still: when Resume last heard the same. cap: X refuses although there is a balance. */
  credits?: { at: number; still?: number; cap?: boolean };
  /** Per kind: when X lets it go on (ms). */
  wait: Partial<Record<Kind, number>>;
  paused?: boolean;
  at: number;
  /** When the last item was handled. */
  end?: number;
  /** What the page last saw, for "removed while you were away". */
  seen?: { at: number; done: number };
};

const FILE = "queue.json";
const GAP = 300; // between two calls to X
const NO_ANSWER_MS = 60_000; // X did not answer: that kind tries again after a minute

export const queue = (): Queue | null => readData<Queue>(FILE) ?? null;
const save = (q: Queue | null) => writeData(FILE, q);

/** A queue that still has work (paused or not). */
export const queueActive = () => {
  const q = queue();
  return !!q && !q.end && q.items.length > 0;
};

/** What the page shows. */
export function queueState() {
  const q = queue();
  if (!q) return null;
  const now = Date.now();
  const kinds = KINDS.map((kind) => {
    const left = q.items.filter((i) => kindOf(i.key) === kind).length;
    const until = q.wait[kind] && q.wait[kind]! > now ? q.wait[kind]! : null;
    return { kind, left, until, cap: until ? until - now > 2 * 3600_000 : false };
  }).filter((k) => k.left);
  return {
    keys: q.items.map((i) => i.key),
    now: q.items.find((i) => i.flight)?.key ?? null,
    left: q.items.length,
    done: q.done,
    gone: q.gone,
    failed: q.failed,
    /** Failed items without a code: from before osoji knew "no credits", so that may be why. */
    unexplained: q.failed.filter((k) => q.codes?.[k] === undefined).length,
    credits: q.credits ?? null,
    kinds,
    paused: !!q.paused,
    at: q.at,
    end: q.end ?? null,
  };
}

/** Adds confirmed items (the page allows 50 at a time); they leave the selection. */
export function addToQueue(keys: string[]) {
  const known = new Set(archive().items.map((i) => `${i.section}:${i.id}`));
  let q = queue();
  if (!q || q.end) q = { items: [], done: 0, gone: 0, failed: [], wait: {}, at: Date.now() };
  const have = new Set(q.items.map((i) => i.key));
  const add = [...new Set(keys)].filter((k) => known.has(k) && !have.has(k));
  q.items.push(...add.map((key) => ({ key })));
  save(q);
  dropMarks(add);
  kick();
  return add.length;
}

function dropMarks(keys: string[]) {
  const m = marks();
  for (const k of keys) delete m[k];
  writeData("marked.json", m);
}

/** Puts items back in the selection, past the usual 50: the page then offers "Remove first 50". */
function restoreMarks(keys: string[]) {
  writeData("marked.json", { ...marks(), ...Object.fromEntries(keys.map((k) => [k, "you"])) });
}

/** Takes one item out. Refused once osoji has sent it to X. */
export function takeOut(key: string): boolean {
  const q = queue();
  const item = q?.items.find((i) => i.key === key);
  if (!q || !item || item.flight) return false;
  q.items = q.items.filter((i) => i !== item);
  if (!q.items.length) q.end = Date.now();
  save(q);
  return true;
}

export function pauseQueue(paused: boolean) {
  const q = queue();
  if (!q) return;
  q.paused = paused;
  save(q);
  if (!paused) kick();
}

/** Resume after "no credits": asks X once, with the next item. Still no credits: everything stays stopped. */
export async function resumeCredits() {
  const q = queue();
  if (!q?.credits || running || !connected()) return;
  running = true;
  let result: Result | undefined;
  try {
    if (q.paused) save({ ...q, paused: false });
    const item = next(q);
    if (item) result = await step(item.key);
  } finally {
    running = false;
  }
  if (result === "credits" || result === "cap" || result === "lost") return;
  void readBalance();
  const now = queue();
  if (!now) return;
  delete now.credits;
  save(now);
  kick();
}

/** Stops: everything not yet sent to X leaves the queue and is selected again. */
export function stopQueue() {
  const q = queue();
  if (!q) return 0;
  const back = q.items.filter((i) => !i.flight).map((i) => i.key);
  restoreMarks(back);
  q.items = q.items.filter((i) => i.flight);
  if (!q.items.length) q.end ??= Date.now();
  q.paused = false;
  save(q.items.length ? q : null);
  return back.length;
}

/** The result was seen: the queue is cleared. "Try again" puts the failed items back in first. */
export function closeQueue(retry: boolean) {
  const q = queue();
  if (!q?.end) return 0;
  const failed = q.failed;
  save(null);
  return retry ? addToQueue(failed) : 0;
}

/** Disconnecting X or starting over: the queue is forgotten. */
export const dropQueue = () => save(null);

/** Once per return of the page: how many were handled while it was closed. */
export function awayNews() {
  const q = queue();
  if (!q) return null;
  const was = q.seen;
  q.seen = { at: Date.now(), done: q.done };
  save(q);
  if (!was || q.done <= was.done || Date.now() - was.at < 2 * 60_000) return null;
  return { n: q.done - was.done, ms: Date.now() - was.at };
}

/** The page polls: keeps "seen" current without writing on every poll. */
export function seenNow() {
  const q = queue();
  if (q && (!q.seen || Date.now() - q.seen.at > 10_000)) {
    q.seen = { at: Date.now(), done: q.done };
    save(q);
  }
}

/**
 * After X refused something: is the post gone? A 404 from X says so. For any other refusal, ask X's public embed
 * link. No answer at all (no internet, a timeout) is never a guess: the post counts as still there.
 */
export async function goneOnX(e: unknown, id: string) {
  if (e instanceof XError && e.status === 404) return true;
  return answered(e) && (await lookup(id)) === "gone";
}

const answered = (e: unknown) => e instanceof XError || (e instanceof Error && !["TypeError", "TimeoutError", "AbortError"].includes(e.name));

/** One removal, recorded in the Removed list. "already": X says it no longer exists. */
export async function removeKey(key: string): Promise<"ok" | "already"> {
  const [section, id] = key.split(":");
  const known = section === "retweets" ? sourceOf(key) : undefined;
  try {
    // The login callback only stores tokens for the archive's own account.
    const source = await remove(section as Section, id, accountId(), known);
    logRemoval(key, howOf(section), source ? { source } : {});
    return "ok";
  } catch (e) {
    if (e instanceof RateLimited || e instanceof LoginRefused || e instanceof NoCredits) throw e;
    if (await goneOnX(e, known ?? id)) {
      logRemoval(key, "already_gone");
      return "already";
    }
    throw e;
  }
}

let running = false;
let timer: NodeJS.Timeout | undefined;

/** Starts working through the queue, if it isn't already. Safe to call often. */
export function kick() {
  clearTimeout(timer);
  if (!running) void work();
}

/** The next item whose kind isn't waiting for X. */
const next = (q: Queue) => q.items.find((i) => !((q.wait[kindOf(i.key)] ?? 0) > Date.now()));

async function work() {
  running = true;
  try {
    for (;;) {
      const q = queue();
      if (!q || q.end || q.paused || !q.items.length) return;
      // Not connected or the login was refused: everything waits. Connecting again calls kick().
      if (!dryRun() && !connected()) return;
      if (q.credits) return; // resumeCredits() goes on
      const now = Date.now();
      const item = next(q);
      if (!item) {
        const at = Math.min(...Object.values(q.wait).filter((t): t is number => !!t && t > now));
        timer = setTimeout(kick, Math.max(1000, at - now + 500));
        timer.unref();
        return;
      }
      const result = await step(item.key);
      if (!result || result === "lost" || result === "credits" || result === "cap") return;
      await new Promise((r) => setTimeout(r, GAP));
    }
  } finally {
    running = false;
  }
}

/** Sends one item to X and saves what came of it. Undefined: the queue was stopped or forgotten meanwhile. */
async function step(key: string): Promise<Result | undefined> {
  const q = queue();
  const item = q?.items.find((i) => i.key === key);
  if (!q || !item) return undefined;
  item.flight = true;
  save(q);
  const result = await one(key);
  const after = queue();
  if (!after) return undefined;
  const mine = after.items.find((i) => i.key === key);
  const waits = typeof result === "object" && "until" in result;
  const stops = result === "credits" || result === "cap";
  if (result === "lost" || stops || waits) {
    if (mine) mine.flight = false;
    if (stops) after.credits = { ...(after.credits ? { at: after.credits.at, still: Date.now() } : { at: Date.now() }), cap: result === "cap" };
    if (waits) after.wait[kindOf(key)] = result.until;
  } else {
    after.items = after.items.filter((i) => i.key !== key);
    if (typeof result === "object") {
      after.failed.push(key);
      after.codes = { ...after.codes, [key]: result.failed };
    } else {
      after.done++;
      if (result === "already") after.gone++;
    }
    if (!after.items.length) after.end = Date.now();
  }
  save(after);
  return result;
}

type Result = "ok" | "already" | "lost" | "credits" | "cap" | { until: number } | { failed: number };

async function one(key: string): Promise<Result> {
  if (dryRun()) {
    await new Promise((r) => setTimeout(r, 200)); // simulated: never written to the Removed list
    return "ok";
  }
  try {
    return await removeKey(key);
  } catch (e) {
    if (e instanceof RateLimited) return { until: e.retryAt };
    if (e instanceof LoginRefused) return "lost"; // x.ts marked the login lost; the queue waits for Reconnect X
    // The item stays in the queue. With money left, it is the user's spending cap or a top-up on its way.
    if (e instanceof NoCredits) return ((await readBalance())?.total ?? 0) > 0 || e.cap ? "cap" : "credits";
    if (!answered(e)) return { until: Date.now() + NO_ANSWER_MS };
    return { failed: e instanceof XError ? e.status : 0 };
  }
}

/** Reads the balance. With nothing left, the queue stops before it tries more. Added credits: Resume, as always. */
export async function checkCredits() {
  if (dryRun() || !connected()) return;
  if ((await readBalance())?.total !== 0) return;
  const q = queue();
  // An item on its way to X gets its own answer.
  if (q && !q.end && q.items.length && !q.credits && !q.items.some((i) => i.flight && running)) save({ ...q, credits: { at: Date.now() } });
}

/** While the queue runs or waits for X: a new reading every 10 minutes. */
export function watchCredits() {
  setInterval(() => {
    const q = queue();
    if (queueActive() && !q?.paused && !q?.credits) void checkCredits();
  }, 10 * 60_000).unref();
}

/** At start: an item that was being sent when osoji stopped. If X says it is gone, it counts as removed. */
export async function recoverQueue() {
  const q = queue();
  const flying = q?.items.filter((i) => i.flight) ?? [];
  for (const item of flying) {
    const [section, id] = item.key.split(":");
    const gone = section !== "likes" && section !== "retweets" && (await lookup(id)) === "gone";
    const now = queue();
    if (!now) return;
    if (gone) {
      logRemoval(item.key, howOf(section));
      now.items = now.items.filter((i) => i.key !== item.key);
      now.done++;
      if (!now.items.length) now.end = Date.now();
    } else {
      const it = now.items.find((i) => i.key === item.key);
      if (it) it.flight = false; // likes and reposts: undoing twice changes nothing on X
    }
    save(now);
  }
  kick();
}
