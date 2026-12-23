/*
Version 4.2: allow undo_receive after an undone give back.
Safe for the live version 1 site: live version 1 does not call undo_receive, no table or column changes, and the
signature of public.undo_receive(uuid, text) is unchanged.
Apply after 0013. Nothing here depends on a later file.

CHANGED, SECURITY AND ADMIN
  undo_receive(item uuid, reason text)            one row: place text (the slot or box that is free now)
    As in 0010_undo_restore.sql, except that a give back that was undone ('claimed' followed by 'claim_undone') does
    not count as a move when the item is back in the same place it was received to.
    Still refused when:
      already_claimed  it is currently claimed
      moved_since      any other move after its latest receive (to a box, to another slot, restored), or an undone give
                       back that put the item into a different place than the one it was received to
      people_waiting   an open or kept "This is mine" request, or a non-deleted lost report marked as found with it
    errors: bad_reason item_not_found not_received already_claimed moved_since people_waiting
*/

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
  perform private.log('undo_receive', i.id, i.ref_no || ' from ' || place || ': ' || why);
  return next;
end $$;

-- ---------- rights ----------

revoke all on function public.undo_receive(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.undo_receive(uuid, text) to authenticated;
