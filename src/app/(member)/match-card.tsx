"use client";

import Link from "@/components/link";
import type { ReactNode } from "react";
import { rememberItemOrigin } from "@/app/(public)/items/[ref]/back-to-list";
import { ItemPhoto } from "@/components/item-photo";
import { formatDate } from "@/lib/format";
import type { PossibleMatch } from "@/lib/types";
import "./member.css";

/** One possible match in a <ul className="poss">. It opens the page of the item. `pale`: somebody said that it is not theirs. */
export function MatchCard({ match, pale, children }: { match: PossibleMatch; pale?: boolean; children?: ReactNode }) {
  const day = formatDate(match.foundOn, { includeYear: true });
  const href = `/items/${match.refNo}`;
  return (
    <li data-ref={match.refNo} className={pale ? "pale" : undefined}>
      <Link
        href={href}
        className="[&_.iph.card]:h-auto [&_.iph.card]:aspect-[4/3] [&_.iph.card_img]:object-[50%_65%]"
        onClick={() => rememberItemOrigin(href, window.location.pathname + window.location.search)}
      >
        <ItemPhoto src={match.photoUrl} alt="" category={match.category} state={match.photoState} />
        <h3>{match.title}</h3>
      </Link>
      <p>
        Found at {match.foundPlace}
        {day && <>, <span className="whitespace-nowrap">{day}</span></>}
      </p>
      {match.reason && <p className="mut">{match.reason}</p>}
      <p className="ref">{match.refNo}</p>
      {children}
    </li>
  );
}
