-- Break 1 and Break 2 can be paused and resumed. Lunch, Follow up and NDR, and Meeting Break can be cancelled in the first minute.

alter table public.agent_breaks
  add column if not exists consumed_seconds integer not null default 0;

alter table public.agent_breaks
  drop constraint if exists agent_breaks_consumed_seconds_check;

alter table public.agent_breaks
  add constraint agent_breaks_consumed_seconds_check
  check (consumed_seconds >= 0);

update public.agent_breaks
set consumed_seconds = greatest(
  0,
  extract(epoch from (coalesce(ended_at, now()) - started_at))::int
)
where consumed_seconds = 0
  and ended_at is not null;

create or replace function private.break_is_resumable(p_break_type text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_break_type in ('break_1', 'break_2');
$$;

create or replace function private.break_cancel_seconds()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 60;
$$;

create or replace function private.agent_day_time(p_agent_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_day date := private.ist_today();
  v_from timestamptz := private.ist_day_start(v_day);
  v_to timestamptz := private.ist_day_start(v_day + 1);
  v_profile public.profiles;
  v_available integer := 0;
  v_break integer := 0;
  v_idle integer := 0;
  v_used text[];
  v_remaining jsonb;
  v_consumed integer := 0;
  v_can_cancel boolean := false;
  v_cancel_remaining integer := null;
begin
  select * into v_profile from public.profiles where id = p_agent_id;

  select
    coalesce(sum(case when s.kind = 'available' then extract(epoch from (least(coalesce(s.ended_at, now()), v_to) - greatest(s.started_at, v_from))) else 0 end), 0)::int,
    coalesce(sum(case when s.kind = 'break' then extract(epoch from (least(coalesce(s.ended_at, now()), v_to) - greatest(s.started_at, v_from))) else 0 end), 0)::int,
    coalesce(sum(case when s.kind = 'idle' then extract(epoch from (least(coalesce(s.ended_at, now()), v_to) - greatest(s.started_at, v_from))) else 0 end), 0)::int
  into v_available, v_break, v_idle
  from public.agent_time_slices s
  where s.agent_id = p_agent_id
    and s.started_at < v_to
    and coalesce(s.ended_at, now()) > v_from;

  select coalesce(array_agg(b.break_type order by b.started_at), '{}')
  into v_used
  from public.agent_breaks b
  where b.agent_id = p_agent_id and b.work_date = v_day;

  select coalesce(jsonb_object_agg(b.break_type, greatest(b.allowed_seconds - b.consumed_seconds, 0)), '{}'::jsonb)
  into v_remaining
  from public.agent_breaks b
  where b.agent_id = p_agent_id
    and b.work_date = v_day
    and private.break_is_resumable(b.break_type);

  if v_profile.presence = 'on_break' and v_profile.break_type is not null then
    select coalesce(b.consumed_seconds, 0)
    into v_consumed
    from public.agent_breaks b
    where b.agent_id = p_agent_id
      and b.work_date = v_day
      and b.break_type = v_profile.break_type
      and b.ended_at is null;

    if not private.break_is_resumable(v_profile.break_type)
      and v_profile.break_started_at is not null then
      v_cancel_remaining := greatest(
        private.break_cancel_seconds() - extract(epoch from (now() - v_profile.break_started_at))::int,
        0
      );
      v_can_cancel := v_cancel_remaining > 0;
    end if;
  end if;

  return jsonb_build_object(
    'available_seconds', greatest(v_available, 0),
    'break_seconds', greatest(v_break, 0),
    'idle_seconds', greatest(v_idle, 0),
    'presence', v_profile.presence,
    'break_type', v_profile.break_type,
    'break_label', private.break_label(v_profile.break_type),
    'break_started_at', v_profile.break_started_at,
    'break_allowed_seconds', private.break_allowed_seconds(v_profile.break_type),
    'break_consumed_seconds', coalesce(v_consumed, 0),
    'idle_started_at', v_profile.idle_started_at,
    'breaks_used', to_jsonb(v_used),
    'break_remaining', coalesce(v_remaining, '{}'::jsonb),
    'can_cancel_break', v_can_cancel,
    'cancel_remaining_seconds', v_cancel_remaining
  );
end;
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
    raise exception 'Choose Break 1, Break 2, Lunch Break, Follow up and NDR, or Meeting Break';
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

create or replace function public.end_break()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_kind text;
  v_session integer := 0;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Only agents can end a break';
  end if;

  perform private.touch_agent_clock(v_uid);
  select * into v_profile from public.profiles where id = v_uid for update;

  if v_profile.break_started_at is not null then
    v_session := greatest(extract(epoch from (now() - v_profile.break_started_at))::int, 0);
  end if;

  update public.agent_breaks
  set ended_at = now(),
      consumed_seconds = consumed_seconds + v_session
  where agent_id = v_uid
    and ended_at is null;

  update public.profiles
  set presence = 'available',
      break_type = null,
      break_started_at = null,
      last_seen_at = now()
  where id = v_uid;

  select * into v_profile from public.profiles where id = v_uid;
  v_kind := case when v_profile.idle_started_at is not null then 'idle' else 'available' end;
  perform private.open_slice(v_uid, v_kind, null, now());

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
    raise exception 'Break 1 and Break 2 can be ended and resumed';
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

  update public.agent_time_slices
  set kind = case when v_profile.idle_started_at is not null then 'idle' else 'available' end,
      break_type = null
  where agent_id = v_uid
    and ended_at is null
    and kind = 'break';

  update public.profiles
  set presence = 'available',
      break_type = null,
      break_started_at = null,
      last_seen_at = now()
  where id = v_uid;

  return private.agent_day_time(v_uid);
end;
$$;

revoke all on function public.start_break(text) from public, anon;
revoke all on function public.end_break() from public, anon;
revoke all on function public.cancel_break() from public, anon;
grant execute on function public.start_break(text) to authenticated;
grant execute on function public.end_break() to authenticated;
grant execute on function public.cancel_break() to authenticated;
