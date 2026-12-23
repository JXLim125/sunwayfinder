"use client";

import { useState } from "react";
import { ItemsBack } from "./page-heads";
import { Skeleton } from "./ui/skeleton";

/** With the photo and the name of the card that was pressed, so the item itself is there at once. */
export function ItemShape({ pressed }: { pressed: Element | null }) {
  const [{ name, photo, art, ink, words }] = useState(() => {
    const card = pressed?.closest("li");
    const heading = card?.querySelector("h3");
    return {
      name: (heading?.querySelector("a") ?? heading)?.firstChild?.textContent,
      photo: card?.querySelector<HTMLImageElement>(".iph img")?.currentSrc,
      art: card?.querySelector(".iph image")?.getAttribute("href"),
      ink: card?.querySelector(".iph svg")?.getAttribute("viewBox") ?? undefined,
      words: card?.querySelector(".iph span")?.textContent,
    };
  });
  return (
    <div className="wrap item-page">
      <ItemsBack />
      {photo ? (
        <div className="iph large">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="" />
        </div>
      ) : art ? (
        <div className="iph large drawn">
          <svg viewBox={ink} aria-hidden="true">
            <image href={art} width="240" height="240" />
          </svg>
          <span>{words}</span>
        </div>
      ) : (
        <Skeleton shape="block" className="iph large" />
      )}
      <div className="item-about">
        <h1>{name ?? <Skeleton shape="block" height="1em" width="70%" />}</h1>
        <div className="facts sk-lines">
          <Skeleton count={4} />
        </div>
        <MineShape />
      </div>
    </div>
  );
}
export const MineShape = () => (
  <div className="mine-box">
    <Skeleton shape="block" height="48px" width="190px" />
  </div>
);
