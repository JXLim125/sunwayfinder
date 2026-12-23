-- Private items: a wallet, phone or laptop may show a photo of its outside after
-- approval. Cards and keys never do. Brand and description of all five stay private.
-- How to call is described at the top of 0001_init.sql.
-- Nothing becomes public by this file: until now no private item could have an approved photo.

-- ---------- category and columns ----------

alter domain public.item_category drop constraint bad_category;
alter domain public.item_category add constraint bad_category check (value in (
  'wallet', 'card', 'phone', 'keys', 'laptop', 'earphones', 'glasses', 'watch', 'bag', 'bottle', 'mug', 'clothing',
  'shoes', 'electronics', 'umbrella', 'jewellery', 'stationery', 'other'));

alter table public.items drop constraint approved_photo_is_safe;
alter table public.items alter column sensitive set expression as (category in ('wallet', 'card', 'phone', 'keys', 'laptop'));
alter table public.items
  add column photo_never boolean not null generated always as (category in ('card', 'keys')) stored,
  add constraint approved_photo_is_safe check (photo_status <> 'approved' or (redacted_path is not null and not photo_never));

-- ---------- changed functions ----------
-- `create or replace` keeps the rights.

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
  limit 24 offset (greatest(coalesce(list_public_items.page, 1), 1)::bigint - 1) * 24
$$;

create or replace function public.decide_photo(item uuid, decision text, redacted_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
begin
  if decision is null or decision not in ('approved', 'hidden') then
    raise exception 'bad_decision';
  end if;
  -- Waits for a review that is being saved, and then reads the copy it saved.
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  if i.photo_status = 'none' then
    raise exception 'no_photo';
  end if;
  if decision = 'approved' then
    if i.photo_never then
      raise exception 'sensitive_item';
    end if;
    if i.redacted_path is null then
      raise exception 'no_redacted_copy';
    end if;
    if decide_photo.redacted_path is distinct from i.redacted_path then
      raise exception 'copy_changed';
    end if;
  end if;
  update public.items x set photo_status = decision::public.photo_status where x.id = item;
  perform private.log('decide_photo', item, i.ref_no || ' ' || decision);
end $$;

create or replace function public.correct_category(item uuid, category text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  now_sensitive boolean;
  now_never boolean;
  code text;
begin
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  if i.category = correct_category.category then
    raise exception 'same_category';
  end if;
  -- Two steps, because the table works out `sensitive` and `photo_never`, and refuses an approved card or keys.
  update public.items x set
    category = coalesce(correct_category.category, ''),
    photo_status = case when i.photo_status = 'approved' then 'pending' else i.photo_status end
  where x.id = item returning x.sensitive, x.photo_never into now_sensitive, now_never;
  update public.items x set
    photo_status = case
      when i.photo_status = 'approved' and now_never then 'hidden'
      when i.photo_status = 'approved' and now_sensitive then 'pending'
      when i.sensitive and not now_sensitive and i.photo_status <> 'none' then 'pending'
      else i.photo_status end,
    -- The copy was made and looked at under the rules for ordinary items. Without it, a page that was open
    -- before this change cannot approve it: staff make a new copy and see the question about the outside.
    redacted_path = case when now_sensitive and not i.sensitive then null else i.redacted_path end,
    redaction_boxes = case when now_sensitive and not i.sensitive then null else i.redaction_boxes end
  where x.id = item;
  perform private.log('correct_category', item, i.ref_no || ' from ' || i.category || ' to ' || correct_category.category);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
end $$;

-- Dropped first, because it returns one column more.
drop function public.shortlist_items(jsonb, int);
create function public.shortlist_items(tags jsonb, "limit" int default 10)
returns table (id uuid, ref_no text, category text, sensitive boolean, photo_never boolean, colours text[], brand text, found_place text,
  found_on date, photo_status text, original_path text, redacted_path text, score int)
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := shortlist_items.tags;
begin
  if q is null then
    raise exception 'bad_tags';
  end if;
  perform private.check_tags(q);
  return query
    select i.id, i.ref_no, i.category::text, i.sensitive, i.photo_never, i.colours::text[],
      case when not i.sensitive and i.photo_status <> 'pending' then i.brand end,
      i.found_place, i.found_on, i.photo_status::text, i.original_path::text, i.redacted_path::text, s.points
    from public.items i
    -- An item whose AI tags failed is scored on what the reporter filled in.
    cross join lateral (select coalesce(i.tags, jsonb_build_object('category', i.category, 'colours', i.colours,
      'brand_or_text', i.brand, 'features', array_remove(array[i.description], null))) as t) x
    cross join lateral (select (
      case when q ->> 'category' = x.t ->> 'category' then 5 else 0 end
      + 2 * (select count(*) from jsonb_array_elements_text(q -> 'colours') c where x.t -> 'colours' ? c)
      + least(6, (select count(*) from unnest(private.tag_words(q)) w where w = any (private.tag_words(x.t))))
    )::int as points) s
    where i.status = 'stored' and i.original_path is not null
    order by s.points desc, i.received_at desc, i.ref_no desc
    limit least(greatest(coalesce("limit", 10), 1), 50);
end $$;

-- ---------- new function ----------

create function public.set_item_photo(item uuid, photo_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  code text;
begin
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  -- The same path again is the same form sent twice. It must not throw away a copy made since.
  if i.original_path = photo_path then
    raise exception 'photo_used';
  end if;
  -- Copy, boxes and tags describe the old photo. Its files go to photos_to_erase by trigger.
  update public.items x set original_path = coalesce(photo_path, ''), redacted_path = null, redaction_boxes = null,
    tags = null, photo_status = 'pending'
  where x.id = item;
  perform private.log('set_item_photo', item, i.ref_no || case when i.original_path is null then ' photo added' else ' photo replaced' end);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

revoke all on function public.set_item_photo(uuid, text), public.shortlist_items(jsonb, int)
  from public, anon, authenticated, service_role;
grant execute on function public.set_item_photo(uuid, text) to authenticated;
grant execute on function public.shortlist_items(jsonb, int) to service_role;
