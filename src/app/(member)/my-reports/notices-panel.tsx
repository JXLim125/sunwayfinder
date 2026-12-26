"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { calmClose } from "@/app/(public)/glide";
import { ItemPhoto } from "@/components/item-photo";
import Link from "@/components/link";
import { NOTICES_READ } from "@/components/nav-menu";
import { OneLine } from "@/components/one-line";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { SECURITY_OFFICE } from "@/lib/places";
import { readNoticesAction } from "./actions";
import { FoldBox } from "./fold-box";
import type { MyNotice } from "./my-reports-data";
import { SHOW_ASKED, useFold } from "./section-fold";

interface Words {
  title: string;
  /** Why security removed it. */
  why?: string | null;
  text: string;
  next?: { href: string; label: string; onClick?: (event: MouseEvent) => void };
  /** Public item page for an active 'found' notice when the item is still stored. */
  itemHref?: string | null;
}

/** The browser would jump there, and to nothing while that part is closed. */
function showAsked(event: MouseEvent, refNo: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.dispatchEvent(new CustomEvent(SHOW_ASKED, { detail: refNo }));
}

function wordsOf({ kind, title, refNo, lostRef, itemDeleted, removedReason, active, itemStatus, reportState }: MyNotice): Words | null {
  const hasReport = reportState !== null;
  switch (kind) {
    case "found":
      return {
        title: `Security may have your item: ${title}, ${refNo}`,
        text: `They think it belongs to your report ${lostRef}. Please come and look at it: ${SECURITY_OFFICE}. Bring your student or staff card.`,
        next: lostRef && hasReport ? { href: `/my-reports/${lostRef}`, label: "How to get it back" } : undefined,
        itemHref: active && !itemDeleted && itemStatus === "stored" ? `/items/${encodeURIComponent(refNo)}` : null,
      };
    case "ready":
      return {
        title: `${title}, ${refNo}, is kept for you`,
        text: `Please come soon: ${SECURITY_OFFICE}. Bring your student or staff card, and say the number ${refNo}.`,
        next: { href: `#asked-${refNo}`, label: "How to get it back", onClick: (event) => showAsked(event, refNo) },
      };
    case "declined": {
      const openLost = lostRef && (reportState === undefined || reportState === "open") ? lostRef : null;
      return {
        title: itemDeleted ? `Security removed ${title}, ${refNo}, from the list` : `Security says that ${title}, ${refNo}, is not yours`,
        why: itemDeleted ? removedReason : null,
        text: openLost
          ? `Your report ${openLost} is still open, and new items are compared with it.`
          : "If you still miss your item, report it as lost. New items are then compared with it.",
        next: openLost
          ? { href: `/my-reports/${openLost}`, label: "See your report" }
          : { href: "/report?kind=lost", label: "File a lost report" },
      };
    }
    case "returned":
      return {
        title: `${title}, ${refNo}, went back to its owner`,
        text: "You handed it in, and it made somebody's day. Thank you. There is nothing more to do.",
        next: hasReport ? { href: `/my-reports/${refNo}`, label: "See your report" } : undefined,
      };
    case "received":
      return {
        title: itemDeleted ? `Security removed ${title}, ${refNo}, from the list` : `Security received your item: ${title}, ${refNo}`,
        why: itemDeleted ? removedReason : null,
        text: itemDeleted
          ? "You handed it in, and security had received it. There is nothing more to do."
          : itemStatus !== "stored"
            ? "It was kept at the security office until its owner came. There is nothing more to do."
            : "It is now at the security office and kept until its owner comes. You get a notice here when it goes back.",
        next: hasReport ? { href: `/my-reports/${refNo}`, label: "See your report" } : undefined,
      };
    default:
      return null;
  }
}

/** At least 3 notices, and never folds an active or a new one away: a new one counts as read once the panel shows. */
export function initialNoticeCount(notices: readonly Pick<MyNotice, "active" | "isNew">[]): number {
  return Math.max(3, notices.findLastIndex(({ active, isNew }) => active || isNew) + 1);
}

/**
 * News for the student. Active notices and recent read ones stay; anything that was "New" keeps its mark until the
 * page is left, even after a live router.refresh().
 */
export function NoticesPanel({
  notices,
  unreadIds = [],
  userId = "",
}: {
  notices: MyNotice[];
  unreadIds?: string[];
  userId?: string;
}) {
  const [markedNew, setMarkedNew] = useState<string[]>(() => notices.filter((n) => n.isNew).map((n) => n.id));
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const sent = useRef<Set<string>>(new Set());
  const fold = useFold(userId, "news");

  const freshNewIds = notices.filter((n) => n.isNew && !markedNew.includes(n.id)).map((n) => n.id);
  if (freshNewIds.length > 0) {
    setMarkedNew((prev) => [...prev, ...freshNewIds]);
  }

  const unreadSet = new Set(unreadIds);
  const items = notices.flatMap((notice) => {
    const words = wordsOf(notice);
    return words ? [{ notice, words, isNew: notice.isNew || markedNew.includes(notice.id) }] : [];
  });
  const unseenIds = items
    .filter(({ notice }) => (notice.isNew || unreadSet.has(notice.id)) && !seenIds.includes(notice.id))
    .map(({ notice }) => notice.id);
  if (fold.open && unseenIds.length > 0) {
    setSeenIds((prev) => [...prev, ...unseenIds]);
  }

  const canMark = fold.open || items.length === 0;
  const idsKey = unreadIds.join(",");
  useEffect(() => {
    if (!canMark || !idsKey) return;
    const toMark = idsKey.split(",").filter((id) => !sent.current.has(id));
    if (toMark.length === 0) return;
    for (const id of toMark) sent.current.add(id);
    readNoticesAction(toMark).then(
      () => window.dispatchEvent(new Event(NOTICES_READ)),
      () => {
        for (const id of toMark) sent.current.delete(id); // they stay new, and come again the next time
        setSeenIds((prev) => prev.filter((id) => !toMark.includes(id)));
      }
    );
  }, [canMark, idsKey]);

  if (items.length === 0) return null;

  const limit = initialNoticeCount(items.map(({ notice, isNew }) => ({ active: notice.active, isNew })));
  const canFold = items.length > limit;
  const shown = expanded || !canFold ? items : items.slice(0, limit);

  return (
    <FoldBox
      section="news"
      fold={fold}
      title="News for you"
      count={items.length}
      badge={
        !fold.open &&
        unseenIds.length > 0 && (
          <>
            {" "}
            <Badge tone="warning" className="mr-fold-new">
              {unseenIds.length} new
            </Badge>
          </>
        )
      }
    >
      <ul className="mr-rows">
        {shown.map(({ notice, words, isNew }, index) => {
          const photo = (
            <ItemPhoto
              src={notice.photo.src}
              alt={notice.title}
              category={notice.category}
              state={notice.photo.state}
              size="thumb"
              first={index < 3}
            />
          );
          return (
            <li key={notice.id}>
              <div className="news-row">
                <div className="news-media">
                  {words.itemHref ? (
                    <Link href={words.itemHref} className="news-photo" aria-label={`See ${notice.title}, ${notice.refNo}`}>
                      {photo}
                    </Link>
                  ) : (
                    photo
                  )}
                </div>
                <div className="news-head">
                  {isNew && (
                    <Badge tone="warning" className="news-new">
                      New
                    </Badge>
                  )}
                  <h3>
                    <OneLine>{words.title}</OneLine>
                  </h3>
                </div>
                <div className="news-body">
                  {words.why && <p className="wrap-anywhere">Reason: {words.why}</p>}
                  <p>
                    <OneLine>{words.text}</OneLine>
                  </p>
                  <p className="ref">{formatDate(notice.on, { includeYear: true })}</p>
                  {(words.next || words.itemHref) && (
                    <div className="news-actions">
                      {words.next && (
                        <Button href={words.next.href} onClick={words.next.onClick} variant="secondary" size="sm">
                          {words.next.label}
                        </Button>
                      )}
                      {words.itemHref && (
                        <Button href={words.itemHref} variant="secondary" size="sm">
                          See item
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {canFold && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="news-more"
          aria-expanded={expanded}
          onClick={(event) => (expanded ? calmClose(() => setExpanded(false), event.currentTarget) : setExpanded(true))}
        >
          {expanded ? "Show fewer" : `Show all (${items.length})`}
        </Button>
      )}
    </FoldBox>
  );
}
