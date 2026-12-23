import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** For an error.tsx: what did not load, and a button that loads it again. */
export function PageError({ title, retry, children }: { title: string; retry: () => void; children: string }) {
  return (
    <div className="wrap mid">
      <Alert variant="error" title={title}>
        <p>{children}</p>
        <Button variant="secondary" size="sm" onClick={() => retry()}>
          Try again
        </Button>
      </Alert>
    </div>
  );
}
