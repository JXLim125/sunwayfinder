import Link from "@/components/link";
import { ItemPhoto } from "@/components/item-photo";
import { formatDate, isSensitiveCategory } from "@/lib/format";
import { photoOf, titleOf, type PublicItem } from "./public-item";

/** One compartment. `first`: it is on the first screen, so its photo does not wait. Its title is the link, and the press area of the link lies over the whole card (see public.css). */
export function ItemCard({ item, first = false }: { item: PublicItem; first?: boolean }) {
  // The day and the month stay on one line.
  const date = <span className="whitespace-nowrap">{formatDate(item.found_on)}</span>;
  // A private item shows only this one line, with or without a covered photo.
  const secret = isSensitiveCategory(item.category);
  const details = !secret && [item.brand && `Brand: ${item.brand}`, item.description].filter(Boolean).join(". ");

  return (
    <li>
      <ItemPhoto {...photoOf(item)} first={first} />
      <h3>
        <Link href={`/items/${item.ref_no}`}>
          {titleOf(item)}
          {secret && <span>, found at {item.found_place}, {date}</span>}
        </Link>
      </h3>
      {!secret && <p>Found at {item.found_place}, {date}</p>}
      {details && <p className="desc clip">{details}</p>}
      <p className="desc ref">{item.ref_no}</p>
    </li>
  );
}
