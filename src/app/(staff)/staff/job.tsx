import type { ReactNode } from "react";
import Link from "@/components/link";
import { Icon } from "@/components/icon";
import { ItemPhoto } from "@/components/item-photo";
import { OneLine } from "@/components/one-line";
import { itemTitle } from "@/lib/item-title";
import { photoStateOf } from "./items/[id]/item-rules";

/** One kind of work on To do. The first one on the page is green, so there is one clear place to start. */
export function Job({
  id,
  first,
  count,
  title,
  hint,
  children,
}: {
  id: string;
  first: boolean;
  count: number;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className={first ? "job first" : "job"} aria-labelledby={id}>
      <div className="jh">
        <b className="num">{count}</b>
        <div>
          <h2 id={id}>{title}</h2>
          <p>{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** What a row shows of an item. `photo` is the address of the covered copy, when everybody may see it. */
export interface RowItem {
  id: string;
  ref_no: string;
  category: string;
  item_name: string | null;
  colours: string[] | null;
  photo_status: string;
  redacted_path: string | null;
  photo: string | null;
}

export const titleOf = (item: Pick<RowItem, "category" | "item_name" | "colours">) =>
  itemTitle({ category: item.category, itemName: item.item_name, colours: item.colours });

export function formatColours(colours: string[]): string {
  const text = colours.join(", ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Not recorded";
}

/** The covered photo of an item in a list, or the drawing with its words. */
export function Thumb({ item, first }: { item: RowItem; first?: boolean }) {
  return <ItemPhoto size="thumb" src={item.photo} alt="" category={item.category} state={photoStateOf(item)} first={first} />;
}

/** An item as a row of a `ul.rs`. The whole row is the link. */
export function ItemRow({ item, who, note, aside, first }: { item: RowItem; who?: ReactNode; note: string; aside?: string; first?: boolean }) {
  return (
    <li>
      <Link className="r" href={`/staff/items/${item.id}`}>
        <Thumb item={item} first={first} />
        <span>
          <strong>{titleOf(item)}</strong>
          {who && <span>{who}</span>}
          <span>
            <OneLine>{note}</OneLine>
          </span>
        </span>
        {aside && <em>{aside}</em>}
        <Icon name="next" size={20} />
      </Link>
    </li>
  );
}

/** The last row, when a job has more items than it shows. */
export function AllRow({ href, count }: { href: string; count: number }) {
  return (
    <li className="col-span-full">
      <Link className="r" href={href}>
        <span>
          <strong>Show all {count}</strong>
        </span>
        <Icon name="next" size={20} />
      </Link>
    </li>
  );
}
