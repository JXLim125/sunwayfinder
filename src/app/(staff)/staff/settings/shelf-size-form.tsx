"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NumberField } from "@/components/ui/number-field";
import { setShelfSizeAction } from "./actions";

export interface ShelfSizeFormProps {
  currentSize: number;
  occupiedCount: number;
}

export function ShelfSizeForm({
  currentSize,
  occupiedCount,
}: ShelfSizeFormProps) {
  const router = useRouter();
  const [size, setSize] = useState(String(currentSize));
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) {
      focusAndGlide(feedbackRef.current);
    }
  }, [feedback]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.checkValidity()) return;
    setPending(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.set("size", size);
      const result = await setShelfSizeAction(formData);
      if (result.ok) {
        setSize(String(result.size));
        setFeedback({ variant: "success", message: result.message });
        router.refresh();
      } else {
        setFeedback({ variant: "error", message: result.error });
      }
    } catch {
      setFeedback({
        variant: "error",
        message: "The answer did not arrive. Check whether the size changed, then try again.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <p className="mut">
        The shelf has <b>{currentSize}</b> {currentSize === 1 ? "slot" : "slots"}. {occupiedCount}{" "}
        {occupiedCount === 1 ? "is" : "are"} in use.
      </p>

      {feedback && (
        <div ref={feedbackRef} tabIndex={-1}>
          <Alert variant={feedback.variant}>{feedback.message}</Alert>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="line-form max-w-[420px]">
        <NumberField
          label="Number of slots (1 to 200)"
          name="size"
          min={1}
          max={200}
          required
          missing="Enter the number of slots."
          value={size}
          onChange={setSize}
        />
        <Button type="submit" pending={pending} pendingLabel="Saving…">
          Update shelf size
        </Button>
      </form>
    </>
  );
}
