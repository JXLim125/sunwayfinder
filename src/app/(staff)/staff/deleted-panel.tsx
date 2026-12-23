import Link from "@/components/link";
import { formatDateTime } from "./dates";

/** In place of everything that can be done with it: a deleted item or lost report can only be read. */
export function DeletedPanel({ what, reason, by, at }: { what: "item" | "lost report"; reason: string | null; by: string; at: string }) {
  return (
    <section className="panel do">
      <h2>This {what} was deleted</h2>
      <dl className="facts">
        <div className="full">
          <dt>Reason</dt>
          <dd className="whitespace-pre-wrap">{reason || "Not recorded"}</dd>
        </div>
        <div>
          <dt>Deleted by</dt>
          <dd>{by}</dd>
        </div>
        <div>
          <dt>When</dt>
          <dd>{formatDateTime(at)}</dd>
        </div>
      </dl>
      <p className="my-4">You can only read it. When its line in History has Undo, that brings it back.</p>
      <Link href="/staff/activity" className="btn sm">
        Open History
      </Link>
    </section>
  );
}
