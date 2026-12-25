/*
Version 5: "This is mine" without a login.
It works under the code that is live today: only new columns, one new table and one new function that the site calls. No argument, answer
or right of an old function changes. The live staff page of an item looks up the profile of every request: a visitor has none.
The general rules of HOW TO CALL are at the top of 0001_init.sql, 0006_version2.sql, 0017_history_and_news.sql and
0018_history_and_free_text.sql. Only what is different is here.
Apply after 0018. Nothing here depends on a later file.

TABLE  owner_requests: a row is of a member (user_id) or of a visitor (guest_name and guest_phone, user_id is null), never of both.
    guest_name      text, 1 to 100 characters
    guest_phone     text, cleaned: only digits, 8 to 15, with or without a + in front. The same phone is the same visitor.
                    0123456789 and +60123456789 are two phones here.
  Who reads them: as before, so staff only. A member reads the own rows, and a visitor row is nobody's own. Look up a profile only
  when user_id is not null.

NEW, SERVER
  ask_for_item_as_visitor(item uuid, name text, phone text, proof text, address text = null)   returns uuid (the request)
    phone: as typed. Spaces, dashes, dots and brackets are taken out here.
    address: the visitor's address, from the server and not from the form. IPv6 counts by its /64, as in login_check. null or no
      address: the request is taken, and only the limits for the phone count.
    errors, in this order: bad_name bad_phone bad_proof (1 to 2,000 characters after trimming) item_not_found (also when it is not
      stored: same answer) already_asked (this phone has an open or ready request for the item) too_many_open (this phone has 3
      open or ready ones) too_many_today (20 were sent from this network in 24 hours; a refused one does not count)

CHANGED, SECURITY AND ADMIN  same arguments, answers and errors. For a request of a visitor:
  answer_request, undo_answer     no notice, because a visitor has no account: security phones. already_asked in undo_answer: the same
                                  phone asked again.
  answer_request, mark_lost_found kept_for_other also when the item is kept for a visitor, and for a visitor when it is kept for anybody.
  record_claim                    kept for a visitor: that request becomes 'returned', whatever ID was typed. Except when the ID is of a
                                  member who asked for the item too: then the member's request is 'returned' and the visitor's 'declined'.
                                  All others who wait: 'declined', as before.
  delete_items, restore_deleted, undo_claim, undo_receive: not changed, and right for visitors too.
  Activity: the person is 'visitor:<guest_phone>' in the place of the login ID: 'F-0020 ready for visitor:0123456789',
    'F-0020 ready undone for visitor:0123456789', 'F-0020 from A-01; was kept for visitor:0123456789'.
*/

-- ---------- tables ----------

alter table public.owner_requests
  alter column user_id drop not null,
  add column guest_name text constraint bad_name check (char_length(btrim(guest_name)) between 1 and 100),
  add column guest_phone text constraint bad_phone check (guest_phone ~ '^\+?[0-9]{8,15}$'),
  add constraint member_or_visitor check (num_nonnulls(guest_name, guest_phone) = case when user_id is null then 2 else 0 end);
create unique index one_request_per_phone on public.owner_requests (guest_phone, item_id) where status in ('open', 'ready');

-- The network that each visitor request came from. An address is personal data: no API role reads it, it is not linked with the request.
-- shortcut: a row older than a day goes with the next request of a visitor, use a timer (pg_cron) if it must go on the hour.
create table private.visitor_sends (
  id bigint generated always as identity primary key,
  network text not null,
  sent_at timestamptz not null default now()
);

-- ---------- helpers (private) ----------

-- How the activity log names the person of a request.
create function private.person_name(person uuid, phone text) returns text
language sql stable set search_path = '' as $$
  select coalesce((select p.login_id from public.profiles p where p.id = person), 'visitor:' || phone)
$$;

-- Somebody other than `person` whom staff told to come for this item, by a request or by a lost report: the name for the activity log,
-- or null. A visitor is person null, and then everybody is another one. Call it with the item locked.
create function private.kept_for_other(item uuid, person uuid) returns text
language sql stable set search_path = '' as $$
  select private.person_name(q.user_id, q.guest_phone) from public.owner_requests q
    where q.item_id = item and q.status = 'ready' and (q.user_id = person) is not true
  union all
  select private.person_name(r.reporter_id, null) from public.lost_reports r
    where r.found_item_id = item and r.status = 'open' and r.deleted_at is null and (r.reporter_id = person) is not true
  limit 1
$$;

-- 0006: no notice for a visitor.
create or replace function private.close_waiting(item uuid, winner uuid) returns void
language plpgsql set search_path = '' as $$
begin
  with closed as (
    update public.owner_requests q set status = case when q.user_id = winner then 'returned' else 'declined' end, updated_at = now()
    where q.item_id = item and q.status in ('open', 'ready') returning q.user_id, q.status)
  insert into public.notices (user_id, kind, item_id)
    select c.user_id, 'declined', item from closed c where c.status = 'declined' and c.user_id is not null;
  update public.lost_reports r set status = 'closed' where r.found_item_id = item and r.status = 'open' and r.reporter_id = winner;
  with opened as (
    update public.lost_reports r set found_item_id = null, found_at = null
    where r.found_item_id = item and r.status = 'open' returning r.id, r.reporter_id)
  insert into public.notices (user_id, kind, item_id, lost_report_id) select o.reporter_id, 'declined', item, o.id from opened o;
  delete from public.notices n where n.item_id = item and n.kind in ('ready', 'found');
end $$;

-- ---------- "This is mine" ----------
-- Order of the locks everywhere: locations, item, lost report, request. A visitor's phone comes before the item, as the member does
-- in ask_for_item, and the network comes last.

create function public.ask_for_item_as_visitor(item uuid, name text, phone text, proof text, address text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  who text := btrim(name, E' \t\r\n');
  tel text := regexp_replace(phone, '[][\s().\u00a0\u2010-\u2015-]', '', 'g');
  why text := btrim(proof, E' \t\r\n');
  net text := private.network(address);
  i public.items;
  new_id uuid;
begin
  if who is null or char_length(who) not between 1 and 100 then
    raise exception 'bad_name';
  end if;
  if tel is null or tel !~ '^\+?[0-9]{8,15}$' then
    raise exception 'bad_phone';
  end if;
  if why is null or char_length(why) not between 1 and 2000 then
    raise exception 'bad_proof';
  end if;
  -- Requests sent together are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('visitor phone ' || tel, 0));
  i := private.lock_item(item);
  if i.status <> 'stored' then
    raise exception 'item_not_found';  -- the same answer, so nobody learns of an item that is not public
  end if;
  if exists (select from public.owner_requests q where q.item_id = item and q.guest_phone = tel and q.status in ('open', 'ready')) then
    raise exception 'already_asked';
  end if;
  if (select count(*) from public.owner_requests q where q.guest_phone = tel and q.status in ('open', 'ready')) >= 3 then
    raise exception 'too_many_open';
  end if;
  delete from private.visitor_sends s where s.id in (
    select o.id from private.visitor_sends o where o.sent_at < now() - interval '1 day' for update skip locked);
  if net <> '' then
    perform pg_advisory_xact_lock(hashtextextended('visitor network ' || net, 0));
    if (select count(*) from private.visitor_sends s where s.network = net and s.sent_at > now() - interval '1 day') >= 20 then
      raise exception 'too_many_today';
    end if;
    insert into private.visitor_sends (network) values (net);
  end if;
  insert into public.owner_requests (item_id, guest_name, guest_phone, proof) values (item, who, tel, why) returning id into new_id;
  return new_id;
end $$;

-- `create or replace` keeps the rights. A comment above a function says what differs from the version before.

-- 0006: visitors.
create or replace function public.answer_request(id uuid, answer text, seen text default 'open') returns void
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
  if answer = 'ready' and private.kept_for_other(i.id, q.user_id) is not null then
    raise exception 'kept_for_other';
  end if;
  update public.owner_requests x set status = answer, updated_at = now() where x.id = q.id;
  if q.user_id is not null then
    delete from public.notices n where n.user_id = q.user_id and n.item_id = i.id and n.kind = 'ready';
    insert into public.notices (user_id, kind, item_id) values (q.user_id, answer, i.id);
  end if;
  perform private.log('answer_request', i.id, i.ref_no || ' ' || answer || ' for ' || private.person_name(q.user_id, q.guest_phone));
end $$;

-- 0010: visitors.
create or replace function public.undo_answer(id uuid) returns void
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
  if exists (select from public.owner_requests x where x.item_id = q.item_id and (x.user_id = q.user_id or x.guest_phone = q.guest_phone)
      and x.id <> q.id and x.status in ('open', 'ready')) then
    raise exception 'already_asked';
  end if;
  update public.owner_requests x set status = 'open', updated_at = now() where x.id = q.id;
  delete from public.notices n where n.user_id = q.user_id and n.item_id = q.item_id and n.kind = q.status;
  perform private.log('undo_answer', i.id, i.ref_no || ' ' || q.status || ' undone for ' || private.person_name(q.user_id, q.guest_phone));
end $$;

-- 0006: refuses also when the item is kept for a visitor.
create or replace function public.mark_lost_found(report uuid, item uuid) returns void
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
  if private.kept_for_other(item, r.reporter_id) is not null then
    raise exception 'kept_for_other';
  end if;
  update public.lost_reports x set found_item_id = item, found_at = now() where x.id = report;
  insert into public.notices (user_id, kind, item_id, lost_report_id) values (r.reporter_id, 'found', item, report);
  perform private.log('mark_lost_found', item, r.ref_no || ' is ' || i.ref_no);
end $$;

-- ---------- give back ----------

-- 0006: visitors.
create or replace function public.record_claim(item uuid, name text, login_id text, photo_path text, consent boolean, no_photo_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  -- An IC number is often written with hyphens.
  claimant_id text := upper(regexp_replace(coalesce(record_claim.login_id, ''), '[\s-]', '', 'g'));
  winner uuid := (select p.id from public.profiles p where p.login_id = claimant_id);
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
  -- A visitor has no account to compare with the ID. So the visitor whom it was kept for has it now, unless a member who asked for it
  -- too stands there. Before the log and close_waiting: both are then about the others.
  update public.owner_requests q set status = 'returned', updated_at = now()
    where q.item_id = item and q.status = 'ready' and q.user_id is null
      and not exists (select from public.owner_requests w where w.item_id = item and w.status = 'open' and w.user_id = winner);
  perform private.log('record_claim', item, i.ref_no || ' from ' || old_place
    || coalesce('; was kept for ' || private.kept_for_other(item, winner), ''));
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

-- Nothing calls it any more, and its null for a visitor looks like "kept for nobody".
drop function private.kept_for(uuid);

-- ---------- rights ----------

revoke all on private.visitor_sends from public, anon, authenticated, service_role;
revoke all on function private.person_name(uuid, text), private.kept_for_other(uuid, uuid) from public;
revoke all on function public.ask_for_item_as_visitor(uuid, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.ask_for_item_as_visitor(uuid, text, text, text, text) to service_role;
