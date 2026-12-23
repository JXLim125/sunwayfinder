import { CategoryNav } from "@/components/category-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPublicUrl, type PublicQuery } from "../public-query";

/** The same while it loads, so that the category buttons under it keep their place. */
export function ListNote() {
  return <p className="note">Private parts of a photo are covered. Security will ask you to describe the item.</p>;
}

/** The shape of the list while it loads: the heading, the category buttons (when given the query) and one full page of cards. */
export function GreyList({ query }: { query?: PublicQuery } = {}) {
  return (
    <div className="found grey">
      <p role="status" className="sr">
        Loading found items…
      </p>
      <div className="bar">
        <Skeleton shape="block" />
        <ListNote />
      </div>
      {query && <CategoryNav chosen={query.category} href={(category) => `${buildPublicUrl({ ...query, category, page: 1 })}#list`} />}
      <div className="cubbies">
        <Skeleton shape="card" count={12} />
      </div>
    </div>
  );
}
