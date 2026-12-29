import test from "node:test";
import assert from "node:assert/strict";
import { authorizeUrl, challenge } from "../src/oauth2.ts";
import { idDate, parseYtd, toLike, toTweet } from "../src/parse.ts";

// Example values from RFC 7636, appendix B.
test("PKCE challenge and authorize URL", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assert.equal(challenge(verifier), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  const url = new URL(authorizeUrl("id", "state", verifier));
  assert.equal(url.searchParams.get("redirect_uri"), "http://127.0.0.1:5317/api/auth/callback");
  assert.match(url.searchParams.get("scope")!, /tweet\.write.*like\.write.*offline\.access/);
});

test("archive entries are parsed and put in sections", () => {
  const raw = parseYtd('window.YTD.tweets.part0 = [{"tweet":{"id_str":"1","full_text":"a &amp; b","created_at":"Fri Jan 06 10:00:00 +0000 2012","favorite_count":"2","retweet_count":"0"}}]');
  const item = toTweet(raw[0], []);
  assert.equal(item.section, "tweets");
  assert.equal(item.text, "a & b");
  assert.equal(toTweet({ tweet: { ...raw[0].tweet, full_text: "RT @x: hi" } }, []).section, "retweets");
  assert.equal(toTweet({ tweet: { ...raw[0].tweet, in_reply_to_user_id_str: "9" } }, []).section, "replies");
  assert.equal(idDate("1541815603606036480").slice(0, 10), "2022-06-28");
});

test("links, media, repost authors and quotes come from the archive's entities", () => {
  const base = { id_str: "1", created_at: "Fri Jan 06 10:00:00 +0000 2012", favorite_count: "0", retweet_count: "0" };
  const media = toTweet({ tweet: { ...base, full_text: "see https://t.co/a gif https://t.co/m", entities: { urls: [{ url: "https://t.co/a", expanded_url: "https://example.com/page", display_url: "example.com/page" }] }, extended_entities: { media: [{ url: "https://t.co/m", type: "animated_gif" }] } } }, []);
  assert.deepEqual(media.links, [{ url: "https://t.co/a", display: "example.com/page", href: "https://example.com/page" }]);
  assert.deepEqual(media.cut, ["https://t.co/m"]);
  assert.equal(media.mtype, "gif");
  const rt = toTweet({ tweet: { ...base, full_text: "RT @Bob: hi", entities: { user_mentions: [{ screen_name: "Bob", name: "Bob Smith" }] } } }, []);
  assert.deepEqual(rt.author, { name: "Bob Smith", handle: "Bob" });
  const quote = toTweet({ tweet: { ...base, full_text: "so true https://t.co/q", entities: { urls: [{ url: "https://t.co/q", expanded_url: "https://twitter.com/amy/status/42", display_url: "twitter.com/amy/status/42" }] } } }, []);
  assert.deepEqual(quote.quote, { handle: "amy", id: "42", url: "https://twitter.com/amy/status/42" });
  assert.deepEqual(quote.cut, ["https://t.co/q"]);
});

test("removing: more than 5 always needs DELETE; 5 or fewer can skip the popup for 60 minutes", async () => {
  const { needsConfirm, canRemove, verb, MUTE, ASK_MAX, askCount } = await import("../web/rules.js");
  assert.deepEqual([askCount(40).text, askCount(9_500).text], ["", "9,500 / 20,000"], "a long prompt shows its length");
  assert.deepEqual([askCount(ASK_MAX).over, askCount(ASK_MAX + 5)], [false, { text: "5 characters too long. The limit is 20,000.", over: true }]);
  const now = 1_000_000;
  assert.equal(needsConfirm(5, 0, now), true, "asks the first time");
  assert.equal(needsConfirm(5, now + MUTE, now), false, "don't ask again for 60 minutes");
  assert.equal(needsConfirm(6, now + MUTE, now), true, "more than 5 always asks");
  assert.equal(canRemove(5, ""), true);
  assert.equal(canRemove(6, "delete"), false);
  assert.equal(canRemove(6, " DELETE "), true);
  assert.equal(verb(["likes", "likes"], 2), "Unlike 2");
  assert.equal(verb(["retweets"], 1), "Undo repost");
  assert.equal(verb(["likes", "tweets"], 2), "Remove 2");
});

test("likes: only an X link is kept as the post's link", () => {
  const like = (expandedUrl: string) => toLike({ like: { tweetId: "1", fullText: "hi", expandedUrl } }).url;
  assert.equal(like("https://twitter.com/a/status/1"), "https://twitter.com/a/status/1");
  assert.equal(like("javascript:alert(1)"), "https://x.com/i/status/1");
});
