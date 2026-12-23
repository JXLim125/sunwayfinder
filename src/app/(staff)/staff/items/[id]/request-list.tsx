import { Button } from "@/components/ui/button";

export interface RequestView {
  id: string;
  name: string;
  loginId: string;
  /** What only the owner knows, as typed. */
  proof: string;
  /** When, in words. */
  asked: string;
}

/** What each person wrote, side by side. Without `onKeep` the item is kept for another one already. */
export function RequestList({
  requests,
  pending,
  busy,
  onKeep,
  onDecline,
}: {
  requests: RequestView[];
  /** The request that is being answered. */
  pending: string | null;
  busy: boolean;
  onKeep?: (request: RequestView) => void;
  onDecline: (request: RequestView) => void;
}) {
  return (
    <div className={requests.length > 1 ? "asks two-up" : "asks"}>
      {requests.map((request) => (
        <article key={request.id} aria-label={request.name}>
          <blockquote>{request.proof}</blockquote>
          <p>
            <b>{request.name}</b> <span className="mut">{request.loginId}</span>
            <span className="mut when">{request.asked}</span>
          </p>
          <div className="row">
            {onKeep && (
              <Button
                variant={requests.length === 1 ? "primary" : "secondary"}
                pending={pending === request.id}
                pendingLabel="Saving…"
                disabled={busy}
                onClick={() => onKeep(request)}
              >
                Keep it for this person
              </Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => onDecline(request)}>
              Not theirs
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}
