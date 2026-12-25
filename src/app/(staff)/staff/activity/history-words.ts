import type { BadgeTone } from "@/components/ui/badge";
import { formatCategory, formatDate } from "@/lib/format";

// The database writes each line of History as short text ("from A-01 to Box 1"). Here it gets words, a colour, and its old
// and new values. What does not fit the known form is shown as it is written.

export interface HistoryChange {
  name: string;
  before: string;
  after: string;
}

const TONES: Record<string, BadgeTone> = {
  delete_items: "danger",
  delete_lost_reports: "danger",
  withdraw_report: "danger",
  receive_item: "success",
  record_claim: "success",
  restore_deleted: "success",
  move_to_slot: "info",
  move_to_box: "info",
  edit_item: "info",
  edit_report: "info",
  correct_category: "info",
  correct_cash: "info",
  decide_photo: "info",
  set_item_photo: "info",
  answer_request: "warning",
  mark_lost_found: "warning",
};

/** Red: it is gone. Green: it came or went the right way. Blue: a change. Yellow: an owner was named. The rest is quiet. */
export const toneOf = (action: string): BadgeTone => TONES[action] ?? "neutral";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const NOTHING = "Nothing";
/** private.changed (0006) cuts each value here. */
const CUT = 60;
const cut = (value: string) => [...value].slice(0, CUT).join("");
/** A line of History shows at most this many letters: two cut values with their words fit. */
export const LINE_MOST = 140;

/** The short form of a long text, as To do shortens a long "This is mine" text. */
export function shortened(text: string, most: number): string {
  const letters = [...text];
  return letters.length > most ? `${letters.slice(0, most).join("").trimEnd()}…` : text;
}

/** The names that edit_item writes, with the column of each. */
const FIELDS: Record<string, string> = {
  name: "item_name",
  colours: "colours",
  brand: "brand",
  description: "description",
  place: "found_place",
  date: "found_on",
};
const NEXT_FIELD = new RegExp(`; (?=(?:${Object.keys(FIELDS).join("|")}): )`);

const PHOTO_WORDS: Record<string, string> = { approved: "Shown", hidden: "Hidden", pending: "Not checked yet", none: "No photo" };
/** undo_change (0018) writes "photo back to" and the state. */
const PHOTO_BACK: Record<string, string> = { approved: "Photo shown again", hidden: "Photo hidden again", pending: "Photo waits for a check again" };

type Values = Readonly<Record<string, unknown>>;

const textOf = (value: unknown): string | null => (Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : null);

function fieldChange(part: string, saved: Values | null, now: Values | null): HistoryChange | null {
  const [, name, values] = /^(\w+): ([\s\S]*)$/.exec(part) ?? [];
  const column = FIELDS[name];
  if (!column) return null;
  const old = textOf(saved?.[column]);
  // The saved value says where the old text ends, also when " > " is a part of it.
  const known = old && values.startsWith(`${cut(old)} > `) ? cut(old) : null;
  const end = known?.length ?? values.indexOf(" > ");
  if (end < 0) return null;
  const whole = (written: string, full: string | null) => {
    if (written === "none") return NOTHING;
    if (name === "date") return formatDate(written, { includeYear: true }) || written;
    if ([...written].length < CUT) return written;
    return full?.startsWith(written) ? full : `${written}…`;
  };
  return {
    name: capital(name),
    before: whole(values.slice(0, end), old),
    after: whole(values.slice(end + 3), textOf(now?.[column])),
  };
}

/**
 * The old and the new value of each thing that a line changed.
 * `saved`: the old values that the database kept. `now`: the item as it is, only when nothing newer changed its details.
 */
export function changesOf(action: string, rest: string, saved: Values | null, now: Values | null): HistoryChange[] {
  const [, from, to] = /^from (.+) to (.+)$/.exec(rest) ?? [];
  switch (action) {
    case "move_to_slot":
    case "move_to_box":
      return from ? [{ name: "Place", before: from, after: to }] : [];
    case "correct_category":
      return from ? [{ name: "Category", before: formatCategory(from), after: formatCategory(to) }] : [];
    case "decide_photo": {
      const before = PHOTO_WORDS[String(saved?.photo_status)];
      return before && PHOTO_WORDS[rest] ? [{ name: "Photo", before, after: PHOTO_WORDS[rest] }] : [];
    }
    case "edit_item":
    case "undo_change":
      return rest
        .split(NEXT_FIELD)
        .map((part) => fieldChange(part, saved, now))
        .filter((change) => change !== null);
    default:
      return [];
  }
}

function listed(names: string[]): string {
  const words = names.map((name) => name.toLowerCase());
  return capital(words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? ""));
}

/** One line with the most important detail. `rest` is the text of the line without its number. */
export function lineOf(
  action: string,
  rest: string,
  { person, otherTitle, keptFor, changes }: { person: string | null; otherTitle: string | null; keptFor: string | null; changes: HistoryChange[] }
): string {
  const one = changes[0];
  switch (action) {
    case "receive_item": {
      const [, slot, other, box] = /^to ([^;]+)(?:; (\S+) to (.+))?$/.exec(rest) ?? [];
      if (slot) return `Put in ${slot}.${other ? ` The shelf was full, so ${other} went to ${box}.` : ""}`;
      break;
    }
    case "move_to_slot":
    case "move_to_box":
    case "correct_category":
      if (one) return `${one.before} to ${one.after}`;
      break;
    case "undo_change": {
      const photo = PHOTO_BACK[/^photo back to (\w+)$/.exec(rest)?.[1] ?? ""];
      if (photo) return photo;
      const category = /^category back to (.+)$/.exec(rest)?.[1];
      if (category) return `Category back to ${formatCategory(category)}`;
    }
    // falls through: the undo of a change of details is written as the change
    case "edit_item":
      if (changes.length > 1) return listed(changes.map((change) => change.name));
      if (one) {
        const after = one.after === NOTHING ? "nothing" : one.after;
        return `${one.name}: ${shortened(one.before, CUT)} to ${shortened(after, CUT)}`;
      }
      break;
    case "decide_photo":
      if (rest === "approved") return "Everybody sees the covered photo.";
      if (rest === "hidden") return "Only security and admin see it.";
      break;
    case "delete_items":
      return rest.replace(/^from \S+(?: \d+)?: /, "");
    case "answer_request": {
      const [, answer, id] = /^(ready|declined) for (\S+)$/.exec(rest) ?? [];
      if (answer) return answer === "ready" ? `Kept for ${person ?? id}.` : `Not theirs: ${person ?? id}.`;
      break;
    }
    case "undo_answer": {
      const [, answer, id] = /^(ready|declined) undone for (\S+)$/.exec(rest) ?? [];
      if (answer === "ready") return `Not kept for ${person ?? id} any more. The request is open again.`;
      if (answer) return `The request of ${person ?? id} is open again.`;
      break;
    }
    case "mark_lost_found":
    case "unmark_lost_found": {
      const [, is, ref] = /^(is|is not) (F-\d+)$/.exec(rest) ?? [];
      if (ref) return `It ${is} ${ref}${otherTitle ? `, ${otherTitle}` : ""}.`;
      break;
    }
    case "record_claim": {
      const [, place, id] = /^from ([^;]+)(?:; was kept for (\S+))?/.exec(rest) ?? [];
      const other = id ? ` It was kept for ${keptFor ?? id}.` : "";
      if (place) return (person ? `To ${person}, from ${place}.` : `Taken from ${place}.`) + other;
      break;
    }
    case "restore_deleted": {
      const [, place] = /^to (.+)$/.exec(rest) ?? [];
      if (place) return `Put back in ${place}.`;
      break;
    }
    case "withdraw_report":
      return "By the person who reported it.";
  }
  return capital(rest);
}
