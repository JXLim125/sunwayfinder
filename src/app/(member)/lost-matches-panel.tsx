"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { rememberItemOrigin } from "@/app/(public)/items/[ref]/back-to-list";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { LostMatchesResult } from "./lost-matches";
import { findLostMatchesAction } from "./lost-matches-action";
import { MatchCard } from "./match-card";
import { arrange, keepRefused, listOf, readRefused } from "./not-mine";

const STEP = 3;
const neverChanges = () => () => {};

interface LostMatchesPanelProps {
  reportId: string;
  hasPhoto: boolean;
  /** Item refs the student already asked for (open or ready). */
  askedRefs?: readonly string[];
  /** What the words of the report gave already. Without it the panel searches by itself, with the photo. */
  first?: LostMatchesResult;
}

/** Stored items that may be the lost thing. It never says that one is found: only security can know that. */
export function LostMatchesPanel({ reportId, hasPhoto, askedRefs = [], first }: LostMatchesPanelProps) {
  const [result, setResult] = useState<LostMatchesResult | null>(first ?? null);
  // Read in the browser only, so the first picture is the same as on the server.
  const kept = useSyncExternalStore(neverChanges, () => readRefused(reportId), () => "");
  const [said, setSaid] = useState<string[] | null>(null);
  const refused = said ?? listOf(kept);
  // The cards that were pressed in this visit keep their places. Those of an earlier visit come back at the end.
  const [stay, setStay] = useState<string[]>([]);
  const [back, setBack] = useState<string[]>([]);
  const [most, setMost] = useState(STEP);
  const [pending, startTransition] = useTransition();
  const [photoCompared, setPhotoCompared] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // A new object for each press, so the same button twice moves the focus twice.
  const [focus, setFocus] = useState<{ refNo: string; on: "undo" | "no" | "a" } | null>(null);
  useEffect(() => {
    if (!focus) return;
    const target = list.current?.querySelector<HTMLElement>(`[data-ref="${focus.refNo}"] ${focus.on === "a" ? "a" : `[data-${focus.on}]`}`) ?? null;
    if (focus.on === "a") focusAndGlide(target);
    else target?.focus({ preventScroll: true });
  }, [focus]);

  function search() {
    startTransition(async () => {
      try {
        const answer = await findLostMatchesAction(reportId);
        setResult(answer);
        setStay([]);
        setBack([]);
        setMost(STEP);
        setPhotoCompared(answer.ok && !answer.photoNote);
      } catch (error) {
        unstable_rethrow(error); // the redirect to the login page
        setResult({ ok: false, error: "Could not compare the items right now. Please try again." });
      }
    });
  }

  // After a change of the report the address asks for a search with the photo. A reload must not ask, and count, again.
  useEffect(() => {
    if (location.search === "?changed") history.replaceState(null, "", location.pathname);
  }, []);

  // Once, also in development where React runs an effect twice: each search counts.
  const started = useRef(first !== undefined);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    search();
  });

  const all = result?.ok ? result.matches : [];
  const { shown, more, away } = arrange(all, { refused, stay, back, most });
  const waiting = pending || !result;

  function setRefused(refs: string[]) {
    setSaid(refs);
    keepRefused(reportId, refs);
  }
  function sayNo(refNo: string) {
    setRefused([...refused, refNo]);
    setStay([...stay, refNo]);
    setFocus({ refNo, on: "undo" });
  }
  function undo(refNo: string) {
    setRefused(refused.filter((ref) => ref !== refNo));
    setFocus({ refNo, on: "no" });
  }
  function showAgain() {
    setRefused(refused.filter((ref) => !away.includes(ref)));
    setBack([...back, ...away]);
    setFocus({ refNo: away[0], on: "a" });
  }
  function showMore() {
    setMost(most + STEP);
    setFocus({ refNo: arrange(all, { refused, stay, back, most: most + 1 }).shown[most].refNo, on: "a" });
  }

  return (
    <Card as="section" tone={shown.length > 0 && !waiting ? "green" : undefined} className="next-p">
      <h2>
        {waiting ? "Looking for it" : shown.length > 0 ? "Is this yours?" : result.ok ? "Nothing like it yet" : "Not compared yet"}
      </h2>

      {waiting ? (
        <>
          <p role="status" className="mt-2.5">
            {hasPhoto
              ? "Comparing your words and your photo with the items at the security office. This can take half a minute. Your report is saved, so you may leave."
              : "Comparing your report with the items at the security office…"}
          </p>
          <div className="poss">
            <Skeleton shape="card" count={3} />
          </div>
        </>
      ) : !result.ok ? (
        <Alert variant="error">
          <p>{result.error}</p>
          <Button variant="secondary" size="sm" onClick={search}>
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          <p role="status" className="mt-2.5">
            {shown.length > 0
              ? "These are only possible matches among the items at the security office. Please look closely."
              : away.length > 0
                ? "None of these is yours. New items are compared with your report each time you open it in My reports."
                : "Nothing at the security office looks like it right now. Things often come in a few days later. New items are compared with your report each time you open it in My reports."}
          </p>
          {shown.length > 0 && (
            <ul ref={list} className="poss">
              {shown.map((match) => {
                const { refNo, title } = match;
                const isAsked = askedRefs.includes(refNo);
                const isRefused = !isAsked && refused.includes(refNo);
                const remember = () => rememberItemOrigin(`/items/${refNo}`, window.location.pathname + window.location.search);
                return (
                  <MatchCard key={match.itemId} match={match} pale={isRefused}>
                    {/* Both answers have the same place, so a No moves nothing. */}
                    <div className="ans">
                      {isAsked ? (
                        <div className="row">
                          <Button
                            href={`/items/${refNo}`}
                            variant="secondary"
                            size="sm"
                            aria-label={`You asked for this item: ${title}, ${refNo}`}
                            onClick={remember}
                          >
                            You asked for this item
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="row">
                            <Button
                              href={`/items/${refNo}?mine=1`}
                              size="sm"
                              aria-label={`Yes, this is mine: ${title}, ${refNo}`}
                              onClick={remember}
                            >
                              Yes, this is mine
                            </Button>
                            <Button variant="secondary" size="sm" data-no="" aria-label={`No, ${title}, ${refNo} is not mine`} onClick={() => sayNo(refNo)}>
                              No
                            </Button>
                          </div>
                          {isRefused && (
                            <div className="undo">
                              <Button variant="secondary" size="sm" data-undo="" aria-label={`Undo: ${title}, ${refNo} may be mine`} onClick={() => undo(refNo)}>
                                Undo
                              </Button>
                              <span>Not yours</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </MatchCard>
                );
              })}
            </ul>
          )}
          {result.photoNote && (
            <Alert>
              <p>{result.photoNote}</p>
            </Alert>
          )}
          <div className="row">
            {hasPhoto && !photoCompared && !result.photoNote && (
              <Button variant="secondary" size="sm" className="mt-5" onClick={search}>
                Compare my photo too
              </Button>
            )}
            {more > 0 && (
              <Button variant="secondary" size="sm" className="mt-5" onClick={showMore}>
                Show {Math.min(more, STEP)} more
              </Button>
            )}
            {away.length > 0 && (
              <Button variant="secondary" size="sm" className="mt-5" onClick={showAgain}>
                Show again
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
