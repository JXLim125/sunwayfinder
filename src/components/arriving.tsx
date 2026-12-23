"use client";

import { Suspense, useState, useSyncExternalStore, type ReactNode } from "react";

const never = () => () => {};

/**
 * A new page (from the server) shows `shape` until the content is there. Without a shape (the content was ready) and
 * after a press on a link it has no <Suspense> at all: React would else send even ready content later in the answer and
 * paint an empty place first (big content, or a part a moment late), and after a press the shape of going.tsx stays
 * until everything is ready, with no second one after it.
 * Which of the two it is never changes while the page is open, so a refresh of the data does not empty its fields.
 */
export function Arriving({ shape, children }: { shape: ReactNode; children: ReactNode }) {
  const fromServer = useSyncExternalStore(never, () => false, () => true);
  const [first] = useState(fromServer && shape !== false);
  return first ? <Suspense fallback={shape}>{children}</Suspense> : children;
}
