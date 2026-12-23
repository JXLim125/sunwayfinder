-- The 10 reports a day are for members only: staff at the desk enter each item that somebody hands in without a report.
-- Only the line with `not exists` differs from 0006. The person is locked as before, because the check for a very similar report
-- needs it too. `create or replace` keeps the rights.

create or replace function private.check_report_limit(person uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.lock_person(person);
  if not exists (select from public.profiles p where p.id = person and p.role in ('security', 'admin'))
    and (select count(*) from public.items i where i.reporter_id = person and private.kl_date(i.created_at) = private.kl_date(now()))
    + (select count(*) from public.lost_reports r where r.reporter_id = person and private.kl_date(r.created_at) = private.kl_date(now())) >= 10 then
    raise exception 'too_many_reports';
  end if;
end $$;
