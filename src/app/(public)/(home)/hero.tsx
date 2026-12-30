"use client";

import { useEffect, useRef, type FormEvent } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { MAX_QUERY, type PublicQuery } from "../public-query";

/** Heading, search and the three students, who look over the edge of the cabinet that comes after it. */
export function Hero({ query, onSearch }: { query: PublicQuery; onSearch: (q: string) => void }) {
  const { q, category, page } = query;
  const form = useRef<HTMLFormElement>(null);
  const list = `${q}\n${category}\n${page}`;
  const shown = useRef(list);

  // The field shows the search of the list, also when a category, a page or Back changes the list while other text stands
  // there. It runs at the press and not again when the list comes, so the person may type on in the meantime. Not at the
  // start either: on a slow phone the person may have typed before the page was ready.
  useEffect(() => {
    if (shown.current === list) return;
    shown.current = list;
    (form.current!.elements.namedItem("q") as HTMLInputElement).value = q;
  }, [list, q]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("q") as HTMLInputElement;
    (document.activeElement as HTMLElement | null)?.blur(); // the keyboard of a phone would lie over the list
    onSearch(input.value.trim());
  }

  return (
    <section className="hero wrap">
      <h1>
        <span>Lost something?</span>{" "}
        <span>
          Check the <em>cabinet</em>.
        </span>
      </h1>
      <p>These items were handed in to campus security. Is one of them yours? Open it and press “This is mine”.</p>
      <form ref={form} id="find" role="search" method="get" action="/#list" onSubmit={submit}>
        <label className="sr" htmlFor="q">
          Search
        </label>
        <Icon name="search" size={26} />
        <SearchInput
          id="q"
          name="q"
          word
          onClear={() => onSearch("")}
          autoComplete="off"
          maxLength={MAX_QUERY}
          defaultValue={q}
          placeholder="Try “library”…"
        />
        {category && <input type="hidden" name="category" value={category} />}
        <Button type="submit">Search</Button>
      </form>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        // They jump once in a tab (jump-once.ts). Without JavaScript nobody can know that, so not again after a search.
        className={q || category || page > 1 ? "peek still" : "peek"}
        src="/art/students-looking-over.svg"
        alt="Three students look over the top of the cabinet"
        width={900}
        height={226}
        fetchPriority="high"
      />
    </section>
  );
}
