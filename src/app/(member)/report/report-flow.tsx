"use client";

import { useEffect, useRef, useState } from "react";
import { showsSaved } from "@/app/(public)/from-list";
import { calmClose } from "@/app/(public)/glide";
import { ReportForm } from "@/components/report-fields";
import type { ReportKind } from "@/components/report-fields/rules";
import type { SavedReport } from "@/components/report-fields/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LostMatchesPanel } from "../lost-matches-panel";
import { HandInSteps } from "../next-steps";
import { fillReportAction, submitReportAction } from "./actions";
import { forgetReportDraft, keepReportDraft, openReportDraft, readReportDraft } from "./report-memory";

/** The form, and after it what to do next. */
export function ReportFlow({
  today,
  startWith,
  userId,
}: {
  today: string;
  startWith: ReportKind | null;
  userId: string;
}) {
  const [saved, setSaved] = useState<SavedReport | null>(null);
  const [again, setAgain] = useState(false);
  const [draft] = useState(() => readReportDraft(userId));
  // A new object for each empty form. State, not a ref: a late answer still holds the one of its own form.
  const [form, setForm] = useState<object>(() => ({}));
  useEffect(() => openReportDraft(form), [form]);

  // It stays when the form and the answer change places, so the focus and the glide have where to go.
  const top = useRef<HTMLDivElement>(null);

  return (
    <div ref={top} tabIndex={-1} className="outline-none">
      {saved ? (
        <Done
          report={saved}
          onAgain={() =>
            calmClose(() => {
              setSaved(null);
              setAgain(true);
              setForm({});
            }, top.current)
          }
        />
      ) : (
        <ReportForm
          today={today}
          startWith={again ? null : startWith}
          draft={again ? null : draft}
          onDraftChange={(next) => keepReportDraft(form, userId, next)}
          fill={fillReportAction}
          submit={submitReportAction}
          onSaved={(report) => {
            forgetReportDraft();
            calmClose(() => setSaved(report), top.current);
          }}
        />
      )}
    </div>
  );
}

export function Done({ report, onAgain }: { report: SavedReport; onAgain: () => void }) {
  const { kind, refNo, id, hasPhoto } = report;
  useEffect(() => {
    showsSaved(refNo);
    return () => showsSaved(null);
  }, [refNo]);
  const next = (
    <div className="row">
      <Button href={`/my-reports/${refNo}`} variant="secondary">
        See this report
      </Button>
      <Button variant="secondary" onClick={onAgain}>
        Report another item
      </Button>
    </div>
  );

  return (
    <>
      <Card as="section" className="done">
        <Badge tone="success" className="code">Report {refNo} is saved</Badge>
        {kind === "found" ? (
          <>
            <h2>Thank you. Now hand it in</h2>
            <HandInSteps refNo={refNo} />
          </>
        ) : (
          <>
            <h2>Your lost item is reported</h2>
            <p>
              Security sees your report too, and tells you in My reports when somebody brings something like it. Its
              number is <b>{refNo}</b>.
            </p>
          </>
        )}
        {next}
      </Card>
      {kind === "lost" && <LostMatchesPanel reportId={id} hasPhoto={hasPhoto} />}
    </>
  );
}
