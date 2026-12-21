import type { Item, Link } from "./types.ts";

// Archive files look like: window.YTD.tweets.part0 = [ ... ]
export const parseYtd = (source: string): any[] => JSON.parse(source.slice(source.indexOf("=") + 1));

const decode = (s: string) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

// X ids carry their creation time; the archive has no date for likes.
export const idDate = (id: string) => new Date(Number(BigInt(id) >> 22n) + 1288834974657).toISOString();

const STATUS = /^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/(\w+)\/status(?:es)?\/(\d+)/i;

/** What X shows instead of t.co links, which links to hide, who a repost is from, and what a post quotes. */
function entities(t: any, text: string, section: Item["section"]) {
  const ent = t.entities ?? {};
  const links: Link[] = (ent.urls ?? []).filter((u: any) => u.url && u.expanded_url).map((u: any) => ({ url: u.url, display: u.display_url ?? u.expanded_url, href: u.expanded_url }));
  const media: any[] = t.extended_entities?.media ?? ent.media ?? [];
  const cut = new Set<string>(media.map((m) => m.url).filter(Boolean));
  const out: Partial<Item> = {};
  if (links.length) out.links = links;
  const type = media[0]?.type;
  if (type) out.mtype = type === "animated_gif" ? "gif" : type === "video" ? "video" : "photo";
  // A quote is a status link at the very end of the text.
  const last = links.at(-1);
  const q = last && text.trimEnd().endsWith(last.url) && STATUS.exec(last.href);
  if (q && section !== "retweets") {
    out.quote = { handle: q[1], id: q[2], url: last.href };
    cut.add(last.url);
  }
  if (cut.size) out.cut = [...cut];
  const rt = section === "retweets" && /^RT @(\w+):/.exec(text);
  if (rt) {
    const m = (ent.user_mentions ?? []).find((u: any) => u.screen_name?.toLowerCase() === rt[1].toLowerCase());
    out.author = { name: m?.name ?? rt[1], handle: m?.screen_name ?? rt[1] };
  }
  return out;
}

export function toTweet(raw: any, longTexts: string[], community = false): Item {
  const t = raw.tweet ?? raw;
  const short = t.full_text as string;
  const head = short.replace(/…?\s*https:\/\/t\.co\/\w+$/, "").slice(0, 100);
  const long = head.length >= 100 ? longTexts.find((l) => l.startsWith(head)) : undefined;
  const section = community ? "community" : short.startsWith("RT @") ? "retweets" : t.in_reply_to_status_id_str || t.in_reply_to_user_id_str ? "replies" : "tweets";
  return {
    id: t.id_str,
    section,
    text: decode(long ?? short),
    date: new Date(t.created_at).toISOString(),
    url: `https://x.com/i/status/${t.id_str}`,
    likes: Number(t.favorite_count),
    retweets: Number(t.retweet_count),
    media: [],
    replyTo: t.in_reply_to_screen_name,
    ...entities(t, short, section),
  };
}

export function toLike(raw: any): Item {
  const l = raw.like;
  return {
    id: l.tweetId,
    section: "likes",
    text: decode(l.fullText ?? "(text not in archive)"),
    date: idDate(l.tweetId),
    // Only an X link: the page uses it as a link target.
    url: /^https:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\//i.test(l.expandedUrl ?? "") ? l.expandedUrl : `https://x.com/i/status/${l.tweetId}`,
    media: [],
  };
}
