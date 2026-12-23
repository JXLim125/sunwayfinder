import type { ReactNode, Ref } from "react";
import { Icon } from "@/components/icon";
import { bodyIdOf, type FoldSection, type useFold } from "./section-fold";

/** One part of My reports that opens and closes: the title is the whole closed box, the content stands inside it. */
export function FoldBox({
  section,
  fold,
  title,
  count,
  badge,
  buttonRef,
  children,
}: {
  section: FoldSection;
  fold: ReturnType<typeof useFold>;
  title: string;
  count: number;
  badge?: ReactNode;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  const bodyId = bodyIdOf(section);
  return (
    <section className={`panel mr-box mr-${section}`} aria-labelledby={`${section}-heading`}>
      <h2 id={`${section}-heading`}>
        <button
          type="button"
          ref={buttonRef}
          className="mr-fold-btn"
          aria-expanded={fold.open}
          aria-controls={bodyId}
          onClick={fold.toggle}
        >
          <span className="mr-fold-t">
            <span>
              {title} <span className="mr-fold-n">({count})</span>
            </span>
            {badge}
          </span>
          <Icon name="down" size={22} className="mr-fold-ic" />
        </button>
      </h2>
      <div
        id={bodyId}
        className="mr-fold-body"
        data-closed={fold.open ? undefined : ""}
        data-animate={fold.ready ? "" : undefined}
        inert={fold.inert}
      >
        <div>{children}</div>
      </div>
    </section>
  );
}
