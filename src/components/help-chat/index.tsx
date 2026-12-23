import "server-only";
import { unstable_rethrow } from "next/navigation";
import { MAX_HELP_TEXT } from "@/lib/ai/plain";
import { getProfile } from "@/lib/auth";
import { HelpButton } from "./help-button";

/** The help of the public and student pages. Not on staff and login pages. */
export function HelpChat() {
  // Not awaited: the page does not wait for it. The button only needs it to forget the talk of somebody else.
  return <HelpButton who={readUser()} max={MAX_HELP_TEXT} />;
}

async function readUser(): Promise<string | null> {
  try {
    return (await getProfile("member"))?.id ?? null;
  } catch (cause) {
    unstable_rethrow(cause); // what Next.js itself throws is not an error of ours
    return null;
  }
}
