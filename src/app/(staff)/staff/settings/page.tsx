import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { readItems } from "../items-data";
import { rowsOrThrow } from "../queries";
import { StaffPage } from "../staff-page";
import { ShelfSizeForm } from "./shelf-size-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireAdmin();
  return { title: "Settings | SunwayFinder" };
}

export default async function SettingsPage() {
  await requireAdmin();
  return arrive(<Shape path="/staff/settings" pressed={null} />, settingsPage());
}

async function settingsPage() {
  const supabase = await createClient();
  const [slotAnswer, items] = await Promise.all([
    supabase.from("locations").select("id").eq("kind", "shelf").eq("active", true),
    readItems(),
  ]);

  return (
    <StaffPage title="Settings" intro="Only admins can change these.">
      <Card as="section">
        <h2>Shelf size</h2>
        <ShelfSizeForm
          currentSize={rowsOrThrow(slotAnswer).length}
          occupiedCount={items.filter((item) => item.slot_id !== null).length}
        />
      </Card>
      <Card as="section">
        <h2>All items as a table</h2>
        <p className="mut">For Excel and other tables. It has no photos and no names of people. History shows each download.</p>
        {/* Not a Link: it must not load ahead, because each load is written in Activity. */}
        <a className="btn" href="/staff/items/export" download>
          Download all items (CSV)
        </a>
      </Card>
    </StaffPage>
  );
}
