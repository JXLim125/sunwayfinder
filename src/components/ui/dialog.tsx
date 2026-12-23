"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { OneLine } from "../one-line";
import { Button } from "./button";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export interface FocusableOpener {
  isConnected: boolean;
  focus: (options?: FocusOptions) => void;
}

interface CandidateButton extends FocusableOpener {
  disabled?: boolean;
  closest: (selector: string) => unknown;
}

interface ClosableNode {
  closest?: (selector: string) => unknown;
  parentElement?: { closest?: (selector: string) => unknown } | null;
}

/**
 * Tracks the button pressed to open a dialog, because Safari does not move
 * document.activeElement onto a tapped button.
 */
export function createOpenerTracker(
  doc: EventTarget & { activeElement: unknown; body?: unknown; documentElement?: unknown }
) {
  let lastButton: FocusableOpener | null = null;

  const remember = (event: Event) => {
    const raw = event.target as ClosableNode | null;
    const el =
      typeof raw?.closest === "function"
        ? raw
        : typeof raw?.parentElement?.closest === "function"
          ? raw.parentElement
          : null;
    const button = el?.closest?.("button") as CandidateButton | null;
    if (
      button &&
      !button.disabled &&
      typeof button.focus === "function" &&
      !button.closest("[hidden], dialog[open]")
    ) {
      lastButton = button;
    }
  };

  doc.addEventListener("pointerdown", remember, true);
  doc.addEventListener("click", remember, true);
  doc.addEventListener(
    "focusin",
    (event: Event) => {
      if (event.target !== lastButton) {
        lastButton = null;
      }
    },
    true
  );

  return {
    takeOpener(): FocusableOpener | null {
      const active = doc.activeElement as Partial<FocusableOpener> | null | undefined;
      const fallback =
        active &&
        active !== doc.body &&
        active !== doc.documentElement &&
        typeof active.focus === "function" &&
        typeof active.isConnected === "boolean"
          ? (active as FocusableOpener)
          : null;
      const opener = lastButton ?? fallback;
      lastButton = null;
      return opener;
    },
  };
}

export function syncDialogModal(
  dialog: { open: boolean; showModal: () => void; close: () => void },
  open: boolean,
  openerRef: { current: FocusableOpener | null },
  takeOpener: () => FocusableOpener | null
) {
  if (open) {
    if (!dialog.open) {
      openerRef.current = takeOpener();
      dialog.showModal();
    }
  } else if (dialog.open) {
    dialog.close();
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener?.isConnected) {
      opener.focus({ preventScroll: true });
    }
  }
}

let sharedTracker: ReturnType<typeof createOpenerTracker> | null = null;

function getDocumentTracker() {
  if (!sharedTracker && typeof document !== "undefined") {
    sharedTracker = createOpenerTracker(document);
  }
  return sharedTracker;
}

if (typeof document !== "undefined") {
  getDocumentTracker();
}

/**
 * Accessible modal dialog built on the native <dialog> element.
 * Closes on Escape and restores focus to the element that opened it.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
  className,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<FocusableOpener | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const tracker = getDocumentTracker();
    syncDialogModal(dialog, open, openerRef, () => tracker?.takeOpener() ?? null);
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className={className}
    >
      <div className="dh">
        <h2 id={titleId}>
          <OneLine>{title}</OneLine>
        </h2>
        <Button
          variant="secondary"
          size="sm"
          onClick={onClose}
          aria-label="Close dialog"
        >
          Close
        </Button>
      </div>
      {children}
      {actions && <div className="row end">{actions}</div>}
    </dialog>
  );
}
