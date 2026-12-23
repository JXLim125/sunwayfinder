"use client";

import { PageError } from "@/components/page-error";

export default function StaffError({ retry }: { retry: () => void }) {
  return (
    <main id="main-content">
      <PageError title="Could not load this page" retry={retry}>
        Something went wrong while reading the data. Please try again.
      </PageError>
    </main>
  );
}
