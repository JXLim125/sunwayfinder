import type { Metadata } from "next";
import { FindHead } from "@/components/page-heads";
import { todayInKualaLumpur } from "@/components/report-fields/rules";
import { requireMember } from "@/lib/auth";
import { FindForm } from "./find-form";

export const metadata: Metadata = { title: "Find my item | SunwayFinder" };

export default async function FindPage() {
  const { id } = await requireMember();

  return (
    <div className="wrap mid">
      <FindHead />
      <div className="arrive">
        <FindForm today={todayInKualaLumpur()} userId={id} />
      </div>
    </div>
  );
}
