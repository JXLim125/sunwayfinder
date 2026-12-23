import Link from "@/components/link";
import { OneLine } from "@/components/one-line";
import { formatDate } from "@/lib/format";
import { formatDateTime, formatMoney } from "../dates";
import { movePath, moveReason, type Move } from "../queries";
import type { HistoryItem, HistoryLostReport, HistoryRowView } from "./history-undo";

export interface HistoryCash {
  id: number;
  amount: number;
  /** Only a correction has one. */
  reason: string | null;
  recorded_at: string;
  by: string;
}

export interface HistoryMove extends Move {
  id: number;
  moved_at: string;
  by: string;
}

function stateOf(thing: HistoryItem | HistoryLostReport): string {
  if (!("found_place" in thing)) return `Lost report, ${thing.status}`;
  return `Item, ${thing.status}${thing.place ? ` in ${thing.place}` : ""}`;
}

/** The rest of a line, under its row. `cash` and `moves`: earliest first, null where they do not belong. */
export function HistoryMore({
  row,
  thing,
  deleted,
  cash,
  moves,
}: {
  row: HistoryRowView;
  /** Null for a line without one, such as a download, and when it is gone from the database. */
  thing: HistoryItem | HistoryLostReport | null;
  /** The line of a delete. */
  deleted: boolean;
  cash: HistoryCash[] | null;
  moves: HistoryMove[] | null;
}) {
  const changes = row.changes.map((change) => (
    <div key={change.name} className="full change">
      <dt>{change.name}</dt>
      <dd>
        <span className="mut">Before</span> <span className="whitespace-pre-wrap">{change.before}</span>
      </dd>
      <dd>
        <span className="mut">After</span> <span className="whitespace-pre-wrap">{change.after}</span>
      </dd>
    </div>
  ));
  const end = row.href && (
    <p className="end">
      <Link href={row.href} className="btn sm">
        {row.thing === "lost" ? "Open the report" : "Open the item"}
      </Link>
    </p>
  );
  if (!thing) {
    const detail = row.whole ?? row.line;
    return (
      <div className="wrap-anywhere">
        <dl className="facts">
          {changes}
          {detail && (
            <div className="full">
              <dt>Details</dt>
              <dd className="whitespace-pre-wrap">{detail}</dd>
            </div>
          )}
          <div>
            <dt>Done by</dt>
            <dd>
              <OneLine>{row.staff}</OneLine>
            </dd>
          </div>
          <div>
            <dt>When</dt>
            <dd>
              <OneLine>{`${row.day}, ${row.time}`}</OneLine>
            </dd>
          </div>
        </dl>
        {end}
      </div>
    );
  }
  const found = "found_place" in thing;
  return (
    <div className="wrap-anywhere">
      <dl className="facts">
        {changes}
        {deleted && (
          <div className="full">
            <dt>Reason</dt>
            <dd className="whitespace-pre-wrap">{row.whole ?? row.line}</dd>
          </div>
        )}
        {!deleted && row.whole && (
          <div className="full">
            <dt>In full</dt>
            <dd className="whitespace-pre-wrap">{row.whole}</dd>
          </div>
        )}
        <div>
          <dt>{thing.deleted_at ? "Was" : "Now"}</dt>
          <dd>
            <OneLine>{stateOf(thing)}</OneLine>
          </dd>
        </div>
        <div>
          <dt>{found ? "Found" : "Lost"}</dt>
          <dd>
            <OneLine>
              {found ? thing.found_place : thing.lost_place}, {formatDate(found ? thing.found_on : thing.lost_on, { includeYear: true })}
            </OneLine>
          </dd>
        </div>
        <div className="full short">
          <dt>Brand and description</dt>
          <dd className="whitespace-pre-wrap">{[thing.brand, thing.description].filter(Boolean).join(". ") || "Not recorded"}</dd>
        </div>
        {cash && (
          <div className="full short">
            <dt>Cash entries</dt>
            <dd>
              {cash.length === 0 ? (
                "None"
              ) : (
                <ul className="hist">
                  {cash.map((entry) => (
                    <li key={entry.id}>
                      <b>
                        {formatMoney(entry.amount)} {entry.reason ? "corrected" : "received"}
                      </b>
                      {entry.reason && <p>{entry.reason}</p>}
                      <p className="mut">
                        {entry.by}, {formatDateTime(entry.recorded_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        )}
        {moves && (
          <div className="full">
            <dt>Places</dt>
            <dd>
              {moves.length === 0 ? (
                "None"
              ) : (
                <ul className="hist">
                  {moves.map((entry) => (
                    <li key={entry.id}>
                      <b>
                        <OneLine>{movePath(entry)}</OneLine>
                      </b>
                      <p>{moveReason(entry.reason)}</p>
                      <p className="mut">
                        {entry.by}, {formatDateTime(entry.moved_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        )}
      </dl>
      {end}
    </div>
  );
}
