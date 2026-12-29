// Removal asked for by the agent (MCP only). The agent never confirms: the MCP client asks the user directly,
// with the cost, and only the typed word DELETE goes on. The running web app then removes, through its own queue.
import { money, price } from "../web/rules.js";
import { archive } from "./archive.ts";
import { APP_URL } from "./config.ts";
import { MAX } from "./marks.ts";
import { removed, removedList } from "./removed.ts";
import { mark, showResults } from "./commands.ts";

/** Asks the user in the agent's app. Resolves to what they typed, or null: they said no, or did not answer. Undefined: the app cannot ask. */
export type AskUser = (message: string, cost: string) => Promise<string | null | undefined>;

type Live = {
  dryRun: boolean;
  x: { connected: boolean; lost: string | null };
  balance: { total: number | null } | null;
  queue: null | { keys: string[]; left: number; done: number; gone: number; failed: string[]; paused: boolean; credits: { cap?: boolean } | null; kinds: { kind: string; left: number; until: number | null }[]; end: number | null };
};

const OFF = "osoji is not running. Call open_app first.";
const about = (keys: string[]) => `about ${money(price(keys))}`;

async function live(): Promise<Live> {
  const res = await fetch(`${APP_URL}/api/live`, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
  const state = res?.ok ? ((await res.json()) as Live & { app?: string }) : null;
  if (state?.app !== "osoji") throw new Error(OFF);
  if (typeof state.dryRun !== "boolean") throw new Error("An older osoji is running. Call open_app first: it starts the new one.");
  return state;
}

/** Posts to the web app with the token from its page, like the page does. */
async function send(path: string, body: unknown = {}) {
  const token = /<meta name="osoji" content="([^"]+)">/.exec(await (await fetch(APP_URL)).text())?.[1] ?? "";
  const res = await fetch(`${APP_URL}${path}`, { method: "POST", headers: { "content-type": "application/json", "x-osoji": token }, body: JSON.stringify(body) });
  const reply = (await res.json()) as { error?: string; added?: number; back?: number };
  if (!res.ok) throw new Error(reply.error ?? "osoji did not accept this");
  return reply;
}

const NAMES: Record<string, [string, string]> = { likes: ["like", "likes"], retweets: ["repost", "reposts"], replies: ["reply", "replies"] };
function kinds(keys: string[]) {
  const n = new Map<string, number>();
  for (const k of keys) {
    const s = NAMES[k.split(":")[0]] ? k.split(":")[0] : "tweets";
    n.set(s, (n.get(s) ?? 0) + 1);
  }
  return [...n].map(([s, c]) => `${c} ${(NAMES[s] ?? ["post", "posts"])[c === 1 ? 0 : 1]}`).join(", ");
}

// Post text goes into a prompt: one line, no control or direction characters.
const line = (text: string) => {
  const t = text.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  return t.length > 70 ? `${[...t].slice(0, 70).join("")}…` : t;
};

/** What the user reads before typing DELETE. The cost is always in it. */
export function warning(keys: string[], state: Pick<Live, "dryRun" | "balance">, resume = false) {
  const text = new Map(archive().items.map((i) => [`${i.section}:${i.id}`, `${i.date.slice(0, 10)}  ${line(i.text)}`]));
  const total = state.balance?.total;
  const cost = price(keys);
  const lasting = keys.some((k) => !/^(likes|retweets):/.test(k)) ? "Posts and replies can never be restored." : "You can restore these one by one on the page, for credits again.";
  const funds = total == null ? "" : ` Balance: $${total.toFixed(2)}${total < cost ? ", not enough: osoji stops when it runs out" : ""}.`;
  // Claude Code folds this after about 3 lines, so the warning and the cost come first, in one short line.
  return [
    state.dryRun ? `Dry run, nothing is deleted: ${kinds(keys)}. Real cost: about ${money(cost)}.` : `WARNING: ${resume ? "goes on removing" : "removes"} ${kinds(keys)} from X. Cost: about ${money(cost)}.`,
    `${lasting}${funds}`,
    ...keys.slice(0, 5).map((k) => `- ${text.get(k) ?? k}`),
    ...(keys.length > 5 ? [`and ${keys.length - 5} more. Read them all at ${APP_URL}`] : []),
  ].join("\n");
}

const NO = { removed: 0, status: "not_confirmed", next: "The user did not type DELETE. Nothing was removed. Do not ask again unless the user wants to." };

/** Removes at most one batch, after the user typed DELETE in the agent's app. */
export async function removePosts(wanted: string[], askUser: AskUser) {
  const state = await live();
  if (!state.dryRun && !state.x.connected) throw new Error("X is not connected. The user connects it on the osoji page.");
  const out = new Set([...removed(), ...(state.queue?.end ? [] : (state.queue?.keys ?? []))]);
  const have = new Set(archive().items.map((i) => `${i.section}:${i.id}`));
  const keys = [...new Set(wanted)].filter((k) => have.has(k) && !out.has(k));
  const left_out = [...new Set(wanted)].filter((k) => !keys.includes(k));
  if (!keys.length) return { removed: 0, status: "nothing_to_remove", left_out };
  if (keys.length > MAX) throw new Error(`At most ${MAX} per call`);
  showResults(`To remove: ${kinds(keys)}`, keys); // the page shows all of them while the user decides
  const typed = await askUser(warning(keys, state), about(keys));
  if (typed === undefined) {
    const { ticked, skipped_over_limit } = mark(keys);
    return { removed: 0, status: "confirm_on_page", ticked, skipped_over_limit, cost: about(keys), next: `This app cannot ask the user for a confirmation, so the posts are only ticked. Tell the user: ${kinds(keys)}, ${about(keys)}, cannot be undone for posts and replies; press Remove at ${APP_URL} to confirm.` };
  }
  if (typed?.trim() !== "DELETE") return { ...NO, cost: about(keys) };
  const { added } = await send("/api/queue/add", { keys });
  return { status: "in_queue", confirmed: "the user typed DELETE", queued: added, cost: about(keys), dry_run: state.dryRun || undefined, left_out, next: "osoji removes them one by one, also with the page closed. Tell the user how many and the cost. queue_status shows the progress." };
}

export async function queueStatus() {
  const { queue: q, balance, dryRun, x } = await live();
  const credits = { balance: balance?.total == null ? "unknown" : `$${balance.total.toFixed(2)}`, x_connected: x.connected, dry_run: dryRun || undefined };
  if (!q) return { status: "empty", ...credits };
  const status = q.end ? "finished" : q.credits ? (q.credits.cap ? "stopped: X refuses, maybe a spending cap" : "stopped: no X credits") : q.paused ? "paused" : !x.connected && !dryRun ? "waits for the user to reconnect X on the page" : "running";
  return { status, left: q.left, cost_left: about(q.keys), done: q.done, already_gone: q.gone, failed: q.failed, waits: q.kinds.filter((k) => k.until).map((k) => ({ kind: k.kind, until: new Date(k.until!).toISOString() })), ...credits };
}

export const QUEUE_ACTIONS = ["pause", "stop", "resume"] as const;

/** Pause and stop only make osoji remove less. Resume removes again, so the user confirms it, with the cost. */
export async function controlQueue(action: (typeof QUEUE_ACTIONS)[number], askUser: AskUser) {
  const state = await live();
  const q = state.queue;
  if (!q || q.end) return { status: "empty", next: "There is nothing in the queue." };
  if (action === "resume") {
    if (!q.paused && !q.credits) return queueStatus();
    const typed = await askUser(warning(q.keys, state, true), about(q.keys));
    if (typed === undefined) return { status: "confirm_on_page", cost: about(q.keys), next: `This app cannot ask the user for a confirmation. Tell the user: ${q.left} left, ${about(q.keys)}; press Resume on the Queue page at ${APP_URL}.` };
    if (typed?.trim() !== "DELETE") return { ...NO, cost: about(q.keys) };
    await (q.credits ? send("/api/queue/resume") : send("/api/queue/pause", { paused: false }));
  } else if (action === "pause") await send("/api/queue/pause", { paused: true });
  else return { status: "stopped", back_to_ticked: (await send("/api/queue/stop")).back };
  return queueStatus();
}

export function listRemoved(limit = 30, offset = 0) {
  const all = removedList();
  return { total: all.length, items: all.slice(offset, offset + limit).map((r) => ({ key: r.key, how: r.how, removed_at: r.at, date: r.date.slice(0, 10), url: r.url, text: r.text })) };
}
