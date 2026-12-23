"use client";

import { useState } from "react";
import { ItemPhoto } from "@/components/item-photo";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { BLURRED } from "@/lib/types";
import { needsCheck, photoStateOf } from "./item-rules";

export interface PhotoFacts {
  id: string;
  refNo: string;
  title: string;
  category: string;
  status: "reported" | "stored" | "claimed";
  photoStatus: "none" | "pending" | "approved" | "hidden";
  photoBy: "ai" | "staff" | null;
  photoNote: string | null;
  /** How many areas AI covered. Zero on an approved, not blurred photo: AI found nothing private. */
  photoBoxes: number;
  redactedPath: string | null;
  isCash: boolean;
}

/** Who sees the photo now, in one line. */
export function photoWords(item: PhotoFacts, checking: boolean): string {
  if (item.photoStatus === "none") return "";
  const shown = item.photoStatus === "approved";
  // Without a picture, the words in its place say that AI is covering it.
  if (checking) return `${shown ? "AI is covering what is private. " : ""}This takes up to a minute.`;
  if (shown && item.photoNote === BLURRED) {
    if (item.isCash) return "A photo of money stays blurred, because the owner has to say how much it is.";
    return `It is blurred, because AI could not cover it.${needsCheck(item) && item.status !== "claimed" ? " AI tries again when you open this page." : ""}`;
  }
  if (item.photoStatus === "pending") return "AI could not look at this photo yet, so only staff can open it.";
  if (item.photoStatus === "hidden") {
    return item.photoBy === "staff" ? "Staff hid this photo. Only staff can open it." : "AI has not covered this photo yet, so only staff can open it.";
  }
  const photo = item.photoBoxes ? "covered photo" : "photo";
  if (item.status === "stored") return `Everyone can see this ${photo}.`;
  return item.status === "reported" ? `Everyone can see this ${photo} after you receive the item.` : "";
}

/** The covered or blurred photo, as everybody sees it. The original opens only with a press, which is written in Activity. */
export function ItemPicture({
  item,
  coveredUrl,
  checking,
  showOriginal,
}: {
  item: PhotoFacts;
  coveredUrl: string | null;
  checking: boolean;
  showOriginal: (itemId: string) => Promise<{ ok: true; url: string } | { ok: false; error: string }>;
}) {
  const [pending, setPending] = useState(false);
  const [original, setOriginal] = useState<{ url: string } | { error: string } | null>(null);

  async function open() {
    setPending(true);
    try {
      const result = await showOriginal(item.id);
      setOriginal(result.ok ? { url: result.url } : { error: result.error });
    } catch {
      setOriginal({ error: "The photo did not arrive. Check your connection and try again." });
    } finally {
      setPending(false);
    }
  }

  const state = photoStateOf({ photo_status: item.photoStatus, redacted_path: item.redactedPath });
  return (
    <div className="pic">
      <ItemPhoto
        size="large"
        src={coveredUrl}
        alt={item.title}
        category={item.category}
        state={checking && state !== "photo" ? "covering" : state}
      />
      <p className="mut" role="status">
        {photoWords(item, checking)}
      </p>
      {item.photoStatus !== "none" && (
        <Button variant="secondary" pending={pending} pendingLabel="Opening…" onClick={() => void open()}>
          Show the original
        </Button>
      )}
      <Dialog open={original !== null} onClose={() => setOriginal(null)} title={`Original photo of ${item.refNo}`}>
        {original && "url" in original && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={original.url} alt={`Original photo of ${item.refNo}, for staff only`} className="orig" />
            <p className="mut">Only for staff. History shows that you opened it.</p>
          </>
        )}
        {original && "error" in original && <Alert variant="error">{original.error}</Alert>}
      </Dialog>
    </div>
  );
}
