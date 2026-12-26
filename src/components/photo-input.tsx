"use client";

import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Icon } from "./icon";

const MAX_DIMENSION = 1280;
const TARGET_MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp";
const HARD_MAX_BYTES = 3.5 * 1024 * 1024;
const QUALITY_STEPS = [0.85, 0.72, 0.58, 0.45] as const;

export interface PhotoInputProps {
  name: string;
  label?: string;
  hint?: string;
  error?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  capture?: "user" | "environment";
  /** A photo to start with, e.g. from an earlier visit. Its preview URL is made fresh on mount. */
  initialFile?: File | null;
  /** The photo that was chosen, shrunk, or null when it was removed. */
  onChange?: (file: File | null) => void;
  /** An address of the photo that is good until the next change. */
  onPreview?: (preview: string | null) => void;
  /** Why the chosen photo cannot be used. */
  onProblem?: (problem: string | null) => void;
  /** True while the photo is shrunk. */
  onBusy?: (busy: boolean) => void;
  /** A button with a small preview, in place of the full file field. It stands inside a `.row`. */
  compact?: boolean;
  /** The look of the button in `compact`. */
  variant?: ButtonVariant;
  removeLabel?: string;
}

/**
 * Between start and end, `form` keeps a submit back. If the photo is ready at the end, it is sent then,
 * so a form is never sent without the photo or with the large original.
 */
export function holdSubmit(form: EventTarget & Pick<HTMLFormElement, "requestSubmit">) {
  let busy = false;
  let waiting = false;
  let submitter: HTMLElement | null = null;

  function onSubmit(event: Event) {
    if (!busy) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    waiting = true;
    submitter = (event as SubmitEvent).submitter ?? null;
  }
  form.addEventListener("submit", onSubmit, true);

  return {
    start() {
      busy = true;
    },
    end(ready: boolean) {
      const send = waiting && ready;
      busy = false;
      waiting = false;
      if (send) form.requestSubmit(submitter);
    },
    stop: () => form.removeEventListener("submit", onSubmit, true),
  };
}

export function computeTargetSize(
  width: number,
  height: number,
  maxDimension: number = MAX_DIMENSION
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width, height };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall back to HTMLImageElement below.
    }
  }

  return new Promise<DecodedImage>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({
          source: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          cleanup: () => URL.revokeObjectURL(url),
        });
      } else {
        URL.revokeObjectURL(url);
        reject(new Error("Empty image"));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function shrinkImageFile(file: File): Promise<File> {
  const decoded = await decodeImage(file);
  try {
    const target = computeTargetSize(decoded.width, decoded.height);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas is unavailable");
    }
    ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

    // Prefer WebP; fall back to JPEG if the browser does not encode WebP.
    let mimeType: "image/webp" | "image/jpeg" = "image/webp";
    let blob = await canvasToBlob(canvas, mimeType, QUALITY_STEPS[0]);
    if (!blob || blob.type !== "image/webp") {
      mimeType = "image/jpeg";
      blob = await canvasToBlob(canvas, mimeType, QUALITY_STEPS[0]);
    }

    if (!blob) {
      throw new Error("Could not encode image");
    }

    if (blob.size > TARGET_MAX_BYTES) {
      for (const quality of QUALITY_STEPS.slice(1)) {
        const next = await canvasToBlob(canvas, mimeType, quality);
        if (next) {
          blob = next;
          if (blob.size <= TARGET_MAX_BYTES) {
            break;
          }
        }
      }
    }

    if (blob.size > HARD_MAX_BYTES) {
      throw new Error("too_large");
    }

    const ext = mimeType === "image/webp" ? "webp" : "jpg";
    return new File([blob], `photo.${ext}`, { type: mimeType });
  } finally {
    decoded.cleanup();
  }
}

/** The format of an iPhone, which most browsers cannot open. Some browsers leave the type empty. */
export const isHeic = ({ name, type }: Pick<File, "name" | "type">) =>
  /^image\/hei[cf]/.test(type) || /\.hei[cf]$/i.test(name);

/** Why the photo cannot be used, and what to do. Safari opens the photos of an iPhone itself, so there it never says HEIC. */
export function photoProblem(file: Pick<File, "name" | "type">, error: unknown): string {
  if (error instanceof Error && error.message === "too_large") {
    return "That photo is still too large after shrinking. Please choose a smaller image.";
  }
  return isHeic(file)
    ? "This is an iPhone photo (HEIC), and this browser cannot open it. Open this page on the iPhone and add the photo there, or take a screenshot of the photo and add that."
    : "Could not read that photo. Please choose a JPEG, PNG, or WebP image.";
}

export function PhotoInput({
  name,
  label = "Photo",
  hint = "JPEG, PNG, or WebP. Shrunk automatically before upload.",
  error,
  id,
  required,
  disabled,
  capture,
  initialFile = null,
  onChange,
  onPreview,
  onBusy,
  compact,
  variant = "secondary",
  onProblem,
  removeLabel = "Remove photo",
}: PhotoInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);
  const holdRef = useRef<ReturnType<typeof holdSubmit> | null>(null);
  const readyRef = useRef(false);

  const [file, setFile] = useState<File | null>(initialFile);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const notifyPreview = useEffectEvent((url: string | null) => onPreview?.(url));

  // Make a fresh object URL for the active file and revoke it on change or unmount.
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      notifyPreview(null);
      return;
    }
    // The form posts what is in the field: the shrunk photo, or one from an earlier visit.
    const input = getFileInput();
    if (input && typeof DataTransfer !== "undefined") {
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
    }
    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl(nextUrl);
    notifyPreview(nextUrl);
    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [file]);

  useEffect(() => {
    const form = getFileInput()?.form;
    if (!form) return;
    const hold = holdSubmit(form);
    holdRef.current = hold;
    return () => {
      hold.stop();
      holdRef.current = null;
    };
  }, []);

  // In an effect, so that a parent that keeps the photo in its state has it before the form is sent.
  useEffect(() => {
    if (!processing) holdRef.current?.end(readyRef.current);
  }, [processing]);

  function changeProcessing(next: boolean) {
    if (next) holdRef.current?.start();
    setProcessing(next);
    onBusy?.(next);
  }

  function showProblem(problem: string | null) {
    setLocalError(problem);
    onProblem?.(problem);
  }

  function getFileInput(): HTMLInputElement | null {
    if (inputRef.current) return inputRef.current;
    const found = containerRef.current?.querySelector<HTMLInputElement>(
      'input[type="file"]'
    );
    if (found) {
      inputRef.current = found;
    }
    return found ?? null;
  }

  function clearInput() {
    const input = getFileInput();
    if (input) {
      input.value = "";
    }
    setFile(null);
  }

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    inputRef.current = input;
    const selected = input.files?.[0] ?? null;
    const currentRequest = ++requestIdRef.current;

    showProblem(null);
    readyRef.current = false;

    if (!selected) {
      setFile(null);
      changeProcessing(false);
      onChange?.(null);
      return;
    }

    changeProcessing(true);
    try {
      const shrunk = await shrinkImageFile(selected);
      if (currentRequest !== requestIdRef.current) {
        return;
      }

      setFile(shrunk);
      readyRef.current = true;
      onChange?.(shrunk);
    } catch (err) {
      if (currentRequest !== requestIdRef.current) {
        return;
      }
      clearInput();
      showProblem(photoProblem(selected, err));
      onChange?.(null);
    } finally {
      if (currentRequest === requestIdRef.current) {
        changeProcessing(false);
      }
    }
  }

  function handleRemove() {
    requestIdRef.current += 1;
    clearInput();
    showProblem(null);
    readyRef.current = false;
    changeProcessing(false);
    onChange?.(null);
    (compact ? document.getElementById(id ?? "") : getFileInput())?.focus({ preventScroll: true });
  }

  const displayError = localError ?? error;

  if (compact) {
    return (
      <div ref={containerRef} className="contents">
        <input
          type="file"
          name={name}
          accept={ACCEPT}
          capture={capture}
          disabled={disabled}
          onChange={handleChange}
          hidden
        />
        <div className={previewUrl ? "thumb" : "contents"}>
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Selected photo preview" />
          )}
          {/* One button for both, so the focus stays on it when the photo comes or goes. */}
          <Button
            key="button"
            id={id}
            variant={previewUrl ? "secondary" : variant}
            size="sm"
            disabled={disabled}
            aria-describedby={displayError ? `${id}-error` : undefined}
            onClick={previewUrl ? handleRemove : () => getFileInput()?.click()}
          >
            {previewUrl ? (
              removeLabel
            ) : (
              <>
                <Icon name="camera" size={22} />
                {label}
              </>
            )}
          </Button>
        </div>
        <span role="status" className={processing ? "self-center" : "sr"}>
          {processing ? "Shrinking photo…" : ""}
        </span>
        {displayError && (
          <p id={`${id}-error`} role="alert" className="err basis-full">
            <Icon name="error" size={18} />
            {displayError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={previewUrl ? "has-photo" : undefined}>
      <Field
        id={id}
        name={name}
        label={label}
        hint={processing ? "Shrinking photo…" : previewUrl ? undefined : hint}
        error={displayError}
        type="file"
        accept={ACCEPT}
        capture={capture}
        required={required}
        disabled={disabled}
        onChange={handleChange}
      />

      {previewUrl && (
        <div className="picked">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Selected photo preview" />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRemove}
            disabled={disabled}
          >
            {removeLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
