/*
Version 3.
It works under the code that is live today: every old call keeps its argument names, columns and rights.
The general rules of HOW TO CALL are at the top of 0001_init.sql, the rest is at the top of 0006_version2.sql. Only what is new or
different is here.

NEW, MEMBER AND UP
  edit_report(kind 'lost'|'found', id uuid, category text, colours text[], basic_colours text[], item_name text, brand text,
              description text, place text, on_date date, photo_path text = null)      rows: bucket, path (also in photos_to_erase)
    Only the account that sent the report. Anybody else, staff too, gets report_not_found, as for a report that was removed.
    All fields are the full new values. null or '' empties item_name, brand and description; null empties the colours.
    photo_path: a new file in bucket `lost` (lost) or `originals` (found). null keeps the photo. A photo cannot be taken away.
    Lost: only while it is open and not marked as found. After it, search for possible matches again.
    Found: only until security has received it. When the category or the photo changed, or the item is money now or is no money any
      more, the covered copy and the tags go and photo_status is 'pending': run the AI check again when a photo is there.
      A photo that staff hid stays hidden until the sender adds another photo.
    A call that changes nothing is fine and does not count. It is never one of the 10 reports a day.
    Security that receives at the same moment waits for the edit and gets the new values, or the edit gets already_received.
    errors: bad_kind too_many_edits (30 a day for a person, lost and found together) report_not_found already_received report_closed
      bad_category bad_colours bad_item_name bad_brand bad_description bad_place bad_date bad_photo_path
      photo_used (also when it is the photo that the report has now)
    Activity: action 'edit_report', detail 'F-0001 changed place, photo': the names of the fields, never the text.

NEW, SERVER
  photos_to_check("limit" int = 50)         1 to 200 rows: id uuid, category, photo_state 'private'|'photo', note text|null
    The items at security or on their way there with a photo that has no copy to show yet ('private', these come first, stored
    items before reported ones), and then those that are shown blurred ('photo', note 'blurred'). Not what staff decided.

CHANGED
  Blurred photos. A copy is "blurred" when its boxes are [{"x":0,"y":0,"width":1,"height":1}], exactly one box, and its note is
    'blurred'. The new column items.photo_blurred says it: read that, do not compare the boxes.
  save_ai_photo, decide_photo: a blurred copy is accepted for every category, also card, keys and loose cash. Loose cash
    (items.is_cash) takes no other copy: save_ai_photo saves it as hidden, decide_photo answers sensitive_item.
    After a blurred copy save_ai_photo may bring a covered one at any time, also when the blurred one is public: so try again when
    photo_blurred is true and photo_by is not 'staff'. The other way round is allowed too, for a covered photo that is checked again and
    was not safe. Do not replace a covered copy only because AI is not available.
    What staff decided stands: save_ai_photo then answers false. decide_photo keeps the note 'blurred'.
    save_ai_photo sees that the photo was replaced, but not that the category changed since the check began: read items.category again
    right before the save, and check again when it is another one.
  edit_item: a blurred photo stays as it is, also when the item becomes money or is no money any more.
  list_public_items, public_item: a blurred photo gives has_photo true and photo_state 'photo', also when photos_all is false.
  list_public_items, public_item, my_requests, my_reports: photo_state
    'photo'    there is a photo to show
    'none'     nobody added a photo, or staff hid it. my_requests: also when the item is not at security any more
    'private'  only left where a photo waits for its first copy: the check still runs, or it failed, or AI held the photo back. Save a
               blurred copy then and it is gone. (Also in calls without photos_all for a covered card or keys: only version 1 calls so.)
  receive_item: cash_required only for a wallet and for loose cash (items.is_cash). An amount for another item is still kept.
  correct_cash: only for a wallet, loose cash, or an item that has a cash record already. New error: no_cash_item.
  my_reports: a removed report is there for 7 days (as before; now tested for both kinds).
*/

-- ---------- blurred photos ----------

alter table public.items drop constraint approved_photo_is_safe;
alter table public.items
  add column photo_blurred boolean not null generated always as (coalesce(redacted_path is not null and photo_note = 'blurred'
    and redaction_boxes = '[{"x":0,"y":0,"width":1,"height":1}]', false)) stored,
  add constraint approved_photo_is_safe check (photo_status <> 'approved' or photo_blurred or (redacted_path is not null and not is_cash
    and (not photo_never or coalesce(redaction_boxes <> '[]', false))));

-- `create or replace` keeps the rights. A comment above a function says what differs from the version before.

-- 0006: a blurred photo counts for every caller, and a photo that staff hid gives 'none'.
create or replace function private.public_items(photos_all boolean)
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
      case when p.shown then 'photo' when i.photo_status = 'none' or (i.photo_status = 'hidden' and i.photo_by = 'staff') then 'none'
        else 'private' end as photo_state, i.received_at,
      array_to_string(i.basic_colours, ' ') as basic
    from public.items i
    cross join lateral (select i.photo_status = 'approved' and (photos_all or not i.photo_never or i.photo_blurred) as shown) p
    -- The valuables are easy to claim for somebody who read the brand on the page.
    cross join lateral (select i.photo_status <> 'pending' and not i.sensitive and not i.is_cash
      and i.category not in ('earphones', 'watch', 'jewellery', 'electronics') as open) t
    where i.status = 'stored' and i.deleted_at is null
  ) s
$$;

-- 0008: only `photo_state`.
create or replace function public.my_requests()
returns table (id uuid, item_id uuid, ref_no text, category text, colours text[], item_name text, found_place text, found_on date,
  has_photo boolean, photo_state text, proof text, status text, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select q.id, i.id, i.ref_no, i.category::text, i.colours::text[],
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end, i.found_place, i.found_on,
      i.photo_status = 'approved' and i.status = 'stored',
      case when i.status <> 'stored' or i.photo_status = 'none' or (i.photo_status = 'hidden' and i.photo_by = 'staff') then 'none'
        when i.photo_status = 'approved' then 'photo' else 'private' end,
      q.proof,
      -- The same comparison as in record_claim.
      case when q.status = 'declined' and exists (select from public.claims c join public.profiles p on p.login_id = c.claimant_login_id
        where c.item_id = i.id and p.id = me) then 'returned' else q.status end,
      q.created_at, q.updated_at
    from public.owner_requests q join public.items i on i.id = q.item_id
    where q.user_id = me order by q.created_at desc, q.id;
end $$;

-- 0006: only `photo_state` of a found report.
create or replace function public.my_reports()
returns table (kind text, id uuid, ref_no text, category text, colours text[], brand text, description text,
  place text, happened_on date, status text, created_at timestamptz, item_name text, has_photo boolean, photo_state text,
  received_at timestamptz, returned_at timestamptz, found_item_ref text, found_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select 'found', i.id, i.ref_no, i.category::text, i.colours::text[], i.brand, i.description, i.found_place, i.found_on,
      case when i.deleted_at is null then i.status::text else 'removed' end, i.created_at, i.item_name, i.photo_status = 'approved',
      case when i.photo_status = 'approved' then 'photo' when i.photo_status = 'none' or i.photo_by = 'staff' then 'none' else 'private' end,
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

-- 0006: a blurred copy is fine for every item, and keeps its note.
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
    if not i.photo_blurred and (i.is_cash or (i.photo_never and coalesce(i.redaction_boxes, '[]') = '[]')) then
      raise exception 'sensitive_item';
    end if;
    if i.redacted_path is null then
      raise exception 'no_redacted_copy';
    end if;
    if decide_photo.redacted_path is distinct from i.redacted_path then
      raise exception 'copy_changed';
    end if;
  end if;
  update public.items x set photo_status = decision::public.photo_status, photo_by = 'staff',
    photo_note = case when i.photo_blurred then i.photo_note end where x.id = item;
  perform private.log('decide_photo', item, i.ref_no || ' ' || decision);
end $$;

-- 0006: loose cash may be public when it is blurred. The table checks it again.
create or replace function public.save_ai_photo(item uuid, original_path text, tags jsonb, boxes jsonb, redacted_path text, decision text, note text default null)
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
  if (i.is_cash and not coalesce(btrim(note) = 'blurred' and boxes = '[{"x":0,"y":0,"width":1,"height":1}]', false))
    or (i.photo_never and coalesce(boxes, '[]') = '[]') then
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

-- 0006: the second update leaves a blurred photo alone.
create or replace function public.edit_item(item uuid, item_name text default null, colours text[] default null, basic_colours text[] default null,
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
    photo_status = case when n.photo_blurred then i.photo_status when n.is_cash and i.photo_status = 'approved' then 'hidden'
      when i.is_cash and not n.is_cash and i.photo_status <> 'none' then 'pending' else i.photo_status end,
    photo_by = case when n.photo_blurred or n.is_cash = i.is_cash then i.photo_by end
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

create function public.photos_to_check("limit" int default 50) returns table (id uuid, category text, photo_state text, note text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.category::text, case when i.photo_status = 'approved' then 'photo' else 'private' end, i.photo_note
  from public.items i
  where i.original_path is not null and i.deleted_at is null and i.status <> 'claimed' and i.photo_by is distinct from 'staff'
    and (i.photo_status in ('pending', 'hidden') or i.photo_blurred)
  order by i.photo_status = 'approved', i.status = 'reported', i.created_at, i.id
  limit least(greatest(coalesce("limit", 50), 1), 200)
$$;

-- ---------- cash ----------

-- 0006: no longer required for a bag.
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
  if cash is null and (i.category = 'wallet' or i.is_cash) then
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

-- 0001: not for an item that has nothing to do with money.
create or replace function public.correct_cash(item uuid, amount numeric, reason text) returns void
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
  if i.category <> 'wallet' and not i.is_cash and not exists (select from public.cash_records c where c.item_id = i.id) then
    raise exception 'no_cash_item';
  end if;
  insert into public.cash_records (item_id, amount, kind, reason, recorded_by)
    values (item, correct_cash.amount, 'correction', why, me);
  perform private.log('correct_cash', item, i.ref_no || ' to RM ' || round(correct_cash.amount, 2) || ': ' || why);
end $$;

-- ---------- a report is edited after sending ----------

-- The names of the fields that differ between two rows, never their text. A column that a row does not have is not different.
create function private.changed_fields(was jsonb, now_is jsonb) returns text
language sql immutable set search_path = '' as $$
  select string_agg(f.name, ', ' order by f.place) from (
    select c.name, min(c.place) as place
    from (values (1, 'category', 'category'), (2, 'colours', 'colours'), (2, 'basic_colours', 'colours'), (3, 'item_name', 'name'),
      (4, 'brand', 'brand'), (5, 'description', 'description'), (6, 'found_place', 'place'), (6, 'lost_place', 'place'),
      (7, 'found_on', 'date'), (7, 'lost_on', 'date'), (8, 'original_path', 'photo'), (8, 'photo_path', 'photo')) c (place, col, name)
    where was -> c.col is distinct from now_is -> c.col group by c.name) f
$$;

create function public.edit_report(kind text, id uuid, category text, colours text[], basic_colours text[], item_name text, brand text,
  description text, place text, on_date date, photo_path text default null)
returns table (bucket text, path text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{member,security,admin}');
  new_photo text := edit_report.photo_path;
  i public.items;
  n public.items;
  r public.lost_reports;
  s public.lost_reports;
  check_again boolean;
  staff_hid boolean;
  changes text;
  code text;
begin
  if edit_report.kind is null or edit_report.kind not in ('lost', 'found') then
    raise exception 'bad_kind';
  end if;
  -- Counted in the log, which nobody can change. The lock makes edits that are sent together wait for each other.
  perform private.lock_person(me);
  if (select count(*) from public.activity_log l where l.actor_id = me and l.action = 'edit_report'
      and l.at > now() - interval '1 day' and private.kl_date(l.at) = private.kl_date(now())) >= 30 then
    raise exception 'too_many_edits';
  end if;

  if edit_report.kind = 'found' then
    -- Waits for security when they receive it now, and then reads what they saved. The same answer for a report of somebody else and
    -- for one that is not there.
    select * into i from public.items x where x.id = edit_report.id and x.reporter_id = me and x.deleted_at is null for update;
    if not found then
      raise exception 'report_not_found';
    end if;
    if i.status <> 'reported' then
      raise exception 'already_received';
    end if;
    if i.original_path = new_photo then
      raise exception 'photo_used';  -- as in set_item_photo
    end if;
    -- Two steps, because the table works out `is_cash` and `photo_never`, and refuses some approved photos.
    update public.items x set
      category = coalesce(edit_report.category, ''),
      colours = coalesce(edit_report.colours, '{}'),
      basic_colours = coalesce(edit_report.basic_colours, '{}'),
      item_name = nullif(btrim(edit_report.item_name), ''),
      brand = nullif(btrim(edit_report.brand), ''),
      description = nullif(btrim(edit_report.description), ''),
      found_place = btrim(coalesce(edit_report.place, '')),
      found_on = private.check_date(edit_report.on_date),
      original_path = coalesce(new_photo, x.original_path),
      photo_status = case when new_photo is not null or i.photo_status = 'approved' then 'pending' else i.photo_status end,
      photo_by = null
    where x.id = i.id returning * into n;
    check_again := new_photo is not null or n.category <> i.category or n.is_cash <> i.is_cash;
    -- The picture that staff did not want is still the same, so another category must not bring it back.
    staff_hid := new_photo is null and i.photo_status = 'hidden' and coalesce(i.photo_by = 'staff', false);
    if check_again then
      -- Copy, boxes and tags were made for the old photo or by the rules of the old category.
      update public.items x set redacted_path = null, redaction_boxes = null, tags = null, photo_note = null,
        photo_status = case when n.original_path is null then 'none' when staff_hid then 'hidden' else 'pending' end::public.photo_status,
        photo_by = case when staff_hid then 'staff' end
      where x.id = i.id;
    else
      update public.items x set photo_status = i.photo_status, photo_by = i.photo_by where x.id = i.id;
    end if;
    changes := private.changed_fields(to_jsonb(i), to_jsonb(n));
    if changes is not null then
      perform private.log('edit_report', i.id, i.ref_no || ' changed ' || changes);
    end if;
    return query select * from (values ('originals', case when new_photo is not null then i.original_path::text end),
      ('redacted', case when check_again then i.redacted_path::text end)) v (b, p) where v.p is not null;
  else
    select * into r from public.lost_reports x where x.id = edit_report.id and x.reporter_id = me and x.deleted_at is null for update;
    if not found then
      raise exception 'report_not_found';
    end if;
    if r.status <> 'open' or r.found_item_id is not null then
      raise exception 'report_closed';
    end if;
    if r.photo_path = new_photo then
      raise exception 'photo_used';
    end if;
    update public.lost_reports x set
      category = coalesce(edit_report.category, ''),
      colours = coalesce(edit_report.colours, '{}'),
      basic_colours = coalesce(edit_report.basic_colours, '{}'),
      item_name = nullif(btrim(edit_report.item_name), ''),
      brand = nullif(btrim(edit_report.brand), ''),
      description = nullif(btrim(edit_report.description), ''),
      lost_place = btrim(coalesce(edit_report.place, '')),
      lost_on = private.check_date(edit_report.on_date),
      photo_path = coalesce(new_photo, x.photo_path)
    where x.id = r.id returning * into s;
    changes := private.changed_fields(to_jsonb(r), to_jsonb(s));
    if changes is not null then
      perform private.log('edit_report', null, r.ref_no || ' changed ' || changes);
    end if;
    return query select 'lost', r.photo_path::text where new_photo is not null and r.photo_path is not null;
  end if;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
  when unique_violation then
    raise exception 'photo_used';
end $$;

-- ---------- rights ----------

revoke all on function private.changed_fields(jsonb, jsonb) from public;
revoke all on function
  public.edit_report(text, uuid, text, text[], text[], text, text, text, text, date, text), public.photos_to_check(int)
  from public, anon, authenticated, service_role;
grant execute on function public.edit_report(text, uuid, text, text[], text[], text, text, text, text, date, text) to authenticated;
grant execute on function public.photos_to_check(int) to service_role;
