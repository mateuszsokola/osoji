import { removed } from "./removed.ts";
import { readData, writeData } from "./session.ts";

// The removal batch, shared by the web app, the CLI and the MCP server. Values say who ticked the item.
export type By = "you" | "ai";
export type Marks = Record<string, By>;

/** At most this many items per batch: X allows about 50 deletions per 15 minutes. */
export const MAX = 50;

export const marks = (): Marks => readData<Marks>("marked.json") ?? {};

/** Keys already in the removal queue (read directly: queue.ts imports this file). */
const queued = () => new Set((readData<{ items: { key: string }[] }>("queue.json")?.items ?? []).map((i) => i.key));

/** Adds past the batch limit are skipped and returned. Keys already in the queue are left out: they are on their way. */
export function changeMarks(add: string[], remove: string[], by: By): { marks: Marks; skipped: string[] } {
  const next = marks();
  for (const key of remove) delete next[key];
  // Ticks on items already removed or in the queue don't count toward the 50: the page doesn't show them as selected.
  const out = new Set([...removed(), ...queued()]);
  for (const key of Object.keys(next)) if (out.has(key)) delete next[key];
  const skipped: string[] = [];
  for (const key of add) {
    if (next[key] || out.has(key)) continue;
    if (Object.keys(next).length >= MAX) skipped.push(key);
    else next[key] = by;
  }
  writeData("marked.json", next);
  return { marks: next, skipped };
}
