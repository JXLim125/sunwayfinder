"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { reducedMotion } from "@/app/(public)/glide";
import { Icon } from "@/components/icon";
import {
  byPlace, findPlace, type Floor, levelName, notSureLevel, notSureRoom, otherPlaces, type Part, placeOf, savedPlace, toiletOf,
} from "@/lib/maps";
import { type Building, buildingOf } from "@/lib/places";
import { anchor, bound, center, fit, labelsOf, LINE, MAX_ZOOM, moveBy, type Spot, type View, zoomAt } from "./view";
import styles from "./campus-map.module.css";

interface FloorPlanProps {
  building: Building;
  /** Empty for a building without plans: then only the list is shown. */
  parts: Part[];
  value: string;
  onPick: (place: string) => void;
  /** What the main button takes: the chosen place, or without one the level that is shown. Empty when this goes. */
  onOffer: (place: string) => void;
}

const STEP = 1.6;
/** A finger covers less than this, so a smaller room is first made larger. */
const FINGER = 24;
/** The place after a press. A second press on the chosen one takes it away, and the level that is shown stays. */
export const pickAgain = (place: string, chosen: string, level: string) => (place === chosen ? level : place);

const Shapes = memo(function Shapes({ floor, chosen }: { floor: Floor; chosen: number }) {
  return (
    <>
      <path className={styles.floor} d={floor.outline} />
      <path className={styles.other} d={floor.other} />
      <path className={styles.void} d={floor.voids} />
      {floor.rooms.map((room, index) =>
        room.d ? (
          <path key={room.label} className={styles.room} d={room.d} data-room={index} data-chosen={index === chosen || undefined} />
        ) : null
      )}
      <path className={styles.stairs} d={floor.stairs} />
      <path className={styles.toilet} d={floor.toilets} data-room="toilet" />
      <path className={styles.walls} d={floor.outline} />
    </>
  );
});

const Labels = memo(function Labels({ floor, k, chosen }: { floor: Floor; k: number; chosen: number }) {
  return (
    <>
      {floor.rooms.map((room, index) =>
        room.d ? null : (
          <g key={room.label} data-room={index} data-chosen={index === chosen || undefined} className={styles.pin}>
            <circle className={styles.reach} cx={room.x * k} cy={room.y * k} r={22} />
            <circle cx={room.x * k} cy={room.y * k} r={6} />
          </g>
        )
      )}
      {labelsOf(floor, k).map(({ index, lines, x, y, turned }) => (
        <text
          key={index}
          className={floor.rooms[index].d ? styles.name : `${styles.name} ${styles.open}`}
          data-chosen={index === chosen || undefined}
          transform={`translate(${x} ${y})${turned ? " rotate(-90)" : ""}`}
        >
          {lines.map((line, i) => (
            <tspan key={i} x={0} y={(i - (lines.length - 1) / 2) * LINE}>
              {line}
            </tspan>
          ))}
        </text>
      ))}
    </>
  );
});

/** The floors of one building. The drawing is for the pointer; the lists under it hold the same places as buttons. */
export function FloorPlan({ building, parts, value, onPick, onOffer }: FloorPlanProps) {
  const [at, setAt] = useState(() => {
    const found = findPlace(building, parts, value);
    if (found) return found;
    const part = parts[0];
    return part ? { part, floor: part.floors.find(({ id }) => id === "G") ?? part.floors[0] } : null;
  });
  // null: the whole floor
  const [view, setView] = useState<View | null>(null);
  const [box, setBox] = useState({ w: 340, h: 340 });
  const frame = useRef<HTMLDivElement>(null);
  const live = useRef<{ view: View; box: typeof box; floor: Floor } | null>(null);
  const fingers = useRef(new Map<number, Spot>());
  const press = useRef({ x: 0, y: 0, moved: false, touch: false });
  const animation = useRef(0);

  // Reads every name of the building, so not again for each step of a drag.
  const chosenPlace = useMemo(() => savedPlace(building, parts, value), [building, parts, value]);
  const others = useMemo(() => otherPlaces(building, parts).toSorted(byPlace), [building, parts]);
  const floor = at?.floor;
  const noLevel = notSureLevel(building);
  const here = at ? notSureRoom(building, at.part, at.floor) : noLevel;
  // A place that was typed before, in another building, is not the one that is chosen here.
  const mine = useMemo(
    () =>
      [noLevel, ...others].includes(chosenPlace) || buildingOf(value) === building || findPlace(building, parts, value) !== null,
    [building, parts, value, chosenPlace, others, noLevel]
  );
  const offer = mine ? value : here;
  // Before the picture, so that the button never says the place before this one.
  useLayoutEffect(() => {
    onOffer(offer);
    return () => onOffer("");
  }, [offer, onOffer]);
  const pick = (place: string) => onPick(pickAgain(place, chosenPlace, here));
  const rows = useMemo(
    () => floor?.rooms.map(({ label }, index) => ({ index, label })).concat(floor.toilets ? { index: -1, label: "Toilet" } : [])
      .sort((a, b) => byPlace(a.label, b.label)),
    [floor]
  );
  const shown = floor ? (view ? bound(view, floor, box) : fit(floor, box)) : null;
  useEffect(() => {
    live.current = floor && shown ? { view: shown, box, floor } : null;
  });

  function show(target: View) {
    cancelAnimationFrame(animation.current);
    const from = live.current?.view;
    if (!from || reducedMotion()) return setView(target);
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const part = Math.min(1, (now - start) / 240);
      const t = 1 - (1 - part) ** 3;
      const mix = (key: keyof View) => from[key] + (target[key] - from[key]) * t;
      setView({ k: mix("k"), x: mix("x"), y: mix("y") });
      if (part < 1) animation.current = requestAnimationFrame(step);
    };
    animation.current = requestAnimationFrame(step);
  }

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const size = new ResizeObserver(() => {
      if (element.clientWidth) setBox({ w: element.clientWidth, h: element.clientHeight }); // 0 while it is hidden
    });
    size.observe(element);
    // Two fingers on a trackpad. React listens passively, and then the page would zoom too.
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !live.current) return;
      event.preventDefault();
      cancelAnimationFrame(animation.current);
      const { left, top } = element.getBoundingClientRect();
      const now = live.current;
      setView(zoomAt(now.view, Math.exp(-event.deltaY / 100), { x: event.clientX - left, y: event.clientY - top }, now.floor, now.box));
    };
    const pinch = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    };
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("touchmove", pinch, { passive: false });
    return () => {
      size.disconnect();
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("touchmove", pinch);
      cancelAnimationFrame(animation.current);
    };
  }, []);

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    cancelAnimationFrame(animation.current);
    if (event.isPrimary) {
      fingers.current.clear();
      press.current = { x: event.clientX, y: event.clientY, moved: false, touch: event.pointerType !== "mouse" };
    }
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const all = fingers.current;
    const before = all.get(event.pointerId);
    const now = live.current;
    if (!before || !now) return;
    const next = { x: event.clientX, y: event.clientY };
    if (all.size === 1 && !press.current.moved) {
      if (Math.hypot(next.x - press.current.x, next.y - press.current.y) < 6) return; // still a press
      press.current.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    all.set(event.pointerId, next);
    let target = now.view;
    if (all.size === 1) target = moveBy(target, next.x - before.x, next.y - before.y, now.floor, now.box);
    else {
      press.current.moved = true;
      const other = [...all].find(([id]) => id !== event.pointerId)![1];
      const { left, top } = event.currentTarget.getBoundingClientRect();
      const gap = (one: Spot) => Math.max(1, Math.hypot(one.x - other.x, one.y - other.y));
      const middle = { x: (next.x + other.x) / 2 - left, y: (next.y + other.y) / 2 - top };
      target = moveBy(target, (next.x - before.x) / 2, (next.y - before.y) / 2, now.floor, now.box);
      target = zoomAt(target, gap(next) / gap(before), middle, now.floor, now.box);
    }
    live.current = { ...now, view: target }; // two moves can come before the next drawing
    setView(target);
  }

  const handleEnd = (event: PointerEvent) => void fingers.current.delete(event.pointerId);

  if (!at || !floor || !shown || !rows) {
    return (
      <>
        <Chosen value={mine ? value : ""} />
        <Places title="Places" building={building} places={others} chosen={chosenPlace} onPick={pick}>
          <Choice chosen={chosenPlace === noLevel} onClick={() => pick(noLevel)}>
            {building === "Outside and other" ? "Not sure where outside" : "Not sure which level"}
          </Choice>
        </Places>
      </>
    );
  }

  const { part } = at;
  const places = floor.rooms.map((room) => placeOf(building, part, floor, room));
  const toilet = toiletOf(building, part, floor);
  const chosen = places.indexOf(chosenPlace);
  const whole = fit(floor, box);

  function handleClick(event: MouseEvent) {
    const key = (event.target as Element).closest<SVGElement>("[data-room]")?.dataset.room;
    if (press.current.moved || key === undefined || !floor || !shown) return;
    if (key === "toilet") return pick(toilet);
    const room = floor.rooms[Number(key)];
    const least = Math.min(room.w ?? Infinity, room.h ?? Infinity);
    if (press.current.touch && Number(key) !== chosen && least * shown.k < FINGER && shown.k < whole.k * MAX_ZOOM * 0.99) {
      return show(center(room, (FINGER * 2) / least, floor, box));
    }
    pick(places[Number(key)]);
  }

  function chooseInList(index: number) {
    pick(places[index]);
    if (floor && view) show(center(floor.rooms[index], view.k, floor, box));
  }

  const zoom = (times: number) => show(zoomAt(shown, times, anchor(floor.rooms, chosen, shown, box), floor, box));

  return (
    <>
      <div className={styles.floors}>
        <div>
          <button type="button" aria-pressed={chosenPlace === noLevel} onClick={() => pick(noLevel)}>
            Not sure which level
          </button>
        </div>
        {parts.map((one) => (
          <div key={one.name} role="group" aria-label={`Floors, ${one.name}`}>
            {parts.length > 1 && <p>{one.name}</p>}
            {one.floors.map((level) => (
              <button
                key={level.id}
                type="button"
                aria-pressed={level === floor && chosenPlace !== noLevel}
                aria-label={levelName(level.id)}
                onClick={() => {
                  cancelAnimationFrame(animation.current);
                  setAt({ part: one, floor: level });
                  setView(null);
                  // Who does not know the room still does not know it on another level.
                  if ([here, noLevel].includes(chosenPlace)) onPick(notSureRoom(building, one, level));
                }}
              >
                {level.id}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.onFloor} hidden={chosenPlace === noLevel}>
        <div className={styles.level}>
          <div>
            <p>
              {levelName(floor.id)}
              {parts.length > 1 && `, ${part.name}`}
            </p>
            <p className="hint">Press a room. Use + to read more names.</p>
          </div>
          <div className={styles.zoom} role="group" aria-label="Size of the plan">
            <button type="button" aria-label="Larger" disabled={shown.k >= whole.k * MAX_ZOOM * 0.99} onClick={() => zoom(STEP)}>
              <Sign d="M12 5v14M5 12h14" />
            </button>
            <button type="button" aria-label="Smaller" disabled={shown.k <= whole.k * 1.01} onClick={() => zoom(1 / STEP)}>
              <Sign d="M5 12h14" />
            </button>
          </div>
        </div>
        <div className={styles.plan}>
          <div
            ref={frame}
            className={styles.view}
            data-zoomed={shown.k > whole.k * 1.01 || undefined}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleEnd}
            onPointerCancel={handleEnd}
            onClick={handleClick}
          >
            <svg aria-hidden="true">
              <g transform={`translate(${shown.x} ${shown.y})`}>
                <g transform={`scale(${shown.k})`}>
                  <Shapes floor={floor} chosen={chosen} />
                </g>
                <Labels floor={floor} k={shown.k} chosen={chosen} />
              </g>
            </svg>
          </div>
        </div>
      </div>
      <Chosen value={mine ? value : ""} />
      <div className={styles.onFloor} hidden={chosenPlace === noLevel}>
        <ul className={styles.key}>
          <li><i className={styles.keyRoom} />Room you can choose</li>
          <li><i className={styles.keyOther} />Room without a name</li>
          <li><i className={styles.keyStairs} />Stairs or lift</li>
          <li><i className={styles.keyToilet} />Toilet</li>
        </ul>
        <Places title="On this floor" building={building} chosen={chosenPlace} onPick={pick}>
          <Choice chosen={chosenPlace === here} onClick={() => pick(here)}>Not sure which room</Choice>
          {rows.map(({ index, label }) =>
            index < 0 ? (
              <Choice key="toilet" chosen={chosenPlace === toilet} onClick={() => pick(toilet)}>{label}</Choice>
            ) : (
              <Choice key={places[index]} chosen={index === chosen} onClick={() => chooseInList(index)}>{label}</Choice>
            )
          )}
        </Places>
      </div>
      {others.length > 0 && (
        <Places title="In this building, but not on a plan" building={building} places={others} chosen={chosenPlace} onPick={pick} />
      )}
    </>
  );
}

/** Read aloud when it changes. */
export function Chosen({ value }: { value: string }) {
  return (
    <p role="status" className={value ? styles.chosen : "sr"}>
      {value && `Chosen: ${value}`}
    </p>
  );
}

function Sign({ d }: { d: string }) {
  return (
    <svg className="ic" width={22} height={22} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Choice({ chosen, onClick, children }: { chosen: boolean; onClick: () => void; children: string }) {
  return (
    <li>
      <PlaceButton chosen={chosen} onClick={onClick}>{children}</PlaceButton>
    </li>
  );
}

/** A place that can be chosen and, with a second press, taken away. */
export function PlaceButton({ chosen, onClick, children }: { chosen: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={styles.place} aria-pressed={chosen} onClick={onClick}>
      {chosen && <Icon name="tick" size={18} />}
      {children}
    </button>
  );
}

interface PlacesProps extends Omit<FloorPlanProps, "parts" | "value" | "onOffer"> {
  chosen: string;
  title: string;
  places?: string[];
  children?: React.ReactNode;
}

function Places({ title, building, places = [], chosen, onPick, children }: PlacesProps) {
  return (
    <div className={styles.places}>
      <p>{title}</p>
      <ul aria-label={title}>
        {children}
        {places.map((place) => (
          <Choice key={place} chosen={chosen === place} onClick={() => onPick(place)}>
            {place.replace(`, ${building}`, "")}
          </Choice>
        ))}
      </ul>
    </div>
  );
}
