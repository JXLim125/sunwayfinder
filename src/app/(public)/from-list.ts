// The address of the item that was opened from the list, so that "Back to the list" can go back in the history
// and the list stands where it was. In memory only: after a reload the link opens the home page.
let opened: string | null = null;

export const openedFromList = (path: string | null) => void (opened = path);
export const cameFromList = (path: string) => opened === path;

export const ORIGIN = "item-from:";

/**
 * Keeps in this tab from which page an item was opened, for its Back link, also after a reload. Every Link of the site
 * calls it, so no page can forget it. A step inside the item page ("This is mine") changes nothing.
 */
export function rememberItemOrigin(to: string, from: string) {
  const item = /^\/items\/F-\d+(?=$|[?#])/i.exec(to)?.[0];
  const [page] = from.split("?");
  if (!item || page === item) return;
  if (page !== "/") openedFromList(null); // left from a press on the list that opened a new tab
  try {
    sessionStorage.setItem(ORIGIN + item, from);
  } catch {}
}
