"use client";

import { useEffect, useRef, useState } from "react";
import { focusAndGlide } from "@/app/(public)/glide";
import { ReportForm } from "@/components/report-fields";
import type { ReportKind } from "@/components/report-fields/rules";
import type { SavedReport } from "@/components/report-fields/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LostMatchesPanel } from "../lost-matches-panel";
import { HandInSteps } from "../next-steps";
import { fillReportAction, submitReportAction } from "./actions";

/** The form, and after it what to do next. */
export function ReportFlow({ today, startWith }: { today: string; startWith: ReportKind | null }) {
  const [saved, setSaved] = useState<SavedReport | null>(null);
  const [again, setAgain] = useState(false);

  if (saved) {
    return (
      <Done
        report={saved}
        onAgain={() => {
          setSaved(null);
          setAgain(true);
        }}
      />
    );
  }
  return (
    <ReportForm
      today={today}
      startWith={again ? null : startWith}
      fill={fillReportAction}
      submit={submitReportAction}
      onSaved={setSaved}
    />
  );
}

export function Done({ report, onAgain }: { report: SavedReport; onAgain: () => void }) {
  const { kind, refNo, id, hasPhoto } = report;
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusAndGlide(top.current, "start");
  }, []);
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
    <div ref={top} tabIndex={-1} className="outline-none">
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
    </div>
  );
}
