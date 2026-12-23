import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import Link from "@/components/link";
import { CategoryIcon } from "@/components/category-icon";
import { Icon } from "@/components/icon";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { daysSinceReceived } from "../dates";
import { Fold } from "../fold";
import { readItems, type StaffItemRow } from "../items-data";
import { ItemRow, titleOf } from "../job";
import { withPhotos } from "../photo-urls";
import { rowsOrThrow, sortLocationsByLabel, type StaffLocation } from "../queries";
import { StaffPage } from "../staff-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireStaff();
  return { title: "Shelf | SunwayFinder" };
}

const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

export default async function ShelfPage() {
  await requireStaff();
  return arrive(<Shape path="/staff/shelf" pressed={null} />, shelfPage());
}

async function shelfPage() {
  const supabase = await createClient();
  const [locationAnswer, items] = await Promise.all([
    supabase.from("locations").select("id, kind, label, active"),
    readItems(),
  ]);
  const locations = rowsOrThrow<StaffLocation>(locationAnswer);
  const activeSlots = sortLocationsByLabel(
    locations.filter((l) => l.kind === "shelf" && l.active)
  );
  const activeBoxes = sortLocationsByLabel(
    locations.filter((l) => l.kind === "box" && l.active)
  );
  // A row of ten slots is one real shelf: "A-07" is on shelf A.
  const shelves = Map.groupBy(activeSlots, (slot) => slot.label.split("-")[0]);

  const itemBySlotId = new Map<number, StaffItemRow>();
  for (const item of items) if (item.slot_id !== null) itemBySlotId.set(item.slot_id, item);
  const itemsByBoxId = Map.groupBy(await withPhotos(items.filter((item) => item.box_id !== null)), (item) => item.box_id);

  const now = new Date();
  const freeSlotCount = activeSlots.filter((slot) => !itemBySlotId.has(slot.id)).length;

  return (
    <StaffPage
      title="Shelf"
      intro={`${freeSlotCount} of ${activeSlots.length} slots are free. Press a slot to open the item.`}
    >
      <section className="panel cab" aria-label="Shelf map">
        {[...shelves].map(([shelf, slots]) => (
          <ul key={shelf} className="shelf" aria-label={`Shelf ${shelf}`}>
            {slots.map((slot) => (
              <li key={slot.id}>
                <Slot label={slot.label} item={itemBySlotId.get(slot.id)} now={now} />
              </li>
            ))}
          </ul>
        ))}
        <ul className="key">
          <li>
            <i className="k-used" />
            In use, with days on the shelf
          </li>
          <li>
            <i className="k-old" />
            30 days or more
          </li>
          <li>
            <i className="k-free" />
            Free
          </li>
        </ul>
      </section>

      <section aria-labelledby="boxes-heading">
        <h2 className="h" id="boxes-heading">
          Boxes
        </h2>
        <div className="bx">
          {activeBoxes.map((box) => {
            const boxItems = itemsByBoxId.get(box.id) ?? [];
            if (boxItems.length === 0) {
              return (
                <div key={box.id} className="fold nil">
                  <p>
                    <Icon name="box" />
                    <span>{box.label}</span>
                    <em>Empty</em>
                  </p>
                </div>
              );
            }
            return (
              <Fold
                key={box.id}
                icon={<Icon name="box" />}
                title={box.label}
                value={`${boxItems.length} ${boxItems.length === 1 ? "item" : "items"}`}
              >
                <ul className="rs">
                  {boxItems.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      note={`${item.ref_no}, ${dayCount(daysSinceReceived(item.received_at, now))}`}
                    />
                  ))}
                </ul>
              </Fold>
            );
          })}
        </div>
      </section>
    </StaffPage>
  );
}

function Slot({ label, item, now }: { label: string; item?: StaffItemRow; now: Date }) {
  if (!item) {
    return (
      <span className="slot free">
        <span>{label}</span>
        <span>Free</span>
      </span>
    );
  }
  const days = daysSinceReceived(item.received_at, now);
  const old = days >= 30;
  const title = titleOf(item);
  return (
    <Link
      className={old ? "slot old" : "slot"}
      aria-label={`Slot ${label} ${days}d, ${item.ref_no}, ${title}, ${dayCount(days)}${old ? ", 30 days or more" : ""}`}
      href={`/staff/items/${item.id}`}
    >
      <span>{label}</span>
      <CategoryIcon category={item.category} />
      <b>{days}d</b>
    </Link>
  );
}
