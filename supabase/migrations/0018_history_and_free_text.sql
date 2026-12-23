/*
Version 4.4: History undo and hide, kept photos of deleted items,
and free-text "This is mine".
It works under the code that is live today. Version 1 of the site calls delete_items, delete_lost_reports, move_to_box,
correct_category, decide_photo, ask_for_item and restore_deleted with the same arguments and gets the same columns; it does not
call undo_change or hide_history. Pre-0018 rows of activity_log have hidden_at, hidden_by and undo = null.
The general rules of HOW TO CALL are at the top of 0001_init.sql, 0006_version2.sql, 0009_version3.sql and 0017_history_and_news.sql.
Only what is different is here.
Apply after 0017. Nothing here depends on a later file.

TABLES
  owner_requests: bad_proof now allows 1 to 2,000 characters after trimming (was 10 to 300).
  items, lost_reports: deleted_is_complete no longer requires empty photo paths on deleted rows.
  activity_log: adds hidden_at timestamptz, hidden_by uuid (references profiles), undo jsonb (null when undo_change cannot undo
    the row). Readable for security and admin only (via existing read_staff policy); members and visitors read nothing.
    Rows still cannot be deleted, truncated or edited directly ('add_only'); only hide_history may set hidden_at and hidden_by once.

CHANGED, MEMBER
  ask_for_item(item uuid, proof text)             proof is 1 to 2,000 characters after trimming (was 10 to 300). Error stays bad_proof.
  my_reports(), my_requests(), my_notices()       same signatures and columns; deleted items and lost reports report has_photo = false
    and photo_state = 'none', so non-staff never see kept photos of deleted things.
  withdraw_report(kind, id)                       unchanged: still empties photo paths and queues them in photos_to_erase.

CHANGED, SECURITY AND ADMIN
  delete_items(items uuid[], reason text)         keeps original_path, redacted_path, photo_status, photo_by and photo_note on items,
    so the erase trigger queues nothing for them. Still empties claims.photo_path (queued as before). Returns the same columns, with
    original_path = null and redacted_path = null (only claim_photo_path is returned for erasure).
  delete_lost_reports(reports uuid[], reason text) keeps photo_path on lost_reports; returns photo_path = null.
  restore_deleted(kind text, id uuid)             brings the item or lost report back with its kept photo in its exact state (a pending
    or hidden photo never becomes public). Refuses with 'cannot_undo' when the latest delete_items / delete_lost_reports row for that
    item or report was hidden via hide_history. A withdrawal after that delete counts as the latest one, so it can still come back.
  move_to_slot, move_to_box, correct_category, edit_item, decide_photo
    same signatures, behaviour and errors; each now saves the old values in activity_log.undo.

NEW, SECURITY AND ADMIN
  undo_change(entry bigint) returns void
    Undoes one row of move_to_slot, move_to_box, correct_category, edit_item or decide_photo, and writes an 'undo_change' row whose
    detail names the ref_no and what came back. Locks locations (for moves) and the item.
    Errors: not_allowed, entry_not_found, slot_taken, and cannot_undo: another kind of row, no old values, the item is deleted or
    given back, the old place is not in use any more, or something newer changed the same thing.

    WHAT IS "NEWER": a row of the same item with a higher id, hidden or not. The kind of a row is undo.kind for an 'undo_change' row
    and its action for every other row, so the undo of a change counts as that change: coalesce(undo ->> 'kind', action).

      row to undo                 a newer row of these kinds blocks it
      move_to_slot, move_to_box   move_to_slot, move_to_box, receive_item, undo_receive, record_claim, undo_claim, delete_items,
                                  restore_deleted, withdraw_report. Also when the item is not at undo.to_slot_id / undo.to_box_id now
                                  (the full shelf sent it to a box: that is logged on the other item).
      correct_category            correct_category, edit_report
      edit_item                   edit_item, edit_report
      decide_photo                decide_photo, set_item_photo, save_photo_review, edit_report, and every row with
                                  undo.photo_changed = true (a category, an edit, or the undo of one, that changed the photo)

    Nothing else blocks: not log_original_view, not a cash correction, not an answer to a request.
    A newer photo decision does not block a category or an edit. The photo then stays as it is now, except that a photo that is public
    goes back to 'pending' when the thing becomes more private or money again. If nobody touched the photo since the change,
    it gets its old state back; 'approved' only for the same covered copy that was approved then.

    THE undo COLUMN
      move_to_slot, move_to_box   slot_id, box_id, place, to_slot_id, to_box_id
      correct_category            category, and the photo keys
      edit_item                   item_name, colours, basic_colours, brand, description, found_place, found_on, and the photo keys
      decide_photo                photo_status, photo_by, photo_note, redacted_path
      undo_change                 undone (id of the row that was undone), kind (its action), photo_changed. Cannot be undone itself, although
                                  undo is not null.
      The photo keys: photo_status, photo_by, photo_note, original_path, redacted_path (before), to_photo (the same five after),
      photo_changed.
  hide_history(entry bigint) returns void
    Sets hidden_at and hidden_by on the activity_log row. Calling it twice on an already-hidden row is a no-op. When the row is the
    current delete_items or delete_lost_reports row of a still-deleted item or lost report, it also empties the kept photo paths so
    the erase trigger queues the files for erasure, and restore_deleted afterwards refuses with 'cannot_undo'.
    Errors: not_allowed, entry_not_found.
*/

-- ---------- table and trigger changes ----------

alter table public.owner_requests
  drop constraint bad_proof,
  add constraint bad_proof check (char_length(btrim(proof)) between 1 and 2000);

alter table public.items
  drop constraint deleted_is_complete,
  add constraint deleted_is_complete check (case when deleted_at is null then num_nonnulls(deleted_by, delete_reason) = 0
    else num_nonnulls(deleted_by, delete_reason) = 2 and char_length(delete_reason) between 1 and 200 end);

alter table public.lost_reports
  drop constraint deleted_is_complete,
  add constraint deleted_is_complete check (case when deleted_at is null then num_nonnulls(deleted_by, delete_reason) = 0
    else num_nonnulls(deleted_by, delete_reason) = 2 and char_length(delete_reason) between 1 and 200 end);

alter table public.activity_log
  add column hidden_at timestamptz,
  add column hidden_by uuid references public.profiles (id),
  add column undo jsonb,
  add constraint hidden_is_complete check ((hidden_at is null) = (hidden_by is null));

create function private.activity_log_hide_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('sunwayfinder.hide_history', true) is distinct from 'on'
    or new.id is distinct from old.id
    or new.actor_id is distinct from old.actor_id
    or new.action is distinct from old.action
    or new.item_id is distinct from old.item_id
    or new.detail is distinct from old.detail
    or new.at is distinct from old.at
    or new.undo is distinct from old.undo
    or old.hidden_at is not null
    or new.hidden_at is null
    or new.hidden_by is null then
    raise exception 'add_only';
  end if;
  return new;
end $$;

drop trigger add_only on public.activity_log;
create trigger add_only_delete before delete or truncate on public.activity_log
  for each statement execute function private.refuse_change();
create trigger add_only before update on public.activity_log
  for each row execute function private.activity_log_hide_only();

drop function private.log(text, uuid, text);
create function private.log(action text, item uuid, detail text, undo jsonb default null) returns void
language sql set search_path = '' as $$
  insert into public.activity_log (actor_id, action, item_id, detail, undo)
  values ((select auth.uid()), action, item, detail, undo)
$$;

create function private.photo_state(i public.items) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('photo_status', i.photo_status, 'photo_by', i.photo_by, 'photo_note', i.photo_note,
    'original_path', i.original_path, 'redacted_path', i.redacted_path)
$$;

-- The photo keys of activity_log.undo: what a change of the category or the details did to the photo.
create function private.photo_undo(was public.items, now_is public.items) returns jsonb
language sql stable set search_path = '' as $$
  select private.photo_state(was) || jsonb_build_object('to_photo', private.photo_state(now_is),
    'photo_changed', private.photo_state(was) <> private.photo_state(now_is))
$$;

-- ---------- "This is mine" ----------

-- 0006: proof is 1 to 2,000 characters after trimming.
create or replace function public.ask_for_item(item uuid, proof text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  -- Not staff: nobody can answer their own request.
  me uuid := private.require_role('{member}');
  i public.items;
  new_id uuid;
begin
  if proof is null or char_length(btrim(proof)) not between 1 and 2000 then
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

-- ---------- delete and restore (kept photo paths) ----------

-- 0006: keeps original_path, redacted_path, photo_status, photo_by and photo_note on items; still empties claims.photo_path.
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
    update public.items x set deleted_at = now(), deleted_by = me, delete_reason = why, slot_id = null, box_id = null
    where x.id = i.id;
    update public.claims c set photo_path = null where c.item_id = i.id;
    perform private.close_waiting(i.id, null);
    if old_place is not null then
      insert into public.movements (item_id, from_label, reason, moved_by) values (i.id, old_place, 'deleted', me);
    end if;
    perform private.log('delete_items', i.id, i.ref_no || coalesce(' from ' || old_place, '') || ': ' || why);
    id := i.id;
    ref_no := i.ref_no;
    original_path := null;
    redacted_path := null;
    return next;
  end loop;
  -- One missing or already deleted item undoes all of them.
  if done <> cardinality(ids) then
    raise exception 'item_not_found';
  end if;
end $$;

-- 0006: keeps photo_path on lost_reports.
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
    update public.lost_reports x set deleted_at = now(), deleted_by = me, delete_reason = why,
      found_item_id = null, found_at = null where x.id = r.id;
    delete from public.notices n where n.lost_report_id = r.id;
    perform private.log('delete_lost_reports', null, r.ref_no || ': ' || why);
    id := r.id;
    ref_no := r.ref_no;
    photo_path := null;
    return next;
  end loop;
  if done <> cardinality(ids) then
    raise exception 'report_not_found';
  end if;
end $$;

-- 0017: refuses with cannot_undo when the latest delete row was hidden via hide_history; otherwise keeps the photo state.
create or replace function public.restore_deleted(kind text, id uuid) returns table (ref_no text, place text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  r public.lost_reports;
  l public.locations;
begin
  if restore_deleted.kind = 'found' then
    lock table public.locations in share row exclusive mode;
    select * into i from public.items x where x.id = restore_deleted.id for update;
    if not found then
      raise exception 'item_not_found';
    end if;
    if i.deleted_at is null then
      raise exception 'not_deleted';
    end if;
    if exists (
      select from (
        select a.action, a.hidden_at from public.activity_log a
        where a.item_id = i.id and a.action in ('delete_items', 'withdraw_report')
        order by a.id desc limit 1
      ) latest where latest.action = 'delete_items' and latest.hidden_at is not null
    ) then
      raise exception 'cannot_undo';
    end if;
    if i.status = 'stored' then
      l := private.free_place((select m.from_label from public.movements m where m.item_id = i.id and m.reason = 'deleted' order by m.id desc limit 1));
    end if;
    update public.items x set deleted_at = null, deleted_by = null, delete_reason = null, hidden_at = null,
      slot_id = case when l.kind = 'shelf' then l.id end, box_id = case when l.kind = 'box' then l.id end
    where x.id = i.id;
    if l.label is not null then
      insert into public.movements (item_id, to_label, reason, moved_by) values (i.id, l.label, 'restored', me);
      -- `i` is the row before the update above, so this is the time of the delete.
      perform private.reopen_waiting(i.id, i.deleted_at);
    end if;
    perform private.log('restore_deleted', i.id, i.ref_no || coalesce(' to ' || l.label, ''));
    ref_no := i.ref_no;
    place := l.label;
  elsif restore_deleted.kind = 'lost' then
    select * into r from public.lost_reports x where x.id = restore_deleted.id for update;
    if not found then
      raise exception 'report_not_found';
    end if;
    if r.deleted_at is null then
      raise exception 'not_deleted';
    end if;
    if exists (
      select from (
        select a.action, a.hidden_at from public.activity_log a
        where a.action in ('delete_lost_reports', 'withdraw_report') and split_part(a.detail, ':', 1) = r.ref_no
        order by a.id desc limit 1
      ) latest where latest.action = 'delete_lost_reports' and latest.hidden_at is not null
    ) then
      raise exception 'cannot_undo';
    end if;
    update public.lost_reports x set deleted_at = null, deleted_by = null, delete_reason = null, hidden_at = null where x.id = r.id;
    perform private.log('restore_deleted', null, r.ref_no);
    ref_no := r.ref_no;
  else
    raise exception 'bad_kind';
  end if;
  return next;
end $$;

-- ---------- member reads: never show photos of deleted items or reports ----------

-- 0016: deleted items and lost reports always have has_photo = false and photo_state = 'none'.
create or replace function public.my_reports()
returns table (kind text, id uuid, ref_no text, category text, colours text[], brand text, description text,
  place text, happened_on date, status text, created_at timestamptz, item_name text, has_photo boolean, photo_state text,
  received_at timestamptz, returned_at timestamptz, found_item_ref text, found_at timestamptz, delete_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select 'found', i.id, i.ref_no, i.category::text, i.colours::text[], i.brand, i.description, i.found_place, i.found_on,
      case when i.deleted_at is null then i.status::text else 'removed' end, i.created_at, i.item_name,
      i.deleted_at is null and i.photo_status = 'approved',
      case when i.deleted_at is not null or i.photo_status = 'none' or (i.photo_status = 'hidden' and i.photo_by = 'staff') then 'none'
        when i.photo_status = 'approved' then 'photo' else 'private' end,
      i.received_at, c.claimed_at, null::text, null::timestamptz, i.delete_reason
    from public.items i left join public.claims c on c.item_id = i.id
    where i.reporter_id = me and i.hidden_at is null and (i.deleted_at is null or i.deleted_at > now() - interval '7 days')
    union all
    select 'lost', r.id, r.ref_no, r.category::text, r.colours::text[], r.brand, r.description, r.lost_place, r.lost_on,
      case when r.deleted_at is null then r.status else 'removed' end, r.created_at, r.item_name,
      r.deleted_at is null and r.photo_path is not null,
      case when r.deleted_at is not null or r.photo_path is null then 'none' else 'photo' end,
      null::timestamptz, case when r.status = 'closed' then c.claimed_at end, i.ref_no, r.found_at, r.delete_reason
    from public.lost_reports r
    left join public.items i on i.id = r.found_item_id
    left join public.claims c on c.item_id = i.id
    where r.reporter_id = me and r.hidden_at is null and (r.deleted_at is null or r.deleted_at > now() - interval '7 days')
    order by 11 desc;
end $$;

-- 0016: deleted items always have has_photo = false and photo_state = 'none'.
create or replace function public.my_requests()
returns table (id uuid, item_id uuid, ref_no text, category text, colours text[], item_name text, found_place text, found_on date,
  has_photo boolean, photo_state text, proof text, status text, created_at timestamptz, updated_at timestamptz, item_deleted boolean,
  delete_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select q.id, i.id, i.ref_no, i.category::text, i.colours::text[],
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end, i.found_place, i.found_on,
      i.deleted_at is null and i.photo_status = 'approved' and i.status = 'stored',
      case when i.deleted_at is not null or i.status <> 'stored' or i.photo_status = 'none' or (i.photo_status = 'hidden' and i.photo_by = 'staff') then 'none'
        when i.photo_status = 'approved' then 'photo' else 'private' end,
      q.proof,
      -- The same comparison as in record_claim.
      case when q.status = 'declined' and exists (select from public.claims c join public.profiles p on p.login_id = c.claimant_login_id
        where c.item_id = i.id and p.id = me) then 'returned' else q.status end,
      -- The words that withdraw_report (0006) writes. Not deleted_by = reporter_id: staff who handed it in at the desk may delete it.
      q.created_at, q.updated_at, i.deleted_at is not null, nullif(i.delete_reason, 'Withdrawn by the reporter')
    from public.owner_requests q join public.items i on i.id = q.item_id
    where q.user_id = me and (q.status in ('open', 'ready') or q.updated_at > now() - interval '7 days')
    order by q.created_at desc, q.id;
end $$;

-- 0017: deleted items always have has_photo = false and photo_state = 'none'.
create or replace function public.my_notices()
returns table (id uuid, kind text, created_at timestamptz, read_at timestamptz, item_id uuid, item_ref_no text, category text,
  colours text[], item_name text, lost_report_id uuid, lost_ref_no text, has_photo boolean, photo_state text, item_status text,
  item_deleted boolean, delete_reason text, active boolean)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select n.id, n.kind, n.created_at, n.read_at, i.id, i.ref_no, i.category::text, i.colours::text[],
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end, r.id, r.ref_no,
      i.deleted_at is null and i.photo_status = 'approved' and i.status = 'stored',
      case when i.deleted_at is not null or i.status <> 'stored' or i.photo_status = 'none' or (i.photo_status = 'hidden' and i.photo_by = 'staff') then 'none'
        when i.photo_status = 'approved' then 'photo' else 'private' end,
      i.status::text, i.deleted_at is not null,
      -- A notice without a lost report is about the own request or the own found report. The words are those of withdraw_report (0006).
      case when n.lost_report_id is null then nullif(i.delete_reason, 'Withdrawn by the reporter') end,
      w.waits
    from (select x.*, row_number() over (order by x.created_at desc, x.id) as place,
            row_number() over (partition by x.kind, x.item_id, x.lost_report_id order by x.created_at desc, x.id) as version
          from public.notices x where x.user_id = me) n
    join public.items i on i.id = n.item_id left join public.lost_reports r on r.id = n.lost_report_id
    cross join lateral (select n.version = 1 and i.status = 'stored' and i.deleted_at is null and case n.kind
      when 'found' then coalesce(r.found_item_id = i.id and r.status = 'open' and r.deleted_at is null, false)
      when 'ready' then exists (select from public.owner_requests q where q.item_id = i.id and q.user_id = me and q.status = 'ready')
      else false end as waits) w
    where n.place <= 50 or w.waits
    order by n.created_at desc, n.id;
end $$;

-- ---------- staff actions that save old values in activity_log.undo ----------

-- 0006: saves old place in activity_log.undo.
create or replace function public.move_to_slot(item uuid, slot int) returns void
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
  perform private.log('move_to_slot', item, i.ref_no || ' from ' || old_place || ' to ' || new_place,
    jsonb_build_object('slot_id', i.slot_id, 'box_id', i.box_id, 'place', old_place, 'to_slot_id', slot, 'to_box_id', null));
end $$;

-- 0001: saves old place in activity_log.undo.
create or replace function public.move_to_box(item uuid, box int) returns void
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
  perform private.log('move_to_box', item, i.ref_no || ' from ' || old_place || ' to ' || new_place,
    jsonb_build_object('slot_id', i.slot_id, 'box_id', i.box_id, 'place', old_place, 'to_slot_id', null, 'to_box_id', box));
end $$;

-- 0006: saves old category and photo state in activity_log.undo.
create or replace function public.correct_category(item uuid, category text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  n public.items;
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
  where x.id = item returning * into n;
  perform private.log('correct_category', item, i.ref_no || ' from ' || i.category || ' to ' || correct_category.category,
    jsonb_build_object('category', i.category) || private.photo_undo(i, n));
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
end $$;

-- 0009: saves old fields and photo state in activity_log.undo.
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
  where x.id = item returning * into n;
  changes := nullif(concat_ws('; ', private.changed('name', i.item_name, n.item_name),
    private.changed('colours', array_to_string(i.colours, ', '), array_to_string(n.colours, ', ')),
    private.changed('brand', i.brand, n.brand), private.changed('description', i.description, n.description),
    private.changed('place', i.found_place, n.found_place), private.changed('date', i.found_on::text, n.found_on::text)), '');
  if changes is not null then
    perform private.log('edit_item', item, i.ref_no || ' ' || changes,
      jsonb_build_object(
        'item_name', i.item_name,
        'colours', to_jsonb(i.colours::text[]),
        'basic_colours', to_jsonb(i.basic_colours::text[]),
        'brand', i.brand,
        'description', i.description,
        'found_place', i.found_place,
        'found_on', i.found_on
      ) || private.photo_undo(i, n));
  end if;
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
end $$;

-- 0009: saves old photo decision and redacted_path in activity_log.undo.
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
  perform private.log('decide_photo', item, i.ref_no || ' ' || decision,
    jsonb_build_object('photo_status', i.photo_status, 'photo_by', i.photo_by, 'photo_note', i.photo_note, 'redacted_path', i.redacted_path));
end $$;

-- ---------- new: undo_change and hide_history ----------

create function public.undo_change(entry bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  e public.activity_log;
  i public.items;
  n public.items;
  is_move boolean;
  old_slot int;
  old_box int;
  old_place text;
  old_status public.photo_status;
  untouched boolean;
  can_show boolean;
  more_private boolean;
  what text;
begin
  select * into e from public.activity_log x where x.id = entry;
  if not found then
    raise exception 'entry_not_found';
  end if;
  if e.action not in ('move_to_slot', 'move_to_box', 'correct_category', 'edit_item', 'decide_photo')
    or e.undo is null or e.item_id is null then
    raise exception 'cannot_undo';
  end if;
  is_move := e.action in ('move_to_slot', 'move_to_box');
  old_status := (e.undo ->> 'photo_status')::public.photo_status;

  if is_move then
    lock table public.locations in share row exclusive mode;
  end if;
  select * into i from public.items x where x.id = e.item_id for update;
  if not found or i.deleted_at is not null or i.status = 'claimed' then
    raise exception 'cannot_undo';
  end if;
  -- The table "WHAT IS NEWER" at the top of this file. The History page hides its button by the same rule.
  if exists (
    select from public.activity_log l cross join lateral (select coalesce(l.undo ->> 'kind', l.action) as kind) k
    where l.item_id = e.item_id and l.id > e.id and case
      when is_move then k.kind in ('move_to_slot', 'move_to_box', 'receive_item', 'undo_receive', 'record_claim', 'undo_claim',
        'delete_items', 'restore_deleted', 'withdraw_report')
      when e.action = 'decide_photo' then k.kind in ('decide_photo', 'set_item_photo', 'save_photo_review', 'edit_report')
        or coalesce((l.undo ->> 'photo_changed')::boolean, false)
      else k.kind in (e.action, 'edit_report') end
  ) then
    raise exception 'cannot_undo';
  end if;

  if is_move then
    old_slot := (e.undo ->> 'slot_id')::int;
    old_box := (e.undo ->> 'box_id')::int;
    -- receive_item on a full shelf sends the oldest item to a box, and logs that on the other item.
    if i.status <> 'stored' or i.slot_id is distinct from (e.undo ->> 'to_slot_id')::int
      or i.box_id is distinct from (e.undo ->> 'to_box_id')::int then
      raise exception 'cannot_undo';
    end if;
    select l.label into old_place from public.locations l where l.id = coalesce(old_slot, old_box) and l.active;
    if not found then
      raise exception 'cannot_undo';
    end if;
    if exists (select from public.items x where x.slot_id = old_slot) then
      raise exception 'slot_taken';
    end if;
    update public.items x set slot_id = old_slot, box_id = old_box where x.id = i.id;
    insert into public.movements (item_id, from_label, to_label, reason, moved_by)
      select i.id, l.label, old_place, 'move_undone', me from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
    what := 'back to ' || old_place;

  elsif e.action = 'decide_photo' then
    -- Never publish a photo that was not approved before, or whose covered copy is another one or not safe now.
    if i.photo_status = 'none' or (old_status = 'approved' and (i.redacted_path is null
        or i.redacted_path is distinct from e.undo ->> 'redacted_path'
        or not i.photo_blurred and (i.is_cash or (i.photo_never and coalesce(i.redaction_boxes, '[]') = '[]')))) then
      raise exception 'cannot_undo';
    end if;
    update public.items x set photo_status = old_status, photo_by = e.undo ->> 'photo_by', photo_note = e.undo ->> 'photo_note'
    where x.id = i.id;
    what := 'photo back to ' || old_status;

  else
    -- The state and not the log says whether somebody touched the photo: save_ai_photo writes no row.
    untouched := private.photo_state(i) = e.undo -> 'to_photo';
    -- Two steps, because the table works out `sensitive`, `photo_never`, `is_cash` and `photo_blurred`, and refuses some approved photos.
    if e.action = 'correct_category' then
      update public.items x set category = e.undo ->> 'category',
        photo_status = case when i.photo_status = 'approved' then 'pending' else i.photo_status end, photo_by = null,
        photo_note = case when untouched then e.undo ->> 'photo_note' else i.photo_note end
      where x.id = i.id returning * into n;
      what := 'category back to ' || n.category;
    else
      update public.items x set
        item_name = e.undo ->> 'item_name',
        colours = array(select jsonb_array_elements_text(e.undo -> 'colours')),
        basic_colours = array(select jsonb_array_elements_text(e.undo -> 'basic_colours')),
        brand = e.undo ->> 'brand',
        description = e.undo ->> 'description',
        found_place = e.undo ->> 'found_place',
        found_on = (e.undo ->> 'found_on')::date,
        photo_status = case when i.photo_status = 'approved' then 'pending' else i.photo_status end, photo_by = null
      where x.id = i.id returning * into n;
      what := concat_ws('; ', private.changed('name', i.item_name, n.item_name),
        private.changed('colours', array_to_string(i.colours, ', '), array_to_string(n.colours, ', ')),
        private.changed('brand', i.brand, n.brand), private.changed('description', i.description, n.description),
        private.changed('place', i.found_place, n.found_place), private.changed('date', i.found_on::text, n.found_on::text));
    end if;
    can_show := n.redacted_path is not null
      and (n.photo_blurred or (not n.is_cash and (not n.photo_never or coalesce(n.redaction_boxes, '[]') <> '[]')));
    if untouched then
      if old_status = 'approved' and not (can_show and n.redacted_path = e.undo ->> 'redacted_path') then
        update public.items x set photo_status = 'pending', photo_note = null where x.id = i.id;
      else
        update public.items x set photo_status = old_status, photo_by = e.undo ->> 'photo_by' where x.id = i.id;
      end if;
    else
      -- As in correct_category: a copy that was covered by the rules of a less private category does not count any more.
      more_private := (n.sensitive and not i.sensitive) or (n.photo_never and not i.photo_never);
      if i.photo_status = 'approved' and (more_private or not can_show) then
        update public.items x set photo_note = null where x.id = i.id;  -- step 1 made it 'pending'
      else
        update public.items x set photo_status = i.photo_status, photo_by = i.photo_by where x.id = i.id;
      end if;
      if more_private then
        update public.items x set redacted_path = null, redaction_boxes = null where x.id = i.id;
      end if;
    end if;
  end if;

  select * into n from public.items x where x.id = i.id;
  perform private.log('undo_change', i.id, i.ref_no || ' ' || what, jsonb_build_object('undone', e.id, 'kind', e.action,
    'photo_changed', private.photo_state(i) <> private.photo_state(n)));
end $$;

create function public.hide_history(entry bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  e public.activity_log;
  i public.items;
  r public.lost_reports;
  lost_ref text;
begin
  select * into e from public.activity_log x where x.id = entry;
  if not found then
    raise exception 'entry_not_found';
  end if;

  -- Lock the item or lost report before activity_log, matching restore_deleted's lock order.
  if e.action = 'delete_items' and e.item_id is not null then
    select * into i from public.items x where x.id = e.item_id for update;
  elsif e.action = 'delete_lost_reports' then
    lost_ref := split_part(coalesce(e.detail, ''), ':', 1);
    if lost_ref <> '' then
      select * into r from public.lost_reports x where x.ref_no = lost_ref for update;
    end if;
  end if;

  select * into e from public.activity_log x where x.id = entry for update;
  if e.hidden_at is not null then
    return;
  end if;

  perform set_config('sunwayfinder.hide_history', 'on', true);
  update public.activity_log x set hidden_at = now(), hidden_by = me where x.id = e.id;
  perform set_config('sunwayfinder.hide_history', '', true);

  if e.action = 'delete_items' and i.id is not null and i.deleted_at is not null
    and not exists (
      select from public.activity_log l
      where l.item_id = i.id and l.id > e.id and l.action in ('delete_items', 'restore_deleted')
    ) then
    update public.items x set original_path = null, redacted_path = null, photo_status = 'none', photo_by = null, photo_note = null
    where x.id = i.id;
  elsif e.action = 'delete_lost_reports' and r.id is not null and r.deleted_at is not null
    and not exists (
      select from public.activity_log l
      where l.id > e.id and l.action in ('delete_lost_reports', 'restore_deleted')
        and split_part(coalesce(l.detail, ''), ':', 1) = r.ref_no
    ) then
    update public.lost_reports x set photo_path = null where x.id = r.id;
  end if;
end $$;

-- ---------- rights ----------

revoke all on function private.log(text, uuid, text, jsonb), private.activity_log_hide_only(),
  private.photo_state(public.items), private.photo_undo(public.items, public.items) from public;
revoke all on function public.undo_change(bigint), public.hide_history(bigint) from public, anon, authenticated, service_role;
grant execute on function public.undo_change(bigint), public.hide_history(bigint) to authenticated;
