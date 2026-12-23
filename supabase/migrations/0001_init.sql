/*
CampusFinder: tables, access rules, functions, start data.
This comment describes all functions as they are after the later files: 0002_photo_and_category.sql (new
decide_photo, adds correct_category), 0003_delete.sql (adds delete_items and delete_lost_reports),
0004_private_items.sql (category laptop, photo_never, adds set_item_photo) and 0005_page_size.sql.
Private items (items.sensitive): wallet, card, phone, keys, laptop. Brand and description are never public.
Never a photo (items.photo_never): card, keys. A wallet, phone or laptop shows its photo after approval.
0006_version2.sql changes and adds much, and so does 0009_version3.sql. READ THEIR TOPS TOO: the newest one is right.

HOW TO CALL
  supabase.rpc('receive_item', { item, cash, slot })   argument names are exactly as below.
  "Returns rows" means an array: add .single() where one row is promised.
  A refusal is an error whose `message` is only the code (`slot_taken`). Never show other messages.
  Calling a function without the right to it gives error code 42501, not a short code.
  numeric and date come back as in the API: number, and 'YYYY-MM-DD'.
  slot and box are `locations.id` numbers, not labels.
  Every function below that needs a login can answer `not_allowed` (no session, no profile, wrong role).

CALLER: ANYONE (session client)
  list_public_items(search text = null, category text = null, page int = 1)
    rows: id uuid, ref_no text, category text, colours text[], found_place text, found_on date,
          has_photo bool, brand text|null, description text|null
    has_photo can be true for a wallet, phone or laptop; brand and description are then still null.
    12 rows a page, last received first. A full page means there may be a next one. No error codes.

CALLER: MEMBER AND UP (session client)
  create_found_report(category text, colours text[], brand text, description text,
                      found_place text, found_on date, photo_path text = null)
  create_lost_report (category text, colours text[], brand text, description text,
                      lost_place text, lost_on date, photo_path text = null)
    one row: id uuid, ref_no text
    photo_path: path in bucket `originals` (found) or `lost` (lost)
    Limits: brand 60, description 500, place 1 to 100 characters. Date 2020-01-01 to today.
    colours: at most 5, only: black white grey silver red pink orange yellow green blue navy purple
             brown beige clear gold  
    errors: bad_category bad_colours bad_brand bad_description bad_place bad_date bad_photo_path photo_used
  my_reports()
    rows: kind 'found'|'lost', id uuid, ref_no, category, colours, brand, description, place text,
          happened_on date, status 'reported'|'stored'|'claimed' or 'open'|'closed', created_at. Newest first.
          Both kinds: status 'removed' when staff deleted it.

CALLER: SECURITY, ADMIN (session client)
  receive_item(item uuid, cash numeric, slot int, evict_to_box int = null)
    one row: slot_label text, evicted_ref_no text|null, evicted_to text|null
    Free slot left: `slot` is the free slot, no evict_to_box.
    Shelf full:     `slot` is the slot of the oldest item (lowest received_at, then ref_no, of the items
                    with a slot_id) and evict_to_box is a box. If another item is the oldest by now the
                    answer is oldest_changed: load again and let staff confirm the new one.
    errors: item_not_found already_received cash_required bad_amount slot_required bad_slot slot_taken
            shelf_full shelf_not_full oldest_changed bad_box
  move_to_box(item uuid, box int)                       returns nothing; also moves from box to box
    errors: item_not_found not_stored bad_box already_there
  correct_cash(item uuid, amount numeric, reason text)  returns nothing; reason 1 to 200 characters
    errors: item_not_found not_received bad_amount bad_reason
  save_photo_review(item uuid, tags jsonb, boxes jsonb, redacted_path text)   returns nothing
    null leaves a value as it is. New boxes or a new redacted_path put photo_status back to pending.
    tags {category, colours[], brand_or_text|null, features[]}; boxes [{x, y, width, height}], each 0 to 1
    errors: item_not_found already_claimed no_photo bad_tags bad_boxes bad_photo_path photo_used
  set_item_photo(item uuid, photo_path text)            returns nothing; adds or replaces the original
    photo_path: a new file in bucket `originals`. For reported and stored items, with or without a photo before.
    photo_status becomes pending, and redacted copy, boxes and tags are cleared: run the AI again after it.
    So brand and description of an ordinary item leave the public list until the next decide_photo.
    The old files go to photos_to_erase.
    An AI run on the old photo may still be busy: before its save_photo_review, check that items.original_path
    is still the photo that it read, else throw its result away.
    errors: item_not_found already_claimed bad_photo_path photo_used (also when it is the current path)
  decide_photo(item uuid, decision text, redacted_path text = null)   returns nothing
    decision 'approved'|'hidden'. For 'approved', redacted_path is the items.redacted_path of the copy that
    was on the screen, not one read again on submit. If another copy was saved since, the answer is
    copy_changed: show the new copy and ask again. So every copy needs its own path. Ignored for 'hidden'.
    sensitive_item: a card or keys. For a wallet, phone or laptop the page asks "only the outside" first; the
    database does not know that answer.
    errors: bad_decision item_not_found already_claimed no_photo sensitive_item no_redacted_copy copy_changed
  correct_category(item uuid, category text)            returns nothing; not for claimed items
    To a private category: brand and description leave the public list. An approved photo becomes hidden for
    card and keys, pending for wallet, phone and laptop, also when the item was private before.
    An ordinary item that becomes private also loses its redacted copy and boxes: run the AI again.
    From private to not private: with a photo, photo_status becomes pending, so nothing more is public
    before a new decide_photo. WITHOUT a photo, a stored item's brand and description are public at once:
    ask staff to confirm this first.
    Cash: not received yet, then receive_item asks for it by the new category. Already stored and now a wallet
    or bag without a cash record, then this call still works and staff enter the amount with correct_cash
    and a reason. Remind them when a wallet or bag has no row in cash_records.
    errors: item_not_found already_claimed same_category bad_category
  record_claim(item uuid, name text, login_id text, photo_path text, consent bool)   returns nothing
    name 1 to 100 characters; login_id 5 to 20 letters or digits; photo_path in bucket `claims`
    errors: item_not_found not_stored consent_required bad_name bad_login_id bad_photo_path photo_used
  delete_items(items uuid[], reason text)               works for reported, stored and claimed items
    one row for each item: id uuid, ref_no, original_path, redacted_path, claim_photo_path text|null
    errors: bad_items (none, more than 50, or a null in it) bad_reason item_not_found
  delete_lost_reports(reports uuid[], reason text)
    one row for each report: id uuid, ref_no, photo_path text|null
    errors: bad_reports (as bad_items) bad_reason report_not_found
    Both: all or nothing, 1 to 50 ids, an id given twice counts once, reason 1 to 200 characters. No undo.
    A deleted item answers item_not_found in every function above, and a second delete does too.
    After a delete, erase the photos: see PHOTOS TO ERASE below.
CALLER: ADMIN (session client)
  set_shelf_size(n int)                                 returns nothing
    errors: bad_size slot_in_use

CALLER: SERVER ONLY (secret key client, after your own role check)
  shortlist_items(tags jsonb, "limit" int = 10)         1 to 50 rows, best first
    rows: id uuid, ref_no, category, sensitive bool, photo_never bool, colours, brand text|null, found_place, found_on,
          photo_status, original_path, redacted_path text|null, score int
    Only stored items with a photo. brand is null when the public may not see it. original_path is for
    the AI comparison only. Show redacted_path only when photo_status = 'approved'.   errors: bad_tags
  consume_ai("user" uuid, kind text)                    returns 'ok'|'user_limit'|'site_limit'
    kind 'fill'|'search'|'staff'. Counts when it answers ok: call it once before each fill or staff call,
    and once for a whole search.   errors: bad_kind not_allowed
  login_check(login_id text)                            returns bool: may this ID try a password now?
    It COUNTS the try, so guesses sent at the same time cannot pass the limit. Call it once right before
    each password check and never only to look.   errors: bad_login_id
  login_result(login_id text, ok bool)                  returns nothing. ok = true clears the count.
    ok = false changes nothing, because login_check has counted it.   errors: bad_login_id

READING TABLES
  Session client, staff: items, lost_reports, locations, movements, cash_records, claims, profiles;
  admin also activity_log. A member gets their own rows of profiles and lost_reports, else no rows.
  items.sensitive and items.photo_never are computed columns, see the top.
  Deleted rows of items and lost_reports have deleted_at, deleted_by and delete_reason, keep their last
  status, and have no place and no photo path. Security does not see them, nor their cash, moves and claims.
  ADMIN DOES: every list for admin needs .is('deleted_at', null), and the "Deleted" list the opposite.
  claims.photo_path is null when the item was deleted.

PHOTOS TO ERASE: photos_to_erase (bucket, path, added_at), server key only, select and delete
  Every photo path that leaves a row is put here by the database: on a delete, and when a new redacted copy
  replaces an old one. After requireStaff() and a delete: read all rows, erase the files of each bucket, and
  only then delete those rows. If erasing fails, leave the rows: the next run finds them here. A file that is
  already gone is not an error. A path that is set on a row again leaves this table by itself, but use a new
  path for each file anyway.
  An upload that never got into a row (the function refused it) is not here: erase it where you uploaded it.
*/

create schema private;  -- not reachable through the API

create type public.app_role as enum ('member', 'security', 'admin');
create type public.item_status as enum ('reported', 'stored', 'claimed');
create type public.photo_status as enum ('none', 'pending', 'approved', 'hidden');

-- Constraints named bad_... are also the error codes that the functions give.
create domain public.item_category as text constraint bad_category check (value in (
  'wallet', 'card', 'phone', 'keys', 'earphones', 'glasses', 'watch', 'bag', 'bottle', 'mug', 'clothing',
  'shoes', 'electronics', 'umbrella', 'jewellery', 'stationery', 'other'));
create domain public.colour_list as text[] constraint bad_colours check (cardinality(value) <= 5 and value <@ array[
  'black', 'white', 'grey', 'silver', 'red', 'pink', 'orange', 'yellow', 'green', 'blue', 'navy', 'purple',
  'brown', 'beige', 'clear', 'gold']);
create domain public.storage_path as text constraint bad_photo_path check (
  value ~ '^[A-Za-z0-9_-][A-Za-z0-9_/.-]{0,199}$' and value !~ '\.\.');

-- ---------- tables ----------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null unique,
  full_name text not null,
  role public.app_role not null default 'member'
);

create table public.locations (
  id int generated always as identity primary key,
  kind text not null check (kind in ('shelf', 'box')),
  label text not null unique,
  active boolean not null default true
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  ref_seq bigint generated always as identity,
  ref_no text not null unique generated always as ('F-' || lpad(ref_seq::text, greatest(4, length(ref_seq::text)), '0')) stored,
  reporter_id uuid not null references public.profiles (id),
  category public.item_category not null,
  sensitive boolean not null generated always as (category in ('wallet', 'card', 'phone', 'keys')) stored,
  colours public.colour_list not null default '{}',
  brand text constraint bad_brand check (char_length(brand) <= 60),
  description text constraint bad_description check (char_length(description) <= 500),
  found_place text not null constraint bad_place check (char_length(found_place) between 1 and 100),
  found_on date not null,
  status public.item_status not null default 'reported',
  received_at timestamptz,
  received_by uuid references public.profiles (id),
  slot_id int references public.locations (id) constraint one_item_per_slot unique,
  box_id int references public.locations (id),
  original_path public.storage_path unique,
  redacted_path public.storage_path unique,
  photo_status public.photo_status not null default 'none',
  redaction_boxes jsonb,
  tags jsonb,
  created_at timestamptz not null default now(),
  constraint one_place_when_stored check (num_nonnulls(slot_id, box_id) = case when status = 'stored' then 1 else 0 end),
  constraint received_when_stored check (status = 'reported' or (received_at is not null and received_by is not null)),
  constraint photo_status_fits_photo check ((photo_status = 'none') = (original_path is null)),
  constraint approved_photo_is_safe check (photo_status <> 'approved' or (redacted_path is not null and not sensitive))
);
create index on public.items (reporter_id);
create index on public.items (box_id);

create table public.lost_reports (
  id uuid primary key default gen_random_uuid(),
  ref_seq bigint generated always as identity,
  ref_no text not null unique generated always as ('L-' || lpad(ref_seq::text, greatest(4, length(ref_seq::text)), '0')) stored,
  reporter_id uuid not null references public.profiles (id),
  category public.item_category not null,
  colours public.colour_list not null default '{}',
  brand text constraint bad_brand check (char_length(brand) <= 60),
  description text constraint bad_description check (char_length(description) <= 500),
  lost_place text not null constraint bad_place check (char_length(lost_place) between 1 and 100),
  lost_on date not null,
  photo_path public.storage_path unique,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);
create index on public.lost_reports (reporter_id);

create table public.movements (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.items (id),
  from_label text,
  to_label text,
  reason text not null,  -- received, shelf_full, moved_to_box, claimed
  moved_by uuid not null references public.profiles (id),
  moved_at timestamptz not null default now()
);
create index on public.movements (item_id);

create table public.cash_records (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.items (id),
  amount numeric(10, 2) not null check (amount >= 0 and amount <> 'NaN'),
  kind text not null check (kind in ('received', 'correction')),
  reason text,
  recorded_by uuid not null references public.profiles (id),
  recorded_at timestamptz not null default now(),
  constraint correction_has_reason check (kind = 'received' or reason is not null)
);
create index on public.cash_records (item_id);

create table public.claims (
  id bigint generated always as identity primary key,
  item_id uuid not null unique references public.items (id),
  claimant_name text not null constraint bad_name check (char_length(claimant_name) between 1 and 100),
  claimant_login_id text not null constraint bad_login_id check (claimant_login_id ~ '^[A-Z0-9]{5,20}$'),
  photo_path public.storage_path not null unique,
  consent boolean not null constraint consent_required check (consent),
  recorded_by uuid not null references public.profiles (id),
  claimed_at timestamptz not null default now()
);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('fill', 'search', 'staff')),
  used_at timestamptz not null default now()
);
create index on public.ai_usage (used_at);
create index on public.ai_usage (user_id);

create table public.login_attempts (
  login_id text primary key,
  failed_count int not null,
  locked_until timestamptz
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles (id),
  action text not null,
  item_id uuid references public.items (id),
  detail text,
  at timestamptz not null default now()
);
create index on public.activity_log (at);

-- ---------- helpers (private) ----------

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = (select auth.uid())
$$;

-- Gives the caller's id, or refuses. No session, no profile or a wrong role all end here.
create function private.require_role(allowed public.app_role[]) returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(private.my_role() = any (allowed), false) then
    raise exception 'not_allowed';
  end if;
  return auth.uid();
end $$;

create function private.kl_date(t timestamptz) returns date
language sql stable set search_path = '' as $$
  select (t at time zone 'Asia/Kuala_Lumpur')::date
$$;

create function private.check_date(d date) returns date
language plpgsql stable set search_path = '' as $$
begin
  if d is null or d < '2020-01-01' or d > private.kl_date(now()) then
    raise exception 'bad_date';
  end if;
  return d;
end $$;

-- Compares with round(): the column would round 1.005 silently. NaN and Infinity are above the limit.
create function private.check_amount(a numeric) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if a is null or a < 0 or a > 99999999.99 or a <> round(a, 2) then
    raise exception 'bad_amount';
  end if;
end $$;

create function private.check_tags(t jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if not coalesce(
    jsonb_typeof(t) = 'object'
    and jsonb_typeof(t -> 'category') = 'string'
    and jsonb_typeof(t -> 'colours') = 'array'
    and jsonb_typeof(t -> 'features') = 'array'
    and coalesce(jsonb_typeof(t -> 'brand_or_text'), 'null') in ('string', 'null')
    and not jsonb_path_exists(t, '$.colours[*] ? (@.type() != "string")')
    and not jsonb_path_exists(t, '$.features[*] ? (@.type() != "string")')
    and length(t::text) <= 4000, false) then
    raise exception 'bad_tags';
  end if;
end $$;

create function private.check_boxes(b jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(b) <> 'array' or length(b::text) > 20000 or exists (
    select from jsonb_path_query(b, '$[*]') e, unnest(array['x', 'y', 'width', 'height']) k
    where not coalesce(case when jsonb_typeof(e -> k) = 'number' then (e ->> k)::numeric between 0 and 1 end, false)
  ) then
    raise exception 'bad_boxes';
  end if;
end $$;

create function private.lock_item(item uuid) returns public.items
language plpgsql set search_path = '' as $$
declare i public.items;
begin
  select * into i from public.items x where x.id = item for update;
  if not found then
    raise exception 'item_not_found';
  end if;
  return i;
end $$;

create function private.box_label(box int) returns text
language plpgsql stable set search_path = '' as $$
declare found_label text;
begin
  select l.label into found_label from public.locations l where l.id = box and l.kind = 'box' and l.active;
  if not found then
    raise exception 'bad_box';
  end if;
  return found_label;
end $$;

-- 1 is A-01, 40 is D-10, 200 is T-10. Labels sort in the same order as the numbers.
create function private.slot_label(n int) returns text
language sql immutable set search_path = '' as $$
  select chr(65 + (n - 1) / 10) || '-' || lpad(((n - 1) % 10 + 1)::text, 2, '0')
$$;

create function private.log(action text, item uuid, detail text) returns void
language sql set search_path = '' as $$
  insert into public.activity_log (actor_id, action, item_id, detail) values ((select auth.uid()), action, item, detail)
$$;

create function private.clean_login_id(login_id text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := upper(btrim(login_id));
begin
  if v is null or char_length(v) not between 1 and 20 then
    raise exception 'bad_login_id';
  end if;
  return v;
end $$;

-- The words that big.mjs compares: 3 or more letters or digits, from the brand and the features.
create function private.tag_words(t jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select array(select distinct m[1] from regexp_matches(lower(concat_ws(' ', t ->> 'brand_or_text',
    (select string_agg(f, ' ') from jsonb_array_elements_text(t -> 'features') f))), '[a-z0-9]{3,}', 'g') m)
$$;

create function private.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'add_only';
end $$;

-- Per statement, so that truncate is covered too.
create trigger add_only before update or delete or truncate on public.movements
  for each statement execute function private.refuse_change();
create trigger add_only before update or delete or truncate on public.cash_records
  for each statement execute function private.refuse_change();
create trigger add_only before update or delete or truncate on public.activity_log
  for each statement execute function private.refuse_change();

-- ---------- functions: anyone ----------

create function public.list_public_items(search text default null, category text default null, page int default 1)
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
    where i.status = 'stored'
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

-- ---------- functions: member and up ----------

create function public.create_found_report(category text, colours text[], brand text, description text,
  found_place text, found_on date, photo_path text default null)
returns table (id uuid, ref_no text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  code text;
begin
  return query
    insert into public.items as i (reporter_id, category, colours, brand, description, found_place, found_on, original_path, photo_status)
    values (me, coalesce(create_found_report.category, ''), coalesce(create_found_report.colours, '{}'),
      nullif(btrim(create_found_report.brand), ''), nullif(btrim(create_found_report.description), ''),
      btrim(coalesce(create_found_report.found_place, '')), private.check_date(create_found_report.found_on),
      create_found_report.photo_path,
      case when create_found_report.photo_path is null then 'none' else 'pending' end::public.photo_status)
    returning i.id, i.ref_no;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create function public.create_lost_report(category text, colours text[], brand text, description text,
  lost_place text, lost_on date, photo_path text default null)
returns table (id uuid, ref_no text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  code text;
begin
  return query
    insert into public.lost_reports as r (reporter_id, category, colours, brand, description, lost_place, lost_on, photo_path)
    values (me, coalesce(create_lost_report.category, ''), coalesce(create_lost_report.colours, '{}'),
      nullif(btrim(create_lost_report.brand), ''), nullif(btrim(create_lost_report.description), ''),
      btrim(coalesce(create_lost_report.lost_place, '')), private.check_date(create_lost_report.lost_on),
      create_lost_report.photo_path)
    returning r.id, r.ref_no;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create function public.my_reports()
returns table (kind text, id uuid, ref_no text, category text, colours text[], brand text, description text,
  place text, happened_on date, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select 'found', i.id, i.ref_no, i.category::text, i.colours::text[], i.brand, i.description, i.found_place, i.found_on, i.status::text, i.created_at
    from public.items i where i.reporter_id = me
    union all
    select 'lost', r.id, r.ref_no, r.category::text, r.colours::text[], r.brand, r.description, r.lost_place, r.lost_on, r.status, r.created_at
    from public.lost_reports r where r.reporter_id = me
    order by 11 desc;
end $$;

-- ---------- functions: staff ----------
-- Every function that changes a place first locks `locations` against the others, so they run one by one
-- and each sees what the one before it did. The unique slot_id is the second line of defence.

create function public.receive_item(item uuid, cash numeric, slot int, evict_to_box int default null)
returns table (slot_label text, evicted_ref_no text, evicted_to text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  oldest public.items;
begin
  if cash is not null then
    perform private.check_amount(cash);
  end if;
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status <> 'reported' then
    raise exception 'already_received';
  end if;
  if cash is null and i.category in ('wallet', 'bag') then
    raise exception 'cash_required';
  end if;
  if slot is null then
    raise exception 'slot_required';
  end if;
  select l.label into slot_label from public.locations l where l.id = slot and l.kind = 'shelf' and l.active;
  if not found then
    raise exception 'bad_slot';
  end if;

  if exists (select from public.locations l where l.kind = 'shelf' and l.active
             and not exists (select from public.items x where x.slot_id = l.id)) then
    if evict_to_box is not null then
      raise exception 'shelf_not_full';
    end if;
    if exists (select from public.items x where x.slot_id = slot) then
      raise exception 'slot_taken';
    end if;
  else
    if evict_to_box is null then
      raise exception 'shelf_full';
    end if;
    evicted_to := private.box_label(evict_to_box);
    select * into oldest from public.items x where x.slot_id is not null order by x.received_at, x.ref_no limit 1 for update;
    -- Staff carry the item they confirmed. If the oldest is another one now, the shown place would be wrong.
    if oldest.slot_id <> slot then
      raise exception 'oldest_changed';
    end if;
    update public.items x set slot_id = null, box_id = evict_to_box where x.id = oldest.id;
    insert into public.movements (item_id, from_label, to_label, reason, moved_by)
      values (oldest.id, slot_label, evicted_to, 'shelf_full', me);
    evicted_ref_no := oldest.ref_no;
  end if;

  update public.items x set status = 'stored', slot_id = slot, received_at = now(), received_by = me where x.id = item;
  insert into public.movements (item_id, to_label, reason, moved_by) values (item, slot_label, 'received', me);
  if cash is not null then
    insert into public.cash_records (item_id, amount, kind, recorded_by) values (item, cash, 'received', me);
  end if;
  perform private.log('receive_item', item, i.ref_no || ' to ' || slot_label
    || coalesce('; ' || evicted_ref_no || ' to ' || evicted_to, ''));
  return next;
end $$;

create function public.move_to_box(item uuid, box int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  old_place text;
  new_place text;
begin
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status <> 'stored' then
    raise exception 'not_stored';
  end if;
  new_place := private.box_label(box);
  if i.box_id = box then
    raise exception 'already_there';
  end if;
  select l.label into old_place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
  update public.items x set slot_id = null, box_id = box where x.id = item;
  insert into public.movements (item_id, from_label, to_label, reason, moved_by)
    values (item, old_place, new_place, 'moved_to_box', me);
  perform private.log('move_to_box', item, i.ref_no || ' from ' || old_place || ' to ' || new_place);
end $$;

create function public.correct_cash(item uuid, amount numeric, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  why text := btrim(correct_cash.reason);
begin
  perform private.check_amount(correct_cash.amount);
  if why is null or char_length(why) not between 1 and 200 then
    raise exception 'bad_reason';
  end if;
  i := private.lock_item(item);
  if i.status = 'reported' then
    raise exception 'not_received';
  end if;
  insert into public.cash_records (item_id, amount, kind, reason, recorded_by)
    values (item, correct_cash.amount, 'correction', why, me);
  perform private.log('correct_cash', item, i.ref_no || ' to RM ' || round(correct_cash.amount, 2) || ': ' || why);
end $$;

create function public.save_photo_review(item uuid, tags jsonb, boxes jsonb, redacted_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  code text;
begin
  if save_photo_review.tags is not null then
    perform private.check_tags(save_photo_review.tags);
  end if;
  if boxes is not null then
    perform private.check_boxes(boxes);
  end if;
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  if i.photo_status = 'none' then
    raise exception 'no_photo';
  end if;
  update public.items x set
    tags = coalesce(save_photo_review.tags, x.tags),
    redaction_boxes = coalesce(boxes, x.redaction_boxes),
    redacted_path = coalesce(save_photo_review.redacted_path, x.redacted_path),
    photo_status = case when boxes is null and save_photo_review.redacted_path is null then x.photo_status else 'pending' end
  where x.id = item;
  perform private.log('save_photo_review', item, i.ref_no);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create function public.decide_photo(item uuid, decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
begin
  if decision is null or decision not in ('approved', 'hidden') then
    raise exception 'bad_decision';
  end if;
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  if i.photo_status = 'none' then
    raise exception 'no_photo';
  end if;
  if decision = 'approved' and i.sensitive then
    raise exception 'sensitive_item';
  end if;
  if decision = 'approved' and i.redacted_path is null then
    raise exception 'no_redacted_copy';
  end if;
  update public.items x set photo_status = decision::public.photo_status where x.id = item;
  perform private.log('decide_photo', item, i.ref_no || ' ' || decision);
end $$;

create function public.record_claim(item uuid, name text, login_id text, photo_path text, consent boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  old_place text;
  code text;
begin
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status <> 'stored' then
    raise exception 'not_stored';
  end if;
  insert into public.claims (item_id, claimant_name, claimant_login_id, photo_path, consent, recorded_by)
    values (item, btrim(coalesce(name, '')), upper(btrim(coalesce(login_id, ''))), coalesce(record_claim.photo_path, ''),
      coalesce(record_claim.consent, false), me);
  select l.label into old_place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
  update public.items x set status = 'claimed', slot_id = null, box_id = null where x.id = item;
  insert into public.movements (item_id, from_label, reason, moved_by) values (item, old_place, 'claimed', me);
  perform private.log('record_claim', item, i.ref_no || ' from ' || old_place);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create function public.set_shelf_size(n int) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_role('{admin}');
begin
  if n is null or n not between 1 and 200 then
    raise exception 'bad_size';
  end if;
  lock table public.locations in share row exclusive mode;
  if exists (select from public.items x join public.locations l on l.id = x.slot_id
             where l.label collate "C" > private.slot_label(n)) then
    raise exception 'slot_in_use';
  end if;
  insert into public.locations (kind, label) select 'shelf', private.slot_label(g) from generate_series(1, n) g order by g
    on conflict (label) do update set active = true;
  update public.locations l set active = false
    where l.kind = 'shelf' and l.active and l.label collate "C" > private.slot_label(n);
  perform private.log('set_shelf_size', null, n || ' slots');
end $$;

-- ---------- functions: server only ----------

create function public.shortlist_items(tags jsonb, "limit" int default 10)
returns table (id uuid, ref_no text, category text, sensitive boolean, colours text[], brand text, found_place text,
  found_on date, photo_status text, original_path text, redacted_path text, score int)
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := shortlist_items.tags;
begin
  if q is null then
    raise exception 'bad_tags';
  end if;
  perform private.check_tags(q);
  return query
    select i.id, i.ref_no, i.category::text, i.sensitive, i.colours::text[],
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

create function public.consume_ai("user" uuid, kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := consume_ai."user";
  their_role public.app_role;
  mine int;
  site int;
begin
  if consume_ai.kind is null or consume_ai.kind not in ('fill', 'search', 'staff') then
    raise exception 'bad_kind';
  end if;
  select p.role into their_role from public.profiles p where p.id = who;
  if their_role is null or (consume_ai.kind = 'staff' and their_role = 'member') then
    raise exception 'not_allowed';
  end if;
  -- One at a time. The count below is a new statement, so it sees every call that finished before the lock.
  lock table public.ai_usage in share row exclusive mode;
  select count(*) filter (where a.user_id = who and a.kind = consume_ai.kind),
         coalesce(sum(case a.kind when 'search' then 2 else 1 end), 0)
    into mine, site
    from public.ai_usage a
    where a.used_at > now() - interval '1 day' and private.kl_date(a.used_at) = private.kl_date(now());
  if (consume_ai.kind = 'fill' and mine >= 20) or (consume_ai.kind = 'search' and mine >= 10) then
    return 'user_limit';
  end if;
  if site + (case consume_ai.kind when 'search' then 2 else 1 end) > 300 then
    return 'site_limit';
  end if;
  insert into public.ai_usage (user_id, kind) values (who, consume_ai.kind);
  return 'ok';
end $$;

-- Counts the try before the password is checked. The fifth try sets the lock; a right password removes it.
create function public.login_check(login_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.login_attempts as a (login_id, failed_count) values (private.clean_login_id(login_check.login_id), 1)
  on conflict on constraint login_attempts_pkey do update set
    failed_count = case when a.locked_until is null then a.failed_count + 1 else 1 end,
    locked_until = case when a.locked_until is null and a.failed_count >= 4 then now() + interval '15 minutes' end
  where a.locked_until is null or a.locked_until <= now();
  return found;
end $$;

create function public.login_result(login_id text, ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := private.clean_login_id(login_result.login_id);
begin
  if ok then
    delete from public.login_attempts a where a.login_id = v;
  end if;
end $$;

-- ---------- access rules ----------

alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.lost_reports enable row level security;
alter table public.locations enable row level security;
alter table public.movements enable row level security;
alter table public.cash_records enable row level security;
alter table public.claims enable row level security;
alter table public.ai_usage enable row level security;
alter table public.login_attempts enable row level security;
alter table public.activity_log enable row level security;

create policy read_own_or_staff on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.my_role()) in ('security', 'admin'));
create policy read_own_or_staff on public.lost_reports for select to authenticated
  using (((select private.my_role()) is not null and reporter_id = (select auth.uid())) or (select private.my_role()) in ('security', 'admin'));
create policy read_staff on public.items for select to authenticated using ((select private.my_role()) in ('security', 'admin'));
create policy read_staff on public.locations for select to authenticated using ((select private.my_role()) in ('security', 'admin'));
create policy read_staff on public.movements for select to authenticated using ((select private.my_role()) in ('security', 'admin'));
create policy read_staff on public.cash_records for select to authenticated using ((select private.my_role()) in ('security', 'admin'));
create policy read_staff on public.claims for select to authenticated using ((select private.my_role()) in ('security', 'admin'));
create policy read_admin on public.activity_log for select to authenticated using ((select private.my_role()) = 'admin');
-- ai_usage and login_attempts have no policy on purpose: nobody reads them.

-- Take everything back first: some projects give rights on new objects by default, others do not.
revoke all on public.profiles, public.items, public.lost_reports, public.locations, public.movements, public.cash_records,
  public.claims, public.ai_usage, public.login_attempts, public.activity_log from public, anon, authenticated, service_role;
revoke all on all sequences in schema public from public, anon, authenticated, service_role;
grant select on public.profiles, public.items, public.lost_reports, public.locations, public.movements, public.cash_records,
  public.claims, public.activity_log to authenticated;
grant select, insert, update, delete on public.profiles, public.items, public.lost_reports, public.locations, public.claims,
  public.ai_usage, public.login_attempts to service_role;
grant select, insert on public.movements, public.cash_records, public.activity_log to service_role;

revoke all on function
  public.list_public_items(text, text, int),
  public.create_found_report(text, text[], text, text, text, date, text),
  public.create_lost_report(text, text[], text, text, text, date, text),
  public.my_reports(),
  public.receive_item(uuid, numeric, int, int),
  public.move_to_box(uuid, int),
  public.correct_cash(uuid, numeric, text),
  public.save_photo_review(uuid, jsonb, jsonb, text),
  public.decide_photo(uuid, text),
  public.record_claim(uuid, text, text, text, boolean),
  public.set_shelf_size(int),
  public.shortlist_items(jsonb, int),
  public.consume_ai(uuid, text),
  public.login_check(text),
  public.login_result(text, boolean)
  from public, anon, authenticated, service_role;
revoke all on all functions in schema private from public;

grant execute on function public.list_public_items(text, text, int) to anon, authenticated;
grant execute on function
  public.create_found_report(text, text[], text, text, text, date, text),
  public.create_lost_report(text, text[], text, text, text, date, text),
  public.my_reports(),
  public.receive_item(uuid, numeric, int, int),
  public.move_to_box(uuid, int),
  public.correct_cash(uuid, numeric, text),
  public.save_photo_review(uuid, jsonb, jsonb, text),
  public.decide_photo(uuid, text),
  public.record_claim(uuid, text, text, text, boolean),
  public.set_shelf_size(int)
  to authenticated;
grant execute on function
  public.shortlist_items(jsonb, int),
  public.consume_ai(uuid, text),
  public.login_check(text),
  public.login_result(text, boolean)
  to service_role;
-- The read rules above run with the reader's own rights, so they need this one helper.
grant usage on schema private to authenticated;
grant execute on function private.my_role() to authenticated;

-- ---------- start data ----------

insert into public.locations (kind, label) select 'shelf', private.slot_label(n) from generate_series(1, 40) n order by n;
insert into public.locations (kind, label) select 'box', 'Box ' || n from generate_series(1, 5) n order by n;

-- No policy on storage.objects: only the server key can reach the files.
insert into storage.buckets (id, name, public) values
  ('originals', 'originals', false), ('redacted', 'redacted', false), ('claims', 'claims', false), ('lost', 'lost', false);
