import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import Link from "@/components/link";
import { CategoryNav } from "@/components/category-nav";
import { Filters } from "@/components/filters";
import { OneLine } from "@/components/one-line";
import { SearchForm } from "@/components/search-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Pager, pageOf } from "@/components/ui/pager";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { BUILDINGS, buildingOf } from "@/lib/places";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES, type Category } from "@/lib/types";
import { DeleteList, SelectRow, type DeleteTarget } from "../delete-dialog";
import { isOld, readItems, readRequests, type StaffItemRow } from "../items-data";
import { Thumb, titleOf } from "../job";
import { withPhotos } from "../photo-urls";
import { OrderLinks } from "../order-links";
import { firstParam, inOrder, LATEST, listUrl, matchesSearch, rowsOrThrow } from "../queries";
import { StaffPage } from "../staff-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireStaff();
  return { title: "All items | SunwayFinder" };
}

const PATH = "/staff/items";
const PAGE_SIZE = 10;

const STATUS_LABELS = { reported: "Reported", stored: "Stored", claimed: "Claimed" };
const STATUS_FILTERS = { reported: "Reported", stored: "Stored", old: "90 days or more", claimed: "Claimed" };

const OTHER_PLACE = "Outside and other";

function deleteTarget(item: StaffItemRow, cash: number | null, asked: boolean): DeleteTarget {
  return {
    id: item.id,
    refNo: item.ref_no,
    title: titleOf(item),
    open: item.status !== "claimed",
    asked,
    cash,
  };
}

export default async function AllItemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff();
  return arrive(<Shape path="/staff/items" pressed={null} />, itemsPage(await searchParams));
}

async function itemsPage(params: Record<string, string | string[] | undefined>) {
  const q = firstParam(params.q);
  // A value that the page does not offer is no filter, so the list always matches what the page shows.
  const oneOf = (name: string, allowed: readonly string[]) => {
    const value = firstParam(params[name]);
    return allowed.includes(value) ? value : "";
  };
  const status = oneOf("status", Object.keys(STATUS_FILTERS));
  const category = oneOf("category", CATEGORIES) as Category | "";
  const place = oneOf("place", BUILDINGS);
  const latest = firstParam(params.order) === LATEST;
  const filters = { q, status, category, place, latest };

  const supabase = await createClient();
  const [locationAnswer, allItems, requests] = await Promise.all([
    supabase.from("locations").select("id, label"),
    readItems(),
    readRequests(),
  ]);
  const locationLabelById = new Map(
    rowsOrThrow<{ id: number; label: string }>(locationAnswer).map((row) => [row.id, row.label])
  );
  // All filters but the category, for the counts on the category buttons.
  const inFilters = allItems.filter(
    (item) =>
      (!status || (status === "old" ? isOld(item) : item.status === status)) &&
      (!place || (buildingOf(item.found_place) ?? OTHER_PLACE) === place) &&
      matchesSearch(
        [
          item.ref_no,
          item.category,
          item.item_name,
          ...(item.colours ?? []),
          item.brand,
          item.found_place,
          STATUS_LABELS[item.status],
          locationLabelById.get(item.slot_id ?? item.box_id ?? 0),
        ],
        q
      )
  );

  const counts: Partial<Record<Category | "all", number>> = { all: inFilters.length };
  for (const name of CATEGORIES) counts[name] = inFilters.filter((item) => item.category === name).length;
  const filteredItems = category ? inFilters.filter((item) => item.category === category) : inFilters;
  const { page, pages, from, to } = pageOf(params.page, filteredItems.length, PAGE_SIZE);
  const rows = inOrder(filteredItems, (item) => item.created_at, latest).slice(from, to);
  const askedFor = new Set(requests.map((request) => request.item_id));

  // Newest last, so that the newest amount of each item stays in the map.
  const [pagedItems, cashAnswer] = await Promise.all([
    withPhotos(rows),
    supabase
      .from("cash_records")
      .select("item_id, amount")
      .in("item_id", rows.map((item) => item.id))
      .order("recorded_at")
      .order("id"),
  ]);
  const cashById = new Map(
    rowsOrThrow<{ item_id: string; amount: number }>(cashAnswer).map((row) => [row.item_id, Number(row.amount)])
  );

  return (
    <StaffPage
      title="All items"
      intro={`${filteredItems.length} ${filteredItems.length === 1 ? "item" : "items"}. Tick items to delete them.`}
      action={<OrderLinks latest={latest} byReport href={(turned) => listUrl(PATH, { ...filters, latest: turned })} />}
    >
      <SearchForm
        // The fields are filled once, so a new address needs new fields.
        key={JSON.stringify(filters)}
        action={PATH}
        className="tools items-t"
      >
        {category && <input type="hidden" name="category" value={category} />}
        {latest && <input type="hidden" name="order" value={LATEST} />}
        <Field
          className="grow"
          label="Search"
          name="q"
          type="search"
          autoComplete="off"
          defaultValue={q}
          placeholder="Ref, item, place…"
        />
        <Button type="submit" className="near">
          Search
        </Button>
        <Filters count={(status ? 1 : 0) + (place ? 1 : 0)}>
          <Select
            label="Status"
            name="status"
            defaultValue={status}
            options={[
              { value: "", label: "All statuses" },
              ...Object.entries(STATUS_FILTERS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <Select
            label="Place"
            name="place"
            defaultValue={place}
            options={[{ value: "", label: "All places" }, ...BUILDINGS.map((name) => ({ value: name, label: name }))]}
          />
          <Button type="submit">Search</Button>
        </Filters>
        {(q || status || category || place) && (
          <Button href={listUrl(PATH, { latest })} variant="secondary" data-clear>
            Clear
          </Button>
        )}
      </SearchForm>

      <div id="list">
        <CategoryNav
          chosen={category || null}
          href={(name) => listUrl(PATH, { ...filters, category: name ?? "" })}
          counts={counts}
        />

        <section className="panel" aria-label="Items">
          <DeleteList
            // A new list starts with no ticks and no old message. The page is the one in the address: when the
            // last page is deleted, the list moves to the page before it and the message must stay.
            key={JSON.stringify([filters, firstParam(params.page)])}
            kind="items"
            targets={pagedItems.map((item) => deleteTarget(item, cashById.get(item.id) ?? null, askedFor.has(item.id)))}
          >
            {pagedItems.length === 0 ? (
              <EmptyState
                plain
                title="No matching items"
                description="Try a different word, or clear the search."
              />
            ) : (
              <table className="items">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr">Select</span>
                    </th>
                    <th scope="col">Item</th>
                    <th scope="col">Reported</th>
                    <th scope="col">Slot or box</th>
                    <th scope="col">Status</th>
                    <th scope="col">Found at</th>
                    <th scope="col">Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedItems.map((item, index) => (
                    <tr key={item.id} data-status={item.status}>
                      <td className="tk">
                        <SelectRow id={item.id} refNo={item.ref_no} />
                      </td>
                      <th scope="row">
                        <Link href={`/staff/items/${item.id}`}>
                          <Thumb item={item} first={index < 6} />
                          <span>
                            <span>{titleOf(item)}</span>
                            {item.brand && (
                              <>
                                {" "}
                                <span className="mut">{item.brand}</span>
                              </>
                            )}
                          </span>
                        </Link>
                      </th>
                      <td data-l="Reported">{formatDate(item.created_at)}</td>
                      <td className="at">
                        {item.slot_id || item.box_id ? (
                          <b className="loc">{locationLabelById.get(item.slot_id ?? item.box_id!)}</b>
                        ) : (
                          <span className="mut">
                            <span aria-hidden="true">–</span>
                            <span className="sr">No slot or box</span>
                          </span>
                        )}
                      </td>
                      <td data-l="Status">
                        <span className={`where s-${item.status}`}>{STATUS_LABELS[item.status]}</span>
                      </td>
                      <td data-l="Found at">
                        <OneLine>{item.found_place}</OneLine>
                      </td>
                      <td data-l="Ref">{item.ref_no}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </DeleteList>
          <Pager
            label="Item pages"
            page={page}
            pages={pages}
            href={(n) => `${listUrl(PATH, { ...filters, page: n })}#list`}
          />
        </section>
      </div>
    </StaffPage>
  );
}
