-- Break 1 and Break 2 are 30 minutes each.

create or replace function private.break_allowed_seconds(p_break_type text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_break_type
    when 'break_1' then 30 * 60
    when 'break_2' then 30 * 60
    when 'lunch' then 35 * 60
    when 'follow_up_ndr' then 30 * 60
    when 'meeting' then 15 * 60
    else null
  end;
$$;

update public.agent_breaks
set allowed_seconds = 30 * 60
where break_type in ('break_1', 'break_2')
  and allowed_seconds <> 30 * 60;
