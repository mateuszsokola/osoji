import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** A tiny X archive in a temp folder, with settings and data kept beside it. */
export function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
  mkdirSync(path.join(dir, "data"));
  const put = (name: string, value: unknown) => writeFileSync(path.join(dir, "data", `${name}.js`), `window.YTD.x.part0 = ${JSON.stringify(value)}`);
  put("account", [{ account: { accountId: "1", username: "u", accountDisplayName: "U" } }]);
  put("tweets", [{ tweet: { id_str: "10", full_text: "hello world", created_at: "Fri Jan 06 10:00:00 +0000 2012", favorite_count: "0", retweet_count: "0" } }]);
  // Only what the app needs: none of the caller's other variables are passed on.
  // X_OEMBED_URL: nothing listens there, so tests never ask the real X whether a tweet exists.
  // DRY_RUN=1: removal only simulates, unless a test turns it off (and then talks to a fake X).
  // OSOJI_NO_UPDATE_CHECK: tests never ask the real npm.
  const env: Record<string, string> = { DRY_RUN: "1", ARCHIVE_DIR: dir, DATA_DIR: path.join(dir, "out"), OSOJI_HOME: dir, X_OEMBED_URL: "http://127.0.0.1:9/oembed", OSOJI_NO_UPDATE_CHECK: "1" };
  return { dir, env };
}

/** Posts like the page does: with the per-session token from the page's HTML. */
export async function poster(url: string) {
  const token = /<meta name="osoji" content="([^"]+)">/.exec(await (await fetch(url)).text())?.[1] ?? "";
  return (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json", "x-osoji": token, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
}
