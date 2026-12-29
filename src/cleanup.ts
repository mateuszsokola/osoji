// The Cleanup page's data: how the agent sorted the posts (cleanup.json) and what the user changed (cleanup-picks.json).
// Two files, because two processes write them: the agent's osoji and the server. Nothing here ticks or removes a post.
import { agentState, setView } from "./chat.ts";
import { queued } from "./marks.ts";
import { removed } from "./removed.ts";
import { readData, writeData } from "./session.ts";

export type Call = { why: string; urgent?: boolean; reason?: string };
/** id: when this cleanup started; the user's picks belong to it. at: when it was last sent. */
export type Cleanup = {
  id: string;
  at: string;
  title: string;
  agent: string;
  read?: number;
  limits: string[];
  /** reason -> what it means */
  reasons: Record<string, string>;
  keep: string[];
  remove: Record<string, { reason: string; why: string }>;
  call: Record<string, Call>;
};
export type Pick = "keep" | "remove";
export type CleanupPart = {
  title?: string;
  read?: number;
  limits?: string[];
  keep?: string[];
  remove?: { reason: string; what?: string; items: Record<string, string> }[];
  your_call?: Record<string, Call>;
  add?: boolean;
  more?: boolean;
};

const OWN = "Your decision"; // posts the user sent to Remove, when the agent gave no reason
export const cleanup = () => readData<Cleanup | null>("cleanup.json") ?? null;
const saved = () => readData<{ id: string; at: string; keys: Record<string, Pick> }>("cleanup-picks.json");
export const picks = () => {
  const p = saved();
  return p && p.id === cleanup()?.id ? p.keys : {};
};
/** Changes when the page has to fetch the cleanup again. */
export const cleanupStamp = () => {
  const c = cleanup();
  return c ? `${c.at}|${saved()?.at ?? ""}` : null;
};

const clean = (text: string, max: number) => text.trim().replace(/\s+/g, " ").slice(0, max);

/** Saves one part. add: goes on with the parts sent before. more: another part follows, so the page waits. */
export function saveCleanup(part: CleanupPart, known: Set<string>) {
  const now = new Date().toISOString();
  const draft = readData<Cleanup | null>("cleanup-draft.json");
  const c: Cleanup = (part.add && (draft ?? cleanup())) || { id: now, at: now, title: "", agent: "", limits: [], reasons: {}, keep: [], remove: {}, call: {} };
  if (part.title) c.title = clean(part.title, 120);
  if (part.read) c.read = part.read;
  if (part.limits) c.limits = part.limits.map((l) => clean(l, 200)).filter(Boolean).slice(0, 10);
  const unknown: string[] = [];
  const keep = new Set(c.keep);
  // A post is in one list only: the last one it was sent to.
  const move = (key: string) => {
    if (!known.has(key)) return unknown.push(key), false;
    keep.delete(key);
    delete c.remove[key];
    delete c.call[key];
    return true;
  };
  for (const k of part.keep ?? []) if (move(k)) keep.add(k);
  for (const { reason, what, items } of part.remove ?? []) {
    const name = clean(reason, 40) || "Other";
    c.reasons[name] = what ? clean(what, 120) : (c.reasons[name] ?? "");
    for (const [k, why] of Object.entries(items)) if (move(k)) c.remove[k] = { reason: name, why: clean(why, 80) };
  }
  for (const [k, v] of Object.entries(part.your_call ?? {})) if (move(k)) c.call[k] = { why: clean(v.why, 200), ...(v.urgent && { urgent: true }), ...(v.reason && { reason: clean(v.reason, 40) }) };
  c.keep = [...keep];
  c.at = now;
  c.agent = agentState()?.name ?? c.agent;
  if (part.more) writeData("cleanup-draft.json", c);
  else {
    writeData("cleanup.json", c);
    writeData("cleanup-draft.json", null);
    setView("cleanup"); // the page opens it, or offers Show when the user is busy
  }
  return { cleanup: c, unknown };
}

/** Where a post is now: the user's choice, or else the agent's. */
export function placeOf(c: Cleanup, mine: Record<string, Pick>, key: string): Pick | "call" | null {
  return mine[key] ?? (c.remove[key] ? "remove" : c.call[key] ? "call" : c.keep.includes(key) ? "keep" : null);
}

/** Posts still to remove: not kept, not gone, not in the queue. */
export function leftToRemove() {
  const c = cleanup();
  if (!c) return [];
  const mine = picks();
  const out = new Set([...removed(), ...queued()]);
  return [...new Set([...Object.keys(c.remove), ...Object.keys(mine)])].filter((k) => !out.has(k) && (mine[k] ?? "remove") === "remove");
}

/** The user's Keep or Remove on the page. null takes it back. It never ticks the post. */
export function pick(key: string, to: Pick | null) {
  const c = cleanup();
  if (!c || !placeOf(c, {}, key)) return null;
  const keys = { ...picks() };
  if (to) keys[key] = to;
  else delete keys[key];
  writeData("cleanup-picks.json", { id: c.id, at: new Date().toISOString(), keys });
  return keys;
}

export const forPage = () => {
  const c = cleanup();
  return c && { ...c, picks: picks(), own: OWN, stamp: cleanupStamp() };
};
