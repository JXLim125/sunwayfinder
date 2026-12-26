import type { Metadata } from "next";
import { ReportHead } from "@/components/page-heads";
import { todayInKualaLumpur, type ReportKind } from "@/components/report-fields/rules";
import { requireMember } from "@/lib/auth";
import { ReportFlow } from "./report-flow";

export const metadata: Metadata = { title: "Report an item | SunwayFinder" };

interface ReportPageProps {
  searchParams: Promise<{ kind?: string | string[] }>;
}

export default async function ReportPage({ searchParams }: ReportPageProps) {
  const { id } = await requireMember();
  const params = await searchParams;
  const rawKind = Array.isArray(params.kind) ? params.kind[0] : params.kind;
  const startWith: ReportKind | null =
    rawKind === "lost" || rawKind === "found" ? rawKind : null;

  return (
    <div className="wrap mid">
      <ReportHead />
      <div className="arrive">
        <ReportFlow today={todayInKualaLumpur()} startWith={startWith} userId={id} />
      </div>
    </div>
  );
}
