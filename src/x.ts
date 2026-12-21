import type { Me } from "./archive.ts";
import { rmSync } from "node:fs";
import { clientIdSetting } from "./config.ts";
import { dataFile, readData, writeData } from "./session.ts";
import type { Section } from "./types.ts";

export class RateLimited extends Error {
  retryAt: number;
  constructor(retryAt: number) {
    super("Rate limited by X");
    this.retryAt = retryAt;
  }
}

export class XError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(`X ${status}: ${message}`);
    this.status = status;
  }
}

/** The user's X developer account has no credits left (402 CreditsDepleted): X does nothing until they add some. */
export class NoCredits extends XError {
  /** X said it is the spending cap, not the balance. */
  cap: boolean;
  constructor(cap: boolean) {
    super(402, "no credits left");
    this.cap = cap;
  }
}

/** X refused osoji's login: "ended" (access removed, or the login ran out) or "gone" (the X app no longer exists). */
export class LoginRefused extends Error {
  why: "ended" | "gone";
  constructor(why: "ended" | "gone", message: string) {
    super(message);
    this.why = why;
  }
}

type Tokens = { access: string; refresh: string; expires: number; me?: Me };
const TOKENS = "token.json";
// Set when X refused the saved login, so the page can say so (and not just "Connect X"). Cleared by the next login.
const LOST = "x-lost.json";
const MIN = 60_000;
let checking = false; // only the check when the app starts shows on the page
let checked: number | null = null; // when X last renewed the login, for the page's "Checked with X … ago"

const api = (path: string) => new URL(`/2/${path}`, process.env.X_API_BASE_URL || "https://api.x.com");

export function clientId() {
  const id = clientIdSetting();
  if (!id) throw new Error("No X client id. Run: osoji setup --client-id <id>");
  return id;
}

export const connected = () => Boolean(readData<Tokens>(TOKENS));

/** What the page shows about X: connected as whom, and whether a Client ID is saved (never the ID itself). */
export const xState = () => {
  const t = readData<Tokens>(TOKENS);
  const lost = t ? null : (readData<{ why: "ended" | "gone" }>(LOST)?.why ?? null);
  return { connected: Boolean(t), handle: t?.me?.username ?? null, clientId: Boolean(clientIdSetting()), checking: checking && Boolean(t), lost, checked: t ? checked : null };
};

/** Asks X to cancel a token (POST /2/oauth2/revoke). Best effort: a failure here must not keep the local token. */
export async function revoke(token: string) {
  const secret = process.env.X_CLIENT_SECRET;
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  if (secret) headers.authorization = `Basic ${Buffer.from(`${clientId()}:${secret}`).toString("base64")}`;
  await fetch(api("oauth2/revoke"), { method: "POST", headers, body: new URLSearchParams({ token, client_id: clientId() }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
}

/** Disconnect: cancel both tokens on X, then delete the local copy. */
export async function disconnect() {
  const t = readData<Tokens>(TOKENS);
  reading = null;
  rmSync(dataFile(TOKENS), { force: true });
  if (t && clientIdSetting()) await Promise.all([revoke(t.refresh), revoke(t.access)]);
}
export function saveTokens(tokens: Tokens) {
  writeData(TOKENS, tokens);
  rmSync(dataFile(LOST), { force: true });
  checked = Date.now(); // a new or renewed login: X just said yes
}

/** A new Client ID was saved: the old app's "not found" no longer applies. */
export const clearLost = () => rmSync(dataFile(LOST), { force: true });

/** X no longer accepts the saved login: drop it and remember why. The Client ID stays, so reconnecting is one click. */
function loseLogin(why: "ended" | "gone") {
  rmSync(dataFile(TOKENS), { force: true });
  writeData(LOST, { why, at: Date.now() });
}

export async function requestTokens(params: Record<string, string>): Promise<Tokens> {
  const secret = process.env.X_CLIENT_SECRET;
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  // Web apps (confidential clients) authenticate with the secret; native apps send only the id.
  if (secret) headers.authorization = `Basic ${Buffer.from(`${clientId()}:${secret}`).toString("base64")}`;
  const res = await fetch(api("oauth2/token"), { method: "POST", headers, body: new URLSearchParams({ client_id: clientId(), ...params }), signal: AbortSignal.timeout(20_000) });
  const body: any = await res.json().catch(() => ({}));
  const why = `X login failed (${res.status}): ${body.error_description ?? body.error ?? "no token"}`;
  // A 4xx is X saying no. A 429, a 5xx or no answer at all is not: the login may still be fine.
  if ([400, 401, 403].includes(res.status)) throw new LoginRefused(["invalid_client", "unauthorized_client"].includes(body.error) ? "gone" : "ended", why);
  if (!res.ok || !body.access_token) throw new Error(why);
  return { access: body.access_token, refresh: body.refresh_token, expires: Date.now() + body.expires_in * 1000 };
}

let refreshing: Promise<Tokens> | undefined;

// X rotates the refresh token on every use, so only one refresh may run at a time.
function refresh(old: Tokens) {
  refreshing ??= requestTokens({ grant_type: "refresh_token", refresh_token: old.refresh })
    .then((fresh) => {
      const next = { ...fresh, me: old.me };
      saveTokens(next);
      return next;
    })
    .catch((e) => {
      if (e instanceof LoginRefused) loseLogin(e.why);
      throw e;
    })
    .finally(() => (refreshing = undefined));
  return refreshing;
}

async function accessToken() {
  let tokens = readData<Tokens>(TOKENS);
  if (!tokens) throw new Error("Not connected: click Connect X account");
  if (Date.now() > tokens.expires - MIN) tokens = await refresh(tokens);
  return tokens.access;
}

/**
 * Asks X whether it still accepts the saved login, by renewing it (free: no API call is billed).
 * Returns when to ask again: before the new login runs out, between 15 and 60 minutes.
 */
export async function checkLogin(): Promise<number> {
  const t = readData<Tokens>(TOKENS);
  try {
    if (!t || !clientIdSetting()) return 60 * MIN;
    const fresh = await refresh(t);
    return Math.min(60 * MIN, Math.max(15 * MIN, fresh.expires - Date.now() - 5 * MIN));
  } catch {
    return 15 * MIN; // refused (now saved as lost) or no answer: either way, look again later
  } finally {
    checking = false;
  }
}

/** Checks the login when the app starts, then again and again while it runs. */
export function watchLogin() {
  checking = connected();
  const run = async () => setTimeout(run, await checkLogin()).unref();
  void run();
}

/** server.log gets X's code and title only: never an id, a post or a token. */
const logX = (status: number, body: any, what: string) =>
  console.error(`${new Date().toISOString()} X ${status} ${String(body?.title ?? "").replace(/[^\w .-]/g, "").slice(0, 60)} (${what})`);

const capped = (body: any) => String(body?.type ?? "").endsWith("/spend-cap-reached");
/** Out of credits, or at the spending cap the user set: X blocks every request until that changes. */
const noCredits = (status: number, body: any) => status === 402 || capped(body) || String(body?.type ?? "").endsWith("/credits-depleted");

/** One reading of the X developer account's balance, in USD. total null: X didn't share it. */
export type Balance = { at: number; total: number | null; prepaid?: number; free?: number; expires?: string };
let reading: Balance | null = null;
let asking: Promise<Balance | null> | undefined;

/** What the page shows: X's last answer with its time. */
export const balance = () => (connected() ? reading : null);

/**
 * Asks X for the balance. Not through call(): X may refuse this one request to a login that is fine for removing,
 * and that must not count as a lost login. No answer keeps the last reading, with its old time.
 */
export const readBalance = () => (asking ??= askBalance().finally(() => (asking = undefined)));

async function askBalance(): Promise<Balance | null> {
  try {
    const res = await fetch(api("usage/credits"), { headers: { authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(10_000) });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) logX(res.status, body, "balance");
    if (res.status === 429 || res.status >= 500) return reading ??= { at: Date.now(), total: null };
    const d = body.data;
    if (res.ok && typeof d?.total_balance === "number")
      return (reading = { at: Date.now(), total: d.total_balance, prepaid: d.prepaid_balance, free: d.free_balance, expires: d.free_grants?.[0]?.expires_at });
    return (reading = { at: Date.now(), total: res.status === 402 && !capped(body) ? 0 : null });
  } catch {
    return connected() ? (reading ??= { at: Date.now(), total: null }) : null;
  }
}

export async function call(method: "GET" | "DELETE" | "POST", path: string, token?: string, json?: unknown): Promise<any> {
  const headers: Record<string, string> = { authorization: `Bearer ${token ?? (await accessToken())}` };
  if (json !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(api(path), { method, headers, body: json === undefined ? undefined : JSON.stringify(json), signal: AbortSignal.timeout(20_000) });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) logX(res.status, body, method);
  // The saved login was refused: X did nothing with this request.
  if (res.status === 401 && !token) {
    loseLogin("ended");
    throw new LoginRefused("ended", "X no longer accepts osoji's login");
  }
  if (res.status === 429) throw new RateLimited(Number(res.headers.get("x-rate-limit-reset")) * 1000 || Date.now() + 15 * 60_000);
  if (noCredits(res.status, body)) throw new NoCredits(capped(body));
  if (!res.ok) throw new XError(res.status, body.detail ?? body.title ?? "request failed");
  return body;
}

/** The logged-in account. */
export async function loadMe(token?: string): Promise<Me> {
  const { data: u } = await call("GET", "users/me", token);
  return { id: u.id, username: u.username, name: u.name };
}

/** Removes one item. Reposts: returns the original post's id, so it can be reposted again later. */
export async function remove(section: Section, id: string, userId: string, knownSource?: string): Promise<string | undefined> {
  if (section === "likes") {
    const body = await call("DELETE", `users/${userId}/likes/${id}`);
    if (body.data?.liked !== false) throw new Error(body.errors?.[0]?.detail ?? "X did not confirm the unlike");
  } else if (section === "retweets") {
    // Unretweet needs the original's id; the archive only has the retweet's own (gone after an earlier undo).
    let source = knownSource;
    if (!source) {
      const found = await call("GET", `tweets/${id}?expansions=referenced_tweets.id`);
      source = found.data?.referenced_tweets?.find((r: { type: string }) => r.type === "retweeted")?.id;
      if (!source) throw new Error(found.errors?.[0]?.detail ?? "Original tweet not found");
    }
    const body = await call("DELETE", `users/${userId}/retweets/${source}`);
    if (body.data?.retweeted !== false) throw new Error(body.errors?.[0]?.detail ?? "X did not confirm the unretweet");
    return source;
  } else {
    const body = await call("DELETE", `tweets/${id}`);
    if (body.data?.deleted !== true) throw new Error(body.errors?.[0]?.detail ?? "X did not confirm the delete");
  }
}

/** "Like again" / "Repost again" from the Removed list. Reposts need the original post's id. */
export async function again(section: Section, id: string, userId: string, source?: string) {
  if (section === "likes") {
    const body = await call("POST", `users/${userId}/likes`, undefined, { tweet_id: id });
    if (body.data?.liked !== true) throw new Error(body.errors?.[0]?.detail ?? "X did not confirm the like");
  } else if (section === "retweets" && source) {
    const body = await call("POST", `users/${userId}/retweets`, undefined, { tweet_id: source });
    if (body.data?.retweeted !== true) throw new Error(body.errors?.[0]?.detail ?? "X did not confirm the repost");
  } else throw new Error("Only likes and reposts can be redone");
}
