/*
Version 4: undo and restore.
It works under the code that is live today: no table, column or old argument changes. The general rules of HOW TO CALL are at the
top of 0001_init.sql, 0006_version2.sql and 0009_version3.sql. Only what is new or different is here.
Apply after 0009. Nothing here depends on a later file.

NEW, SECURITY AND ADMIN
  undo_receive(item uuid, reason text)            one row: place text (the slot or box that is free now)
    For "Receive" pressed by mistake. The item is 'reported' again, with no place, received_at and received_by; it leaves the
    public list. A cash entry is never erased: when the item has cash entries, a correction of RM 0.00 with the reason
    'Receive undone: <reason>' is added. Receiving again asks for the cash again. An item that went to a box to make room stays there.
    Refused when something happened after the receive:
      already_claimed  it was given back (undo the give back first, and then it was moved: see moved_since)
      moved_since      any move of this item after its receive: to a box, to a slot, a give back that was undone
      people_waiting   an open or kept "This is mine" request, or a lost report marked as found with this item
    errors: bad_reason item_not_found not_received already_claimed moved_since people_waiting
    Activity: 'undo_receive', 'F-0001 from A-01: <reason>'. Movement: reason 'receive_undone', from the place, to nothing.
  undo_claim(item uuid, reason text)              as in 0006, now also for SECURITY (was admin only). Same answer and errors.
  undo_answer(id uuid)                            returns nothing
    For "Keep it for this person" or "Not theirs" pressed by mistake: the request is 'open' again, and the notice of that answer goes.
    errors: request_not_found not_answered (it is open) request_closed (cancelled or returned) not_stored (the item is not on the
      shelf any more) already_asked (after "Not theirs" the person asked again)
    Activity: 'undo_answer', 'F-0001 ready undone for 25000003' (or 'declined').

NEW, ADMIN
  restore_deleted(kind 'found'|'lost', id uuid)   one row: ref_no text, place text|null
    Brings back what staff deleted or what the reporter withdrew. It comes back as it was: reported, stored or claimed, open or closed,
    in the reporter's list again. WITHOUT its photo: the delete erased it. A stored item goes back to the slot or box it left, else
    to the first free slot, else to the first box (place says which). Cash entries, moves and the claim were never deleted.
    Requests that the delete declined, and a lost report that it unlinked, stay as they are: those people were told.
    errors: bad_kind item_not_found report_not_found not_deleted
    Activity: 'restore_deleted', 'F-0001 to A-02' or 'L-0001'. Movement of a stored item: reason 'restored'.

READING
  movements.reason has two more values: 'receive_undone' and 'restored'.
*/

-- The slot or box an item goes to: `preferred` when it is free, else the first free slot, else the first box.
create function private.free_place(preferred text) returns public.locations
language sql stable set search_path = '' as $$
  select p.* from public.locations p
  where p.active and not exists (select from public.items x where x.slot_id = p.id)
  order by p.label is distinct from preferred, p.kind = 'box', case when p.kind = 'shelf' then p.label collate "C" end, p.id
  limit 1
$$;

create function public.undo_receive(item uuid, reason text) returns table (place text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  why text := private.check_reason(undo_receive.reason);
  i public.items;
begin
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status = 'reported' then
    raise exception 'not_received';
  end if;
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  if exists (select from public.movements m where m.item_id = i.id and m.id > coalesce(
      (select max(r.id) from public.movements r where r.item_id = i.id and r.reason = 'received'), 0)) then
    raise exception 'moved_since';
  end if;
  if exists (select from public.owner_requests q where q.item_id = i.id and q.status in ('open', 'ready'))
    or exists (select from public.lost_reports r where r.found_item_id = i.id and r.deleted_at is null) then
    raise exception 'people_waiting';
  end if;
  select l.label into place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
  update public.items x set status = 'reported', slot_id = null, box_id = null, received_at = null, received_by = null where x.id = i.id;
  insert into public.movements (item_id, from_label, reason, moved_by) values (i.id, place, 'receive_undone', me);
  if exists (select from public.cash_records c where c.item_id = i.id) then
    insert into public.cash_records (item_id, amount, kind, reason, recorded_by) values (i.id, 0, 'correction', 'Receive undone: ' || why, me);
  end if;
  perform private.log('undo_receive', i.id, i.ref_no || ' from ' || place || ': ' || why);
  return next;
end $$;

-- 0006: also for security, and the place comes from private.free_place.
create or replace function public.undo_claim(item uuid, reason text) returns table (photo_path text, place text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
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
  l := private.free_place((select m.from_label from public.movements m where m.item_id = item and m.reason = 'claimed' order by m.id desc limit 1));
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

create function public.undo_answer(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  q public.owner_requests;
  i public.items;
begin
  select * into q from public.owner_requests x where x.id = undo_answer.id;
  if not found then
    raise exception 'request_not_found';
  end if;
  -- The order of the locks everywhere: item, then request.
  i := private.lock_item(q.item_id);
  select * into q from public.owner_requests x where x.id = undo_answer.id for update;
  if q.status = 'open' then
    raise exception 'not_answered';
  end if;
  if q.status not in ('ready', 'declined') then
    raise exception 'request_closed';
  end if;
  if i.status <> 'stored' then
    raise exception 'not_stored';
  end if;
  if exists (select from public.owner_requests x where x.item_id = q.item_id and x.user_id = q.user_id and x.id <> q.id
      and x.status in ('open', 'ready')) then
    raise exception 'already_asked';
  end if;
  update public.owner_requests x set status = 'open', updated_at = now() where x.id = q.id;
  delete from public.notices n where n.user_id = q.user_id and n.item_id = q.item_id and n.kind = q.status;
  perform private.log('undo_answer', i.id, i.ref_no || ' ' || q.status || ' undone for '
    || (select p.login_id from public.profiles p where p.id = q.user_id));
end $$;

create function public.restore_deleted(kind text, id uuid) returns table (ref_no text, place text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{admin}');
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
    if i.status = 'stored' then
      l := private.free_place((select m.from_label from public.movements m where m.item_id = i.id and m.reason = 'deleted' order by m.id desc limit 1));
    end if;
    update public.items x set deleted_at = null, deleted_by = null, delete_reason = null, hidden_at = null,
      slot_id = case when l.kind = 'shelf' then l.id end, box_id = case when l.kind = 'box' then l.id end
    where x.id = i.id;
    if l.label is not null then
      insert into public.movements (item_id, to_label, reason, moved_by) values (i.id, l.label, 'restored', me);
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
    update public.lost_reports x set deleted_at = null, deleted_by = null, delete_reason = null, hidden_at = null where x.id = r.id;
    perform private.log('restore_deleted', null, r.ref_no);
    ref_no := r.ref_no;
  else
    raise exception 'bad_kind';
  end if;
  return next;
end $$;

-- ---------- rights ----------

revoke all on function private.free_place(text) from public;
revoke all on function public.undo_receive(uuid, text), public.undo_answer(uuid), public.restore_deleted(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.undo_receive(uuid, text), public.undo_answer(uuid), public.restore_deleted(text, uuid) to authenticated;
