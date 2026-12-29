// What an agent can do, shared by the CLI and the MCP server. Nothing here deletes from X.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { archive } from "./archive.ts";
import { removed } from "./removed.ts";
import { addSearch, endWork, hello, logStep, noteWork, otherAgent, pageAway, receive, reportWork, searches, setSuggestions, setView, stopListening, suggestions, takeClosed, type View } from "./chat.ts";
import { APP_URL, BUILD, batchSize, HOME, PORT, buildNow } from "./config.ts";
import { leftToRemove, saveCleanup, type CleanupPart } from "./cleanup.ts";
import { ensureIndex } from "./index.ts";
import { changeMarks, marks } from "./marks.ts";
import { VIEWS, money, price } from "../web/rules.js";
import { openTab, toFront } from "./browser.ts";
import { SECTIONS, type Item, type Section } from "./types.ts";
import { checkUpdate } from "./version.ts";

export { findArchives, loadArchive } from "./load.ts";

export const key = (i: { section: string; id: string }) => `${i.section}:${i.id}`;

/** Checks a `section:id` key, e.g. `tweets:123`. */
export function parseKey(text: string) {
  const [section, id] = text.split(":");
  if (!SECTIONS.includes(section as Section) || !/^\d+$/.test(id ?? "")) throw new Error(`Bad item "${text}": use section:id, e.g. tweets:123`);
  return key({ section, id });
}

function live() {
  const gone = new Set(removed());
  return archive().items.filter((i) => !gone.has(key(i)));
}

const BUSY = (who: string) => `osoji is already open in another ${who} session, which is still using it. Tell the user to continue there, or to quit that session first. Do not open or poll osoji from here.`;
const NO_DATA = "No archive loaded. Open the page (open_app; CLI: osoji open) and call wait_for_feedback (CLI: poll): its setup steps ask the user for the archive and send you [osoji] Setup asks to find and load it. Ask nothing in the terminal.";

function needData() {
  if (!archive().items.length) throw new Error(NO_DATA);
}

/** What removing these would cost: every answer that lists or ticks posts has it. */
const costOf = (keys: string[]) => `about ${money(price(keys))}`;

const row = (i: Item, marked: Record<string, string>) => ({ key: key(i), date: i.date.slice(0, 10), likes: i.likes, media: i.media.length || undefined, marked: marked[key(i)], url: i.url, text: i.text });

export function summary() {
  if (!archive().items.length) return { empty: true, hint: NO_DATA, counts: {}, ticked: 0 };
  const counts: Record<string, Record<string, number>> = {};
  for (const i of live()) {
    const year = i.date.slice(0, 4);
    (counts[i.section] ??= {})[year] = (counts[i.section][year] ?? 0) + 1;
  }
  return { handle: archive().profile.handle, counts, ticked: Object.keys(marks()).length, batch_limit: batchSize(), index: ensureIndex() };
}

export const SORTS = ["newest", "oldest", "least_liked", "most_liked"] as const;

export type Search = { query?: string; section?: Section; from?: string; to?: string; max_likes?: number; sort?: (typeof SORTS)[number]; limit?: number; offset?: number };

export function search({ query, section, from, to, max_likes, sort = "newest", limit = 30, offset = 0 }: Search) {
  needData();
  const q = query?.toLowerCase() ?? "";
  const found = live().filter(
    (i) => (!section || i.section === section) && i.text.toLowerCase().includes(q) && (!from || i.date.slice(0, 10) >= from) && (!to || i.date.slice(0, 10) <= to) && (max_likes === undefined || (i.likes !== undefined && i.likes <= max_likes)),
  );
  found.sort((a, b) =>
    sort === "oldest" ? a.date.localeCompare(b.date) : sort === "least_liked" ? (a.likes ?? 0) - (b.likes ?? 0) : sort === "most_liked" ? (b.likes ?? 0) - (a.likes ?? 0) : b.date.localeCompare(a.date),
  );
  // The page shows each search while the agent works. Paging through the same search is not a new one.
  if (offset === 0) logStep({ query: stepName({ query, section, from, to, max_likes }), found: found.length });
  const marked = marks();
  return { total: found.length, cost_to_remove: costOf(found.map(key)), items: found.slice(offset, offset + limit).map((i) => row(i, marked)) };
}

const UI_SECTION: Record<string, string> = { tweets: "posts", retweets: "reposts" };
/** A short name for a search, in the page's words: the text, or the filters when there is none. */
export function stepName({ query, section, from, to, max_likes }: Search) {
  const parts = [query?.trim(), section && (UI_SECTION[section] ?? section), from || to ? `${from ?? "start"} to ${to ?? "now"}` : "", max_likes !== undefined ? `${max_likes} likes or fewer` : ""];
  return parts.filter(Boolean).join(", ").slice(0, 120) || "all posts";
}

const known = () => new Set(live().map(key));

export function mark(keys: string[]) {
  needData();
  const have = known();
  const { marks: next, skipped } = changeMarks(keys.filter((k) => have.has(k)), [], "ai");
  return { ticked: Object.keys(next).length, cost_to_remove: costOf(Object.keys(next)), limit: batchSize(), ...(skipped.length && { skipped_over_limit: skipped.length }), unknown: keys.filter((k) => !have.has(k)), review: `${APP_URL} > Selected`, next: "If the user asked to remove these: open_view(\"selected\") takes them there (CLI: open --view selected)." };
}

export const unmark = (keys: string[]) => ({ ticked: Object.keys(changeMarks([], keys, "ai").marks).length });

export function listMarked(limit = 30, offset = 0) {
  const marked = marks();
  const found = live().filter((i) => marked[key(i)]);
  return { total: found.length, cost_to_remove: costOf(found.map(key)), items: found.slice(offset, offset + limit).map((i) => row(i, marked)) };
}

/** Shows search results in the page and keeps them under Recent, the list under its ask box. `ask` is the id from poll, when answering the ask box; without it (asked in the terminal) the page opens the result by itself. */
export function showResults(query: string, keys: string[], ask?: number) {
  needData();
  const have = known();
  const good = [...new Set(keys)].filter((k) => have.has(k));
  addSearch({ ask, query: query.trim().slice(0, 120) || "Search", keys: good, at: new Date().toISOString() });
  return { shown: good.length, cost_to_remove: costOf(good), unknown: keys.filter((k) => !have.has(k)), where: `${APP_URL} (also under Recent: click the ask box)` };
}

/** Tells the page what the agent is doing for an ask from the terminal. */
export function progress({ doing, done, total, finished }: { doing?: string; done?: number; total?: number; finished?: boolean }) {
  if (finished) return endWork(), { page: "shows nothing in progress" };
  if (!doing?.trim()) throw new Error("Say what you are doing in a few words, or that you finished");
  reportWork(doing.trim().slice(0, 80), done, total);
  return { page: "shows it", next: "Call again at each new step, and at least every few minutes. When done: finished." };
}

/** Replaces the page's "Suggested" list. Each reason is a short label, e.g. "Near-duplicate". */
export function suggest(items: Record<string, string>, ask?: number) {
  needData();
  const have = known();
  const good = Object.fromEntries(Object.entries(items).filter(([k, why]) => have.has(k) && why.trim()).map(([k, why]) => [k, why.trim().slice(0, 40)]));
  setSuggestions({ ask, items: good, at: new Date().toISOString() });
  return { suggested: Object.keys(good).length, cost_to_remove: costOf(Object.keys(good)), unknown: Object.keys(items).filter((k) => !have.has(k)), where: `${APP_URL} > Suggested` };
}

/** A cleanup part as JSON from outside: checks the keys and the shape. */
export function readPart(raw: unknown): CleanupPart {
  const bad = (what: string): never => {
    throw new Error(`Bad cleanup: ${what}. See: osoji guide`);
  };
  const isText = (v: unknown): v is string => typeof v === "string";
  const obj = (v: unknown, what: string) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : bad(`${what} must be an object`));
  const list = (v: unknown, what: string) => (Array.isArray(v) ? (v as unknown[]) : bad(`${what} must be a list`));
  const texts = (v: unknown, what: string) => list(v, what).map((t) => (isText(t) ? t : bad(`${what} must hold text`)));
  const p = obj(raw, "the file");
  return {
    ...(p.title !== undefined && { title: isText(p.title) ? p.title : bad("title must be text") }),
    ...(p.read !== undefined && { read: Number.isInteger(p.read) ? (p.read as number) : bad("read must be a number") }),
    ...(p.limits !== undefined && { limits: texts(p.limits, "limits") }),
    ...(p.keep !== undefined && { keep: texts(p.keep, "keep").map(parseKey) }),
    ...(p.remove !== undefined && {
      remove: list(p.remove, "remove").map((r) => {
        const { reason, what, items } = obj(r, "each reason");
        if (!isText(reason) || !reason.trim()) return bad("each reason needs a name in reason");
        return { reason, ...(isText(what) && { what }), items: Object.fromEntries(Object.entries(obj(items, "items")).map(([k, why]) => [parseKey(k), isText(why) ? why : bad("items must be key: why")])) };
      }),
    }),
    ...(p.your_call !== undefined && {
      your_call: Object.fromEntries(
        Object.entries(obj(p.your_call, "your_call")).map(([k, v]) => {
          const { why, urgent, reason } = obj(v, "each your_call post");
          return [parseKey(k), { why: isText(why) && why.trim() ? why : bad("each your_call post needs why"), urgent: urgent === true, ...(isText(reason) && reason.trim() && { reason }) }];
        }),
      ),
    }),
    add: p.add === true,
    more: p.more === true,
  };
}

/** Fills the page's Cleanup view with how the agent sorted the posts. The user decides there; nothing is ticked. */
export function showCleanup(part: CleanupPart) {
  needData();
  if (!part.add && !part.title?.trim()) throw new Error("Give a title: what the user asked for, in their words");
  const { cleanup: c, unknown } = saveCleanup(part, known());
  const go = Object.keys(c.remove);
  const calls = Object.values(c.call);
  return {
    keep: c.keep.length,
    remove: go.length,
    your_call: calls.length,
    urgent: calls.filter((v) => v.urgent).length,
    cost_to_remove: costOf(go),
    ...(unknown.length && { unknown: unknown.slice(0, 50), unknown_total: unknown.length }),
    next: part.more ? "Saved, not shown yet. Send the next part with add: true." : `Shown at ${APP_URL} > Cleanup. Tell the user the counts and the cost, that nothing is ticked, and to check Your call first. open_view("cleanup") brings it to the front.`,
  };
}

export async function appUp() {
  const res = await fetch(`${APP_URL}/api/live`, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
  return res?.ok === true && ((await res.json()) as { app?: string }).app === "osoji";
}

/** An osoji server still running code from before an update: stopped, so a fresh one starts. */
/** A running osoji server whose code is older than the files on disk now is stopped, so a new one starts.
 *  Its queue is saved on disk and goes on in the new server. Compared with the files now, not this process's own start:
 *  an agent session older than an update must not replace a newer server with old code. */
async function replaceOld() {
  const res = await fetch(`${APP_URL}/api/live`, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
  const live = res?.ok ? ((await res.json()) as { app?: string; build?: string; pid?: number }) : null;
  if (live?.app !== "osoji" || live.build === buildNow()) return;
  const pid = live.pid ?? listener(); // servers from before osoji reported their pid
  if (!pid) return;
  try {
    process.kill(pid);
  } catch {
    return; // not ours to stop: keep using it
  }
  for (let i = 0; i < 20 && (await appUp()); i++) await sleep(250);
}

/** The process listening on osoji's port (macOS and Linux), or undefined. */
function listener(): number | undefined {
  if (process.platform === "win32") return undefined;
  try {
    const out = execFileSync("lsof", ["-t", `-iTCP:${PORT}`, "-sTCP:LISTEN"], { encoding: "utf8", timeout: 3_000 });
    return Number(out.trim().split("\n")[0]) || undefined;
  } catch {
    return undefined;
  }
}

/** Starts the web app in the background if it is not running. True: it was started now. */
async function startApp() {
  await replaceOld();
  if (await appUp()) return false;
  // Detached, so the app keeps running after this command exits.
  mkdirSync(HOME, { recursive: true });
  const log = openSync(path.join(HOME, "server.log"), "a");
  spawn(process.execPath, [process.argv[1], "server"], { detached: true, stdio: ["ignore", log, log] }).unref();
  for (let i = 0; i < 20 && !(await appUp()); i++) await sleep(500);
  if (!(await appUp())) throw new Error(`osoji can’t start. Another app may be using port ${PORT}, and X sign-in needs this exact port. Close that app, then run /osoji again. Log: ${path.join(HOME, "server.log")}`);
  return true;
}

/** Takes the user to one view of the page. It only navigates: nothing is ticked, confirmed or removed. */
export async function openView(view: string, browser = !process.env.NO_OPEN, client?: { name?: string; pid?: number }) {
  if (!VIEWS.includes(view as View)) throw new Error(`Unknown view "${view}". Use one of: ${VIEWS.join(", ")}`);
  needData();
  if ((await startApp()) && !otherAgent(client?.pid)) hello({ pid: client?.pid, name: agentName(client?.name) });
  const state = (await (await fetch(`${APP_URL}/api/live`)).json()) as { dryRun: boolean; x: { connected: boolean }; queue: { keys: string[]; end: number | null } | null };
  const waiting = new Set(state.queue?.keys ?? []);
  const free = live().map(key).filter((k) => !waiting.has(k));
  const ticked = marks();
  const picks = suggestions().items;
  const keys = { posts: free.filter((k) => k.startsWith("tweets:")), suggested: free.filter((k) => picks[k]), selected: free.filter((k) => ticked[k]), queue: [...waiting], cleanup: leftToRemove() }[view as string];
  const count = keys?.length ?? (view === "recent" ? searches().length : removed().length);
  setView(view as View);
  const url = `${APP_URL}/#${view}`;
  const tab = browser ? await toFront(url) : "not opened";
  return {
    view,
    count,
    ...(keys && { cost_to_remove: costOf(keys) }),
    url,
    copy: state.dryRun ? "dry run: nothing is deleted on X" : `live: Remove deletes on X${state.x.connected ? "" : ", once X is connected"}`,
    tab,
    next: `Tell the user what is open, how many${keys ? ", the cost" : ""} and whether this copy is live or a dry run.${view === "selected" && count ? " They press Remove themselves." : ""}${count ? "" : " It is empty: say so."} If they were in the middle of something, the page shows a Show button instead.`,
  };
}

/** Starts the web app in the background if needed, and opens it in the browser. */
export async function openApp(browser = !process.env.NO_OPEN, client?: { name?: string; pid?: number }) {
  // One agent at a time: two would both answer the page's asks.
  const other = otherAgent(client?.pid);
  if (other) throw new Error(BUSY(other));
  const checking = checkUpdate(); // runs while the app starts
  // With no archive yet, the page's setup steps ask for it.
  const index = archive().items.length ? ensureIndex() : undefined;
  const started = await startApp();
  hello({ pid: client?.pid, name: agentName(client?.name) });
  if (archive().items.length) noteWork("Getting started");
  if (browser) openTab(APP_URL);
  const update = await checking;
  return {
    url: APP_URL,
    started,
    index,
    say: `osoji is open in your browser: ${APP_URL}. Ask there or here, and pick posts there. Keep this terminal open.${update ? ` ${update.say}` : ""}`,
    ...(update && { update: { latest: update.latest, next: update.next } }),
    // This agent's own osoji tools started before an update: the page is new, the tools are not.
    ...(BUILD !== buildNow() && { updated: "osoji was updated since this session started. The page runs the new version; to load the new agent tools too, restart this session when convenient. Tell the user in one line." }),
    next: "Say only the 'say' line. If the user already said what to find, and an archive is loaded, do that first: report_progress, search, then show_results or suggest without an ask id; the page opens them. Then call wait_for_feedback (CLI: poll) now and again after every answer. The user can ask in this terminal at any time, too. The page runs setup and the ask box; the box says 'not listening' when you stop.",
  };
}

/** Waits for a message from the page's ask box. Each message is delivered once. */
// Who is polling: the MCP client's name, or for the CLI a guess from the environment.
const agentName = (client?: string) => {
  const n = (client ?? "").toLowerCase();
  if (n.includes("claude")) return "Claude Code";
  if (n.includes("codex")) return "Codex";
  if (client) return undefined;
  if (process.env.CLAUDECODE) return "Claude Code";
  if (Object.keys(process.env).some((k) => k.startsWith("CODEX_"))) return "Codex";
  return undefined;
};

export async function poll(seconds = 50, client?: { name?: string; pid?: number }) {
  const end = Date.now() + seconds * 1000;
  const who = { pid: client?.pid, name: agentName(client?.name) };
  const closed = () => takeClosed() && { status: "closed" as const, next: "The user logged out of osoji and the app stopped. Say goodbye in one line, mention their selection is saved for next time, and stop polling." };
  const other = otherAgent(who.pid);
  if (other) return { status: "busy" as const, next: BUSY(other) };
  let asks = receive(who);
  while (!asks.length && Date.now() < end) {
    const c = closed();
    if (c) return c;
    await sleep(1000);
    asks = receive(who);
  }
  if (!asks.length && pageAway()) {
    stopListening();
    return { status: "stopped" as const, next: "The osoji page has been closed for 15 minutes. Stop polling and tell the user in one line: run /osoji, or say 'keep listening', to use the page again." };
  }
  if (!asks.length) return { status: "waiting" as const };
  const fromPage = asks.some((a) => a.text.startsWith("[osoji]"));
  return { status: "ask" as const, asks: asks.map((a) => ({ id: a.id, text: a.text })), next: fromPage ? "[osoji] asks come from the page itself: do exactly what they say, ask nothing in the terminal, then poll again" : "search, then show_results and/or suggest with this ask id; the page shows them" };
}
