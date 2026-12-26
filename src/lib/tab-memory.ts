// In-memory store for one person in this tab: gone after a reload and at log out.
// The server never keeps one: its memory is for everybody.
const all: (() => void)[] = [];
/** At log out. */
export const forgetTabMemories = () => all.forEach((forget) => forget());

/** `onForget`: what else has to go with it. */
export function tabMemory<T>(onForget?: () => void) {
  let kept: { userId: string; value: T } | null = null;
  const forget = () => {
    kept = null;
    onForget?.();
  };
  all.push(forget);
  return {
    forget,
    read: (userId: string): T | null => (kept?.userId === userId ? kept.value : null),
    keep: (userId: string, value: T | null) => {
      if (typeof window === "undefined") return;
      kept = value === null ? null : { userId, value };
    },
  };
}
