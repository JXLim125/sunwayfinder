/*
Version 4.2: "Items you asked for" in My reports.
It works under the code that is live today: no table changes. Version 1 of the site does not call my_requests (it came in
version 3), and every column that version 3 reads is still there, in the same place. The general rules of HOW TO CALL are at the
top of 0001_init.sql, 0006_version2.sql and 0009_version3.sql. Only what is different is here.
Apply after 0009. Nothing here depends on a later file.

CHANGED, MEMBER
  my_requests()     rows: as in 0009, and one more column at the end:
    item_deleted    boolean: staff deleted the item (the delete also declined the request). The page says "Removed by security".
    An answered request (declined, returned, cancelled) leaves the list when its updated_at is 7 days or more ago, like a removed
    report. An open or ready request is always in the list. Still only the caller's own requests, and the same rights.
*/

-- A new column changes the return type, and that needs a drop. The rights go with it, so they are given again below.
drop function public.my_requests();
create function public.my_requests()
returns table (id uuid, item_id uuid, ref_no text, category text, colours text[], item_name text, found_place text, found_on date,
  has_photo boolean, photo_state text, proof text, status text, created_at timestamptz, updated_at timestamptz, item_deleted boolean)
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
      q.created_at, q.updated_at, i.deleted_at is not null
    from public.owner_requests q join public.items i on i.id = q.item_id
    where q.user_id = me and (q.status in ('open', 'ready') or q.updated_at > now() - interval '7 days')
    order by q.created_at desc, q.id;
end $$;

revoke all on function public.my_requests() from public, anon, authenticated, service_role;
grant execute on function public.my_requests() to authenticated;
