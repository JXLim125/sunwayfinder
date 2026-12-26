// The text of "This is mine", kept in this tab until it is sent, so that an ended login does not lose it. The key holds
// the person, or "visitor" without a login: whoever logs in next in this tab does not see it.
const PREFIX = "mine-proof:";

/** No storage, or it is full: the form works, it only forgets. */
function quietly<T>(work: () => T, otherwise: T): T {
  try {
    return work();
  } catch {
    return otherwise;
  }
}

export const readProof = (userId: string, refNo: string) =>
  quietly(() => sessionStorage.getItem(`${PREFIX}${refNo}:${userId}`) ?? "", "");

export function keepProof(userId: string, refNo: string, text: string) {
  const key = `${PREFIX}${refNo}:${userId}`;
  quietly(() => (text ? sessionStorage.setItem(key, text) : sessionStorage.removeItem(key)), undefined);
}

/** Of one item, or at log out of all. */
export function forgetProofs(refNo?: string) {
  const start = refNo ? `${PREFIX}${refNo}:` : PREFIX;
  quietly(() => {
    const keys = Array.from({ length: sessionStorage.length }, (_, n) => sessionStorage.key(n));
    for (const key of keys) if (key?.startsWith(start)) sessionStorage.removeItem(key);
  }, undefined);
}

// A visitor has no My reports, so this browser remembers which items were asked for: the reference number with the id of
// the request, the secret that cancels it, or "1" without one. Whoever uses the same device sees no name, phone number or
// description.
const ASKED = "mine-asked:";
/** What the storage did not take, until the page is closed. */
const unsaved = new Map<string, string>();

export const askedId = (refNo: string) =>
  quietly(() => localStorage.getItem(ASKED + refNo), null) ?? unsaved.get(refNo) ?? null;

export function rememberAsked(refNo: string, id = "1") {
  unsaved.set(refNo, id);
  quietly(() => {
    localStorage.setItem(ASKED + refNo, id);
    unsaved.delete(refNo);
  }, undefined);
}

/** Only this request: another tab may have sent a new one. */
export function forgetAsked(refNo: string, id: string) {
  if (askedId(refNo) !== id) return;
  unsaved.delete(refNo);
  quietly(() => localStorage.removeItem(ASKED + refNo), undefined);
}
