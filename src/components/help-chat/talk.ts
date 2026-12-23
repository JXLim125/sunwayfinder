import type { HelpReply } from "@/app/api/help/route";

export type { HelpReply };
export type HelpFailure = Extract<HelpReply, { ok: false }>["reason"] | "empty" | "long" | "slow" | "offline";

export interface Turn {
  id: number;
  question: string;
  /** Null while it thinks. */
  answer: string | null;
  /** False: the question was refused, so it does not go along with the next one. */
  about: boolean;
}

interface Talk {
  open: boolean;
  /** The login link was pressed: open again when the student is back. */
  resume: boolean;
  /** Undefined until it is known, null for a visitor. */
  userId: string | null | undefined;
  turns: Turn[];
  draft: string;
  failed: HelpFailure | null;
  left: number | null;
}

const LAST_QUESTIONS = 4;
const WAIT_MS = 30_000;
const EMPTY: Talk = { open: false, resume: false, userId: undefined, turns: [], draft: "", failed: null, left: null };

// In this file and not in a component: the public and the student pages have two layouts, and the talk goes on in both.
// Nothing is written down, so a reload forgets it.
let talk = EMPTY;
let lastId = 0;
let asking: AbortController | undefined;
const listeners = new Set<() => void>();

function set(change: Partial<Talk>) {
  talk = { ...talk, ...change };
  for (const listener of listeners) listener();
}

export const getTalk = () => talk;
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function resetTalk() {
  asking?.abort();
  set(EMPTY);
}
export const openChat = () => set({ open: true, failed: null });
/** Nobody reads the answer then, so a question on its way stops and is in the field at the next opening. */
export function closeChat() {
  asking?.abort();
  giveBack(null);
  set({ open: false });
}
export const goToLogin = () => set({ open: false, resume: true });
export const setDraft = (draft: string) => set({ draft, failed: null });
export const isThinking = ({ turns }: Talk) => turns.some((turn) => turn.answer === null);

/** Who the page was made for. When a student logs out or is another one, nothing of the talk stays. */
export function setUser(userId: string | null) {
  const before = talk;
  if (before.userId && before.userId !== userId) {
    resetTalk();
    set({ userId });
  } else set({ userId, resume: false, open: before.open || (before.resume && userId !== null) });
}

/** A ready-made question: the answer is fixed, so nobody is asked. */
export const addReady = (question: string, answer: string) =>
  set({ turns: [...talk.turns, { id: ++lastId, question, answer, about: true }], failed: null });

export const letters = (text: string) => Array.from(text.trim()).length;

/** Takes the waiting question out of the talk and puts it back into the field, before what was typed meanwhile. */
function giveBack(failed: HelpFailure | null) {
  const waiting = talk.turns.find((turn) => turn.answer === null);
  if (!waiting) return;
  set({
    turns: talk.turns.filter((turn) => turn !== waiting),
    draft: [waiting.question, talk.draft].filter(Boolean).join("\n"),
    failed,
  });
}

/** Sends the draft. When that fails, the question goes back into the field, so no text is lost. */
export async function ask(max: number, send: (questions: string[], stop: AbortSignal) => Promise<HelpReply>) {
  if (isThinking(talk)) return;
  const question = talk.draft.trim();
  const length = letters(question);
  if (length === 0 || length > max) return set({ failed: length ? "long" : "empty" });

  const id = ++lastId;
  const earlier = talk.turns.filter((turn) => turn.about).slice(1 - LAST_QUESTIONS);
  set({ turns: [...talk.turns, { id, question, answer: null, about: true }], draft: "", failed: null });

  const request = (asking = new AbortController());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reply = await Promise.race([
    send([...earlier.map((turn) => turn.question), question], request.signal).catch(() => ({ ok: false, reason: "offline" }) as const),
    new Promise<{ ok: false; reason: "slow" }>((done) => {
      timer = setTimeout(() => done({ ok: false, reason: "slow" }), WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  request.abort(); // changes nothing when the answer is here

  if (!talk.turns.some((turn) => turn.id === id)) return; // closed or logged out meanwhile
  if (reply.ok) {
    const answered = { answer: reply.text, about: reply.about };
    set({ turns: talk.turns.map((turn) => (turn.id === id ? { ...turn, ...answered } : turn)), left: reply.left });
  } else giveBack(reply.reason);
}
