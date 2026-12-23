// The possible matches that the student said No to, for each lost report, in this browser only: the numbers of the items.
const key = (reportId: string) => `not-mine:${reportId}`;

export const listOf = (text: string) => text.split(" ").filter((ref) => /^F-\d+$/.test(ref));

/** One text, so that it can be compared as useSyncExternalStore needs it. */
export function readRefused(reportId: string): string {
  try {
    return localStorage.getItem(key(reportId)) ?? "";
  } catch {
    return ""; // no storage: the page works, it only forgets
  }
}

export function keepRefused(reportId: string, refs: string[]) {
  try {
    if (refs.length > 0) localStorage.setItem(key(reportId), refs.join(" "));
    else localStorage.removeItem(key(reportId));
  } catch {
    // The same.
  }
}

/**
 * Which cards stand there, and in which order. `refused`: every No. `stay`: a No of this visit, whose card fades and
 * keeps its place, so that nothing moves. `back`: shown again, after the others. `most`: how many of the first ones.
 */
export function arrange<Match extends { refNo: string }>(
  all: Match[],
  { refused, stay, back, most }: { refused: string[]; stay: string[]; back: string[]; most: number }
) {
  const first = all.filter(({ refNo }) => !back.includes(refNo) && (!refused.includes(refNo) || stay.includes(refNo)));
  return {
    shown: [...first.slice(0, most), ...all.filter(({ refNo }) => back.includes(refNo))],
    more: Math.max(0, first.length - most),
    /** Put away in an earlier visit. */
    away: all.map(({ refNo }) => refNo).filter((ref) => refused.includes(ref) && !stay.includes(ref) && !back.includes(ref)),
  };
}
