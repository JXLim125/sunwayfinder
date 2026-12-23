-- My reports said "Security says it is not yours" about an item that the same person got later: an answered request stays
-- 'declined', and the person cannot read claims. So the claim is asked here, and an undone claim changes it back by itself.
-- Only the `status` column differs from 0006. `create or replace` keeps the rights.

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
      case when i.photo_status = 'none' then 'none' when i.photo_status = 'approved' and i.status = 'stored' then 'photo' else 'private' end,
      q.proof,
      -- The same comparison as in record_claim.
      case when q.status = 'declined' and exists (select from public.claims c join public.profiles p on p.login_id = c.claimant_login_id
        where c.item_id = i.id and p.id = me) then 'returned' else q.status end,
      q.created_at, q.updated_at
    from public.owner_requests q join public.items i on i.id = q.item_id
    where q.user_id = me order by q.created_at desc, q.id;
end $$;
