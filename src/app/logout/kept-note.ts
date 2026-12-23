// "You are logged out." for the next document. The hosted site answers the log out without the next page in it, so the
// browser loads a whole new document, and a note that only stands in this one is lost.
const KEY = "logged-out-at";
/** Longer than a slow load, short enough that no other visit shows it. */
const MAX_AGE_MS = 30_000;

/** Storage that is blocked never stops a log out: only the note is lost. */
function quietly<T>(work: () => T): T | null {
  try {
    return work();
  } catch {
    return null;
  }
}

export const keepLoggedOut = () => void quietly(() => sessionStorage.setItem(KEY, String(Date.now())));

export const forgetLoggedOut = () => void quietly(() => sessionStorage.removeItem(KEY));

/** Whether a log out just loaded this document. Says so one time. */
export function takeLoggedOut(): boolean {
  const at = quietly(() => sessionStorage.getItem(KEY));
  forgetLoggedOut();
  return at !== null && Date.now() - Number(at) <= MAX_AGE_MS;
}
