// The router scrolls only when the innermost new part of the page is out of view. On Home that part is the list, far
// below the title, so a page that was scrolled a little stayed where it was, and the title was cut off.
let wanted = false;

/** A press opens a new page at its top. False: it stays where it is, or it is Back, which returns to its old place. */
export const wantTop = (yes: boolean) => void (wanted = yes);

/** Call it when the new page is there, before it is painted. */
export function openAtTop() {
  if (wanted) window.scrollTo({ top: 0, behavior: "instant" });
  wanted = false;
}
