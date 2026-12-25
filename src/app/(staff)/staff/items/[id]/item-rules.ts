import { BLURRED, DETAILS_PRIVATE, type Category } from "@/lib/types";

const detailsArePrivate = (category: string) => DETAILS_PRIVATE.includes(category as Category);

/** The public reads brand and description of the new category, and could not read them before. */
export function categoryChangeMakesDetailsPublic(
  item: { status: string; category: string },
  newCategory: string
): boolean {
  return item.status === "stored" && detailsArePrivate(item.category) && !detailsArePrivate(newCategory);
}

/** Staff count what is inside a wallet, and money itself. No other item asks for cash. */
export function needsCash(item: { category: string; isCash?: boolean }): boolean {
  return item.category === "wallet" || item.isCash === true;
}

/** A stored item that must have a cash entry and has none, for example after its category was corrected. */
export function needsCashReminder(
  item: { status: string; category: string; isCash?: boolean },
  cashRecordCount: number
): boolean {
  return item.status === "stored" && needsCash(item) && cashRecordCount === 0;
}

/** What `ItemPhoto` shows. Only the covered or blurred copy that is approved, the same as on the public pages. */
export function photoStateOf(item: { photo_status: string; redacted_path: string | null }): "photo" | "none" | "private" | "waiting" {
  if (item.photo_status === "none") return "none";
  if (item.photo_status === "pending") return "waiting";
  return item.photo_status === "approved" && item.redacted_path ? "photo" : "private";
}

/** AI looks (again) at a photo without a cover. What staff decided stands, and a photo of money stays blurred. */
export function needsCheck(photo: { photoStatus: string; photoBy: string | null; photoNote: string | null; isCash: boolean }): boolean {
  if (photo.photoBy === "staff" || photo.photoStatus === "none") return false;
  return photo.photoStatus !== "approved" || (photo.photoNote === BLURRED && !photo.isCash);
}

export type NextStep = "receive" | "requests" | "kept" | "claim" | "done";

export function nextStep(item: {
  status: string;
  /** Open requests: people who say that it is theirs. */
  asked: number;
  /** It waits for one person, who was told to come. */
  kept: boolean;
}): NextStep {
  if (item.status === "reported") return "receive";
  if (item.status === "claimed") return "done";
  if (item.kept) return "kept";
  return item.asked > 0 ? "requests" : "claim";
}

/**
 * True when the item was moved after its latest receive, or is no longer in the place it was received to.
 * A give back that was undone does not count as a move when the item is back in that same place.
 * Expects movements ordered newest first (as page.tsx reads them).
 */
export function movedSinceReceive(
  movements: ReadonlyArray<{ reason: string; to_label: string | null }>,
  place: string
): boolean {
  const recIndex = movements.findIndex((m) => m.reason === "received");
  if (recIndex === -1) return true;
  if (movements[recIndex].to_label !== place) return true;
  return movements.slice(0, recIndex).some((m) => m.reason !== "claimed" && m.reason !== "claim_undone");
}

/** Why "Undo the receive" cannot be done, or null when it can. The same rules as undo_receive in 0014_undo_receive_after_undone_claim.sql. */
export function undoReceiveBlock(item: {
  status: string;
  movedSince: boolean;
  asked: number;
  kept: boolean;
}): string | null {
  if (item.status !== "stored") return "Only an item on the shelf or in a box can be un-received.";
  if (item.movedSince) return "It was moved since it was received. Move it where it belongs under \"Slot or box\" instead.";
  if (item.asked > 0 || item.kept) return "Someone says it is theirs, or a lost report waits for it. Answer that first.";
  return null;
}

/** Confirmation body text for "Undo the give back", mentioning the claim photo only when one was saved. */
export function undoGiveBackConfirmText(hasClaimPhoto: boolean): string {
  return `The item goes back to the slot it left, or to a free one, and to the public list.${
    hasClaimPhoto ? " The claim photo is erased and cannot come back." : ""
  }`;
}

/** The field that gets the cursor when "Correct item" opened the item (`?receive=1`), or null. */
export function receiveFocus(item: { status: string; asked: boolean; shelfFull: boolean }): string | null {
  if (!item.asked || item.status !== "reported") return null;
  return item.shelfFull ? "field-evictToBox" : "field-slot";
}

/** The photo as it is now, to see when a check has changed it. */
export function photoMark(photo: {
  photoStatus: string;
  photoBy: string | null;
  redactedPath: string | null;
  photoNote: string | null;
}): string {
  return JSON.stringify([photo.photoStatus, photo.photoBy, photo.redactedPath, photo.photoNote]);
}

/** The same words as items.is_cash in the database, which decides. This one only asks for the cash in time. */
export function looksLikeMoney(itemName: string): boolean {
  return /(^|[^a-z])(cash|money|duit|wang|tunai|ringgit|bank ?notes?|rm ?[0-9]+)([^a-z]|$)|现金|钞票/i.test(itemName);
}

/** The category "other" has no other title than its name. */
export const NAME_MISSING = "Say what it is, for example: laptop charger.";

/** An IC number is often written with hyphens. */
const plainId = (typed: string) => typed.replace(/[\s-]/g, "").toUpperCase();

interface Someone {
  name: string;
  loginId: string;
  /** Only of a visitor. The ID of a visitor is not known, so the name decides. */
  phone?: string;
}

export const isSamePerson = (kept: Someone, to: { name: string; loginId: string }): boolean =>
  kept.phone
    ? kept.name.trim().toLowerCase() === to.name.trim().toLowerCase()
    : plainId(kept.loginId) === plainId(to.loginId);

/** What staff are asked before an item goes. Two people can have one name, so another person comes with the ID. */
export function claimQuestion(
  refNo: string,
  to: { name: string; loginId: string },
  keptFor: Someone | null
): { another: boolean; title: string; button: string } {
  if (!keptFor || isSamePerson(keptFor, to)) {
    return { another: false, title: `Give ${refNo} to ${to.name}?`, button: "Confirm claim" };
  }
  const receiver = `${to.name} (${plainId(to.loginId)})`;
  return { another: true, title: `Kept for ${keptFor.name} (${keptFor.phone ? `visitor, ${keptFor.phone}` : keptFor.loginId}). Give it to ${receiver}?`, button: `Give it to ${receiver}` };
}
