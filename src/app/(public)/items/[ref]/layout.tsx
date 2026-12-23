import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ItemPhoto } from "@/components/item-photo";
import { swatchOf } from "@/lib/colours";
import { formatCategory, formatDate } from "@/lib/format";
import { photoOf, titleOf } from "../../public-item";
import { BackToList } from "./back-to-list";
import { readItem } from "./read-item";

interface Props {
  params: Promise<{ ref: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await readItem((await params).ref);
  return { title: `${item ? `${titleOf(item)}, ${item.ref_no}` : "Item not found"} | SunwayFinder` };
}

// The item stands in the layout and not in the page: it is loaded ahead with the link, and an item that is gone
// gets its 404 status, because nothing was sent yet. The page below knows the person, and may load later.
export default async function ItemLayout({ params, children }: Props & { children: ReactNode }) {
  const item = await readItem((await params).ref);
  if (!item) notFound();

  return (
    <div className="wrap item-page">
      <BackToList />
      <ItemPhoto {...photoOf(item)} size="large" />
      <div className="item-about">
        <h1>{titleOf(item)}</h1>
        <dl className="facts">
          <div className="full">
            <dt>Found at</dt>
            <dd>{item.found_place}</dd>
          </div>
          <div>
            <dt>Found on</dt>
            <dd>{formatDate(item.found_on, { includeYear: true })}</dd>
          </div>
          <div>
            <dt>Reference</dt>
            <dd className="tabular-nums">{item.ref_no}</dd>
          </div>
          {item.colours.length > 0 && (
            <div className="full">
              <dt>{item.colours.length === 1 ? "Colour" : "Colours"}</dt>
              <dd className="dots">
                {item.colours.map((colour) => (
                  <span key={colour}>
                    <i style={{ background: swatchOf(colour) ?? undefined }} />
                    {formatCategory(colour)}
                  </span>
                ))}
              </dd>
            </div>
          )}
          {item.brand && (
            <div className="full">
              <dt>Brand</dt>
              <dd>{item.brand}</dd>
            </div>
          )}
          {item.description && (
            <div className="full">
              <dt>Description</dt>
              <dd>{item.description}</dd>
            </div>
          )}
        </dl>
        {!item.brand && !item.description && (
          <p className="mut">Security will ask you for details that are not on this page.</p>
        )}
        {children}
      </div>
    </div>
  );
}
