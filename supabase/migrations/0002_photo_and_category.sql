-- Closes two privacy gaps: approving a copy that nobody looked at, and a wrong category that staff could not correct.
-- How to call both functions is described at the top of 0001_init.sql.

-- Dropped, not kept beside the new one: the API picks a function by its argument names.
drop function public.decide_photo(uuid, text);

create function public.decide_photo(item uuid, decision text, redacted_path text default null) returns void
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
    if i.sensitive then
      raise exception 'sensitive_item';
    end if;
    if i.redacted_path is null then
      raise exception 'no_redacted_copy';
    end if;
    if decide_photo.redacted_path is distinct from i.redacted_path then
      raise exception 'copy_changed';
    end if;
  end if;
  update public.items x set photo_status = decision::public.photo_status where x.id = item;
  perform private.log('decide_photo', item, i.ref_no || ' ' || decision);
end $$;

create function public.correct_category(item uuid, category text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_role('{security,admin}');
  i public.items;
  now_sensitive boolean;
  code text;
begin
  i := private.lock_item(item);
  if i.status = 'claimed' then
    raise exception 'already_claimed';
  end if;
  if i.category = correct_category.category then
    raise exception 'same_category';
  end if;
  -- Two steps, because the table works out `sensitive` and refuses a sensitive item with an approved photo.
  update public.items x set
    category = coalesce(correct_category.category, ''),
    photo_status = case when i.photo_status = 'approved' then 'pending' else i.photo_status end
  where x.id = item returning x.sensitive into now_sensitive;
  update public.items x set photo_status = case
      when now_sensitive and i.photo_status = 'approved' then 'hidden'
      when i.sensitive and not now_sensitive and i.photo_status <> 'none' then 'pending'
      else i.photo_status end
  where x.id = item;
  perform private.log('correct_category', item, i.ref_no || ' from ' || i.category || ' to ' || correct_category.category);
exception
  when check_violation then
    get stacked diagnostics code = constraint_name;
    raise exception '%', code;
end $$;

revoke all on function public.decide_photo(uuid, text, text), public.correct_category(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.decide_photo(uuid, text, text), public.correct_category(uuid, text) to authenticated;
