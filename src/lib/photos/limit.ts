import "server-only";

const MINUTE_MS = 60_000;
/** High, because a whole class on the campus Wi-Fi can share one address, and Home shows 11 photos. */
const MAX_PER_MINUTE = 600;
const MAX_ADDRESSES = 10_000;

let minute = 0;
/** The requests of this minute, only in memory. The address that asked last stands last. */
const counts = new Map<string, number>();

/**
 * Counts one request for a public photo. 0 when it may go on, otherwise the seconds until the minute is over.
 * shortcut: each running copy of the site counts for itself, so this slows an attack down and does not stop a large one.
 * Use a rule in the firewall when that is needed.
 */
export function secondsToWait(address: string | null, now = Date.now()): number {
  if (!address) return 0;
  const current = Math.floor(now / MINUTE_MS);
  if (current !== minute) {
    minute = current;
    counts.clear();
  }
  const count = (counts.get(address) ?? 0) + 1;
  counts.delete(address);
  if (counts.size >= MAX_ADDRESSES) counts.delete(counts.keys().next().value!);
  counts.set(address, count);
  return count > MAX_PER_MINUTE ? Math.ceil(((current + 1) * MINUTE_MS - now) / 1000) : 0;
}
