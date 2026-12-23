import type { AiFailure } from "@/lib/ai/limits";
import type { PhotoErrorCode } from "@/lib/photos/process";

export const DB_ERROR_MESSAGES = {
  not_allowed: "You do not have permission to perform this action.",
  item_not_found: "This item could not be found.",
  already_received: "This item has already been received.",
  cash_required: "Enter the cash. Type 0 if there is none.",
  bad_amount: "Enter a valid amount of RM 0.00 or more.",
  slot_required: "Choose a shelf slot for this item.",
  bad_slot: "That shelf slot is not available. Choose an active slot.",
  slot_taken: "That shelf slot was just taken by another item. Choose another free slot.",
  shelf_full: "The shelf is now full. Choose a box for the oldest item on the shelf.",
  shelf_not_full: "A shelf slot just became free. Choose a free slot instead of moving another item.",
  oldest_changed: "The oldest item on the shelf has changed. Review the updated oldest item and confirm again.",
  bad_box: "That storage box is not available. Choose an active box.",
  not_stored: "This action is only available for stored items.",
  already_there: "This item is already in that place.",
  not_received: "This item is not received, so there is nothing to correct or undo.",
  bad_reason: "Enter a reason between 1 and 200 characters.",
  already_claimed: "This item has already been claimed and can no longer be changed.",
  no_photo: "This item does not have a photo.",
  bad_tags: "The answer of AI was not valid. Press Check again.",
  bad_boxes: "The covered areas were not valid. Press Check again.",
  bad_photo_path: "The photo path is invalid. Try uploading the photo again.",
  photo_used: "That photo is already attached to another record. Upload a new photo.",
  bad_decision: "Choose whether to show or hide the photo.",
  sensitive_item: "This photo cannot be shown, because nothing on it is covered, or because it shows money.",
  no_redacted_copy: "There is no covered copy of this photo yet. Press Check again.",
  copy_changed: "The covered photo changed a moment ago. Look at the new one and choose again.",
  same_category: "Choose a different category from the current one.",
  bad_category: "Choose a valid item category.",
  consent_required: "The claimant must confirm consent before the claim photo can be saved.",
  bad_name: "Enter the claimant's name (1 to 100 characters).",
  bad_login_id: "Enter a student, staff, IC or passport number (5 to 20 letters or digits).",
  bad_size: "Enter a shelf size between 1 and 200.",
  slot_in_use: "Cannot reduce the shelf size because one or more of the slots to remove are currently in use. Move those items to a box first.",
  bad_colours: "Choose up to 5 valid colours.",
  bad_brand: "Brand must be 60 characters or fewer.",
  bad_description: "Description must be 500 characters or fewer.",
  bad_place: "Location must be between 1 and 100 characters.",
  bad_date: "Date must be between 1 Jan 2020 and today.",
  bad_items: "Choose 1 to 50 items to delete.",
  bad_reports: "Choose 1 to 50 lost reports to delete.",
  report_not_found: "This lost report could not be found.",
  bad_kind: "That request type is not recognised.",
  bad_answer: "Choose Keep it for this person or Not theirs.",
  bad_item_name: "The name of the item has 1 to 40 letters.",
  bad_note: "The note about the photo has at most 200 characters.",
  bad_proof: "The description has 1 to 2,000 letters.",
  already_answered: "This request was already answered a moment ago. You see the newest state now.",
  already_asked: "This person already asked for this item.",
  already_marked: "This lost report already has an item. Undo that first.",
  kept_for_other: "This item is kept for another person. Undo that first.",
  no_cash_item: "Only a wallet and loose money have a cash record.",
  not_claimed: "This item is not given back, so there is nothing to undo.",
  moved_since: "This item was moved after it was received, so the receive cannot be undone. Move it where it belongs instead.",
  people_waiting: "Someone is waiting for this item: a request or a lost report. Answer that first, then undo the receive.",
  cannot_undo: "This cannot be undone any more, because something newer happened. You see the newest state now.",
  entry_not_found: "This line of History could not be found.",
  not_deleted: "This is not deleted any more. Somebody restored it a moment ago.",
  not_answered: "This request is not answered, so there is nothing to undo.",
  not_marked: "No item is linked to this lost report any more.",
  not_removed: "Only a removed report can be hidden.",
  report_closed: "This lost report is closed already.",
  request_closed: "This request is closed already.",
  request_not_found: "This request could not be found.",
  similar_report: "There is an open report like this one already.",
  too_many_edits: "30 changes a day is the most for one person. Continue tomorrow.",
  too_many_open: "This person has 3 open requests already.",
  too_many_reports: "10 reports a day is the most for one person. Continue tomorrow.",
  too_many_today: "This person asked for 10 items today already.",
} as const;

export type DbErrorCode = keyof typeof DB_ERROR_MESSAGES;

export const ALL_DB_ERROR_CODES = Object.keys(DB_ERROR_MESSAGES) as DbErrorCode[];

export interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
}

export function extractDbErrorCode(error: SupabaseErrorLike | null | undefined): DbErrorCode | null {
  if (!error) return null;
  const msg = typeof error.message === "string" ? error.message.trim() : "";
  if (Object.hasOwn(DB_ERROR_MESSAGES, msg)) {
    return msg as DbErrorCode;
  }
  return null;
}

export function mapDbError(error: SupabaseErrorLike | null | undefined): string {
  if (!error) {
    return "Something went wrong. Please try again.";
  }
  if (error.code === "42501") {
    return "You do not have permission to perform this action.";
  }
  const code = extractDbErrorCode(error);
  if (code) {
    return DB_ERROR_MESSAGES[code];
  }
  return "Something went wrong. Please try again.";
}

export function mapPhotoError(code: PhotoErrorCode): string {
  switch (code) {
    case "not_an_image":
      return "Please upload a valid JPEG, PNG, or WebP photo.";
    case "too_large":
      return "The photo is too large. Please choose a photo under 4 MB.";
    case "too_many_pixels":
      return "The photo resolution is too large. Please choose a smaller image.";
  }
}

export function mapAiFailure(reason: AiFailure): string {
  switch (reason) {
    case "site_limit":
      return "The site's daily AI limit has been reached. Try again tomorrow.";
    case "user_limit":
      return "Your daily AI limit has been reached. Try again tomorrow.";
    case "unavailable":
      return "The AI photo check is unavailable right now. Try again in a moment.";
  }
}
