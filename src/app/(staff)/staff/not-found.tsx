import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { StaffPage } from "./staff-page";

export const metadata: Metadata = { title: "Page not found | SunwayFinder" };

/** Beside the staff menu, also for an item or a lost report that is deleted. */
export default function StaffNotFound() {
  return (
    <StaffPage title="Page not found" intro="There is nothing at this address. The item or report may be deleted.">
      <div className="row">
        <Button href="/staff">Open To do</Button>
        <Button href="/staff/items" variant="secondary">
          Open All items
        </Button>
      </div>
    </StaffPage>
  );
}
