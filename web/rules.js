// The removal rules the page follows, kept apart so tests can check them.

/** More than this always asks for DELETE, even when the user said "don't ask again". */
export const BIG = 5;
/** "Don't ask again" lasts this long. */
export const MUTE = 60 * 60_000;

/** Whether removing n posts needs a popup first. mutedUntil: when "Don't ask again for 60 minutes" ends. */
export const needsConfirm = (n, mutedUntil, now = Date.now()) => n > BIG || now >= mutedUntil;

/** Whether the popup needs the word DELETE typed before the button works. */
export const needsWord = (n) => n > BIG;

/** The confirm button works once the rule above is met. */
export const canRemove = (n, typed) => !needsWord(n) || typed.trim() === "DELETE";

/** The button text: "Unlike 3", "Undo 2 reposts", "Remove 5". Mixed selections say Remove. */
export function verb(sections, n) {
  const kinds = new Set(sections);
  const only = kinds.size === 1 ? [...kinds][0] : "";
  if (only === "retweets") return `Undo ${n > 1 ? `${n} reposts` : "repost"}`;
  const v = only === "likes" ? "Unlike" : "Remove";
  return `${v}${n > 1 ? ` ${n}` : ""}`;
}

/** The longest prompt the ask box takes. The server checks it too. */
export const ASK_MAX = 20_000;

/** The count under the ask box: nothing for a short prompt, the length for a long one, and how much to cut when it is too long. */
export function askCount(n) {
  const f = (x) => x.toLocaleString("en-US");
  if (n > ASK_MAX) return { text: `${f(n - ASK_MAX)} characters too long. The limit is ${f(ASK_MAX)}.`, over: true };
  return { text: n > 280 ? `${f(n)} / ${f(ASK_MAX)}` : "", over: false };
}

/** The "How it works" video: which step plays at time t. cues: when each step starts, in seconds. */
export const stepAt = (cues, t) => Math.max(0, cues.findLastIndex((c) => t >= c));

/** The timeline under the video: how full each step's part is (0 to 1), and how wide (seconds). The first starts at 0, the last runs to the end. */
export const timeline = (cues, steps, t, total) =>
  Array.from({ length: steps }, (_, i) => {
    const from = i ? cues[i] : 0;
    const to = i < steps - 1 ? cues[i + 1] : total;
    return { width: to - from, full: Math.min(1, Math.max(0, (t - from) / (to - from))) };
  });

/** "0:14 left". Rounded up, so it says 0:00 only at the end. */
export const timeLeft = (t, total) => {
  const s = Math.max(0, Math.ceil(total - t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left`;
};

/** The views an agent can open for the user (open_view), and the page's addresses: /#selected. */
export const VIEWS = ["posts", "suggested", "selected", "recent", "queue", "removed", "cleanup"];

/** X's prices: a removal, and the read that undoing a repost needs first (it looks up the original post). */
export const PRICE = 0.01;
export const READ = 0.005;

/** What removing these keys costs, in dollars. */
export const price = (keys) => keys.reduce((sum, k) => sum + PRICE + (k.startsWith("retweets:") ? READ : 0), 0);

/** Rounded up, so a shown cost is never too low: 0.015 is $0.02. The small step back absorbs float noise. */
export const money = (n) => `$${(Math.ceil(n * 100 - 1e-6) / 100).toFixed(2)}`;
