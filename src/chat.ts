import type { VIEWS } from "../web/rules.js";
import { readData, writeData } from "./session.ts";

// The page's ask box talks to the agent through files. Each file has one writer, so they never clash:
// asks.json is written by the web app; agent.json and suggestions.json by the agent (CLI or MCP).
// searches.json: the agent adds results, the page removes them from Recent (× and Clear all).
export type Ask = { id: number; text: string };
// query: the agent's short title. prompt: what the user typed, when the search answers an ask.
export type Search = { ask?: number; query: string; prompt?: string; keys: string[]; at: string };
export type Suggestions = { ask?: number; items: Record<string, string>; at?: string };
// pid: the MCP server process, so a closed agent is noticed at once. name: "Claude Code" or "Codex".
// active: its last search or result. stopped: poll told it to stop because the page was closed for a while.
type Agent = { seen: number; heard: number; pid?: number; name?: string; active?: number; stopped?: boolean };
/** The agent keeps listening while the page is open; after the page has been closed this long, poll tells it to stop. */
const PAGE_AWAY_MS = 15 * 60_000;
/** An agent whose process runs but that has not polled, searched or answered for this long counts as not listening. */
const IDLE_MS = 180_000;

const asks = () => readData<Ask[]>("asks.json") ?? [];
const agent = () => readData<Agent>("agent.json") ?? { seen: 0, heard: 0 };

export function ask(text: string): Ask {
  const all = asks();
  const next = { id: Date.now(), text };
  writeData("asks.json", [...all, next].slice(-50));
  return next;
}

/** True while the agent is waiting for a message. */
export const listening = () => Date.now() - agent().heard < 5000;

/** Asks the agent has not seen yet; also records that it is listening. */
export function receive(who: { pid?: number; name?: string } = {}): Ask[] {
  endWork();
  const state = agent();
  const fresh = asks().filter((a) => a.id > state.seen);
  writeData("agent.json", { ...state, seen: fresh.at(-1)?.id ?? state.seen, heard: Date.now(), pid: who.pid, name: who.name ?? state.name, stopped: false });
  return fresh;
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

// page.json: when a page last polled the server (written at most every 30 s). The server and the agent's process share it.
const page = () => readData<{ at: number }>("page.json")?.at ?? 0;
/** The page polled /api/live. */
export function pageHere() {
  if (Date.now() - page() > 30_000) writeData("page.json", { at: Date.now() });
}
/** No page has been open for 15 minutes: the agent can stop listening. Never opened yet does not count. */
export const pageAway = () => page() > 0 && Date.now() - page() > PAGE_AWAY_MS;
/** poll told the agent to stop. The page says so when it is opened again. */
export const stopListening = () => writeData("agent.json", { ...agent(), stopped: true });
/** The agent searched or answered: it is working on an ask, not gone quiet. */
export const working = () => writeData("agent.json", { ...agent(), active: Date.now() });

/** The agent that opened the page: its name, whether it is gone (never seen, MCP process ended, or no poll, search or answer for 3 minutes),
 *  whether it is idle (process runs, but it stopped listening: the user can still ask in its terminal), and the last ask it received. */
export function agentState() {
  const a = agent();
  // Never seen counts as gone: the page can't do anything without an agent.
  const dead = !!a.pid && !alive(a.pid);
  const gone = a.pid ? dead : Date.now() - Math.max(a.heard, a.active ?? 0) > IDLE_MS;
  const idle = !!a.pid && !dead && (!!a.stopped || Date.now() - Math.max(a.heard, a.active ?? 0) > IDLE_MS);
  return { name: a.name ?? null, gone, dead, idle, seen: a.seen };
}

/** Another live agent session that is using osoji now (its process runs and it polled in the last 5 minutes), or null. */
export function otherAgent(pid?: number): string | null {
  const a = agent();
  if (!a.pid || a.pid === pid || !alive(a.pid) || Date.now() - a.heard > 300_000) return null;
  return a.name ?? "another agent";
}

/** Log out: the page tells the agent to end the session. poll() returns "closed" once. */
export function endSession() {
  writeData("session.json", { closed: Date.now(), back: true });
  writeData("agent.json", { ...agent(), heard: 0, pid: undefined }); // the next agent starts fresh
}

/** The agent opened the page: count it as present until its first poll. */
export const hello = (who: { pid?: number; name?: string }) => {
  writeData("page.json", { at: Date.now() }); // the page is opening: give it time to load
  writeData("agent.json", { ...agent(), heard: Date.now(), pid: who.pid, name: who.name ?? agent().name, stopped: false });
};
export function takeClosed() {
  const s = readData<{ closed?: number; back?: boolean }>("session.json");
  if (!s?.closed) return false;
  writeData("session.json", { back: s.back });
  return true;
}
/** True once after a log out, so the next page says "Welcome back". */
export function takeBack() {
  const s = readData<{ closed?: number; back?: boolean }>("session.json");
  if (!s?.back) return false;
  writeData("session.json", { closed: s.closed });
  return true;
}

export const searches = () => readData<Search[]>("searches.json") ?? [];

/** Keeps the last 10 searches; a repeated title replaces the older one. */
export function addSearch(search: Search) {
  const prompt = search.ask ? asks().find((a) => a.id === search.ask)?.text : undefined;
  working();
  workShown();
  const next = { ...search, ...(prompt && { prompt }) };
  const rest = searches().filter((s) => s.query.toLowerCase() !== next.query.toLowerCase());
  writeData("searches.json", [next, ...rest].slice(0, 10));
}

/** Removes one search from Recent, or all of them. The saved prompts go too. */
export function forgetSearches(at?: string) {
  writeData("searches.json", at ? searches().filter((s) => s.at !== at) : []);
  if (!at) writeData("asks.json", []);
}

// steps.json: each search the agent ran for the ask it is answering, so the page can show its work.
// Only facts osoji sees itself: the query and how many posts matched. Written by the agent.
export type Step = { query: string; found: number };
export const steps = () => readData<{ ask: number; steps: Step[] }>("steps.json") ?? { ask: 0, steps: [] };
/** Logs one search against the newest ask the agent received. */
export function logStep(step: Step) {
  working();
  noteWork(`Searched \u201c${step.query}\u201d`);
  const ask = agent().seen;
  const now = steps();
  writeData("steps.json", { ask, steps: now.ask === ask ? [...now.steps, step].slice(-100) : [step] });
}

// work.json: what the agent is doing for something asked in its terminal, so the page does not look idle meanwhile.
// said: the agent's own words (report_progress). Otherwise osoji only knows its last tool call. until: without news by then, the page stops showing it.
export type Work = { doing: string; done?: number; total?: number; start: number; until: number; said?: boolean };
const SAID_MS = 10 * 60_000; // reading a lot of posts takes minutes without any osoji call
const CALL_MS = 90_000;
const SHOWN_MS = 30_000; // after a result: more may come, or it was the last one
export const work = () => {
  const w = readData<Work | null>("work.json");
  return w && w.until > Date.now() ? w : null;
};
/** The agent says what it is doing. */
export function reportWork(doing: string, done?: number, total?: number) {
  working();
  writeData("work.json", { doing, done, total, start: work()?.start ?? Date.now(), until: Date.now() + SAID_MS, said: true });
}
/** An osoji tool was used: a sign of work, but it never replaces the agent's own words. */
export function noteWork(doing: string) {
  const w = work();
  if (!w?.said) writeData("work.json", { doing, start: w?.start ?? Date.now(), until: Date.now() + CALL_MS });
}
const workShown = () => {
  const w = work();
  if (w) writeData("work.json", { ...w, until: Math.min(w.until, Date.now() + SHOWN_MS) });
};
/** Done, or the agent listens to the page again. */
export const endWork = () => {
  if (readData("work.json")) writeData("work.json", null);
};

// shown.json: when the newest list, suggestions and view the page has opened or offered were sent. A page that loads later compares with it.
export type Shown = { hit: string; sugg: string; view: string };
export const shown = (): Shown => ({ hit: "", sugg: "", view: "", ...readData<Partial<Shown>>("shown.json") });
/** Only moves forward: another tab can be behind. */
export function markShown(now: Partial<Shown>) {
  const was = shown();
  const later = (a = "", b: string) => (a > b ? a : b);
  writeData("shown.json", { hit: later(now.hit, was.hit), sugg: later(now.sugg, was.sugg), view: later(now.view, was.view) });
}

// view.json: the view the agent wants to show the user. Only a name from VIEWS. An old one is not followed any more.
export type View = (typeof VIEWS)[number];
export const goView = () => {
  const v = readData<{ view: View; at: string }>("view.json");
  return v && Date.now() - Date.parse(v.at) < 10 * 60_000 ? v : null;
};
export const setView = (view: View) => (working(), writeData("view.json", { view, at: new Date().toISOString() }));

export const suggestions = () => readData<Suggestions>("suggestions.json") ?? { items: {} };
export const setSuggestions = (value: Suggestions) => (working(), workShown(), writeData("suggestions.json", value));
