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
