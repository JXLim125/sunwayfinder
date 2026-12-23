-- 12 items on a page of the public list, not 24: short lists on a phone (wish of the user).
-- Only the last line of the function differs from 0004. `create or replace` keeps the rights.

create or replace function public.list_public_items(search text default null, category text default null, page int default 1)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date,
  has_photo boolean, brand text, description text)
language sql stable security definer set search_path = '' as $$
  with shown as (
    -- Search reads only these columns, so it can never match a word that the visitor may not see.
    select i.id, i.ref_no, i.category::text as category, i.colours::text[] as colours, i.found_place, i.found_on,
      i.photo_status = 'approved' and not i.photo_never as has_photo,
      case when not i.sensitive and i.photo_status <> 'pending' then i.brand end as brand,
      case when not i.sensitive and i.photo_status <> 'pending' then i.description end as description,
      i.received_at
    from public.items i
    where i.status = 'stored' and i.deleted_at is null
  )
  select s.id, s.ref_no, s.category, s.colours, s.found_place, s.found_on, s.has_photo, s.brand, s.description
  from shown s
  where (nullif(list_public_items.category, '') is null or s.category = list_public_items.category)
    and not exists (
      select from regexp_split_to_table(lower(btrim(left(coalesce(list_public_items.search, ''), 100))), '\s+') w
      where position(w in lower(concat_ws(' ', s.ref_no, s.category, array_to_string(s.colours, ' '), s.found_place, s.brand, s.description))) = 0)
  order by s.received_at desc, s.ref_no desc
  limit 12 offset (greatest(coalesce(list_public_items.page, 1), 1)::bigint - 1) * 12
$$;
