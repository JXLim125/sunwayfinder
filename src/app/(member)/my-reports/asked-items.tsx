"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { say } from "@/app/logout/logout-note";
import { ItemPhoto } from "@/components/item-photo";
import Link from "@/components/link";
import { offline } from "@/components/offline";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatDate } from "@/lib/format";
import { forgetProofs } from "@/lib/proof-draft";
import { GetBackSteps } from "../next-steps";
import { cancelRequestAction } from "./actions";
import { FoldBox } from "./fold-box";
import type { MyRequest } from "./my-reports-data";
import { SHOW_ASKED, useFold } from "./section-fold";

export type AskedRequest = MyRequest & { itemDeleted?: boolean; updatedAt?: string };

const SEVEN_DAYS_MS = 7 * 86_400_000;

const STATUS: Record<MyRequest["status"], { label: string; tone: BadgeTone }> = {
  open: { label: "Waiting for security", tone: "warning" },
  ready: { label: "Kept for you", tone: "success" },
  declined: { label: "Security says it is not yours", tone: "neutral" },
  returned: { label: "Returned to you", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

function isExpired(request: AskedRequest): boolean {
  if (request.status !== "declined" && request.status !== "returned") return false;
  if (!request.updatedAt) return false;
  const answered = Date.parse(request.updatedAt);
  return Number.isFinite(answered) && Date.now() - answered >= SEVEN_DAYS_MS;
}

export function AskedItems({
  requests,
  asked,
  userId = "",
}: {
  requests: AskedRequest[];
  asked: string;
  userId?: string;
}) {
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<AskedRequest | null>(null);
  const [, startTransition] = useTransition();
  const heading = useRef<HTMLButtonElement>(null);

  const visible = requests.filter((request) => !isExpired(request));
  const hasNewAsked = visible.some((request) => request.refNo === asked && request.status === "open");
  const fold = useFold(userId, "asked", hasNewAsked);
  const [prevAsked, setPrevAsked] = useState(asked);

  if (asked !== prevAsked) {
    setPrevAsked(asked);
    if (hasNewAsked) fold.openNow();
  }

  const refsKey = visible.map((r) => r.refNo).join(",");
  const [target, setTarget] = useState<{ ref: string } | null>(null);
  useEffect(() => {
    const show = (ref: string) => {
      if (!refsKey.split(",").includes(ref)) return;
      fold.openNow();
      setTarget({ ref });
    };
    const onShow = (event: Event) => show((event as CustomEvent<string>).detail);
    if (window.location.hash.startsWith("#asked-")) show(window.location.hash.slice("#asked-".length)); // a new tab
    window.addEventListener(SHOW_ASKED, onShow);
    return () => window.removeEventListener(SHOW_ASKED, onShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refsKey]);
  // After the part is open, so that the place to glide to is right.
  useEffect(() => {
    if (target) focusAndGlide(document.getElementById(`asked-${target.ref}`), "start");
  }, [target]);

  // The pressed button is gone. Only now can something behind the dialog have the focus, and the list has its new height.
  const cancelled = useRef<string | null>(null);
  const idsKey = visible.map(({ id }) => id).join(",");
  useEffect(() => {
    if (!cancelled.current || confirming || idsKey.split(",").includes(cancelled.current)) return;
    cancelled.current = null;
    if (heading.current) focusAndGlide(heading.current);
    else focusAndGlide(document.getElementById("reports"), "start");
  }, [confirming, idsKey]);

  function close() {
    if (working) return;
    setConfirming(null);
    setProblem(null);
  }

  function cancel({ id }: AskedRequest) {
    if (working || offline()) return;
    setWorking(id);
    setProblem(null);
    startTransition(async () => {
      let error: string | undefined;
      try {
        ({ error } = await cancelRequestAction(id));
      } catch (cause) {
        unstable_rethrow(cause); // the redirect to the login page
        error = "That did not work. Please try again.";
      }
      setWorking(null);
      if (error) return setProblem({ id, text: error });
      cancelled.current = id;
      setConfirming(null);
      say("Cancelled", "success");
    });
  }

  if (visible.length === 0) return null;
  return (
    <>
      <FoldBox section="asked" fold={fold} title="Items you asked for" count={visible.length} buttonRef={heading}>
        <ul className="mr-rows">
          {visible.map((request, index) => (
            <Asked
              key={request.id}
              request={request}
              first={index < 3}
              isNew={request.refNo === asked && request.status === "open"}
              pending={working === request.id}
              onAskCancel={() => {
                setProblem(null);
                setConfirming(request);
              }}
            />
          ))}
        </ul>
      </FoldBox>
      <Dialog
        open={confirming !== null}
        onClose={close}
        title={confirming ? `Cancel request for ${confirming.refNo}?` : "Cancel request?"}
        actions={
          <>
            <Button variant="secondary" onClick={close} disabled={working !== null}>
              Keep it
            </Button>
            <Button
              variant="danger"
              pending={working !== null}
              pendingLabel="Taking it back…"
              onClick={() => confirming && cancel(confirming)}
            >
              Cancel request
            </Button>
          </>
        }
      >
        <p>
          {confirming?.title}. Your description will be lost and security will not keep this item for you.
        </p>
        {problem && confirming && problem.id === confirming.id && (
          <Alert variant="error" className="mt-4">
            <p>{problem.text}</p>
          </Alert>
        )}
      </Dialog>
    </>
  );
}

interface AskedProps {
  request: AskedRequest;
  first: boolean;
  isNew: boolean;
  pending: boolean;
  onAskCancel: () => void;
}

function Asked({ request, first, isNew, pending, onAskCancel }: AskedProps) {
  const { refNo, title, category, photo, foundPlace, foundOn, proof, status, itemDeleted, removedReason } = request;
  const row = useRef<HTMLLIElement>(null);
  const removed = Boolean(itemDeleted);
  const waits = !removed && (status === "open" || status === "ready");
  const badge = removed ? { label: "Removed by security", tone: "neutral" as BadgeTone } : STATUS[status];
  const day = formatDate(foundOn, { includeYear: true });
  const picture = <ItemPhoto src={photo.src} alt={title} category={category} state={photo.state} size="thumb" first={first} />;

  // Security has the text, so this tab need not keep it.
  useEffect(() => {
    if (status === "open") forgetProofs(refNo);
  }, [status, refNo]);

  // It was just asked for, so it is what the user wants to see.
  useEffect(() => {
    if (!isNew) return;
    focusAndGlide(row.current, "start");
  }, [isNew]);

  return (
    <li ref={row} id={`asked-${refNo}`} tabIndex={-1} className={isNew ? "asked new" : "asked"}>
      {isNew && (
        <p role="status" className="asked-said">
          Security knows now that you asked for this item.
        </p>
      )}
      <div className="news-row">
        <div className="news-media">
          {/* While it waits the item is in the public list, so it has a page. */}
          {waits ? (
            <Link href={`/items/${refNo}`} className="news-photo" aria-label={`See ${title}, ${refNo}`}>
              {picture}
            </Link>
          ) : (
            picture
          )}
        </div>
        <div className="news-head">
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <h3>{title}</h3>
        </div>
        <div className="news-body">
          <p>
            <span className="ref">{refNo}</span>. Found at {foundPlace}
            {day && <>, <span className="whitespace-nowrap">{day}</span></>}
          </p>
          {removed && (
            <>
              <p>Security removed this item from the list.</p>
              {removedReason && <p className="wrap-anywhere">Reason: {removedReason}</p>}
              <p>It leaves your list by itself 7 days after that.</p>
            </>
          )}
          {!removed && status === "declined" && (
            <p>
              If you think that is wrong, go to the security office and tell them more about it. It leaves your list by itself 7 days after the answer.
            </p>
          )}
          {!removed && status === "returned" && <p>It leaves your list by itself 7 days after the answer.</p>}
          {waits && (
            <>
              <GetBackSteps refNo={refNo} waiting={status === "open"} />
              <blockquote>
                <b>You wrote to security</b>
                {proof}
              </blockquote>
              <Button variant="plain" pending={pending} pendingLabel="Taking it back…" onClick={onAskCancel}>
                Pressed by mistake? Cancel
              </Button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
