export interface SkeletonProps {
  /** line: text. block: a picture or a button. card: a compartment with its two lines. row: a tile and two lines. */
  shape?: "line" | "block" | "card" | "row";
  /** Any CSS size. A block needs a height. */
  width?: string;
  height?: string;
  count?: number;
  className?: string;
}

/**
 * The grey shape of something that still loads. It fades, and a screen reader hears nothing of it,
 * so the page also needs a `<p role="status" className="sr">Loading…</p>`.
 */
export function Skeleton({ shape = "line", width, height, count = 1, className = "" }: SkeletonProps) {
  return Array.from({ length: count }, (_, index) => (
    <div
      key={index}
      className={[shape === "line" || shape === "block" ? `sk ${shape}` : `sk-${shape}`, className].filter(Boolean).join(" ")}
      style={{ width, height }}
      aria-hidden="true"
    >
      {shape === "card" && (
        <>
          <i className="sk block" />
          <i className="sk line" />
          <i className="sk line" />
        </>
      )}
      {shape === "row" && (
        <>
          <i className="sk block" />
          <span>
            <i className="sk line" />
            <i className="sk line" />
          </span>
        </>
      )}
    </div>
  ));
}
