"use client";

import { useState } from "react";
import { isSensitiveCategory } from "@/lib/format";
import { photoSizes, withWidth } from "@/lib/photos/address";
import { CATEGORIES, type Category } from "@/lib/types";

const WORDS = {
  none: "No photo",
  private: "No photo",
  hidden: "Hidden",
  waiting: "Not checked yet",
  covering: "AI is covering what is private",
} as const;

/** Where the ink of each drawing is (viewBox), so that the space around it in the tile is the same for all. */
const INK: Record<Category, string> = {
  wallet: "28 68 186 153",
  card: "17 64 206 147",
  phone: "63 17 114 207",
  keys: "46 38 158 201",
  laptop: "21 43 199 151",
  earphones: "45 48 153 179",
  glasses: "31 84 179 140",
  watch: "65 16 121 211",
  bag: "26 22 189 205",
  bottle: "73 21 93 206",
  mug: "52 86 159 141",
  clothing: "21 12 196 215",
  shoes: "19 88 202 140",
  electronics: "57 43 126 184",
  umbrella: "17 11 200 213",
  jewellery: "46 79 133 148",
  stationery: "21 67 198 160",
  other: "34 67 172 162",
};

export interface ItemPhotoProps {
  src?: string | null;
  /** The name of the item. */
  alt: string;
  category: string;
  /**
   * none: nobody gave a photo. private: staff hid it, or its first copy is not there yet. It reads the same as none, so
   * that the public does not learn of it. Only for staff: hidden is the same as private and says so, waiting is a photo
   * without a copy to show, covering is one that AI works on at this moment.
   */
  state: "photo" | keyof typeof WORDS;
  /** card: a compartment in a list. thumb: 72 px in a row. large: the page of the item. */
  size?: "card" | "thumb" | "large";
  /** It is on the first screen, so it does not wait. */
  first?: boolean;
}

/** Reads whether an `<img>` already finished loading or failed before React hydrated. */
export function photoLoadState(img: Pick<HTMLImageElement, "complete" | "naturalWidth"> | null): "loading" | "loaded" | "broken" {
  if (!img?.complete) return "loading";
  return img.naturalWidth === 0 ? "broken" : "loaded";
}

/** The photo of an item. Without one: the drawing of its category, with the words that say why. */
export function ItemPhoto({ src, alt, category, state, size = "card", first = size === "large" }: ItemPhotoProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);

  if (state === "photo" && src && src !== broken) {
    const isLoaded = loaded === src;
    return (
      <div className={`iph ${size}${isLoaded ? " loaded" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          {...photoSizes(src, size)}
          style={size === "large" && src.startsWith("/") ? { backgroundImage: `url(${withWidth(src, 640)})` } : undefined}
          alt={alt}
          loading={first ? undefined : "lazy"}
          fetchPriority={size === "large" ? "high" : undefined}
          onLoad={() => setLoaded(src)}
          onError={() => setBroken(src)}
          // It can load or fail before React is there.
          ref={(img) => {
            const current = photoLoadState(img);
            if (current === "broken") setBroken(src);
            else if (current === "loaded") setLoaded(src);
          }}
        />
      </div>
    );
  }
  const known = CATEGORIES.find((name) => name === category) ?? "other";
  const art = `${isSensitiveCategory(known) ? "door" : "plain"}-${known}`;
  return (
    <div className={`iph ${size} drawn`}>
      <svg viewBox={INK[known]} aria-hidden="true">
        <image href={`/art/${art}.svg`} width="240" height="240" />
      </svg>
      <span>{state !== "photo" ? WORDS[state] : src ? "Photo not loaded" : WORDS.none}</span>
    </div>
  );
}
