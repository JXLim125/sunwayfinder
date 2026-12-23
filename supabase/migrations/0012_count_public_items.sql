/*
Version 4: the home list says "Page 2 of 4".
No table, column or old argument changes. The general rules of HOW TO CALL are at the top of 0001_init.sql, 0006_version2.sql and
0009_version3.sql. Only what is new or different is here. Apply after 0009. Nothing here depends on 0010 or 0011.

NEW, ANYONE (anon and authenticated)
  count_public_items(search text = null, category text = null)   one row: count_public_items int
    How many rows list_public_items gives over all its pages for the same search and category. 12 on a page, so the pages are
    ceil(count / 12), at least 1. photos_all changes only columns, never which rows, so it is not an argument here.

CHANGED
  list_public_items: the same arguments, rows and order as in 0006. Its filter is now private.public_found, which the count uses too,
    so the list and the count can never differ. A later file that changes the filter changes private.public_found.
*/

-- What the public list shows for a search and a category, in no order and without pages.
create function private.public_found(search text, category text, photos_all boolean)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date, has_photo boolean,
  brand text, description text, item_name text, photo_state text, received_at timestamptz)
language sql stable set search_path = '' as $$
  with wanted as materialized (select private.search_patterns(public_found.search) as patterns)
  select i.id, i.ref_no, i.category, i.colours, i.found_place, i.found_on, i.has_photo, i.brand, i.description, i.item_name,
    i.photo_state, i.received_at
  from private.public_items(coalesce(public_found.photos_all, false)) i, wanted
  where (nullif(public_found.category, '') is null or i.category = public_found.category)
    and not exists (select from unnest(wanted.patterns) p where i.words !~ p)
$$;

-- 0006: the filter moved to private.public_found.
create or replace function public.list_public_items(search text default null, category text default null, page int default 1, photos_all boolean default false)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date,
  has_photo boolean, brand text, description text, item_name text, photo_state text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.ref_no, i.category, i.colours, i.found_place, i.found_on, i.has_photo, i.brand, i.description, i.item_name, i.photo_state
  from private.public_found(list_public_items.search, list_public_items.category, list_public_items.photos_all) i
  order by i.received_at desc, i.ref_no desc
  limit 12 offset (greatest(coalesce(list_public_items.page, 1), 1)::bigint - 1) * 12
$$;

create function public.count_public_items(search text default null, category text default null)
returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from private.public_found(count_public_items.search, count_public_items.category, false)
$$;

-- ---------- rights ----------

revoke all on function private.public_found(text, text, boolean) from public;
revoke all on function public.count_public_items(text, text) from public, anon, authenticated, service_role;
grant execute on function public.count_public_items(text, text) to anon, authenticated;
