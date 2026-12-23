/*
Version 4.2: the student sees why security removed their item or report.
It works under the code that is live today: no table changes. Version 1 of the site calls my_reports() and reads its columns by
name; each of them is still there, in the same place, and the new one is at the end. Version 1 does not call my_requests. The
general rules of HOW TO CALL are at the top of 0001_init.sql, 0006_version2.sql and 0009_version3.sql. Only what is different is here.
Apply after 0015. Nothing here depends on a later file.

CHANGED, MEMBER
  my_reports()      rows: as in 0009, and one more column at the end:
    delete_reason   text: the reason that staff gave when they deleted this own report, or null. Staff typed it: show it as text.
  my_requests()     rows: as in 0015, and one more column at the end:
    delete_reason   text: the reason that staff gave when they deleted the item of this own request, or null. Null too when the
                    person who handed it in withdrew it: that was not security.
  Still only the caller's own rows, and the same rights. Never who deleted it.
*/

-- A new column changes the return type, and that needs a drop. The rights go with it, so they are given again below.
drop function public.my_reports();
create function public.my_reports()
returns table (kind text, id uuid, ref_no text, category text, colours text[], brand text, description text,
  place text, happened_on date, status text, created_at timestamptz, item_name text, has_photo boolean, photo_state text,
  received_at timestamptz, returned_at timestamptz, found_item_ref text, found_at timestamptz, delete_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_role('{member,security,admin}');
begin
  return query
    select 'found', i.id, i.ref_no, i.category::text, i.colours::text[], i.brand, i.description, i.found_place, i.found_on,
      case when i.deleted_at is null then i.status::text else 'removed' end, i.created_at, i.item_name, i.photo_status = 'approved',
      case when i.photo_status = 'approved' then 'photo' when i.photo_status = 'none' or i.photo_by = 'staff' then 'none' else 'private' end,
      i.received_at, c.claimed_at, null::text, null::timestamptz, i.delete_reason
    from public.items i left join public.claims c on c.item_id = i.id
    where i.reporter_id = me and i.hidden_at is null and (i.deleted_at is null or i.deleted_at > now() - interval '7 days')
    union all
    select 'lost', r.id, r.ref_no, r.category::text, r.colours::text[], r.brand, r.description, r.lost_place, r.lost_on,
      case when r.deleted_at is null then r.status else 'removed' end, r.created_at, r.item_name, r.photo_path is not null,
      case when r.photo_path is null then 'none' else 'photo' end,
      null::timestamptz, case when r.status = 'closed' then c.claimed_at end, i.ref_no, r.found_at, r.delete_reason
    from public.lost_reports r
    left join public.items i on i.id = r.found_item_id
    left join public.claims c on c.item_id = i.id
    where r.reporter_id = me and r.hidden_at is null and (r.deleted_at is null or r.deleted_at > now() - interval '7 days')
    order by 11 desc;
end $$;

drop function public.my_requests();
create function public.my_requests()
returns table (id uuid, item_id uuid, ref_no text, category text, colours text[], item_name text, found_place text, found_on date,
  has_photo boolean, photo_state text, proof text, status text, created_at timestamptz, updated_at timestamptz, item_deleted boolean,
  delete_reason text)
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
      -- The words that withdraw_report (0006) writes. Not deleted_by = reporter_id: staff who handed it in at the desk may delete it.
      q.created_at, q.updated_at, i.deleted_at is not null, nullif(i.delete_reason, 'Withdrawn by the reporter')
    from public.owner_requests q join public.items i on i.id = q.item_id
    where q.user_id = me and (q.status in ('open', 'ready') or q.updated_at > now() - interval '7 days')
    order by q.created_at desc, q.id;
end $$;

revoke all on function public.my_reports(), public.my_requests() from public, anon, authenticated, service_role;
grant execute on function public.my_reports(), public.my_requests() to authenticated;
