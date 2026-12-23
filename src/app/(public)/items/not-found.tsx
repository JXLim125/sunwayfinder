import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function ItemGone() {
  return (
    <div className="wrap mid" data-not-found="">
      <EmptyState
        page
        title="This item is not in the cabinet"
        description="It may be back with its owner, or the address is not complete. The other items are still in the list."
        action={
          <div className="row justify-center">
            <Button href="/">Back to the list</Button>
            <Button href="/report?kind=lost" variant="secondary">
              Report a lost item
            </Button>
          </div>
        }
      />
    </div>
  );
}
