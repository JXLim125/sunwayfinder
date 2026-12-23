import { headers } from "next/headers";
import type { ReactElement, ReactNode } from "react";
import { Arriving } from "./arriving";

const WAIT_MS = 250;
const LATE = Symbol("late");

/**
 * A page that is opened anew waits up to 250 ms for `content` so a fast answer arrives in one piece without React's
 * 300 ms hold on streamed fallbacks; only a slower answer sends `shape` first and streams `content` after it.
 * After a press on a link the browser shows the shape itself (going.tsx), so there the page always comes in one piece.
 * Check the person and the 404 before you call it. After the shape is sent, the status is 200.
 */
export async function arrive(shape: ReactNode, content: Promise<ReactElement>) {
  const opened = (await headers()).get("sec-fetch-dest") === "document";
  if (!opened) return <Arriving shape={false}>{await content}</Arriving>;
  const ready = await waitUpTo(content, WAIT_MS);
  if (ready === LATE) return <Arriving shape={shape}>{content}</Arriving>;
  return <Arriving shape={false}>{ready}</Arriving>;
}

function waitUpTo<T>(promise: Promise<T>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<typeof LATE>((done) => {
      timer = setTimeout(() => done(LATE), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
