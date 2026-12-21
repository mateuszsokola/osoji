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
