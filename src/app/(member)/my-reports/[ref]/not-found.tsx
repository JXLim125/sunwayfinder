import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function ReportGone() {
  return (
    <div className="wrap mid" data-not-found="">
      <EmptyState
        page
        title="This report is not in your list"
        description="It may be withdrawn or hidden, or the address is not complete. Your other reports are still in My reports."
        action={<Button href="/my-reports">Go to My reports</Button>}
      />
    </div>
  );
}
