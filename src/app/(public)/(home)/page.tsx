import { Suspense } from "react";
import { arrive } from "@/components/arrive";
import { CategoryNav, categoryGroup } from "@/components/category-nav";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Pager, type PagerProps } from "@/components/ui/pager";
import { createClient } from "@/lib/supabase/server";
import { ItemCard } from "../item-card";
import type { PublicItem } from "../public-item";
import { buildPublicUrl, parsePublicSearchParams, type PublicQuery, type RawSearchParams } from "../public-query";
import { ListNote } from "./grey-list";
import { ListHeading } from "./list-heading";
import { ListShape } from "./list-shape";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 12;

export default async function PublicHomePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const query = parsePublicSearchParams(await searchParams);
  return arrive(<ListShape query={query} />, foundItems(query));
}

async function readList({ q, category }: PublicQuery, page: number): Promise<PublicItem[] | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("list_public_items", { search: q || null, category, page, photos_all: true });
    return !error && Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** How many items the list has over all its pages, or null when that is not known. */
async function readCount({ q, category }: PublicQuery): Promise<number | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("count_public_items", { search: q || null, category });
    return !error && typeof data === "number" ? data : null;
  } catch {
    return null;
  }
}

/** The heading of an empty list. */
function nothing({ q, category, page }: PublicQuery) {
  if (page > 1) return `Nothing on page ${page}`;
  if (!q && !category) return "No found items yet";
  return ["Nothing found", q && `for “${q}”`, category && `in ${categoryGroup(category)}`].filter(Boolean).join(" ");
}

async function foundItems(query: PublicQuery) {
  const currentUrl = buildPublicUrl(query);

  const [answer, total] = await Promise.all([readList(query, query.page), readCount(query)]);
  const items = answer ?? [];
  const loadError = answer === null;
  const pager: PagerProps = {
    label: "Pages of found items",
    page: query.page,
    // Without the count, a full page may have a next one, and LastCheck asks.
    ...(total === null ? { hasNext: items.length >= PAGE_SIZE } : { pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }),
    href: (page) => `${buildPublicUrl({ ...query, page })}#list`,
  };

  const heading = loadError
    ? "Found items"
    : items.length > 0
      ? `${items.length} ${items.length === 1 ? "item" : "items"} on this page`
      : nothing(query);

  return (
    <div className="found">
      <div className="bar">
        <ListHeading at={currentUrl}>{heading}</ListHeading>
        <ListNote />
      </div>
      <CategoryNav chosen={query.category} href={(category) => `${buildPublicUrl({ ...query, category, page: 1 })}#list`} />
      <div>
        {loadError ? (
          <div className="nothing">
            <Alert variant="error" title="Could not load found items">
              <p>We could not reach the item list right now. Please try again.</p>
              <Button href={currentUrl} variant="secondary" size="sm">
                Try again
              </Button>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <div className="nothing">
            {currentUrl === "/" ? (
              <p>Items handed in to the campus security office will appear here once they are received.</p>
            ) : (
              <>
                <p>
                  {query.page > 1
                    ? "The list is shorter than that. Clear goes back to its start."
                    : query.q
                      ? "Try another word, for example the colour or the place."
                      : "Try another category, or clear this one to see every item."}
                </p>
                <div className="row">
                  <Button href="/">Clear</Button>
                  <Button href="/report?kind=lost" variant="secondary">
                    Report a lost item
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            {/* A new list each time: an item that is in both lists would else be seen jumping to its new place */}
            <ul key={currentUrl} className="cubbies">
              {items.map((item, index) => (
                <ItemCard key={item.id} item={item} first={index < 8} />
              ))}
            </ul>

            {/* The items do not wait for the question if there are more. It is nearly always yes. */}
            <Suspense key={`pages ${currentUrl}`} fallback={<Pager {...pager} />}>
              {total === null && pager.hasNext ? <LastCheck {...pager} next={readList(query, query.page + 1)} /> : <Pager {...pager} />}
            </Suspense>
          </>
        )}
      </div>
    </div>
  );
}

/** Only a clear "nothing there" takes "Next" away. After an error it stays. */
async function LastCheck({ next, ...pager }: PagerProps & { next: Promise<PublicItem[] | null> }) {
  return <Pager {...pager} hasNext={(await next)?.length !== 0} />;
}
