// Checks whether ticked tweets still exist on X, through X's public embed link (oEmbed): no key, no cost.
// 200 = still there, 404 = gone. Gone items are recorded as removed and unticked.
// Each answer is cached for an hour, then checked again while the item stays ticked.
// Likes cannot be checked this way (the tweet still exists), and retweet ids point at the original, so both are skipped.
import { logRemoval } from "./removed.ts";
import { changeMarks, marks } from "./marks.ts";
import { readData, writeData } from "./session.ts";

const TTL = 60 * 60_000;
const GAP = 1_000; // one request a second: X does not publish a limit for this link
const CHECKED = "checked.json";
const CHECKABLE = new Set(["tweets", "replies", "community"]);

type Checked = Record<string, { state: "live" | "gone"; at: number }>;

const base = () => process.env.X_OEMBED_URL || "https://publish.twitter.com/oembed";

/** "live", "gone", or undefined when X did not give a clear answer (not cached, tried again later). */
export async function lookup(id: string): Promise<"live" | "gone" | undefined> {
  const url = `${base()}?omit_script=1&url=${encodeURIComponent(`https://x.com/i/status/${id}`)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (res?.status === 200 || res?.status === 403) return "live"; // 403: a protected account, the post exists
  if (res?.status === 404) return "gone";
  return undefined;
}

const queue = new Set<string>();
let running = false;

const fresh = (checked: Checked, key: string) => Date.now() - (checked[key]?.at ?? 0) < TTL;

/** Queues every ticked tweet whose last answer is older than an hour. Cheap: call it often. */
export function checkTicked() {
  const checked = readData<Checked>(CHECKED) ?? {};
  for (const key of Object.keys(marks())) if (CHECKABLE.has(key.split(":")[0]) && !fresh(checked, key)) queue.add(key);
  if (!running && queue.size) void drain();
}

async function drain() {
  running = true;
  try {
    for (const key of queue) {
      queue.delete(key);
      if (!marks()[key]) continue; // unticked while waiting
      const state = await lookup(key.split(":")[1]);
      if (state) {
        writeData(CHECKED, { ...(readData<Checked>(CHECKED) ?? {}), [key]: { state, at: Date.now() } });
        if (state === "gone") {
          logRemoval(key, "already_gone");
          changeMarks([], [key], "you");
        }
      }
      await new Promise((r) => setTimeout(r, GAP));
    }
  } finally {
    running = false;
  }
}
