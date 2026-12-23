"use client";

import { useRouter } from "next/navigation";
import { useGoing } from "@/components/going";

/**
 * Goes to another page after a press that changed something: its grey shape stands there at once. With a redirect from
 * the server action the old page stands there until the next one is loaded, in Safari for seconds.
 */
export function useLeave() {
  const router = useRouter();
  const { go } = useGoing();
  return (href: string) => {
    go(href);
    router.push(href);
  };
}
