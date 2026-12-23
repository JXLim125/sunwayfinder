"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Icon } from "@/components/icon";
import { loadParts, type Part } from "@/lib/maps";
import { CAMPUS, CAMPUS_BUILDINGS } from "@/lib/maps/campus";
import { type Building, BUILDINGS, buildingOf, NOT_SURE_WHERE } from "@/lib/places";
import { Chosen, FloorPlan, PlaceButton } from "./floor-plan";
import styles from "./campus-map.module.css";

export interface CampusMapProps {
  /** The place as in places.ts. The map opens on its floor. */
  value: string;
  /** Gets the same text as the typed field, for example "UW-2-5, University". */
  onPick: (place: string) => void;
  /** Gets what the main button should take: see FloorPlan. */
  onOffer: (place: string) => void;
}

const OUTSIDE = BUILDINGS.filter((building) => !CAMPUS_BUILDINGS.some((one) => one.building === building));

/** The campus, then a building with its floors, then a room. Everything on a plan is also in a list. */
export function CampusMap({ value, onPick, onOffer }: CampusMapProps) {
  const [building, setBuilding] = useState<Building | null>(() => buildingOf(value));
  const [loaded, setLoaded] = useState<{ building: Building; parts: Part[]; failed?: boolean } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLParagraphElement>(null);
  const cameFrom = useRef<Building | null>(null);
  const ready = loaded?.building === building ? loaded : null;

  useEffect(() => {
    if (!building || ready) return;
    let current = true;
    loadParts(building).then(
      (parts) => current && setLoaded({ building, parts }),
      () => current && setLoaded({ building, parts: [], failed: true })
    );
    return () => {
      current = false;
    };
  }, [building, ready]);

  // The pressed button is gone, so the focus goes on to what took its place.
  function go(to: Building | null) {
    cameFrom.current = building ?? to;
    setBuilding(to);
  }
  useEffect(() => {
    if (!cameFrom.current) return;
    if (building) title.current?.focus();
    else frame.current?.querySelector<HTMLElement>(`[data-building="${cameFrom.current}"]`)?.focus();
  }, [building]);

  return (
    <div ref={frame} className={styles.map} role="group" aria-label="Campus map">
      {building ? (
        <>
          <div className={styles.head}>
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => go(null)}>
              <Icon name="back" size={20} />
              All buildings
            </Button>
            <p ref={title} tabIndex={-1} className={styles.title}>
              {building}
            </p>
          </div>
          {ready?.failed && (
            <Alert variant="error" title="The plan did not load.">
              <p>Check your connection, or choose the place from the list.</p>
              <Button variant="secondary" size="sm" onClick={() => setLoaded(null)}>
                Try again
              </Button>
            </Alert>
          )}
          {ready ? (
            <FloorPlan key={building} building={building} parts={ready.parts} value={value} onPick={onPick} onOffer={onOffer} />
          ) : (
            <>
              <p role="status" className="sr">
                Loading the plan…
              </p>
              <Skeleton shape="block" height="44px" />
              <Skeleton shape="block" className={styles.waiting} />
            </>
          )}
        </>
      ) : (
        <>
          <p className="hint">Press a building to see its floors.</p>
          <PlaceButton
            chosen={value === NOT_SURE_WHERE}
            onClick={() => onPick(value === NOT_SURE_WHERE ? "" : NOT_SURE_WHERE)}
          >
            {NOT_SURE_WHERE}
          </PlaceButton>
          <Chosen value={value} />
          <div className={styles.campus}>
            <svg viewBox={`0 0 ${CAMPUS.w} ${CAMPUS.h}`} aria-hidden="true">
              {CAMPUS_BUILDINGS.map((one) => (
                <path key={one.building} d={one.d} onClick={() => go(one.building)} />
              ))}
            </svg>
            {CAMPUS_BUILDINGS.map((one) => (
              <button
                key={one.building}
                type="button"
                data-building={one.building}
                style={{ left: `${(one.x / CAMPUS.w) * 100}%`, top: `${(one.y / CAMPUS.h) * 100}%` }}
                onClick={() => go(one.building)}
              >
                {one.building}
              </button>
            ))}
          </div>
          {OUTSIDE.map((one) => (
            <Button key={one} variant="secondary" className="justify-self-center" data-building={one} onClick={() => go(one)}>
              {one}
            </Button>
          ))}
        </>
      )}
    </div>
  );
}
