const DAY = 24 * 60 * 60 * 1000;

/** A row of my_notices(), as far as this rule needs it. */
export interface NoticeState {
  kind: string;
  created_at: string;
  active: boolean;
}

/**
 * Whether My reports shows this news, read or not. News that asks the student to come stays as long as that is true;
 * news that needs nothing more stays 7 days. The number in the menu counts only news that is shown.
 */
export const showsNotice = ({ kind, created_at, active }: NoticeState, now = Date.now()): boolean =>
  kind === "found" || kind === "ready" ? active : now - Date.parse(created_at) < 7 * DAY;
