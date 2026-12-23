"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type RefObject, type ToggleEvent } from "react";

// Not in components/icon.tsx yet: that file belongs to all pages.
const GLYPHS = {
  calendar: "M4 6.5h16V20H4ZM4 10.5h16M8 4v4M16 4v4M8 14h.1M12 14h.1M16 14h.1M8 17h.1M12 17h.1",
  cross: "M6.5 6.5l11 11M17.5 6.5l-11 11",
};

export function Glyph({ name, size = 20 }: { name: keyof typeof GLYPHS; size?: number }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/** Tells the CSS where the field is. A phone does not use it: there the popup is a sheet at the bottom. */
function place(field: HTMLElement, popup: HTMLElement) {
  const { left, top, bottom, width } = field.getBoundingClientRect();
  const below = window.innerHeight - bottom;
  const up = below < 300 && top > below;
  const set = (name: string, value: string) => popup.style.setProperty(name, value);
  set("--x", `${left}px`);
  set("--w", `${width}px`);
  set("--top", up ? "auto" : `${bottom + 6}px`);
  set("--bottom", up ? `${window.innerHeight - top + 6}px` : "auto");
  set("--h", `${Math.max(up ? top : below, 160) - 14}px`);
}

/**
 * A panel that opens from a field: under it, or as a sheet on a phone. The browser puts it above everything
 * (also above a dialog), closes it with Escape and with a press outside, and toggles it with the button that
 * has `popoverTarget`.
 */
export function usePopup(
  fieldRef: RefObject<HTMLElement | null>,
  { onOpen, onOpened }: { onOpen: () => void; onOpened: () => void }
) {
  const id = useId();
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const follow = () => place(fieldRef.current!, popupRef.current!);
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
  }, [open, fieldRef]);

  return {
    popupId: id,
    open,
    popupRef,
    popupProps: {
      id,
      popover: "auto" as const,
      onBeforeToggle: (event: ToggleEvent<HTMLElement>) => {
        if (event.newState !== "open") return;
        place(fieldRef.current!, popupRef.current!);
        onOpen();
        setOpen(true);
      },
      onToggle: (event: ToggleEvent<HTMLElement>) => {
        if (event.newState === "open") onOpened();
        // Only now: what is inside must stay until the browser gave the focus back to the button.
        else setOpen(false);
      },
      // Beside the sheet of a phone (see .pop::before).
      onClick: (event: MouseEvent<HTMLElement>) => {
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        const { clientX: x, clientY: y } = event;
        if (event.target === event.currentTarget && (x < left || x > right || y < top || y > bottom)) {
          event.currentTarget.hidePopover();
        }
      },
    },
  };
}

/** The top of the sheet on a phone. A wide screen hides it: the label is right above the popup there. */
export function SheetHead({ popup, children }: { popup: string; children: ReactNode }) {
  return (
    <div className="pop-h">
      <b>{children}</b>
      <button type="button" className="btn sm" popoverTarget={popup} popoverTargetAction="hide">
        Close
      </button>
    </div>
  );
}
