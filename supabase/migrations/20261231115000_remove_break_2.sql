-- Keep Break 1 as the resumable 30-minute break. Break 2 is no longer offered.

create or replace function private.break_allowed_seconds(p_break_type text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_break_type
    when 'break_1' then 30 * 60
    when 'lunch' then 35 * 60
    when 'follow_up_ndr' then 30 * 60
    when 'meeting' then 15 * 60
    else null
  end;
$$;

create or replace function private.break_is_resumable(p_break_type text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_break_type = 'break_1';
$$;

create or replace function public.start_break(p_break_type text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_allowed integer;
  v_today date := private.ist_today();
  v_existing public.agent_breaks;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Only agents can start a break';
  end if;

  perform private.expire_overdue_assignments(v_uid);
  perform private.touch_agent_clock(v_uid);
  select * into v_profile from public.profiles where id = v_uid for update;

  v_allowed := private.break_allowed_seconds(p_break_type);
  if v_allowed is null then
    raise exception 'Choose Break 1, Lunch Break, Follow up and NDR, or Meeting Break';
  end if;

  if v_profile.presence = 'on_break' then
    raise exception 'End the current break first';
  end if;

  if v_profile.active_lead_id is not null or exists (
    select 1 from public.assignments where agent_id = v_uid and status = 'active'
  ) then
    raise exception 'Save or finish the active lead before starting a break';
  end if;

  select * into v_existing
  from public.agent_breaks
  where agent_id = v_uid and work_date = v_today and break_type = p_break_type
  for update;

  if v_existing.id is not null then
    if not private.break_is_resumable(p_break_type) then
      raise exception '% is already used today', private.break_label(p_break_type);
    end if;
    if v_existing.consumed_seconds >= v_existing.allowed_seconds then
      raise exception '% is already used today', private.break_label(p_break_type);
    end if;

    update public.agent_breaks
    set ended_at = null
    where id = v_existing.id;
  else
    insert into public.agent_breaks (agent_id, break_type, work_date, allowed_seconds, consumed_seconds)
    values (v_uid, p_break_type, v_today, v_allowed, 0);
  end if;

  update public.profiles
  set presence = 'on_break',
      break_type = p_break_type,
      break_started_at = now(),
      last_seen_at = now()
  where id = v_uid;

  perform private.open_slice(v_uid, 'break', p_break_type, now());

  return private.agent_day_time(v_uid);
end;
$$;

create or replace function public.cancel_break()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_kind text;
  v_elapsed integer := 0;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Only agents can cancel a break';
  end if;

  perform private.touch_agent_clock(v_uid);
  select * into v_profile from public.profiles where id = v_uid for update;

  if v_profile.presence <> 'on_break' or v_profile.break_type is null then
    raise exception 'No break to cancel';
  end if;

  if private.break_is_resumable(v_profile.break_type) then
    raise exception 'Break 1 can be ended and resumed';
  end if;

  if v_profile.break_started_at is null then
    raise exception 'No break to cancel';
  end if;

  v_elapsed := greatest(extract(epoch from (now() - v_profile.break_started_at))::int, 0);
  if v_elapsed > private.break_cancel_seconds() then
    raise exception 'This break can only be cancelled in the first minute';
  end if;

  delete from public.agent_breaks
  where agent_id = v_uid
    and work_date = private.ist_today()
    and break_type = v_profile.break_type
    and ended_at is null;

  update public.profiles
  set presence = 'available',
      break_type = null,
      break_started_at = null,
      last_seen_at = now()
  where id = v_uid;

  perform private.maybe_start_idle(v_uid);
  select * into v_profile from public.profiles where id = v_uid;
  v_kind := case when v_profile.idle_started_at is not null then 'idle' else 'available' end;

  update public.agent_time_slices
  set kind = v_kind,
      break_type = null
  where agent_id = v_uid
    and ended_at is null
    and kind = 'break';

  return private.agent_day_time(v_uid);
end;
$$;
