import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { Shape } from "@/components/shapes";
import { todayInKualaLumpur } from "@/components/report-fields/rules";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadShelfSnapshot } from "../items/[id]/data";
import { ItemPicker } from "../item-picker";
import { buildPickItems, readPickRows } from "../pick-items";
import { firstParam, rowsOrThrow, sortLocationsByLabel, type StaffLocation } from "../queries";
import { StaffPage } from "../staff-page";
import { DeskForm } from "./desk-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireStaff();
  return { title: "Hand in | SunwayFinder" };
}

export default async function DeskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaff(); // before any read: a visitor never reaches the database
  const fresh = firstParam((await searchParams).new) === "1";
  return arrive(<Shape path="/staff/report" pressed={null} />, deskPage(fresh, readDesk(fresh)));
}

// The shelf and the boxes are read at once too, also when the picker is shown: small reads, and no round trip after it.
async function readDesk(fresh: boolean) {
  const supabase = await createClient();
  return Promise.all([
    fresh ? [] : readPickRows({ status: "reported" }),
    loadShelfSnapshot(supabase),
    supabase.from("locations").select("id, kind, label, active").eq("kind", "box").eq("active", true),
  ]);
}

/** First the items that students reported online, so nobody makes a second report of one. Then the desk form. */
async function deskPage(fresh: boolean, reads: ReturnType<typeof readDesk>) {
  const [reportedRows, shelf, boxAnswer] = await reads;
  const reported = await buildPickItems(reportedRows);
  if (reported.length > 0) {
    return (
      <StaffPage title="Hand in" intro="Somebody brings an item. Did a student report it online already?">
        <section className="panel do deskpick">
          <h2>Already reported online?</h2>
          <p className="mut">Find it, press Correct item, then receive it.</p>
          <ItemPicker items={reported} />
        </section>
        <section className="panel desknew">
          <h2>Nobody reported it?</h2>
          <p className="mut">Fill in what it is. It is received at once.</p>
          <Button href="/staff/report?new=1" variant="secondary">
            Hand in a new item
          </Button>
        </section>
      </StaffPage>
    );
  }
  return (
    <StaffPage
      title="Hand in"
      intro="For an item that nobody reported online. It is received at once."
      back={
        fresh && (
          <p>
            <Link href="/staff/report" className="back">
              <Icon name="back" size={20} />
              Hand in
            </Link>
          </p>
        )
      }
    >
      <div className="deskform">
        <DeskForm
          today={todayInKualaLumpur()}
          shelf={shelf}
          boxes={sortLocationsByLabel(rowsOrThrow<StaffLocation>(boxAnswer)).map(({ id, label }) => ({ id, label }))}
        />
      </div>
    </StaffPage>
  );
}
