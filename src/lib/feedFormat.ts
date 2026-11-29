import type { Feed } from "./types";

// How a feed's number reads. Most feeds are amounts (a percentage, a
// temperature). Some carry a moment instead, in Unix seconds, like
// Claude Code's `claude.sessionResetsAt` (docs/feeds-api.md): shown raw,
// that's a ten-digit number nobody can read, so these read as how long
// until (or since) that moment, and when it is.

/**
 * Whether a feed holds a moment in Unix seconds. Feeds have no unit, so
 * this goes by the name the docs use for them (ending in "At", as in
 * `sessionResetsAt`) and a value that lands between 2001 and 2286.
 */
export function isTimeFeed(feed: Pick<Feed, "id" | "value">): boolean {
  return /[a-z]At$/.test(feed.id) && feed.value >= 1e9 && feed.value < 1e10;
}

/** "2h 14m", "3d 6h", "12m": how long from `now` to a moment in Unix seconds, or "passed". */
export function untilShort(epochSeconds: number, now = Date.now()): string {
  const minutes = Math.ceil((epochSeconds * 1000 - now) / 60000);
  if (minutes <= 0) return "passed";
  if (minutes >= 1440) return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes}m`;
}

/** "in 2h 14m", or "passed". */
export function untilLabel(epochSeconds: number, now = Date.now()): string {
  const short = untilShort(epochSeconds, now);
  return short === "passed" ? short : `in ${short}`;
}

/** "4:00 PM" today, "Tue 4:00 PM" within the week, "Dec 3, 4:00 PM" further out. */
export function momentLabel(epochSeconds: number, now = Date.now()): string {
  const at = new Date(epochSeconds * 1000);
  const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const today = new Date(now);
  if (at.toDateString() === today.toDateString()) return time;
  const days = Math.abs(at.getTime() - now) / 86_400_000;
  if (days < 6) return `${at.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  return `${at.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

function formatAmount(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

/** A feed's reading as short text: an amount, or for a moment, how long until it. */
export function feedReading(feed: Pick<Feed, "id" | "value">, now = Date.now()): string {
  return isTimeFeed(feed) ? untilShort(feed.value, now) : formatAmount(feed.value);
}
