"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "@/components/link";
import { unstable_rethrow } from "next/navigation";
import { calmClose, focusAndGlide } from "@/app/(public)/glide";
import { PhotoInput } from "@/components/photo-input";
import { FIRST_VALID_DATE } from "@/components/report-fields/rules";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { SECURITY_OFFICE } from "@/lib/places";
import type { Category, PossibleMatch } from "@/lib/types";
import { MatchCard } from "../match-card";
import { mapFindFailure } from "../member-helpers";
import { findByPhotoAction } from "./actions";
import type { FindActionResult } from "./find-action-core";
import { keepLastFind, readLastFind } from "./find-memory";

interface SearchResultState {
  category: Category;
  matches: PossibleMatch[];
}

export function FindForm({ today, userId }: { today: string; userId: string }) {
  const [answer, setAnswer] = useState<FindActionResult | null>(() => readLastFind(userId));
  /** The answer that the person was taken to. One that was there already moves nothing: Back returns to its old place. */
  const taken = useRef(answer);
  const [pending, startTransition] = useTransition();
  const feedbackRef = useRef<HTMLDivElement>(null);
  const failed = answer?.ok === false ? answer : null;

  // The fields are disabled during the search and cannot take the focus before it ends.
  useEffect(() => {
    if (!answer || pending || answer === taken.current) return;
    taken.current = answer;
    if (answer.ok || answer.error) focusAndGlide(feedbackRef.current);
    else focusAndGlide(document.getElementById(answer.photoError ? "find-photo" : "find-lost_on"));
  }, [answer, pending]);

  function show(next: FindActionResult | null) {
    keepLastFind(userId, next);
    setAnswer(next);
  }
  function clear() {
    if (answer) calmClose(() => show(null));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !event.currentTarget.checkValidity()) return;
    const formData = new FormData(event.currentTarget);
    clear();

    startTransition(async () => {
      try {
        show(await findByPhotoAction(formData));
      } catch (error) {
        unstable_rethrow(error); // the redirect to the login page
        const offline = "You are offline. Search again when you are back online.";
        show({ ok: false, error: navigator.onLine ? mapFindFailure("unavailable") : offline });
      }
    });
  }

  return (
    <>
      <Card as="section" tone="butter">
        <form onSubmit={handleSubmit} noValidate>
          <div>
            <PhotoInput
              id="find-photo"
              name="photo"
              label="Photo of your lost item"
              hint="JPEG, PNG, or WebP. Your search photo is only used to look for possible matches and is not stored."
              error={failed?.photoError}
              required
              disabled={pending}
              // Without a photo the matches stay: another search counts for the day.
              onChange={(file) => (file || failed) && clear()}
            />
            <p className="hint mt-1.5">
              An AI service compares it.{" "}
              <Link href="/privacy" target="_blank">
                Who sees my photo?<span className="sr"> (opens in a new tab)</span>
              </Link>
            </p>
          </div>
          <DateField
            id="find-lost_on"
            name="lost_on"
            label="When did you lose it? (optional)"
            hint="Items found before that day are left out."
            className="half"
            min={FIRST_VALID_DATE}
            max={today}
            disabled={pending}
            error={failed?.dateError}
          />
          <div className="row">
            <Button type="submit" pending={pending} pendingLabel="Searching…">
              Search by photo
            </Button>
            {pending && <span role="status">Comparing your photo with items at the security office…</span>}
          </div>
        </form>
      </Card>

      <div ref={feedbackRef} tabIndex={-1} className="outline-none">
        {failed?.error && (
          <Alert variant="error">
            <p>{failed.error}</p>
          </Alert>
        )}

        {answer?.ok && answer.matches.length === 0 && (
          <EmptyState
            title="No possible matches right now"
            description="We could not find a close match among the items currently at the security office. File a lost report, and new items are compared with it."
            action={<Button href="/report?kind=lost">File a lost report</Button>}
          />
        )}

        {answer?.ok && answer.matches.length > 0 && <Matches {...answer} />}
      </div>
    </>
  );
}

export function Matches({ category, matches }: SearchResultState) {
  const isEarphones = category === "earphones" || matches.some((match) => match.category === "earphones");

  return (
    <section className="panel green" aria-labelledby="matches-heading">
      <h2 id="matches-heading">Possible matches ({matches.length})</h2>
      <Alert>
        <p>
          These are only possible matches. Open one to look closely and to say that it is yours, or go to the{" "}
          {SECURITY_OFFICE}.
          {isEarphones && " For earphones, please bring the serial number or details of any engraving."}
        </p>
      </Alert>

      <ul className="poss">
        {matches.map((match) => (
          <MatchCard key={match.itemId} match={match} />
        ))}
      </ul>

      <div className="row ask">
        <p>None of these look like yours?</p>
        <Button href="/report?kind=lost" variant="secondary" size="sm">
          File a lost report
        </Button>
      </div>
    </section>
  );
}
