/*
Version 4.3: History for security, and news that stays.
It works under the code that is live today. Version 1 of the site calls receive_item with the same arguments and gets the same columns;
it does not call undo_receive, undo_claim, restore_deleted or my_notices, and does not read notices or requests. Its pages for security leave out deleted rows
themselves, because an admin could read those before. The general rules of HOW TO CALL are at the top of 0001_init.sql,
0006_version2.sql and 0009_version3.sql. Only what is different is here.
Apply after 0016. Nothing here depends on a later file.

READING, SECURITY
  Security now reads what admin read alone: activity_log, and the deleted rows of items, lost_reports, movements and cash_records.
  So a page for security that must not show deleted rows says so itself: .is("deleted_at", null).
  Still admin only: claims and owner_requests of a deleted item (names, ID numbers and proofs, which no list of deleted things shows).
  Members and visitors: nothing changes.

CHANGED, SECURITY AND ADMIN
  restore_deleted(kind, id)                       as in 0010, now also for SECURITY (was admin only). Same answer and errors.
    An item that comes back to security now also gets back the people who waited when it was deleted:
      the requests that the delete declined are 'open' again, also one that was 'ready': security answers it again;
      the lost reports that lost their link are linked again, when they are still open, not removed and not found elsewhere since, and
        their owner gets 'found' as new news;
      the 'declined' news of the delete goes. An answer that security gave before the delete stays, with its news.
    An item that comes back as reported or claimed had nobody waiting: it opens no request and links nothing.
    A lost report that is restored comes back without a link, as before: mark it as found again.
  undo_claim(item, reason)                        as in 0010, and the owner of a lost report that opens again, still linked with the
    item, gets 'found' as new news (the give back had taken it away). Their request is 'open', as before: security answers it again.
    Everybody else who waited when it was given back waits again, by the same rules as for restore_deleted.
  receive_item(...)                               as in 0009, and the member who reported the item gets a notice 'received'. Not when
    staff reported it at the desk. Same arguments, answer and errors.
  undo_receive(item, reason)                      as in 0014, and that notice goes. Receiving again makes a new one, not read yet.

CHANGED, MEMBER
  my_notices()      rows: as in 0006, one more kind 'received' (lost_report_id is null), and six more columns at the end:
    has_photo       boolean, and
    photo_state     text 'photo'|'none'|'private': the same as in my_requests(). The photo is the covered copy of the public item page.
    item_status     text 'reported'|'stored'|'claimed'
    item_deleted    boolean: the item is deleted now
    delete_reason   text: why staff deleted it, or null. Only for the own request or the own found report, as in 0016: null when the
                    notice is about a lost report (lost_ref_no is set), and null when the finder withdrew it. Show it as text.
    active          boolean: the person still has to come. 'found': the lost report is open and linked with this item. 'ready': the
                    own request is still 'ready'. Both: the item is at security. Of more notices for the same thing only the newest.
                    All other kinds: false.
    The newest 50 as before, and every active one that is older. Newest first.
    The page shows the active ones, and 'declined', 'returned' and 'received' for 7 days. A 'found' or 'ready' that is not active: never.
*/

-- ---------- access rules ----------

alter policy read_admin on public.activity_log using ((select private.my_role()) in ('security', 'admin'));
alter policy read_admin on public.activity_log rename to read_staff;
alter policy read_staff on public.items using ((select private.my_role()) in ('security', 'admin'));
alter policy read_staff on public.movements using ((select private.my_role()) in ('security', 'admin'));
alter policy read_staff on public.cash_records using ((select private.my_role()) in ('security', 'admin'));
alter policy read_own_or_staff on public.lost_reports using ((select private.my_role()) in ('security', 'admin')
  or (deleted_at is null and (select private.my_role()) = 'member' and reporter_id = (select auth.uid())));

-- ---------- restore and undo ----------
-- `create or replace` keeps the rights. A comment above a function says what differs from the version before.

-- Undoes private.close_waiting (0006) for everybody but the winner. It wrote its own time in the requests and the news, the same that
-- the delete or the claim has: an answer from before has another time and is not touched. Call it with the item locked and stored.
create function private.reopen_waiting(item uuid, closed_at timestamptz) returns void
language plpgsql set search_path = '' as $$
begin
  update public.owner_requests q set status = 'open', updated_at = now()
    where q.item_id = item and q.status = 'declined' and q.updated_at = closed_at;
  with linked as (
    update public.lost_reports r set found_item_id = item, found_at = now()
    where r.status = 'open' and r.found_item_id is null and r.deleted_at is null and r.id in (select n.lost_report_id from public.notices n
      where n.item_id = item and n.kind = 'declined' and n.created_at = closed_at)
    returning r.id, r.reporter_id)
  insert into public.notices (user_id, kind, item_id, lost_report_id) select l.reporter_id, 'found', item, l.id from linked l;
  delete from public.notices n where n.item_id = item and n.kind = 'declined' and n.created_at = closed_at;
end $$;

-- 0010: also for security, and the people who waited for the item wait again.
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
    update public.lost_reports x set deleted_at = null, deleted_by = null, delete_reason = null, hidden_at = null where x.id = r.id;
    perform private.log('restore_deleted', null, r.ref_no);
    ref_no := r.ref_no;
  else
    raise exception 'bad_kind';
  end if;
  return next;
end $$;

-- 0010: the owner of a lost report that opens again is told again, and everybody else who waited waits again.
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
  with opened as (
    update public.lost_reports r set status = 'open' where r.found_item_id = item and r.status = 'closed' and r.deleted_at is null
    returning r.id, r.reporter_id)
  insert into public.notices (user_id, kind, item_id, lost_report_id) select o.reporter_id, 'found', item, o.id from opened o;
  perform private.reopen_waiting(item, c.claimed_at);
  delete from public.notices n where n.item_id = item and n.kind = 'returned';
  perform private.log('undo_claim', item, i.ref_no || ' to ' || l.label || ', was claimed by ' || c.claimant_name
    || ' (ID ends in ' || right(c.claimant_login_id, 4) || '): ' || why);
  photo_path := c.photo_path;
  place := l.label;
  return next;
end $$;

-- ---------- notice 'received' ----------

alter table public.notices drop constraint notices_kind_check,
  add constraint notices_kind_check check (kind in ('found', 'ready', 'declined', 'returned', 'received'));

-- 0009: tells the member who reported it.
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
  -- A desk hand-in has staff as its reporter: nobody to tell.
  insert into public.notices (user_id, kind, item_id)
    select p.id, 'received', i.id from public.profiles p where p.id = i.reporter_id and p.role = 'member';
  perform private.log('receive_item', item, i.ref_no || ' to ' || slot_label
    || coalesce('; ' || evicted_ref_no || ' to ' || evicted_to, ''));
  return next;
end $$;

-- 0014: takes that notice away.
create or replace function public.undo_receive(item uuid, reason text) returns table (place text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  why text := private.check_reason(undo_receive.reason);
  i public.items;
  rec_id bigint;
  rec_place text;
begin
  lock table public.locations in share row exclusive mode;
  i := private.lock_item(item);
  if i.status = 'reported' then
    raise exception 'not_received';
  end if;
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  select r.id, r.to_label into rec_id, rec_place
  from public.movements r
  where r.item_id = i.id and r.reason = 'received'
  order by r.id desc
  limit 1;
  select l.label into place from public.locations l where l.id = coalesce(i.slot_id, i.box_id);
  if rec_id is null
    or place is distinct from rec_place
    or exists (
      select from public.movements m
      where m.item_id = i.id and m.id > rec_id and m.reason not in ('claimed', 'claim_undone')
    ) then
    raise exception 'moved_since';
  end if;
  if exists (select from public.owner_requests q where q.item_id = i.id and q.status in ('open', 'ready'))
    or exists (select from public.lost_reports r where r.found_item_id = i.id and r.deleted_at is null) then
    raise exception 'people_waiting';
  end if;
  update public.items x set status = 'reported', slot_id = null, box_id = null, received_at = null, received_by = null where x.id = i.id;
  insert into public.movements (item_id, from_label, reason, moved_by) values (i.id, place, 'receive_undone', me);
  if exists (select from public.cash_records c where c.item_id = i.id) then
    insert into public.cash_records (item_id, amount, kind, reason, recorded_by) values (i.id, 0, 'correction', 'Receive undone: ' || why, me);
  end if;
  delete from public.notices n where n.item_id = i.id and n.kind = 'received';
  perform private.log('undo_receive', i.id, i.ref_no || ' from ' || place || ': ' || why);
  return next;
end $$;

-- ---------- news ----------

-- A new column changes the return type, and that needs a drop. The rights go with it, so they are given again below.
drop function public.my_notices();
create function public.my_notices()
returns table (id uuid, kind text, created_at timestamptz, read_at timestamptz, item_id uuid, item_ref_no text, category text,
  colours text[], item_name text, lost_report_id uuid, lost_ref_no text, has_photo boolean, photo_state text, item_status text,
  item_deleted boolean, delete_reason text, active boolean)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select n.id, n.kind, n.created_at, n.read_at, i.id, i.ref_no, i.category::text, i.colours::text[],
      case when i.sensitive then null when i.is_cash then 'Cash' else i.item_name end, r.id, r.ref_no,
      i.photo_status = 'approved' and i.status = 'stored',
      case when i.status <> 'stored' or i.photo_status = 'none' or (i.photo_status = 'hidden' and i.photo_by = 'staff') then 'none'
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

-- ---------- rights ----------

revoke all on function private.reopen_waiting(uuid, timestamptz) from public;
revoke all on function public.my_notices() from public, anon, authenticated, service_role;
grant execute on function public.my_notices() to authenticated;
