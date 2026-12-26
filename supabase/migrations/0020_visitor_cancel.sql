/*
Version 5: a visitor takes back "This is mine".
It works under the code that is live today: one new function, and nothing that exists changes. The general rules of HOW TO CALL are at the
top of 0001_init.sql, 0006_version2.sql and 0019_visitor_claims.sql. Only what is new is here.
Apply after 0019. Nothing here depends on a later file.

NEW, SERVER
  cancel_visitor_request(id uuid)                       errors: request_not_found request_closed
    id: what ask_for_item_as_visitor gave back. It is the only proof that this is the same visitor, so it goes to the browser that sent
      the request and to nobody else. Show both errors as one answer: then a guessed id tells nothing.
    request_not_found: also for the request of a member, who has cancel_request.
    The rest is as cancel_request: from 'open' or 'ready' to 'cancelled', nothing in the activity log, and the same phone may ask again.
*/

-- Only the request is locked, the last one in the order of 0019: nothing else changes, as in cancel_request.
create function public.cancel_visitor_request(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.owner_requests;
begin
  select * into q from public.owner_requests x where x.id = cancel_visitor_request.id and x.user_id is null for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if q.status not in ('open', 'ready') then
    raise exception 'request_closed';
  end if;
  update public.owner_requests x set status = 'cancelled', updated_at = now() where x.id = q.id;
end $$;

revoke all on function public.cancel_visitor_request(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cancel_visitor_request(uuid) to service_role;
