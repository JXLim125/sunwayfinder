import { say } from "@/app/logout/logout-note";

/** Without a connection: says so and gives true. A press then stays on this page, and what was typed stays too. */
export function offline(): boolean {
  if (navigator.onLine) return false;
  say("You are offline. Try again when the connection is back.", "error");
  return true;
}
