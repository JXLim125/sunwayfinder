"use client";

import { PageError } from "@/components/page-error";

export default function PublicError({ retry }: { retry: () => void }) {
  return (
    <PageError title="Could not load this page" retry={retry}>
      We could not reach the list of found items right now. Please try again.
    </PageError>
  );
}
