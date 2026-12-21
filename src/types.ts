export const SECTIONS = ["tweets", "replies", "retweets", "community", "likes"] as const;
export type Section = (typeof SECTIONS)[number];

/** A t.co link in the text and what X shows for it. */
export type Link = { url: string; display: string; href: string };

export type Item = {
  id: string;
  section: Section;
  text: string;
  date: string; // ISO
  url: string;
  likes?: number;
  retweets?: number;
  media: string[];
  replyTo?: string;
  links?: Link[];
  /** t.co links that stand for the post's own photo, video or quote: hidden in the text. */
  cut?: string[];
  /** What the archive says the post's media is, even when the file is missing. */
  mtype?: "photo" | "video" | "gif";
  /** Reposts: who wrote the original. */
  author?: { name: string; handle: string };
  /** The post this one quotes. */
  quote?: { id: string; handle: string; url: string };
};

export type Profile = { name: string; handle: string; avatar?: string; verified?: boolean };
