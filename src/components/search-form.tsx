"use client";

import Form from "next/form";
import type { ComponentProps } from "react";
import { useGoing } from "./going";
import { offline } from "./offline";

/** A form whose fields go into the address (GET). The page stays, and its list is marked at once. */
export function SearchForm({ action, ...props }: Omit<ComponentProps<typeof Form>, "action" | "prefetch"> & { action: string }) {
  const { go } = useGoing();
  return (
    <Form
      {...props}
      action={action}
      prefetch={false}
      onSubmit={(event) => {
        if (offline()) return event.preventDefault();
        // The panel with the filters, and the keyboard of a phone, would lie over the new list.
        document.querySelector<HTMLElement>(":popover-open")?.hidePopover();
        (document.activeElement as HTMLElement | null)?.blur();
        const fields = [...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value)]);
        go(`${action}?${new URLSearchParams(fields)}`); // the same address as <Form> makes
      }}
    />
  );
}
