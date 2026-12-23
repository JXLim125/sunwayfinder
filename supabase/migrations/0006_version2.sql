/*
Version 2.
It works under the code of version 1: every call of that code keeps its argument names and gets at least its old columns.
The general rules of HOW TO CALL are at the top of 0001_init.sql. Only what is new or different is here.

NEW ARGUMENTS of old functions, all with a default:
  list_public_items(search, category, page, photos_all bool = false)        CALLER: ANYONE
  public_item(ref text)                                                     0 or 1 row; the photo of a card or keys counts
    both give: id uuid, ref_no, category, colours text[], found_place, found_on date, has_photo bool, brand, description,
               item_name text|null, photo_state 'photo'|'none'|'private'
    photos_all = true: the page knows that a card or keys may have a (covered) photo.
    brand and description are null for private items, earphones, watch, jewellery, electronics and cash.
    item_name is null for a private item and always 'Cash' for money.
    Search: all words must be there, as whole words, plural or not, or another word for the same thing (private.same_words).
    A word that nothing has is tried as the start of a word and as a typing mistake.
  create_found_report(..., item_name text = null, basic_colours text[] = null, check_similar bool = false)   and
  create_lost_report (..., item_name text = null, basic_colours text[] = null, check_similar bool = false)   MEMBER AND UP
    colours: as typed, at most 5, 1 to 30 letters, spaces or hyphens each.
    basic_colours: the nearest of the 16 basic colours for each typed colour, without the ones that have none:
      basic_colours: [...new Set(colours.map(basicColourOf).filter((c) => c !== null))]
    new errors: bad_item_name (1 to 40 letters, one line) too_many_reports (10 a day, lost and found together)
      similar_report (only with check_similar = true; `details` is the ref_no of the first report). "Send it anyway":
      the same call with check_similar = false.
  record_claim(..., no_photo_reason text = null)                            STAFF
    Without a photo: photo_path null, consent false and a reason of 1 to 200 letters (else bad_reason).
    login_id may be a student, staff, IC or passport number; spaces and hyphens are taken out.
    The request of the claimant becomes 'returned', all others 'declined' with a notice, also one that was 'ready':
    ask staff first when the item is kept for another person. A lost report that is linked to the item closes when the
    claimant made it; else it opens again and its owner gets 'declined'. The finder gets 'returned'.
    The claimant is known by login_id = profiles.login_id, so fill that field in from the request or the lost report.
  shortlist_items(tags, "limit", found_from date = null, ties_to int = null, with_photo bool = true)   SERVER
    found_from: only items found on or after that day. ties_to = 20: up to 20 rows when more have the same score as the last.
    with_photo = false: also items without a photo (original_path is then null). Adds item_name. `sensitive` is true for cash.
  login_check(login_id, address text = null), login_result(login_id, ok, address text = null)          SERVER
    address: the network address of the visitor, from a header that the visitor cannot set. 5 tries for an ID together with an
    address (IPv6: a /64 network), 50 in 15 minutes for the ID alone. Null or no address: 5 for the ID alone, as in version 1.
  consume_ai kind 'chat': 15 a day for each person, one call. kind 'check': the automatic check of a photo, two calls for the
    site, 10 a day for a member and no own limit for staff ('staff' still refuses a member).
  decide_photo: also for a card or keys, when the copy has at least one covered area; else sensitive_item. Never for cash.
  receive_item: cash is also required when items.is_cash.
  correct_category: an item that becomes a card or keys loses its copy; run the AI check again after every change.
  my_reports: adds item_name, has_photo, photo_state, received_at, returned_at, found_item_ref, found_at. A removed report is
    there for 7 days or until hide_report; a withdrawn one is not. has_photo: found = the covered copy may be shown,
    lost = the own photo is there.
  delete_items: requests are declined, a linked lost report opens again.

NEW, MEMBER
  ask_for_item(item uuid, proof text) returns uuid      members only, not staff. Proof 10 to 300 letters, stored as typed: show it as text
    errors: bad_proof item_not_found (also when it is not public any more) already_asked too_many_open (3) too_many_today (10)
  cancel_request(id uuid)                               errors: request_not_found request_closed
  my_requests()     rows: id, item_id, ref_no, category, colours, item_name, found_place, found_on, has_photo, photo_state,
                    proof, status 'open'|'ready'|'declined'|'cancelled'|'returned', created_at, updated_at
  my_notices()      rows: id, kind 'found'|'ready'|'declined'|'returned', created_at, read_at|null, item_id, item_ref_no, category,
                    colours, item_name, lost_report_id|null, lost_ref_no|null. The newest 50.
  read_notices(ids uuid[] = null)                       marks these own notices as read; null = all. Send the ids that were shown.
  withdraw_report(kind 'lost'|'found', id uuid)         rows: bucket, path (also in photos_to_erase)
    errors: bad_kind report_not_found already_received report_closed
  hide_report(kind, id)                                 errors: bad_kind report_not_found not_removed

NEW, STAFF
  answer_request(id uuid, answer 'ready'|'declined', seen text = 'open')
    seen: the status that the page showed. From 'open' to both, from 'ready' to 'declined'.
    errors: bad_answer request_not_found already_answered not_stored kept_for_other
  mark_lost_found(report uuid, item uuid)               errors: item_not_found not_stored report_not_found report_closed already_marked kept_for_other
  unmark_lost_found(report uuid)                        errors: report_not_found report_closed not_marked
  log_original_view(item uuid)                          errors: item_not_found no_photo
  move_to_slot(item uuid, slot int)                     errors: item_not_found not_stored slot_required bad_slot already_there slot_taken
  edit_item(item uuid, item_name, colours text[], basic_colours text[], brand, description, found_place, found_on date)
    null or left out: stays. '' empties item_name, brand and description. Send basic_colours together with colours.
    errors: item_not_found already_claimed bad_item_name bad_colours bad_brand bad_description bad_place bad_date
  staff_numbers()                                       one row: received_this_month int, returned_this_month int
NEW, ADMIN
  undo_claim(item uuid, reason text)                    one row: photo_path text|null (bucket claims), place text
    Back to its old place, else the first free slot, else the first box: show staff the place.
    errors: item_not_found not_claimed bad_reason
NEW, SERVER
  save_ai_photo(item uuid, original_path text, tags jsonb, boxes jsonb, redacted_path text, decision 'approved'|'hidden',
                note text = null) returns bool
    false: nothing was saved, because the photo was replaced, staff decided, or the item is claimed or deleted: erase the copy.
    Money, and a card or keys without a covered area, are saved as hidden whatever the decision says.
    errors: bad_decision bad_tags bad_boxes no_redacted_copy bad_photo_path photo_used bad_note

TABLES  owner_requests: own rows; staff all. notices: own rows only. items: item_name, basic_colours, photo_by null|'ai'|'staff',
  photo_note, is_cash, hidden_at. lost_reports: item_name, basic_colours, found_item_id, found_at, hidden_at. claims: no_photo_reason.
*/

-- Fails here, before any change, when the extension cannot be had. Used for typing mistakes in the search.
create schema if not exists extensions;
create extension if not exists fuzzystrmatch with schema extensions;

-- ---------- columns ----------

-- Any language: so not "letters", which leaves out the vowel signs of Tamil, but no signs, digits or control characters.
-- The fixed collation makes it the same on every server. The count shows that no element has the '|' in it.
alter domain public.colour_list drop constraint bad_colours;
alter domain public.colour_list add constraint bad_colours check (cardinality(value) = 0 or (cardinality(value) <= 5
  and regexp_count(array_to_string(value, '|'), '\|') = cardinality(value) - 1
  and array_to_string(value, '|') collate pg_catalog.pg_c_utf8
    ~ '^(?:(?:^|\|)(?=[^|]*[[:alpha:]])(?:[^[:cntrl:][:digit:][:punct:]]|-){1,30})+$'));
create domain public.basic_colour_list as text[] constraint bad_colours check (cardinality(value) <= 5 and value <@ array[
  'black', 'white', 'grey', 'silver', 'red', 'pink', 'orange', 'yellow', 'green', 'blue', 'navy', 'purple',
  'brown', 'beige', 'clear', 'gold']);

alter table public.items drop constraint approved_photo_is_safe;
alter table public.items
  add column item_name text constraint bad_item_name check (char_length(item_name) between 1 and 40 and item_name !~ '[[:cntrl:]]'),
  add column basic_colours public.basic_colour_list not null default '{}',
  add column photo_by text check (photo_by in ('ai', 'staff')),
  add column photo_note text constraint bad_note check (char_length(photo_note) <= 200),
  add column hidden_at timestamptz,
  -- Money as an item. The amount may stand in the name, the text or the photo, so none of them is public.
  add column is_cash boolean not null generated always as (coalesce(
    item_name ~* '(?:^|[^a-z])(?:cash|money|duit|wang|tunai|ringgit|bank ?notes?|rm ?[0-9]+)(?:[^a-z]|$)|现金|钞票', false)) stored;
alter table public.items
  add constraint photo_by_fits_status check (photo_by is null or photo_status in ('approved', 'hidden')),
  add constraint approved_photo_is_safe check (photo_status <> 'approved' or (redacted_path is not null and not is_cash
    and (not photo_never or coalesce(redaction_boxes <> '[]', false))));
-- "Hidden" was the only answer that staff could give for a card or keys, so the AI may look at those again.
update public.items set photo_by = 'staff' where photo_status in ('approved', 'hidden') and not photo_never;

alter table public.lost_reports
  add column item_name text constraint bad_item_name check (char_length(item_name) between 1 and 40 and item_name !~ '[[:cntrl:]]'),
  add column basic_colours public.basic_colour_list not null default '{}',
  add column found_item_id uuid references public.items (id),
  add column found_at timestamptz,
  add column hidden_at timestamptz,
  add constraint found_is_complete check ((found_item_id is null) = (found_at is null));
create index on public.lost_reports (found_item_id);

alter table public.claims
  add column no_photo_reason text constraint bad_reason check (char_length(no_photo_reason) between 1 and 200),
  drop constraint consent_required,
  add constraint consent_required check (consent or (photo_path is null and no_photo_reason is not null));

alter table public.ai_usage drop constraint ai_usage_kind_check,
  add constraint ai_usage_kind_check check (kind in ('fill', 'search', 'staff', 'chat', 'check'));

-- address: '' counts as version 1 did, '*' is the ID from all addresses together.
alter table public.login_attempts
  add column address text not null default '',
  add column since timestamptz not null default now(),
  drop constraint login_attempts_pkey,
  add constraint login_attempts_pkey primary key (login_id, address);

-- ---------- tables ----------

create table public.owner_requests (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id),
  user_id uuid not null references public.profiles (id),
  proof text not null constraint bad_proof check (char_length(proof) between 10 and 300),
  status text not null default 'open' check (status in ('open', 'ready', 'declined', 'cancelled', 'returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_request_per_person on public.owner_requests (item_id, user_id) where status in ('open', 'ready');
create unique index one_ready_per_item on public.owner_requests (item_id) where status = 'ready';
create index on public.owner_requests (user_id);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('found', 'ready', 'declined', 'returned')),
  item_id uuid not null references public.items (id),
  lost_report_id uuid references public.lost_reports (id),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.notices (user_id);
create index on public.notices (item_id);
create index on public.notices (lost_report_id);

alter table public.owner_requests enable row level security;
alter table public.notices enable row level security;
create policy read_own_or_staff on public.owner_requests for select to authenticated using (
  (select private.my_role()) = 'admin'
  or ((select private.my_role()) = 'member' and user_id = (select auth.uid()))
  or ((select private.my_role()) = 'security' and exists (select from public.items i where i.id = item_id and i.deleted_at is null)));
create policy read_own on public.notices for select to authenticated
  using ((select private.my_role()) is not null and user_id = (select auth.uid()));
revoke all on public.owner_requests, public.notices from public, anon, authenticated, service_role;
grant select on public.owner_requests, public.notices to authenticated;
grant select, insert, update, delete on public.owner_requests, public.notices to service_role;

-- ---------- search ----------

-- Each row: words for one thing, in small letters. One word each: English and Malay a to z, or Chinese.
create table private.same_words (words text[] primary key);
insert into private.same_words values
  ('{earphones,earphone,airpods,airpod,earbuds,earbud,earpods,headphones,headphone,headset,earpiece,耳机}'),
  ('{wallet,wallets,purse,dompet,钱包}'),
  ('{phone,phones,handphone,handphones,smartphone,iphone,cellphone,mobile,telefon,手机}'),
  ('{keys,key,kunci,钥匙}'),
  ('{card,cards,kad,卡}'),
  ('{laptop,laptops,macbook,chromebook,笔记本电脑,电脑}'),
  ('{glasses,spectacles,specs,eyeglasses,sunglasses,cermin,眼镜}'),
  ('{shoes,shoe,sneakers,sneaker,trainers,kasut,鞋子,鞋}'),
  ('{slippers,slipper,sandals,selipar,拖鞋}'),
  ('{umbrella,umbrellas,payung,雨伞,伞}'),
  ('{bottle,bottles,botol,flask,tumbler,水瓶,瓶子}'),
  ('{mug,mugs,cup,cups,cawan,杯子,杯}'),
  ('{bag,bags,beg,backpack,rucksack,书包,背包}'),
  ('{watch,watches,smartwatch,wristwatch,jam,手表}'),
  ('{clothing,clothes,baju,pakaian,衣服}'),
  ('{jacket,jackets,jaket,外套}'),
  ('{jewellery,jewelry,首饰,珠宝}'),
  ('{ring,cincin,戒指}'),
  ('{necklace,rantai,项链}'),
  ('{charger,chargers,pengecas,充电器}'),
  ('{powerbank,充电宝}'),
  ('{calculator,kalkulator,计算器}'),
  ('{book,books,buku,书本}'),
  ('{pen,pens,笔}'),
  ('{cash,money,duit,wang,tunai,现金,钞票}'),
  ('{library,perpustakaan,图书馆}'),
  ('{toilet,toilets,restroom,washroom,tandas,厕所,洗手间}'),
  ('{classroom,classrooms,kelas,教室}'),
  ('{black,hitam,黑色,黑}'),
  ('{white,putih,白色,白}'),
  ('{grey,gray,kelabu,灰色,灰}'),
  ('{silver,perak,银色}'),
  ('{red,merah,红色,红}'),
  ('{pink,粉色,粉红色,粉红}'),
  ('{orange,oren,jingga,橙色}'),
  ('{yellow,kuning,黄色,黄}'),
  ('{green,hijau,绿色,绿}'),
  ('{blue,biru,蓝色,蓝}'),
  ('{navy,深蓝色,深蓝}'),
  ('{purple,ungu,紫色,紫}'),
  ('{brown,coklat,cokelat,棕色,咖啡色}'),
  ('{beige,cream,krim,米色}'),
  ('{clear,transparent,lutsinar,透明}'),
  ('{gold,golden,emas,金色}');

-- What a visitor may see of the stored items, and nothing else. Every public answer starts here.
create function private.public_items(photos_all boolean)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date, has_photo boolean,
  brand text, description text, item_name text, photo_state text, received_at timestamptz, words text)
language sql stable set search_path = '' as $$
  select s.id, s.ref_no, s.category, s.colours, s.found_place, s.found_on, s.shown, s.brand, s.description, s.item_name, s.photo_state,
    s.received_at, lower(concat_ws(' ', s.ref_no, s.category, array_to_string(s.colours, ' '), s.basic, s.item_name, s.found_place,
    s.brand, s.description) collate pg_catalog.pg_c_utf8)
  from (
    select i.id, i.ref_no, i.category::text as category, i.colours::text[] as colours, i.found_place, i.found_on, p.shown,
      case when t.open then i.brand end as brand, case when t.open then i.description end as description,
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end as item_name,
      case when i.photo_status = 'none' then 'none' when p.shown then 'photo' else 'private' end as photo_state, i.received_at,
      array_to_string(i.basic_colours, ' ') as basic
    from public.items i
    cross join lateral (select i.photo_status = 'approved' and (photos_all or not i.photo_never) as shown) p
    -- The valuables are easy to claim for somebody who read the brand on the page.
    cross join lateral (select i.photo_status <> 'pending' and not i.sensitive and not i.is_cash
      and i.category not in ('earphones', 'watch', 'jewellery', 'electronics') as open) t
    where i.status = 'stored' and i.deleted_at is null
  ) s
$$;

-- One pattern for one or more words that mean the same: whole words in a to z, anything else as it stands.
create function private.words_pattern(forms text[]) returns text
language sql stable set search_path = '' as $$
  select concat_ws('|',
    '(?<![a-z])(?:' || string_agg(w, '|') filter (where w ~ '^[a-z]+$') || ')(?:e?s)?(?![a-z])',
    string_agg(w, '|') filter (where w !~ '^[a-z]+$'))
  from (select unnest(forms) as w
        union select unnest(g.words) from private.same_words g where g.words && forms) x
$$;

-- The patterns that an item must all match. Reads only public words, so it cannot tell that a hidden word is there.
create function private.search_patterns(search text) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  q text := lower(btrim(left(coalesce(search, ''), 100)) collate pg_catalog.pg_c_utf8);
  w text;
  p text;
  near text[];
  patterns text[] := '{}';
begin
  -- Chinese has no spaces between words. The longest known word counts.
  q := regexp_replace(q, '(' || (select string_agg(x, '|') from private.same_words g, unnest(g.words) x where x !~ '^[a-z]+$')
    || '|我的|的)', ' \1 ', 'g');
  for w in select distinct x from regexp_split_to_table(q, '\s+') x
           where x <> all ('{"",a,an,the,my,of,with,in,at,on,and,的,我的}') loop
    if w ~ '^[a-z]+$' or exists (select from private.same_words g where w = any (g.words)) then
      p := private.words_pattern(case when exists (select from private.same_words g where w = any (g.words)) then array[w]
        else array_remove(array[w, substring(w from '^(.{2,}[^s])s$'), substring(w from '^(.{2,}(?:ch|sh|s|x|z))es$'),
          substring(w from '^(.{2,})ies$') || 'y', substring(w from '^(.{2,}[^aeiou])y$') || 'ies'], null) end);
    else
      -- A code or a number: "uw-2-5" is not "uw-2-50".
      p := case when w ~ '^[0-9]' then '(?<![0-9])' else '' end || regexp_replace(w, '([!-/:-@[-`{-~])', '\\\1', 'g')
        || case when w ~ '[0-9]$' then '(?![0-9])' else '' end;
    end if;
    if not exists (select from private.public_items(true) i where i.words ~ p) then
      if w ~ '^[a-z]{3,}$' then
        -- The start of a word, one wrong letter (two in a long word), or two letters that changed places. The nearest only.
        near := (
          select array_agg(d.x) from (
            select v.x, k.steps, min(k.steps) over () as least_steps
            from (select unnest(regexp_split_to_array(i.words, '[^a-z]+')) as x from private.public_items(true) i
                  union select unnest(g.words) from private.same_words g) v
            cross join lateral (select case when starts_with(v.x, w) then 0
              when length(w) >= 4 then extensions.levenshtein_less_equal(w, left(v.x, 100), 2) else 9 end as steps) k
            where v.x ~ '^[a-z]{3,}$' and left(v.x, 1) = left(w, 1) and k.steps <= case
              when length(w) >= 8 then 2
              when length(w) = length(v.x) and array(select unnest(string_to_array(w, null)) order by 1)
                = array(select unnest(string_to_array(v.x, null)) order by 1) then 2
              else 1 end) d
          where d.steps = d.least_steps);
        p := case when near is not null then private.words_pattern(near) end;
      end if;
      if p is null or not exists (select from private.public_items(true) i where i.words ~ p) then
        return array['(?!)'];  -- matches nothing, and the other words need no work
      end if;
    end if;
    patterns := patterns || p;
  end loop;
  return patterns;
end $$;

drop function public.list_public_items(text, text, int);
create function public.list_public_items(search text default null, category text default null, page int default 1, photos_all boolean default false)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date,
  has_photo boolean, brand text, description text, item_name text, photo_state text)
language sql stable security definer set search_path = '' as $$
  with wanted as materialized (select private.search_patterns(list_public_items.search) as patterns)
  select i.id, i.ref_no, i.category, i.colours, i.found_place, i.found_on, i.has_photo, i.brand, i.description, i.item_name, i.photo_state
  from private.public_items(coalesce(list_public_items.photos_all, false)) i, wanted
  where (nullif(list_public_items.category, '') is null or i.category = list_public_items.category)
    and not exists (select from unnest(wanted.patterns) p where i.words !~ p)
  order by i.received_at desc, i.ref_no desc
  limit 12 offset (greatest(coalesce(list_public_items.page, 1), 1)::bigint - 1) * 12
$$;

create function public.public_item(ref text)
returns table (id uuid, ref_no text, category text, colours text[], found_place text, found_on date,
  has_photo boolean, brand text, description text, item_name text, photo_state text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.ref_no, i.category, i.colours, i.found_place, i.found_on, i.has_photo, i.brand, i.description, i.item_name, i.photo_state
  from private.public_items(true) i where i.ref_no = upper(btrim(ref))
$$;

-- ---------- helpers (private) ----------

-- Locks the person, so that calls sent together are counted one by one.
create function private.lock_person(person uuid) returns void
language sql set search_path = '' as $$
  select from public.profiles p where p.id = person for no key update
$$;

create function private.check_report_limit(person uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.lock_person(person);
  if (select count(*) from public.items i where i.reporter_id = person and private.kl_date(i.created_at) = private.kl_date(now()))
    + (select count(*) from public.lost_reports r where r.reporter_id = person and private.kl_date(r.created_at) = private.kl_date(now())) >= 10 then
    raise exception 'too_many_reports';
  end if;
end $$;

create function private.lock_lost_report(report uuid) returns public.lost_reports
language plpgsql set search_path = '' as $$
declare r public.lost_reports;
begin
  select * into r from public.lost_reports x where x.id = report and x.deleted_at is null for update;
  if not found then
    raise exception 'report_not_found';
  end if;
  return r;
end $$;

create function private.check_reason(reason text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if reason is null or char_length(btrim(reason)) not between 1 and 200 then
    raise exception 'bad_reason';
  end if;
  return btrim(reason);
end $$;

-- The person that staff told to come for this item, by a request or by a lost report. Call it with the item locked.
create function private.kept_for(item uuid) returns uuid
language sql stable set search_path = '' as $$
  select q.user_id from public.owner_requests q where q.item_id = item and q.status = 'ready'
  union all
  select r.reporter_id from public.lost_reports r where r.found_item_id = item and r.status = 'open' and r.deleted_at is null
  limit 1
$$;

-- The item leaves the shelf for good: to `winner`, or to nobody. Everybody else who waits for it is told.
create function private.close_waiting(item uuid, winner uuid) returns void
language plpgsql set search_path = '' as $$
begin
  with closed as (
    update public.owner_requests q set status = case when q.user_id = winner then 'returned' else 'declined' end, updated_at = now()
    where q.item_id = item and q.status in ('open', 'ready') returning q.user_id, q.status)
  insert into public.notices (user_id, kind, item_id) select c.user_id, 'declined', item from closed c where c.status = 'declined';
  update public.lost_reports r set status = 'closed' where r.found_item_id = item and r.status = 'open' and r.reporter_id = winner;
  with opened as (
    update public.lost_reports r set found_item_id = null, found_at = null
    where r.found_item_id = item and r.status = 'open' returning r.id, r.reporter_id)
  insert into public.notices (user_id, kind, item_id, lost_report_id) select o.reporter_id, 'declined', item, o.id from opened o;
  delete from public.notices n where n.item_id = item and n.kind in ('ready', 'found');
end $$;

-- ---------- reports ----------

drop function public.create_found_report(text, text[], text, text, text, date, text);
create function public.create_found_report(category text, colours text[], brand text, description text,
  found_place text, found_on date, photo_path text default null, item_name text default null, basic_colours text[] default null,
  check_similar boolean default false)
returns table (id uuid, ref_no text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  name text := nullif(btrim(create_found_report.item_name), '');
  typed text[] := create_found_report.colours || create_found_report.basic_colours;
  twin text;
  code text;
begin
  perform private.check_report_limit(me);
  if check_similar then
    select i.ref_no into twin from public.items i
      where i.reporter_id = me and i.deleted_at is null and i.status <> 'claimed' and i.category = create_found_report.category
        and coalesce(lower(i.item_name) = lower(name), true) and abs(i.found_on - create_found_report.found_on) <= 3
        and (coalesce(cardinality(typed), 0) = 0 or cardinality(i.colours) = 0 or typed && (i.colours::text[] || i.basic_colours::text[]))
      order by i.created_at desc limit 1;
    if found then
      raise exception 'similar_report' using detail = twin;
    end if;
  end if;
  return query
    insert into public.items as i (reporter_id, category, colours, brand, description, found_place, found_on, original_path, photo_status, item_name, basic_colours)
    values (me, coalesce(create_found_report.category, ''), coalesce(create_found_report.colours, '{}'),
      nullif(btrim(create_found_report.brand), ''), nullif(btrim(create_found_report.description), ''),
      btrim(coalesce(create_found_report.found_place, '')), private.check_date(create_found_report.found_on),
      create_found_report.photo_path,
      case when create_found_report.photo_path is null then 'none' else 'pending' end::public.photo_status,
      name, coalesce(create_found_report.basic_colours, '{}'))
    returning i.id, i.ref_no;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

drop function public.create_lost_report(text, text[], text, text, text, date, text);
create function public.create_lost_report(category text, colours text[], brand text, description text,
  lost_place text, lost_on date, photo_path text default null, item_name text default null, basic_colours text[] default null,
  check_similar boolean default false)
returns table (id uuid, ref_no text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  name text := nullif(btrim(create_lost_report.item_name), '');
  typed text[] := create_lost_report.colours || create_lost_report.basic_colours;
  twin text;
  code text;
begin
  perform private.check_report_limit(me);
  if check_similar then
    select r.ref_no into twin from public.lost_reports r
      where r.reporter_id = me and r.deleted_at is null and r.status = 'open' and r.category = create_lost_report.category
        and coalesce(lower(r.item_name) = lower(name), true) and abs(r.lost_on - create_lost_report.lost_on) <= 3
        and (coalesce(cardinality(typed), 0) = 0 or cardinality(r.colours) = 0 or typed && (r.colours::text[] || r.basic_colours::text[]))
      order by r.created_at desc limit 1;
    if found then
      raise exception 'similar_report' using detail = twin;
    end if;
  end if;
  return query
    insert into public.lost_reports as r (reporter_id, category, colours, brand, description, lost_place, lost_on, photo_path, item_name, basic_colours)
    values (me, coalesce(create_lost_report.category, ''), coalesce(create_lost_report.colours, '{}'),
      nullif(btrim(create_lost_report.brand), ''), nullif(btrim(create_lost_report.description), ''),
      btrim(coalesce(create_lost_report.lost_place, '')), private.check_date(create_lost_report.lost_on),
      create_lost_report.photo_path, name, coalesce(create_lost_report.basic_colours, '{}'))
    returning r.id, r.ref_no;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

drop function public.my_reports();
create function public.my_reports()
returns table (kind text, id uuid, ref_no text, category text, colours text[], brand text, description text,
  place text, happened_on date, status text, created_at timestamptz, item_name text, has_photo boolean, photo_state text,
  received_at timestamptz, returned_at timestamptz, found_item_ref text, found_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select 'found', i.id, i.ref_no, i.category::text, i.colours::text[], i.brand, i.description, i.found_place, i.found_on,
      case when i.deleted_at is null then i.status::text else 'removed' end, i.created_at, i.item_name, i.photo_status = 'approved',
      case i.photo_status when 'none' then 'none' when 'approved' then 'photo' else 'private' end,
      i.received_at, c.claimed_at, null::text, null::timestamptz
    from public.items i left join public.claims c on c.item_id = i.id
    where i.reporter_id = me and i.hidden_at is null and (i.deleted_at is null or i.deleted_at > now() - interval '7 days')
    union all
    select 'lost', r.id, r.ref_no, r.category::text, r.colours::text[], r.brand, r.description, r.lost_place, r.lost_on,
      case when r.deleted_at is null then r.status else 'removed' end, r.created_at, r.item_name, r.photo_path is not null,
      case when r.photo_path is null then 'none' else 'photo' end,
      null::timestamptz, case when r.status = 'closed' then c.claimed_at end, i.ref_no, r.found_at
    from public.lost_reports r
    left join public.items i on i.id = r.found_item_id
    left join public.claims c on c.item_id = i.id
    where r.reporter_id = me and r.hidden_at is null and (r.deleted_at is null or r.deleted_at > now() - interval '7 days')
    order by 11 desc;
end $$;

-- The same mark as a deletion by staff, so all that leaves out deleted rows leaves out these too. Admin sees it under "Deleted".
create function public.withdraw_report(kind text, id uuid) returns table (bucket text, path text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  why constant text := 'Withdrawn by the reporter';
  i public.items;
  r public.lost_reports;
begin
  if withdraw_report.kind = 'found' then
    -- The same answer for a report of somebody else and for one that is not there.
    select * into i from public.items x where x.id = withdraw_report.id and x.reporter_id = me and x.deleted_at is null for update;
    if not found then
      raise exception 'report_not_found';
    end if;
    if i.status <> 'reported' then
      raise exception 'already_received';
    end if;
    update public.items x set deleted_at = now(), deleted_by = me, delete_reason = why, hidden_at = now(),
      original_path = null, redacted_path = null, photo_status = 'none', photo_by = null, photo_note = null where x.id = i.id;
    perform private.log('withdraw_report', i.id, i.ref_no);
    return query select * from (values ('originals', i.original_path::text), ('redacted', i.redacted_path::text)) v (b, p) where v.p is not null;
  elsif withdraw_report.kind = 'lost' then
    select * into r from public.lost_reports x where x.id = withdraw_report.id and x.reporter_id = me and x.deleted_at is null for update;
    if not found then
      raise exception 'report_not_found';
    end if;
    if r.status <> 'open' then
      raise exception 'report_closed';
    end if;
    update public.lost_reports x set deleted_at = now(), deleted_by = me, delete_reason = why, hidden_at = now(), photo_path = null,
      found_item_id = null, found_at = null where x.id = r.id;
    delete from public.notices n where n.lost_report_id = r.id;
    perform private.log('withdraw_report', null, r.ref_no);
    return query select 'lost', r.photo_path::text where r.photo_path is not null;
  else
    raise exception 'bad_kind';
  end if;
end $$;

create function public.hide_report(kind text, id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  removed boolean;
begin
  if hide_report.kind = 'found' then
    update public.items x set hidden_at = case when x.deleted_at is not null then now() end
      where x.id = hide_report.id and x.reporter_id = me returning x.deleted_at is not null into removed;
  elsif hide_report.kind = 'lost' then
    update public.lost_reports x set hidden_at = case when x.deleted_at is not null then now() end
      where x.id = hide_report.id and x.reporter_id = me returning x.deleted_at is not null into removed;
  else
    raise exception 'bad_kind';
  end if;
  if removed is null then
    raise exception 'report_not_found';
  end if;
  if not removed then
    raise exception 'not_removed';
  end if;
end $$;

-- ---------- "This is mine" ----------
-- Order of the locks everywhere: locations, item, lost report, request.

create function public.ask_for_item(item uuid, proof text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  -- Not staff: nobody can answer their own request.
  me uuid := private.require_role('{member}');
  i public.items;
  new_id uuid;
begin
  if proof is null or char_length(btrim(proof)) not between 10 and 300 then
    raise exception 'bad_proof';
  end if;
  perform private.lock_person(me);
  i := private.lock_item(item);
  if i.status <> 'stored' then
    raise exception 'item_not_found';  -- the same answer, so nobody learns of an item that is not public
  end if;
  if exists (select from public.owner_requests q where q.item_id = item and q.user_id = me and q.status in ('open', 'ready')) then
    raise exception 'already_asked';
  end if;
  if (select count(*) from public.owner_requests q where q.user_id = me and q.status in ('open', 'ready')) >= 3 then
    raise exception 'too_many_open';
  end if;
  -- Else "ask, cancel, ask" could go on for ever, or be used to guess the description.
  if (select count(*) from public.owner_requests q where q.user_id = me and private.kl_date(q.created_at) = private.kl_date(now())) >= 10 then
    raise exception 'too_many_today';
  end if;
  insert into public.owner_requests (item_id, user_id, proof) values (item, me, btrim(proof)) returning id into new_id;
  return new_id;
end $$;

create function public.cancel_request(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  q public.owner_requests;
begin
  select * into q from public.owner_requests x where x.id = cancel_request.id and x.user_id = me for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if q.status not in ('open', 'ready') then
    raise exception 'request_closed';
  end if;
  update public.owner_requests x set status = 'cancelled', updated_at = now() where x.id = q.id;
  delete from public.notices n where n.user_id = me and n.item_id = q.item_id and n.kind = 'ready';
end $$;

create function public.my_requests()
returns table (id uuid, item_id uuid, ref_no text, category text, colours text[], item_name text, found_place text, found_on date,
  has_photo boolean, photo_state text, proof text, status text, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select q.id, i.id, i.ref_no, i.category::text, i.colours::text[],
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end, i.found_place, i.found_on,
      i.photo_status = 'approved' and i.status = 'stored',
      case when i.photo_status = 'none' then 'none' when i.photo_status = 'approved' and i.status = 'stored' then 'photo' else 'private' end,
      q.proof, q.status, q.created_at, q.updated_at
    from public.owner_requests q join public.items i on i.id = q.item_id
    where q.user_id = me order by q.created_at desc, q.id;
end $$;

create function public.answer_request(id uuid, answer text, seen text default 'open') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  q public.owner_requests;
  i public.items;
begin
  if answer is null or answer not in ('ready', 'declined') then
    raise exception 'bad_answer';
  end if;
  select * into q from public.owner_requests x where x.id = answer_request.id;
  if not found then
    raise exception 'request_not_found';
  end if;
  i := private.lock_item(q.item_id);
  select * into q from public.owner_requests x where x.id = answer_request.id for update;
  -- Another staff member, the person or a claim was faster than this page.
  if q.status is distinct from seen or not (q.status = 'open' or (q.status = 'ready' and answer = 'declined')) then
    raise exception 'already_answered';
  end if;
  if i.status <> 'stored' then
    raise exception 'not_stored';
  end if;
  if answer = 'ready' and private.kept_for(i.id) <> q.user_id then
    raise exception 'kept_for_other';
  end if;
  update public.owner_requests x set status = answer, updated_at = now() where x.id = q.id;
  delete from public.notices n where n.user_id = q.user_id and n.item_id = i.id and n.kind = 'ready';
  insert into public.notices (user_id, kind, item_id) values (q.user_id, answer, i.id);
  perform private.log('answer_request', i.id, i.ref_no || ' ' || answer || ' for ' || (select p.login_id from public.profiles p where p.id = q.user_id));
end $$;

-- ---------- lost report found ----------

create function public.mark_lost_found(report uuid, item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items := private.lock_item(item);
  r public.lost_reports;
begin
  if i.status <> 'stored' then
    raise exception 'not_stored';
  end if;
  r := private.lock_lost_report(report);
  if r.status <> 'open' then
    raise exception 'report_closed';
  end if;
  if r.found_item_id is not null then
    raise exception 'already_marked';
  end if;
  if private.kept_for(item) <> r.reporter_id then
    raise exception 'kept_for_other';
  end if;
  update public.lost_reports x set found_item_id = item, found_at = now() where x.id = report;
  insert into public.notices (user_id, kind, item_id, lost_report_id) values (r.reporter_id, 'found', item, report);
  perform private.log('mark_lost_found', item, r.ref_no || ' is ' || i.ref_no);
end $$;

create function public.unmark_lost_found(report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  r public.lost_reports := private.lock_lost_report(report);
begin
  if r.status <> 'open' then
    raise exception 'report_closed';
  end if;
  if r.found_item_id is null then
    raise exception 'not_marked';
  end if;
  update public.lost_reports x set found_item_id = null, found_at = null where x.id = report;
  delete from public.notices n where n.lost_report_id = report and n.kind = 'found';
  perform private.log('unmark_lost_found', r.found_item_id, r.ref_no || ' is not ' || (select i.ref_no from public.items i where i.id = r.found_item_id));
end $$;

-- ---------- notices ----------

create function public.my_notices()
returns table (id uuid, kind text, created_at timestamptz, read_at timestamptz, item_id uuid, item_ref_no text, category text,
  colours text[], item_name text, lost_report_id uuid, lost_ref_no text)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select n.id, n.kind, n.created_at, n.read_at, i.id, i.ref_no, i.category::text, i.colours::text[],
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end, r.id, r.ref_no
    from public.notices n join public.items i on i.id = n.item_id left join public.lost_reports r on r.id = n.lost_report_id
    where n.user_id = me order by n.created_at desc, n.id limit 50;
end $$;

create function public.read_notices(ids uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  update public.notices n set read_at = now() where n.user_id = me and n.read_at is null and (ids is null or n.id = any (ids));
end $$;

-- ---------- staff: places, facts, claims ----------

create or replace function public.receive_item(item uuid, cash numeric, slot int, evict_to_box int default null)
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
  if cash is null and (i.category in ('wallet', 'bag') or i.is_cash) then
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

create function public.move_to_slot(item uuid, slot int) returns void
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
  if slot is null then
    raise exception 'slot_required';
  end if;
  select l.label into new_place from public.locations l where l.id = slot and l.kind = 'shelf' and l.active;
  if not found then
    raise exception 'bad_slot';
  end if;
  if i.slot_id = slot then
    raise exception 'already_there';
  end if;
  if exists (select from public.items x where x.slot_id = slot) then
    raise exception 'slot_taken';
  end if;
  select l.label into old_place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
  update public.items x set slot_id = slot, box_id = null where x.id = item;
  insert into public.movements (item_id, from_label, to_label, reason, moved_by) values (item, old_place, new_place, 'moved_to_slot', me);
  perform private.log('move_to_slot', item, i.ref_no || ' from ' || old_place || ' to ' || new_place);
end $$;

create function private.changed(label text, was text, now_is text) returns text
language sql immutable set search_path = '' as $$
  select label || ': ' || coalesce(nullif(left(was, 60), ''), 'none') || ' > ' || coalesce(nullif(left(now_is, 60), ''), 'none')
  where was is distinct from now_is
$$;

create function public.edit_item(item uuid, item_name text default null, colours text[] default null, basic_colours text[] default null,
  brand text default null, description text default null, found_place text default null, found_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  n public.items;
  changes text;
  code text;
begin
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  -- Two steps, because the table works out `is_cash` and refuses an approved photo of money.
  update public.items x set
    item_name = case when edit_item.item_name is null then x.item_name else nullif(btrim(edit_item.item_name), '') end,
    colours = coalesce(edit_item.colours, x.colours),
    basic_colours = coalesce(edit_item.basic_colours, case when edit_item.colours is null then x.basic_colours else '{}' end),
    brand = case when edit_item.brand is null then x.brand else nullif(btrim(edit_item.brand), '') end,
    description = case when edit_item.description is null then x.description else nullif(btrim(edit_item.description), '') end,
    found_place = coalesce(btrim(edit_item.found_place), x.found_place),
    found_on = case when edit_item.found_on is null then x.found_on else private.check_date(edit_item.found_on) end,
    photo_status = case when i.photo_status = 'approved' then 'pending' else i.photo_status end,
    photo_by = null
  where x.id = item returning * into n;
  update public.items x set
    photo_status = case when n.is_cash and i.photo_status = 'approved' then 'hidden'
      when i.is_cash and not n.is_cash and i.photo_status <> 'none' then 'pending' else i.photo_status end,
    photo_by = case when n.is_cash = i.is_cash then i.photo_by end
  where x.id = item;
  changes := nullif(concat_ws('; ', private.changed('name', i.item_name, n.item_name),
    private.changed('colours', array_to_string(i.colours, ', '), array_to_string(n.colours, ', ')),
    private.changed('brand', i.brand, n.brand), private.changed('description', i.description, n.description),
    private.changed('place', i.found_place, n.found_place), private.changed('date', i.found_on::text, n.found_on::text)), '');
  if changes is not null then
    perform private.log('edit_item', item, i.ref_no || ' ' || changes);
  end if;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
end $$;

drop function public.record_claim(uuid, text, text, text, boolean);
create function public.record_claim(item uuid, name text, login_id text, photo_path text, consent boolean, no_photo_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  -- An IC number is often written with hyphens.
  claimant_id text := upper(regexp_replace(coalesce(record_claim.login_id, ''), '[\s-]', '', 'g'));
  winner uuid := (select p.id from public.profiles p where p.login_id = claimant_id);
  kept uuid;
  i public.items;
  old_place text;
  code text;
begin
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status <> 'stored' then
    raise exception 'not_stored';
  end if;
  insert into public.claims (item_id, claimant_name, claimant_login_id, photo_path, consent, recorded_by, no_photo_reason)
    values (item, btrim(coalesce(name, '')), claimant_id,
      -- No photo and no reason: '' is refused as a path.
      case when record_claim.photo_path is null and record_claim.no_photo_reason is null and record_claim.consent then '' else record_claim.photo_path end,
      coalesce(record_claim.consent, false), me,
      case when record_claim.photo_path is null then btrim(record_claim.no_photo_reason) end);
  select l.label into old_place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
  update public.items x set status = 'claimed', slot_id = null, box_id = null where x.id = item;
  insert into public.movements (item_id, from_label, reason, moved_by) values (item, old_place, 'claimed', me);
  kept := private.kept_for(item);
  perform private.log('record_claim', item, i.ref_no || ' from ' || old_place
    || coalesce('; was kept for ' || (select p.login_id from public.profiles p where p.id = kept and p.id is distinct from winner), ''));
  perform private.close_waiting(item, winner);
  if i.reporter_id is distinct from winner then
    insert into public.notices (user_id, kind, item_id) values (i.reporter_id, 'returned', item);
  end if;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create function public.undo_claim(item uuid, reason text) returns table (photo_path text, place text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{admin}');
  why text;
  i public.items;
  c public.claims;
  l public.locations;
begin
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status <> 'claimed' then
    raise exception 'not_claimed';
  end if;
  why := private.check_reason(undo_claim.reason);
  select * into c from public.claims x where x.item_id = item for update;
  select p.* into l from public.locations p
    where p.active and not exists (select from public.items x where x.slot_id = p.id)
    order by p.label is distinct from (select m.from_label from public.movements m where m.item_id = item and m.reason = 'claimed' order by m.id desc limit 1),
      p.kind = 'box', case when p.kind = 'shelf' then p.label collate "C" end, p.id
    limit 1;
  update public.items x set status = 'stored', slot_id = case when l.kind = 'shelf' then l.id end, box_id = case when l.kind = 'box' then l.id end
    where x.id = item;
  insert into public.movements (item_id, to_label, reason, moved_by) values (item, l.label, 'claim_undone', me);
  -- First without its path, which puts the photo on the list to erase. The row must go, because an item has only one claim.
  update public.claims x set photo_path = null where x.id = c.id;
  delete from public.claims x where x.id = c.id;
  update public.owner_requests q set status = 'open', updated_at = now() where q.item_id = item and q.status = 'returned';
  update public.lost_reports r set status = 'open' where r.found_item_id = item and r.status = 'closed' and r.deleted_at is null;
  delete from public.notices n where n.item_id = item and n.kind = 'returned';
  perform private.log('undo_claim', item, i.ref_no || ' to ' || l.label || ', was claimed by ' || c.claimant_name
    || ' (ID ends in ' || right(c.claimant_login_id, 4) || '): ' || why);
  photo_path := c.photo_path;
  place := l.label;
  return next;
end $$;

create function public.staff_numbers() returns table (received_this_month int, returned_this_month int)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
begin
  return query select
    (select count(*)::int from public.items i where i.received_at >= month_start and i.deleted_at is null),
    (select count(*)::int from public.claims c join public.items i on i.id = c.item_id where c.claimed_at >= month_start and i.deleted_at is null);
end $$;

-- ---------- delete ----------

create or replace function public.delete_items(items uuid[], reason text)
returns table (id uuid, ref_no text, original_path text, redacted_path text, claim_photo_path text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  ids uuid[] := array(select distinct u from unnest(delete_items.items) u);
  why text;
  i public.items;
  old_place text;
  done int := 0;
begin
  if coalesce(cardinality(delete_items.items), 0) not between 1 and 50 or array_position(ids, null) is not null then
    raise exception 'bad_items';
  end if;
  why := private.check_reason(delete_items.reason);
  -- The same lock as receive, move and claim: a slot is freed while none of them runs.
  lock table public.locations in share row exclusive mode;
  for i in select * from public.items x where x.id = any (ids) and x.deleted_at is null order by x.id for update loop
    done := done + 1;
    select c.photo_path into claim_photo_path from public.claims c where c.item_id = i.id;
    select l.label into old_place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
    update public.items x set deleted_at = now(), deleted_by = me, delete_reason = why,
      slot_id = null, box_id = null, original_path = null, redacted_path = null, photo_status = 'none', photo_by = null, photo_note = null
    where x.id = i.id;
    update public.claims c set photo_path = null where c.item_id = i.id;
    perform private.close_waiting(i.id, null);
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

create or replace function public.delete_lost_reports(reports uuid[], reason text)
returns table (id uuid, ref_no text, photo_path text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  ids uuid[] := array(select distinct u from unnest(reports) u);
  why text;
  r public.lost_reports;
  done int := 0;
begin
  if coalesce(cardinality(reports), 0) not between 1 and 50 or array_position(ids, null) is not null then
    raise exception 'bad_reports';
  end if;
  why := private.check_reason(delete_lost_reports.reason);
  for r in select * from public.lost_reports x where x.id = any (ids) and x.deleted_at is null order by x.id for update loop
    done := done + 1;
    update public.lost_reports x set deleted_at = now(), deleted_by = me, delete_reason = why, photo_path = null,
      found_item_id = null, found_at = null where x.id = r.id;
    delete from public.notices n where n.lost_report_id = r.id;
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

-- ---------- photos ----------

create or replace function public.save_photo_review(item uuid, tags jsonb, boxes jsonb, redacted_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  same boolean := boxes is null and save_photo_review.redacted_path is null;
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
    photo_status = case when same then x.photo_status else 'pending' end,
    photo_by = case when same then x.photo_by end,
    photo_note = case when same then x.photo_note end
  where x.id = item;
  perform private.log('save_photo_review', item, i.ref_no);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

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
    if i.is_cash or (i.photo_never and coalesce(i.redaction_boxes, '[]') = '[]') then
      raise exception 'sensitive_item';
    end if;
    if i.redacted_path is null then
      raise exception 'no_redacted_copy';
    end if;
    if decide_photo.redacted_path is distinct from i.redacted_path then
      raise exception 'copy_changed';
    end if;
  end if;
  update public.items x set photo_status = decision::public.photo_status, photo_by = 'staff', photo_note = null where x.id = item;
  perform private.log('decide_photo', item, i.ref_no || ' ' || decision);
end $$;

create function public.save_ai_photo(item uuid, original_path text, tags jsonb, boxes jsonb, redacted_path text, decision text, note text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  i public.items;
  code text;
begin
  if decision is null or decision not in ('approved', 'hidden') then
    raise exception 'bad_decision';
  end if;
  if save_ai_photo.tags is not null then
    perform private.check_tags(save_ai_photo.tags);
  end if;
  if boxes is not null then
    perform private.check_boxes(boxes);
  end if;
  if decision = 'approved' and save_ai_photo.redacted_path is null then
    raise exception 'no_redacted_copy';
  end if;
  select * into i from public.items x where x.id = item and x.deleted_at is null and x.status <> 'claimed' for update;
  if not found or i.original_path is null or i.original_path is distinct from save_ai_photo.original_path or i.photo_by = 'staff' then
    return false;
  end if;
  if i.is_cash or (i.photo_never and coalesce(boxes, '[]') = '[]') then
    decision := 'hidden';
  end if;
  update public.items x set tags = coalesce(save_ai_photo.tags, x.tags), redaction_boxes = boxes, redacted_path = save_ai_photo.redacted_path,
    photo_status = decision::public.photo_status, photo_by = 'ai', photo_note = nullif(btrim(note), '')
  where x.id = item;
  return true;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create or replace function public.set_item_photo(item uuid, photo_path text) returns void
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
    tags = null, photo_status = 'pending', photo_by = null, photo_note = null
  where x.id = item;
  perform private.log('set_item_photo', item, i.ref_no || case when i.original_path is null then ' photo added' else ' photo replaced' end);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

create or replace function public.correct_category(item uuid, category text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  now_sensitive boolean;
  now_never boolean;
  new_status public.photo_status;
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
    photo_status = case when i.photo_status = 'approved' then 'pending' else i.photo_status end,
    photo_by = null
  where x.id = item returning x.sensitive, x.photo_never into now_sensitive, now_never;
  new_status := case
    when i.photo_status = 'approved' and now_never then 'hidden'
    when i.photo_status = 'approved' and now_sensitive then 'pending'
    when i.sensitive and not now_sensitive and i.photo_status <> 'none' then 'pending'
    else i.photo_status end;
  update public.items x set
    photo_status = new_status,
    photo_by = case when new_status = i.photo_status then i.photo_by end,
    photo_note = case when new_status = i.photo_status then i.photo_note end,
    -- The copy was covered under the rules of the old category: on a photo of a wallet the keys beside it stay
    -- readable. Without the copy, a page that was open before this change cannot approve it.
    redacted_path = case when now_never or (now_sensitive and not i.sensitive) then null else i.redacted_path end,
    redaction_boxes = case when now_never or (now_sensitive and not i.sensitive) then null else i.redaction_boxes end
  where x.id = item;
  perform private.log('correct_category', item, i.ref_no || ' from ' || i.category || ' to ' || correct_category.category);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
end $$;

create function public.log_original_view(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
begin
  select * into i from public.items x where x.id = item and x.deleted_at is null;
  if not found then
    raise exception 'item_not_found';
  end if;
  if i.original_path is null then
    raise exception 'no_photo';
  end if;
  perform private.log('log_original_view', item, i.ref_no);
end $$;

-- ---------- server only ----------

drop function public.shortlist_items(jsonb, int);
create function public.shortlist_items(tags jsonb, "limit" int default 10, found_from date default null, ties_to int default null,
  with_photo boolean default true)
returns table (id uuid, ref_no text, category text, sensitive boolean, photo_never boolean, colours text[], brand text, found_place text,
  found_on date, photo_status text, original_path text, redacted_path text, score int, item_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  q jsonb := shortlist_items.tags;
  cap int := least(greatest(coalesce("limit", 10), 1), 50);
begin
  if q is null then
    raise exception 'bad_tags';
  end if;
  perform private.check_tags(q);
  return query
    with scored as (
      select i as item, p.brand as shown_brand, p.item_name as shown_name, s.points,
        row_number() over (order by s.points desc, i.received_at desc, i.ref_no desc) as place, rank() over (order by s.points desc) as points_place
      from public.items i
      join private.public_items(true) p on p.id = i.id  -- stored, and with the brand and name that the public may see
      -- An item whose AI tags failed is scored on what the reporter filled in.
      cross join lateral (select coalesce(i.tags, jsonb_build_object('category', i.category, 'colours', i.colours,
        'brand_or_text', i.brand, 'features', array_remove(array[i.item_name, i.description], null))) as t) x
      cross join lateral (select (
        case when q ->> 'category' = x.t ->> 'category' then 5 else 0 end
        + 2 * (select count(*) from jsonb_array_elements_text(q -> 'colours') c where x.t -> 'colours' ? c or c = any (i.basic_colours))
        + least(6, (select count(*) from unnest(private.tag_words(q)) w where w = any (private.tag_words(x.t))))
      )::int as points) s
      where (i.original_path is not null or not coalesce(with_photo, true)) and (found_from is null or i.found_on >= found_from))
    select (r.item).id, (r.item).ref_no, (r.item).category::text, (r.item).sensitive or (r.item).is_cash, (r.item).photo_never,
      (r.item).colours::text[], r.shown_brand, (r.item).found_place, (r.item).found_on, (r.item).photo_status::text,
      (r.item).original_path::text, (r.item).redacted_path::text, r.points, r.shown_name
    from scored r
    where r.place <= cap or (r.points_place <= cap and r.place <= case when ties_to is null then 0 else least(ties_to, 50) end)
    order by r.place;
end $$;

create or replace function public.consume_ai("user" uuid, kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := consume_ai."user";
  their_role public.app_role;
  my_limit int;
  mine int;
  site int;
begin
  if consume_ai.kind is null or consume_ai.kind not in ('fill', 'search', 'staff', 'chat', 'check') then
    raise exception 'bad_kind';
  end if;
  select p.role into their_role from public.profiles p where p.id = who;
  if their_role is null or (consume_ai.kind = 'staff' and their_role = 'member') then
    raise exception 'not_allowed';
  end if;
  my_limit := case consume_ai.kind when 'fill' then 20 when 'search' then 10 when 'chat' then 15
    when 'check' then case when their_role = 'member' then 10 end end;  -- null: no limit for the person
  -- One at a time. The count below is a new statement, so it sees every call that finished before the lock.
  lock table public.ai_usage in share row exclusive mode;
  select count(*) filter (where a.user_id = who and a.kind = consume_ai.kind),
         coalesce(sum(case when a.kind in ('search', 'check') then 2 else 1 end), 0)
    into mine, site
    from public.ai_usage a
    where a.used_at > now() - interval '1 day' and private.kl_date(a.used_at) = private.kl_date(now());
  if mine >= my_limit then
    return 'user_limit';
  end if;
  if site + (case when consume_ai.kind in ('search', 'check') then 2 else 1 end) > 300 then
    return 'site_limit';
  end if;
  insert into public.ai_usage (user_id, kind) values (who, consume_ai.kind);
  return 'ok';
end $$;

-- What counts as one address: an IPv4 address, or the /64 network that one IPv6 customer has. '' when it is no address.
create function private.network(address text) returns text
language plpgsql immutable set search_path = '' as $$
declare a text := regexp_replace(btrim(address), '^::ffff:(?=[0-9]+\.)', '', 'i');
begin
  if a is null or a like '%/%' or not pg_input_is_valid(a, 'inet') then
    return '';
  end if;
  return case family(a::inet) when 6 then host(network(set_masklen(a::inet, 64))) else host(a::inet) end;
end $$;

drop function public.login_check(text);
-- Counts the try before the password is checked. The fifth try sets the lock; a right password removes it.
create function public.login_check(login_id text, address text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v text := private.clean_login_id(login_check.login_id);
  net text := private.network(login_check.address);
begin
  if net <> '' then
    -- An address is personal data, so it stays no longer than a day.
    delete from public.login_attempts a where (a.login_id, a.address) in (
      select b.login_id, b.address from public.login_attempts b
      where b.address <> '' and b.since < now() - interval '1 day' for update skip locked);
  end if;
  insert into public.login_attempts as a (login_id, address, failed_count) values (v, net, 1)
  on conflict on constraint login_attempts_pkey do update set
    failed_count = case when a.locked_until is null then a.failed_count + 1 else 1 end,
    since = case when a.locked_until is null then a.since else now() end,
    locked_until = case when a.locked_until is null and a.failed_count >= 4 then now() + interval '15 minutes' end
  where a.locked_until is null or a.locked_until <= now();
  if not found then
    return false;
  end if;
  if net = '' then
    return true;
  end if;
  -- The ID from all addresses together. Only tries that passed the first count come here, and only those of the last
  -- 15 minutes count, so one address alone can never reach this limit.
  insert into public.login_attempts as a (login_id, address, failed_count) values (v, '*', 1)
  on conflict on constraint login_attempts_pkey do update set
    failed_count = case when a.locked_until is null and a.since > now() - interval '15 minutes' then a.failed_count + 1 else 1 end,
    since = case when a.locked_until is null and a.since > now() - interval '15 minutes' then a.since else now() end,
    locked_until = case when a.locked_until is null and a.since > now() - interval '15 minutes' and a.failed_count >= 49
      then now() + interval '15 minutes' end
  where a.locked_until is null or a.locked_until <= now();
  return found;
end $$;

drop function public.login_result(text, boolean);
create function public.login_result(login_id text, ok boolean, address text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v text := private.clean_login_id(login_result.login_id);
  net text := private.network(login_result.address);
begin
  if ok then
    delete from public.login_attempts a where a.login_id = v and (a.address = net or (net <> '' and a.address = '*'));
  end if;
end $$;

-- ---------- rights ----------

revoke all on all functions in schema private from public;
revoke all on private.same_words from public, anon, authenticated, service_role;
revoke all on function
  public.list_public_items(text, text, int, boolean), public.public_item(text),
  public.create_found_report(text, text[], text, text, text, date, text, text, text[], boolean),
  public.create_lost_report(text, text[], text, text, text, date, text, text, text[], boolean),
  public.my_reports(), public.withdraw_report(text, uuid), public.hide_report(text, uuid),
  public.ask_for_item(uuid, text), public.cancel_request(uuid), public.my_requests(), public.my_notices(), public.read_notices(uuid[]),
  public.answer_request(uuid, text, text), public.mark_lost_found(uuid, uuid), public.unmark_lost_found(uuid),
  public.move_to_slot(uuid, int), public.edit_item(uuid, text, text[], text[], text, text, text, date),
  public.record_claim(uuid, text, text, text, boolean, text), public.undo_claim(uuid, text), public.staff_numbers(),
  public.log_original_view(uuid),
  public.save_ai_photo(uuid, text, jsonb, jsonb, text, text, text), public.shortlist_items(jsonb, int, date, int, boolean),
  public.login_check(text, text), public.login_result(text, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.list_public_items(text, text, int, boolean), public.public_item(text) to anon, authenticated;
grant execute on function
  public.create_found_report(text, text[], text, text, text, date, text, text, text[], boolean),
  public.create_lost_report(text, text[], text, text, text, date, text, text, text[], boolean),
  public.my_reports(), public.withdraw_report(text, uuid), public.hide_report(text, uuid),
  public.ask_for_item(uuid, text), public.cancel_request(uuid), public.my_requests(), public.my_notices(), public.read_notices(uuid[]),
  public.answer_request(uuid, text, text), public.mark_lost_found(uuid, uuid), public.unmark_lost_found(uuid),
  public.move_to_slot(uuid, int), public.edit_item(uuid, text, text[], text[], text, text, text, date),
  public.record_claim(uuid, text, text, text, boolean, text), public.undo_claim(uuid, text), public.staff_numbers(),
  public.log_original_view(uuid)
  to authenticated;
grant execute on function
  public.save_ai_photo(uuid, text, jsonb, jsonb, text, text, text), public.shortlist_items(jsonb, int, date, int, boolean),
  public.login_check(text, text), public.login_result(text, boolean, text)
  to service_role;
