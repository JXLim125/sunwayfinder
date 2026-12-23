-- Security and admin can delete items and lost reports on the site.
-- A deletion is a mark: the row stays with its cash, moves, claim and log. Only the photos really go.
-- How to call is described at the top of 0001_init.sql.

-- ---------- columns ----------

alter table public.items
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (id),
  add column delete_reason text,
  drop constraint one_place_when_stored,
  add constraint one_place_when_stored check (
    num_nonnulls(slot_id, box_id) = case when status = 'stored' and deleted_at is null then 1 else 0 end),
  -- Without the paths no page, search or link can serve a photo of a deleted item, whoever asks.
  add constraint deleted_is_complete check (case when deleted_at is null then num_nonnulls(deleted_by, delete_reason) = 0
    else num_nonnulls(deleted_by, delete_reason) = 2 and char_length(delete_reason) between 1 and 200
      and num_nonnulls(original_path, redacted_path) = 0 end);

alter table public.lost_reports
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (id),
  add column delete_reason text,
  add constraint deleted_is_complete check (case when deleted_at is null then num_nonnulls(deleted_by, delete_reason) = 0
    else num_nonnulls(deleted_by, delete_reason) = 2 and char_length(delete_reason) between 1 and 200
      and photo_path is null end);

-- Empty only after a deletion: record_claim still refuses a claim without a photo.
alter table public.claims alter column photo_path drop not null;

-- ---------- photos that must leave storage ----------

-- Every path that leaves a row lands here in the same transaction, also a replaced redacted copy.
-- The server erases the file first and the row after it, so whatever is still here has to be tried again.
create table public.photos_to_erase (
  bucket text not null,
  path text not null,
  added_at timestamptz not null default now(),
  primary key (bucket, path)
);

-- A path that is set on a row again leaves the list, else the next round would erase a photo in use.
create function private.list_photo_to_erase() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_path text := to_jsonb(old) ->> tg_argv[1];
  new_path text := to_jsonb(new) ->> tg_argv[1];
begin
  if old_path is distinct from new_path then
    delete from public.photos_to_erase e where e.bucket = tg_argv[0] and e.path = new_path;
    insert into public.photos_to_erase (bucket, path) select tg_argv[0], old_path where old_path is not null on conflict do nothing;
  end if;
  return null;
end $$;

create trigger erase_original after insert or update of original_path on public.items
  for each row execute function private.list_photo_to_erase('originals', 'original_path');
create trigger erase_redacted after insert or update of redacted_path on public.items
  for each row execute function private.list_photo_to_erase('redacted', 'redacted_path');
create trigger erase_claim_photo after insert or update of photo_path on public.claims
  for each row execute function private.list_photo_to_erase('claims', 'photo_path');
create trigger erase_lost_photo after insert or update of photo_path on public.lost_reports
  for each row execute function private.list_photo_to_erase('lost', 'photo_path');

-- ---------- functions that must not see deleted rows ----------
-- `create or replace` keeps the rights. Not changed, because a deleted item never has a slot or a photo path:
-- shortlist_items, set_shelf_size and the full-shelf part of receive_item.

-- Every staff function that works on one item starts here, so all answer item_not_found.
create or replace function private.lock_item(item uuid) returns public.items
language plpgsql set search_path = '' as $$
declare i public.items;
begin
  select * into i from public.items x where x.id = item and x.deleted_at is null for update;
  if not found then
    raise exception 'item_not_found';
  end if;
  return i;
end $$;

create or replace function public.list_public_items(search text default null, category text default null, page int default 1)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date,
  has_photo boolean, brand text, description text)
language sql stable security definer set search_path = '' as $$
  with shown as (
    -- Search reads only these columns, so it can never match a word that the visitor may not see.
    select i.id, i.ref_no, i.category::text as category, i.colours::text[] as colours, i.found_place, i.found_on,
      i.photo_status = 'approved' and not i.sensitive as has_photo,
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

create or replace function public.my_reports()
returns table (kind text, id uuid, ref_no text, category text, colours text[], brand text, description text,
  place text, happened_on date, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select 'found', i.id, i.ref_no, i.category::text, i.colours::text[], i.brand, i.description, i.found_place, i.found_on, case when i.deleted_at is null then i.status::text else 'removed' end, i.created_at
    from public.items i where i.reporter_id = me
    union all
    select 'lost', r.id, r.ref_no, r.category::text, r.colours::text[], r.brand, r.description, r.lost_place, r.lost_on, case when r.deleted_at is null then r.status else 'removed' end, r.created_at
    from public.lost_reports r where r.reporter_id = me
    order by 11 desc;
end $$;

-- ---------- delete ----------

create function public.delete_items(items uuid[], reason text)
returns table (id uuid, ref_no text, original_path text, redacted_path text, claim_photo_path text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  ids uuid[] := array(select distinct u from unnest(delete_items.items) u);
  why text := btrim(delete_items.reason);
  i public.items;
  old_place text;
  done int := 0;
begin
  if coalesce(cardinality(delete_items.items), 0) not between 1 and 50 or array_position(ids, null) is not null then
    raise exception 'bad_items';
  end if;
  if why is null or char_length(why) not between 1 and 200 then
    raise exception 'bad_reason';
  end if;
  -- The same lock as receive, move and claim: a slot is freed while none of them runs.
  lock table public.locations in share row exclusive mode;
  for i in select * from public.items x where x.id = any (ids) and x.deleted_at is null order by x.id for update loop
    done := done + 1;
    select c.photo_path into claim_photo_path from public.claims c where c.item_id = i.id;
    select l.label into old_place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
    update public.items x set deleted_at = now(), deleted_by = me, delete_reason = why,
      slot_id = null, box_id = null, original_path = null, redacted_path = null, photo_status = 'none'
    where x.id = i.id;
    update public.claims c set photo_path = null where c.item_id = i.id;
    if old_place is not null then
      insert into public.movements (item_id, from_label, reason, moved_by) values (i.id, old_place, 'deleted', me);
    end if;
    perform private.log('delete_items', i.id, i.ref_no || coalesce(' from ' || old_place, '') || ': ' || why);
    id := i.id;
    ref_no := i.ref_no;
    original_path := i.original_path;
    redacted_path := i.redacted_path;
    return next;
  end loop;
  -- One missing or already deleted item undoes all of them.
  if done <> cardinality(ids) then
    raise exception 'item_not_found';
  end if;
end $$;

create function public.delete_lost_reports(reports uuid[], reason text)
returns table (id uuid, ref_no text, photo_path text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  ids uuid[] := array(select distinct u from unnest(reports) u);
  why text := btrim(delete_lost_reports.reason);
  r public.lost_reports;
  done int := 0;
begin
  if coalesce(cardinality(reports), 0) not between 1 and 50 or array_position(ids, null) is not null then
    raise exception 'bad_reports';
  end if;
  if why is null or char_length(why) not between 1 and 200 then
    raise exception 'bad_reason';
  end if;
  for r in select * from public.lost_reports x where x.id = any (ids) and x.deleted_at is null order by x.id for update loop
    done := done + 1;
    update public.lost_reports x set deleted_at = now(), deleted_by = me, delete_reason = why, photo_path = null where x.id = r.id;
    perform private.log('delete_lost_reports', null, r.ref_no || ': ' || why);
    id := r.id;
    ref_no := r.ref_no;
    photo_path := r.photo_path;
    return next;
  end loop;
  if done <> cardinality(ids) then
    raise exception 'report_not_found';
  end if;
end $$;

-- ---------- access rules ----------
-- Only admin reads deleted rows and what belongs to them.

alter policy read_staff on public.items using (
  (select private.my_role()) = 'admin' or ((select private.my_role()) = 'security' and deleted_at is null));
alter policy read_own_or_staff on public.lost_reports using (
  (select private.my_role()) = 'admin' or (deleted_at is null
    and ((select private.my_role()) = 'security' or ((select private.my_role()) = 'member' and reporter_id = (select auth.uid())))));
alter policy read_staff on public.movements using (
  (select private.my_role()) = 'admin' or ((select private.my_role()) = 'security'
    and exists (select from public.items i where i.id = item_id and i.deleted_at is null)));
alter policy read_staff on public.cash_records using (
  (select private.my_role()) = 'admin' or ((select private.my_role()) = 'security'
    and exists (select from public.items i where i.id = item_id and i.deleted_at is null)));
alter policy read_staff on public.claims using (
  (select private.my_role()) = 'admin' or ((select private.my_role()) = 'security'
    and exists (select from public.items i where i.id = item_id and i.deleted_at is null)));

-- No policy on purpose: no login reads this table, only the server key.
alter table public.photos_to_erase enable row level security;
revoke all on public.photos_to_erase from public, anon, authenticated, service_role;
grant select, delete on public.photos_to_erase to service_role;

revoke all on function private.list_photo_to_erase() from public;
revoke all on function public.delete_items(uuid[], text), public.delete_lost_reports(uuid[], text)
  from public, anon, authenticated, service_role;
grant execute on function public.delete_items(uuid[], text), public.delete_lost_reports(uuid[], text) to authenticated;
