-- Typed breaks, lead submit deadline, idle time, and custom analytics ranges.

alter table public.profiles
  add column if not exists break_type text,
  add column if not exists break_started_at timestamptz,
  add column if not exists idle_started_at timestamptz;

alter table public.profiles drop constraint if exists profiles_break_type_check;
alter table public.profiles
  add constraint profiles_break_type_check
  check (
    break_type is null
    or break_type in ('break_1', 'break_2', 'lunch', 'follow_up_ndr', 'meeting')
  );

alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads
  add constraint leads_status_check
  check (status = any (array[
    'new', 'assigned', 'callback_scheduled', 'retry_scheduled', 'closed_won',
    'not_interested', 'unreachable', 'invalid_phone', 'do_not_contact',
    'admin_review', 'closed_other', 'missed'
  ]));

alter table public.assignments drop constraint if exists assignments_status_check;
alter table public.assignments
  add constraint assignments_status_check
  check (status = any (array['active', 'completed', 'transferred', 'admin_review', 'missed']));

create table if not exists public.agent_time_slices (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('available', 'break', 'idle')),
  break_type text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint agent_time_slices_break_type_check check (
    (kind = 'break' and break_type in ('break_1', 'break_2', 'lunch', 'follow_up_ndr', 'meeting'))
    or (kind <> 'break' and break_type is null)
  ),
  constraint agent_time_slices_ended_check check (ended_at is null or ended_at >= started_at)
);

create unique index if not exists agent_time_slices_one_open_idx
  on public.agent_time_slices (agent_id)
  where ended_at is null;

create index if not exists agent_time_slices_agent_started_idx
  on public.agent_time_slices (agent_id, started_at);

create table if not exists public.agent_breaks (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.profiles(id) on delete cascade,
  break_type text not null check (break_type in ('break_1', 'break_2', 'lunch', 'follow_up_ndr', 'meeting')),
  work_date date not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  allowed_seconds integer not null check (allowed_seconds > 0),
  unique (agent_id, work_date, break_type)
);

create index if not exists agent_breaks_agent_date_idx
  on public.agent_breaks (agent_id, work_date);

create table if not exists public.lead_misses (
  id bigint generated always as identity primary key,
  lead_id bigint not null references public.leads(id),
  agent_id uuid not null references public.profiles(id),
  assignment_id bigint not null references public.assignments(id),
  missed_at timestamptz not null default now(),
  reassign_after timestamptz not null
);

create index if not exists lead_misses_lead_id_idx on public.lead_misses (lead_id);
create index if not exists lead_misses_agent_id_idx on public.lead_misses (agent_id);
create index if not exists lead_misses_assignment_id_idx on public.lead_misses (assignment_id);
create index if not exists lead_misses_reassign_after_idx on public.lead_misses (reassign_after);

alter table public.agent_time_slices enable row level security;
alter table public.agent_breaks enable row level security;
alter table public.lead_misses enable row level security;

drop policy if exists agent_time_slices_select on public.agent_time_slices;
create policy agent_time_slices_select on public.agent_time_slices
  for select to authenticated
  using ((select private.is_admin()) or agent_id = (select auth.uid()));

drop policy if exists agent_breaks_select on public.agent_breaks;
create policy agent_breaks_select on public.agent_breaks
  for select to authenticated
  using ((select private.is_admin()) or agent_id = (select auth.uid()));

drop policy if exists lead_misses_select on public.lead_misses;
create policy lead_misses_select on public.lead_misses
  for select to authenticated
  using ((select private.is_admin()) or agent_id = (select auth.uid()));

create or replace function private.ist_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function private.ist_day_start(p_day date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (p_day::timestamp at time zone 'Asia/Kolkata');
$$;

create or replace function private.break_allowed_seconds(p_break_type text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_break_type
    when 'break_1' then 15 * 60
    when 'break_2' then 15 * 60
    when 'lunch' then 35 * 60
    when 'follow_up_ndr' then 30 * 60
    when 'meeting' then 15 * 60
    else null
  end;
$$;

create or replace function private.break_label(p_break_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_break_type
    when 'break_1' then 'Break 1'
    when 'break_2' then 'Break 2'
    when 'lunch' then 'Lunch Break'
    when 'follow_up_ndr' then 'Follow up and NDR'
    when 'meeting' then 'Meeting Break'
    else 'Break'
  end;
$$;

create or replace function private.close_open_slice(p_agent_id uuid, p_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.agent_time_slices
  set ended_at = greatest(started_at, p_at)
  where agent_id = p_agent_id
    and ended_at is null;
end;
$$;

create or replace function private.open_slice(
  p_agent_id uuid,
  p_kind text,
  p_break_type text,
  p_at timestamptz
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.close_open_slice(p_agent_id, p_at);
  insert into public.agent_time_slices (agent_id, kind, break_type, started_at)
  values (p_agent_id, p_kind, case when p_kind = 'break' then p_break_type else null end, p_at);
end;
$$;

create or replace function private.current_slice_kind(p_profile public.profiles)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_profile.presence = 'on_break' then 'break'
    when p_profile.idle_started_at is not null then 'idle'
    else 'available'
  end;
$$;

create or replace function private.touch_agent_clock(p_agent_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_open public.agent_time_slices;
  v_kind text;
begin
  select * into v_profile from public.profiles where id = p_agent_id for update;
  if v_profile.id is null or v_profile.role <> 'agent' then
    return;
  end if;

  select * into v_open
  from public.agent_time_slices
  where agent_id = p_agent_id and ended_at is null
  for update;

  v_kind := private.current_slice_kind(v_profile);

  if v_profile.last_seen_at is not null and v_profile.last_seen_at < now() - interval '3 minutes' then
    if v_open.id is not null then
      perform private.close_open_slice(p_agent_id, v_profile.last_seen_at);
    end if;
    perform private.open_slice(p_agent_id, v_kind, v_profile.break_type, now());
  elsif v_open.id is null then
    perform private.open_slice(p_agent_id, v_kind, v_profile.break_type, now());
  elsif v_open.kind is distinct from v_kind
     or (v_kind = 'break' and v_open.break_type is distinct from v_profile.break_type) then
    perform private.open_slice(p_agent_id, v_kind, v_profile.break_type, now());
  end if;
end;
$$;

create or replace function private.miss_assignment(p_assignment_id bigint)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_assignment public.assignments;
  v_profile public.profiles;
begin
  select * into v_assignment
  from public.assignments
  where id = p_assignment_id
  for update;

  if v_assignment.id is null or v_assignment.status <> 'active' then
    return false;
  end if;

  if v_assignment.assigned_at > now() - interval '5 minutes' then
    return false;
  end if;

  select * into v_profile from public.profiles where id = v_assignment.agent_id for update;

  update public.assignments
  set status = 'missed', completed_at = now()
  where id = v_assignment.id;

  update public.leads
  set status = 'missed',
      assigned_agent_id = v_assignment.agent_id,
      current_reason = 'Missed: result not saved within 5 minutes',
      updated_at = now()
  where id = v_assignment.lead_id;

  insert into public.lead_misses (lead_id, agent_id, assignment_id, missed_at, reassign_after)
  values (v_assignment.lead_id, v_assignment.agent_id, v_assignment.id, now(), now() + interval '1 hour');

  update public.profiles
  set active_lead_id = null,
      idle_started_at = v_assignment.assigned_at,
      last_seen_at = now()
  where id = v_assignment.agent_id;

  -- Count the 5-minute window and the wait until the next fetch as idle.
  perform private.close_open_slice(v_assignment.agent_id, v_assignment.assigned_at);
  insert into public.agent_time_slices (agent_id, kind, started_at)
  values (v_assignment.agent_id, 'idle', v_assignment.assigned_at);

  return true;
end;
$$;

create or replace function private.expire_overdue_assignments(p_agent_id uuid default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_id bigint;
  v_count integer := 0;
begin
  for v_id in
    select a.id
    from public.assignments a
    where a.status = 'active'
      and a.assigned_at <= now() - interval '5 minutes'
      and (p_agent_id is null or a.agent_id = p_agent_id)
    order by a.assigned_at
    for update of a skip locked
  loop
    if private.miss_assignment(v_id) then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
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

  return jsonb_build_object(
    'available_seconds', greatest(v_available, 0),
    'break_seconds', greatest(v_break, 0),
    'idle_seconds', greatest(v_idle, 0),
    'presence', v_profile.presence,
    'break_type', v_profile.break_type,
    'break_label', private.break_label(v_profile.break_type),
    'break_started_at', v_profile.break_started_at,
    'break_allowed_seconds', private.break_allowed_seconds(v_profile.break_type),
    'idle_started_at', v_profile.idle_started_at,
    'breaks_used', to_jsonb(v_used)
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

  if v_profile.active_lead_id is not null or exists (
    select 1 from public.assignments where agent_id = v_uid and status = 'active'
  ) then
    raise exception 'Save or finish the active lead before starting a break';
  end if;

  if exists (
    select 1 from public.agent_breaks
    where agent_id = v_uid and work_date = v_today and break_type = p_break_type
  ) then
    raise exception '% is already used today', private.break_label(p_break_type);
  end if;

  insert into public.agent_breaks (agent_id, break_type, work_date, allowed_seconds)
  values (v_uid, p_break_type, v_today, v_allowed);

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
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Only agents can end a break';
  end if;

  perform private.touch_agent_clock(v_uid);
  select * into v_profile from public.profiles where id = v_uid for update;

  update public.agent_breaks
  set ended_at = now()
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

create or replace function public.set_presence(p_presence text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Only agents can change presence';
  end if;
  if p_presence = 'available' then
    return public.end_break();
  end if;
  raise exception 'Choose a break type';
end;
$$;

create or replace function public.miss_active_lead()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_assignment public.assignments;
  v_missed boolean := false;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Agent access only';
  end if;

  select * into v_assignment
  from public.assignments
  where agent_id = v_uid and status = 'active'
  for update;

  if v_assignment.id is not null then
    v_missed := private.miss_assignment(v_assignment.id);
  end if;

  perform private.touch_agent_clock(v_uid);
  return jsonb_build_object('missed', v_missed) || private.agent_day_time(v_uid);
end;
$$;

create or replace function public.heartbeat()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  v_profile := private.require_active_profile();
  if v_profile.role = 'admin' then
    perform private.expire_overdue_assignments(null);
  else
    perform private.expire_overdue_assignments(v_profile.id);
    perform private.touch_agent_clock(v_profile.id);
  end if;
  update public.profiles set last_seen_at = now() where id = v_profile.id;
end;
$$;

create or replace function public.get_agent_home()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_active public.assignments;
  v_today date := private.ist_today();
  v_handled integer;
  v_orders integer;
  v_sales numeric(12,2);
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Agent access only';
  end if;

  perform private.expire_overdue_assignments(v_uid);
  perform private.touch_agent_clock(v_uid);
  update public.profiles set last_seen_at = now() where id = v_uid;
  select * into v_profile from public.profiles where id = v_uid;

  select * into v_active
  from public.assignments
  where agent_id = v_uid and status = 'active'
  limit 1;

  select count(distinct lead_id) into v_handled
  from public.interactions
  where agent_id = v_uid;

  select count(*), coalesce(sum(amount_inr), 0)
  into v_orders, v_sales
  from public.orders
  where agent_id = v_uid;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'full_name', v_profile.full_name,
      'email', v_profile.email,
      'presence', v_profile.presence,
      'break_type', v_profile.break_type,
      'break_started_at', v_profile.break_started_at,
      'idle_started_at', v_profile.idle_started_at
    ),
    'day_time', private.agent_day_time(v_uid),
    'submit_limit_seconds', 300,
    'active_lead', case
      when v_active.id is null then null
      else private.lead_payload(v_active.lead_id, true) || jsonb_build_object(
        'assignment_id', v_active.id,
        'assigned_at', v_active.assigned_at,
        'submit_by', v_active.assigned_at + interval '5 minutes'
      )
    end,
    'followups', jsonb_build_object(
      'overdue', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', cb.id, 'lead_id', cb.lead_id, 'kind', cb.kind, 'due_at', cb.due_at, 'last_remark', cb.last_remark
        ) order by cb.due_at)
        from public.callbacks cb
        where cb.agent_id = v_uid and cb.status = 'open' and cb.due_at < now()
      ), '[]'::jsonb),
      'today', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', cb.id, 'lead_id', cb.lead_id, 'kind', cb.kind, 'due_at', cb.due_at, 'last_remark', cb.last_remark
        ) order by cb.due_at)
        from public.callbacks cb
        where cb.agent_id = v_uid
          and cb.status = 'open'
          and cb.due_at >= now()
          and (cb.due_at at time zone 'Asia/Kolkata')::date = v_today
      ), '[]'::jsonb),
      'upcoming', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', cb.id, 'lead_id', cb.lead_id, 'kind', cb.kind, 'due_at', cb.due_at, 'last_remark', cb.last_remark
        ) order by cb.due_at)
        from public.callbacks cb
        where cb.agent_id = v_uid
          and cb.status = 'open'
          and (cb.due_at at time zone 'Asia/Kolkata')::date > v_today
      ), '[]'::jsonb)
    ),
    'next_callback_at', (
      select min(cb.due_at)
      from public.callbacks cb
      where cb.agent_id = v_uid and cb.status = 'open'
    ),
    'stats', jsonb_build_object(
      'handled_leads', v_handled,
      'callback', (select count(*) from public.interactions where agent_id = v_uid and outcome = 'callback'),
      'order_confirmed', (select count(*) from public.interactions where agent_id = v_uid and outcome = 'order_confirmed'),
      'no_answer', (select count(*) from public.interactions where agent_id = v_uid and outcome = 'no_answer'),
      'not_interested', (select count(*) from public.interactions where agent_id = v_uid and outcome = 'not_interested'),
      'wrong_number', (select count(*) from public.interactions where agent_id = v_uid and outcome = 'wrong_number'),
      'confirmed_orders', v_orders,
      'confirmed_sales', v_sales,
      'conversion', case when v_handled = 0 then null else round(((
        select count(distinct lead_id) from public.orders where agent_id = v_uid
      )::numeric / v_handled) * 100, 1) end
    )
  );
end;
$$;

create or replace function public.fetch_lead()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_active public.assignments;
  v_lead_id bigint;
  v_customer_id bigint;
  v_assignment_id bigint;
  v_lead_type text;
  v_today date := private.ist_today();
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Agent access only';
  end if;

  perform 1 from public.profiles where id = v_uid for update;
  perform private.expire_overdue_assignments(v_uid);
  select * into v_profile from public.profiles where id = v_uid;

  select * into v_active
  from public.assignments
  where agent_id = v_uid and status = 'active'
  limit 1;

  if v_active.id is not null then
    update public.profiles set active_lead_id = v_active.lead_id where id = v_uid;
    return private.lead_payload(v_active.lead_id, true) || jsonb_build_object(
      'assignment_id', v_active.id,
      'assigned_at', v_active.assigned_at,
      'submit_by', v_active.assigned_at + interval '5 minutes',
      'resumed', true
    );
  end if;

  if v_profile.presence = 'on_break' then
    raise exception 'Go available before fetching a lead';
  end if;

  select l.id, l.customer_id, 'CALL_BACK'
  into v_lead_id, v_customer_id, v_lead_type
  from public.callbacks cb
  join public.leads l on l.id = cb.lead_id
  join public.customers c on c.id = l.customer_id
  where cb.agent_id = v_uid
    and cb.status = 'open'
    and cb.kind = 'callback'
    and cb.due_at <= now()
    and l.status not in ('admin_review', 'missed')
    and c.is_do_not_contact = false
    and c.is_phone_invalid = false
    and not exists (
      select 1 from public.assignments a
      where a.customer_id = c.id and a.status = 'active'
    )
    and not exists (
      select 1 from public.lead_misses m
      where m.lead_id = l.id and m.agent_id = v_uid
    )
  order by cb.due_at, l.id
  limit 1
  for update of l skip locked;

  if v_lead_id is null then
    select l.id, l.customer_id, 'RETRY'
    into v_lead_id, v_customer_id, v_lead_type
    from public.callbacks cb
    join public.leads l on l.id = cb.lead_id
    join public.customers c on c.id = l.customer_id
    where cb.agent_id = v_uid
      and cb.status = 'open'
      and cb.kind = 'retry'
      and cb.due_at <= now()
      and l.attempt_count < 3
      and l.status not in ('admin_review', 'missed')
      and c.is_do_not_contact = false
      and c.is_phone_invalid = false
      and not exists (
        select 1 from public.assignments a
        where a.customer_id = c.id and a.status = 'active'
      )
      and not exists (
        select 1 from public.lead_misses m
        where m.lead_id = l.id and m.agent_id = v_uid
      )
    order by cb.due_at, l.id
    limit 1
    for update of l skip locked;
  end if;

  if v_lead_id is null then
    select l.id, l.customer_id, coalesce((
      select a.lead_type_at_call from public.assignments a
      where a.lead_id = l.id
      order by a.id desc limit 1
    ), 'UNIQUE')
    into v_lead_id, v_customer_id, v_lead_type
    from public.leads l
    join public.customers c on c.id = l.customer_id
    join public.lead_misses m on m.lead_id = l.id
    where l.status = 'missed'
      and m.reassign_after <= now()
      and m.id = (select max(m2.id) from public.lead_misses m2 where m2.lead_id = l.id)
      and c.is_do_not_contact = false
      and c.is_phone_invalid = false
      and not exists (
        select 1 from public.assignments a
        where a.customer_id = c.id and a.status = 'active'
      )
      and not exists (
        select 1 from public.lead_misses mine
        where mine.lead_id = l.id and mine.agent_id = v_uid
      )
    order by m.reassign_after, l.id
    limit 1
    for update of l skip locked;
  end if;

  if v_lead_id is null then
    select l.id, l.customer_id, 'UNIQUE'
    into v_lead_id, v_customer_id, v_lead_type
    from public.leads l
    join public.customers c on c.id = l.customer_id
    where l.status = 'new'
      and l.assigned_agent_id is null
      and c.is_do_not_contact = false
      and c.is_phone_invalid = false
      and not exists (
        select 1 from public.assignments a
        where a.customer_id = c.id and a.status = 'active'
      )
    order by l.created_at, l.id
    limit 1
    for update of l skip locked;
  end if;

  if v_lead_id is null then
    -- Fetch still ends idle even when the queue is empty.
    if v_profile.idle_started_at is not null then
      update public.profiles set idle_started_at = null where id = v_uid;
      perform private.open_slice(v_uid, 'available', null, now());
    end if;
    return jsonb_build_object(
      'empty', true,
      'next_callback_at', (
        select min(cb.due_at)
        from public.callbacks cb
        where cb.agent_id = v_uid and cb.status = 'open'
      )
    );
  end if;

  insert into public.assignments (lead_id, customer_id, agent_id, status, lead_type_at_call)
  values (v_lead_id, v_customer_id, v_uid, 'active', v_lead_type)
  returning id into v_assignment_id;

  update public.callbacks
  set agent_id = v_uid, updated_at = now()
  where lead_id = v_lead_id and status = 'open';

  update public.leads
  set status = 'assigned',
      assigned_agent_id = v_uid,
      first_assigned_date = coalesce(first_assigned_date, v_today),
      updated_at = now()
  where id = v_lead_id;

  update public.profiles
  set last_seen_at = now(),
      active_lead_id = v_lead_id,
      idle_started_at = null
  where id = v_uid;

  perform private.open_slice(v_uid, 'available', null, now());

  return private.lead_payload(v_lead_id, true) || jsonb_build_object(
    'assignment_id', v_assignment_id,
    'assigned_at', now(),
    'submit_by', now() + interval '5 minutes',
    'resumed', false
  );
exception
  when unique_violation then
    select * into v_active
    from public.assignments
    where agent_id = v_uid and status = 'active'
    limit 1;
    if v_active.id is null then
      raise;
    end if;
    return private.lead_payload(v_active.lead_id, true) || jsonb_build_object(
      'assignment_id', v_active.id,
      'assigned_at', v_active.assigned_at,
      'submit_by', v_active.assigned_at + interval '5 minutes',
      'resumed', true
    );
end;
$$;

create or replace function public.save_outcome(
  p_outcome text,
  p_remark text,
  p_idempotency_key text,
  p_callback_at timestamptz default null,
  p_product text default null,
  p_quantity integer default null,
  p_amount_inr numeric default null,
  p_order_ref text default null,
  p_do_not_contact boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_uid uuid := (select auth.uid());
  v_assignment public.assignments;
  v_lead public.leads;
  v_customer public.customers;
  v_existing public.interactions;
  v_interaction_id bigint;
  v_attempts integer;
  v_remark text := nullif(btrim(coalesce(p_remark, '')), '');
  v_retry_at timestamptz;
  v_log_outcome text;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    raise exception 'Agent access only';
  end if;

  if p_idempotency_key is null or length(btrim(p_idempotency_key)) = 0 then
    raise exception 'Missing save key';
  end if;

  select * into v_existing from public.interactions where idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.agent_id <> v_uid then
      raise exception 'Save key already used';
    end if;
    return jsonb_build_object('ok', true, 'replayed', true, 'interaction_id', v_existing.id, 'outcome', v_existing.outcome);
  end if;

  if p_outcome not in ('callback', 'order_confirmed', 'no_answer', 'not_interested', 'other') then
    raise exception 'Invalid outcome';
  end if;
  if p_outcome = 'other' and v_remark is null then
    raise exception 'Remark is required for Other';
  end if;

  select * into v_assignment from public.assignments where agent_id = v_uid and status = 'active' for update;
  if v_assignment.id is null then
    raise exception 'No active lead to save';
  end if;

  if private.miss_assignment(v_assignment.id) then
    return jsonb_build_object('ok', false, 'missed', true);
  end if;

  select * into v_lead from public.leads where id = v_assignment.lead_id for update;
  select * into v_customer from public.customers where id = v_assignment.customer_id for update;

  insert into public.interactions (
    lead_id, customer_id, agent_id, assignment_id, outcome, remark, idempotency_key
  ) values (
    v_lead.id, v_customer.id, v_uid, v_assignment.id, p_outcome, coalesce(v_remark, ''), p_idempotency_key
  ) returning id into v_interaction_id;

  update public.callbacks
  set status = 'done', updated_at = now()
  where lead_id = v_lead.id and status = 'open';

  if p_outcome = 'callback' then
    if p_callback_at is null or p_callback_at <= now() then
      raise exception 'Choose a future callback time';
    end if;
    insert into public.callbacks (lead_id, customer_id, agent_id, kind, status, due_at, last_remark)
    values (v_lead.id, v_customer.id, v_uid, 'callback', 'open', p_callback_at, v_remark);
    update public.leads
    set status = 'callback_scheduled', current_reason = v_remark, next_callback_at = p_callback_at,
        callback_status = 'PENDING', assigned_agent_id = v_uid
    where id = v_lead.id;
    v_log_outcome := 'CALL_BACK';

  elsif p_outcome = 'order_confirmed' then
    insert into public.orders (
      lead_id, customer_id, agent_id, interaction_id, product, quantity, amount_inr, order_ref
    ) values (
      v_lead.id, v_customer.id, v_uid, v_interaction_id,
      coalesce(nullif(btrim(p_product), ''), v_lead.product),
      coalesce(p_quantity, 1),
      coalesce(p_amount_inr, 1),
      coalesce(nullif(btrim(p_order_ref), ''), 'ORD-' || v_interaction_id::text)
    );
    update public.leads
    set status = 'closed_won', current_reason = v_remark, next_callback_at = null, callback_status = 'NONE', assigned_agent_id = v_uid
    where id = v_lead.id;
    v_log_outcome := 'ORDERED';

  elsif p_outcome = 'no_answer' then
    v_attempts := v_lead.attempt_count + 1;
    if v_attempts >= 3 then
      update public.leads
      set attempt_count = v_attempts, status = 'unreachable', current_reason = v_remark,
          next_callback_at = null, callback_status = 'NONE', assigned_agent_id = v_uid
      where id = v_lead.id;
    else
      v_retry_at := case when v_attempts = 1 then now() + interval '2 hours' else now() + interval '24 hours' end;
      insert into public.callbacks (lead_id, customer_id, agent_id, kind, status, due_at, last_remark)
      values (v_lead.id, v_customer.id, v_uid, 'retry', 'open', v_retry_at, v_remark);
      update public.leads
      set attempt_count = v_attempts, status = 'retry_scheduled', current_reason = v_remark,
          next_callback_at = v_retry_at, callback_status = 'PENDING', assigned_agent_id = v_uid
      where id = v_lead.id;
    end if;
    v_log_outcome := 'NOT_ANSWERED';

  elsif p_outcome = 'not_interested' then
    if p_do_not_contact then
      update public.customers set is_do_not_contact = true where id = v_customer.id;
    end if;
    update public.leads
    set status = case when p_do_not_contact then 'do_not_contact' else 'not_interested' end,
        current_reason = v_remark, next_callback_at = null, callback_status = 'NONE', assigned_agent_id = v_uid
    where id = v_lead.id;
    v_log_outcome := 'NOT_INTERESTED';

  else
    update public.leads
    set status = 'closed_other', current_reason = v_remark, next_callback_at = null, callback_status = 'NONE', assigned_agent_id = v_uid
    where id = v_lead.id;
    v_log_outcome := 'OTHER';
  end if;

  insert into public.call_logs (
    lead_id, agent_id, lead_type_at_call, outcome_status, is_answered, remark, scheduled_callback_at, interaction_id
  ) values (
    v_lead.id,
    v_uid,
    coalesce(v_assignment.lead_type_at_call, 'UNIQUE'),
    v_log_outcome,
    p_outcome <> 'no_answer',
    v_remark,
    case when p_outcome = 'callback' then p_callback_at when p_outcome = 'no_answer' then v_retry_at else null end,
    v_interaction_id
  );

  update public.assignments set status = 'completed', completed_at = now() where id = v_assignment.id;
  update public.profiles set last_seen_at = now(), active_lead_id = null where id = v_uid;

  return jsonb_build_object('ok', true, 'replayed', false, 'interaction_id', v_interaction_id, 'outcome', p_outcome);
end;
$$;

create or replace function public.get_admin_agents(p_page integer default 1, p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_from timestamptz := private.range_start('today');
  v_to timestamptz := private.ist_day_start(private.ist_today() + 1);
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset int := greatest(coalesce(p_page, 1) - 1, 0) * v_limit;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'admin' then raise exception 'Admin access only'; end if;
  perform private.expire_overdue_assignments(null);

  return jsonb_build_object(
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email, 'created_at', p.created_at
      ) order by p.created_at)
      from public.profiles p
      where p.role = 'agent' and p.approval_status = 'PENDING'
    ), '[]'::jsonb),
    'total', (select count(*) from public.profiles where role = 'agent' and approval_status = 'APPROVED'),
    'rows', coalesce((
      select jsonb_agg(row_data)
      from (
        select jsonb_build_object(
          'id', p.id,
          'full_name', p.full_name,
          'email', p.email,
          'is_active', p.is_active,
          'activity', case
            when p.presence = 'on_break' then private.break_label(p.break_type)
            when p.idle_started_at is not null then 'Idle'
            else 'Available'
          end,
          'day_time', private.agent_day_time(p.id),
          'metrics', private.agent_day_metrics(p.id, v_from, v_to)
        ) as row_data
        from public.profiles p
        where p.role = 'agent' and p.approval_status = 'APPROVED'
        order by p.full_name
        limit v_limit offset v_offset
      ) s
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.get_agent_history()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_today date := private.ist_today();
  v_from_date date := v_today - 3;
  v_from timestamptz := private.ist_day_start(v_from_date);
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then raise exception 'Agent access only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'lead_id', l.id,
      'name', c.full_name,
      'phone', private.decrypt_phone(c.phone_encrypted),
      'lead_type', case
        when l.first_assigned_date is not null and exists (
          select 1 from public.call_logs cl
          where cl.lead_id = l.id and cl.agent_id = v_profile.id
            and (cl.called_at at time zone 'Asia/Kolkata')::date > l.first_assigned_date
        ) then 'Call Back'
        else 'Unique'
      end,
      'status', case
        when exists (
          select 1 from public.assignments a
          where a.lead_id = l.id and a.agent_id = v_profile.id and a.status = 'active'
        ) then 'IN_PROGRESS'
        when exists (
          select 1 from public.assignments a
          where a.lead_id = l.id and a.agent_id = v_profile.id and a.status = 'missed'
        ) and not exists (
          select 1 from public.assignments a
          where a.lead_id = l.id and a.agent_id = v_profile.id and a.status = 'completed'
        ) then 'MISSED'
        when exists (
          select 1 from public.callbacks cb
          where cb.lead_id = l.id and cb.agent_id = v_profile.id and cb.kind = 'callback' and cb.status = 'open'
        ) then 'CALL_BACK'
        when exists (
          select 1 from public.callbacks cb
          where cb.lead_id = l.id and cb.agent_id = v_profile.id and cb.kind = 'retry' and cb.status = 'open'
        ) then 'NOT_ANSWERED'
        when l.status in ('closed_won', 'ORDERED') then 'ORDERED'
        when l.status in ('not_interested', 'NOT_INTERESTED', 'do_not_contact') then 'NOT_INTERESTED'
        when l.status in ('unreachable', 'UNREACHABLE') then 'UNREACHABLE'
        when l.status in ('retry_scheduled', 'NOT_ANSWERED') then 'NOT_ANSWERED'
        when l.status in ('callback_scheduled', 'CALL_BACK') then 'CALL_BACK'
        when l.status in ('closed_other', 'OTHER', 'invalid_phone') then 'OTHER'
        when l.status = 'missed' then 'MISSED'
        else coalesce((
          select cl.outcome_status from public.call_logs cl
          where cl.lead_id = l.id and cl.agent_id = v_profile.id
          order by cl.called_at desc limit 1
        ), 'OTHER')
      end,
      'timeline', (
        select jsonb_agg(cl.called_at order by cl.called_at)
        from public.call_logs cl
        where cl.lead_id = l.id and cl.agent_id = v_profile.id
      )
    ) order by coalesce(
      (select max(cl.called_at) from public.call_logs cl where cl.lead_id = l.id and cl.agent_id = v_profile.id),
      (select max(a.assigned_at) from public.assignments a where a.lead_id = l.id and a.agent_id = v_profile.id),
      l.updated_at
    ) desc)
    from public.leads l
    join public.customers c on c.id = l.customer_id
    where exists (
      select 1 from public.assignments a
      where a.lead_id = l.id
        and a.agent_id = v_profile.id
        and (
          a.status = 'active'
          or a.assigned_at >= v_from
          or l.first_assigned_date between v_from_date and v_today
        )
    )
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.get_agent_analytics();

create or replace function public.get_agent_analytics(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_today date := private.ist_today();
  v_start date := coalesce(p_from, v_today - 29);
  v_end date := coalesce(p_to, v_today);
  v_from timestamptz;
  v_to timestamptz;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then raise exception 'Agent access only'; end if;
  if v_end < v_start then raise exception 'Choose a valid date range'; end if;
  if v_end - v_start > 89 then raise exception 'Choose a range of 90 days or less'; end if;

  v_from := private.ist_day_start(v_start);
  v_to := private.ist_day_start(v_end + 1);

  return (
    with calls as (
      select cl.lead_id, cl.called_at, cl.outcome_status, cl.is_answered,
             (cl.called_at at time zone 'Asia/Kolkata')::date as day
      from public.call_logs cl
      where cl.agent_id = v_profile.id and cl.called_at >= v_from and cl.called_at < v_to
    ),
    sales as (
      select o.product, o.confirmed_at,
             (o.confirmed_at at time zone 'Asia/Kolkata')::date as day
      from public.orders o
      where o.agent_id = v_profile.id and o.confirmed_at >= v_from and o.confirmed_at < v_to
    ),
    daily_calls as (
      select day, count(*) as calls,
        count(*) filter (where is_answered) as answered,
        count(*) filter (where outcome_status = 'ORDERED') as ordered,
        count(*) filter (where outcome_status = 'NOT_ANSWERED') as not_answered,
        count(*) filter (where outcome_status = 'CALL_BACK') as callback,
        count(*) filter (where outcome_status = 'NOT_INTERESTED') as not_interested,
        count(*) filter (where outcome_status = 'OTHER') as other
      from calls group by day
    ),
    daily_sales as (
      select day, count(*) as orders from sales group by day
    ),
    days as (
      select g::date as day
      from generate_series(v_start::timestamp, v_end::timestamp, interval '1 day') g
    ),
    hour_day as (
      select case when v_start = v_end then v_start else v_today end as day
    ),
    hourly_calls as (
      select extract(hour from called_at at time zone 'Asia/Kolkata')::int as hour,
        count(*) as calls, count(*) filter (where is_answered) as answered
      from calls, hour_day
      where calls.day = hour_day.day group by 1
    ),
    hourly_sales as (
      select extract(hour from confirmed_at at time zone 'Asia/Kolkata')::int as hour, count(*) as orders
      from sales, hour_day
      where sales.day = hour_day.day group by 1
    ),
    product_events as (
      select c.day, coalesce(nullif(btrim(l.product), ''), 'Unspecified') as product, 1 as calls, 0 as orders
      from calls c join public.leads l on l.id = c.lead_id
      union all
      select s.day, coalesce(nullif(btrim(s.product), ''), 'Unspecified'), 0, 1
      from sales s
    ),
    products as (
      select day, product, sum(calls) as calls, sum(orders) as orders
      from product_events group by day, product
    )
    select jsonb_build_object(
      'from', v_start,
      'to', v_end,
      'days', (select jsonb_agg(jsonb_build_object(
        'date', d.day,
        'calls', coalesce(c.calls, 0),
        'answered', coalesce(c.answered, 0),
        'orders', coalesce(s.orders, 0),
        'ordered', coalesce(c.ordered, 0),
        'not_answered', coalesce(c.not_answered, 0),
        'callback', coalesce(c.callback, 0),
        'not_interested', coalesce(c.not_interested, 0),
        'other', coalesce(c.other, 0)
      ) order by d.day)
      from days d left join daily_calls c on c.day = d.day left join daily_sales s on s.day = d.day),
      'hours', (select jsonb_agg(jsonb_build_object(
        'hour', h,
        'calls', coalesce(c.calls, 0),
        'answered', coalesce(c.answered, 0),
        'orders', coalesce(s.orders, 0)
      ) order by h)
      from generate_series(0, 23) h
      left join hourly_calls c on c.hour = h
      left join hourly_sales s on s.hour = h),
      'products', coalesce((select jsonb_agg(jsonb_build_object(
        'date', p.day, 'product', p.product, 'calls', p.calls, 'orders', p.orders
      )) from products p), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.get_admin_analytics(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_today date := private.ist_today();
  v_start date := coalesce(p_from, v_today - 29);
  v_end date := coalesce(p_to, v_today);
  v_from timestamptz;
  v_to timestamptz;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'admin' then raise exception 'Admin access only'; end if;
  if v_end < v_start then raise exception 'Choose a valid date range'; end if;
  if v_end - v_start > 89 then raise exception 'Choose a range of 90 days or less'; end if;

  v_from := private.ist_day_start(v_start);
  v_to := private.ist_day_start(v_end + 1);

  return (
    with calls as (
      select cl.lead_id, cl.called_at, cl.outcome_status, cl.is_answered,
             (cl.called_at at time zone 'Asia/Kolkata')::date as day
      from public.call_logs cl
      where cl.called_at >= v_from and cl.called_at < v_to
    ),
    sales as (
      select o.product, o.confirmed_at,
             (o.confirmed_at at time zone 'Asia/Kolkata')::date as day
      from public.orders o
      where o.confirmed_at >= v_from and o.confirmed_at < v_to
    ),
    daily_calls as (
      select day, count(*) as calls,
        count(*) filter (where is_answered) as answered,
        count(*) filter (where outcome_status = 'ORDERED') as ordered,
        count(*) filter (where outcome_status = 'NOT_ANSWERED') as not_answered,
        count(*) filter (where outcome_status = 'CALL_BACK') as callback,
        count(*) filter (where outcome_status = 'NOT_INTERESTED') as not_interested,
        count(*) filter (where outcome_status = 'OTHER') as other
      from calls group by day
    ),
    daily_sales as (
      select day, count(*) as orders from sales group by day
    ),
    days as (
      select g::date as day
      from generate_series(v_start::timestamp, v_end::timestamp, interval '1 day') g
    ),
    hour_day as (
      select case when v_start = v_end then v_start else v_today end as day
    ),
    hourly_calls as (
      select extract(hour from called_at at time zone 'Asia/Kolkata')::int as hour,
        count(*) as calls, count(*) filter (where is_answered) as answered
      from calls, hour_day
      where calls.day = hour_day.day group by 1
    ),
    hourly_sales as (
      select extract(hour from confirmed_at at time zone 'Asia/Kolkata')::int as hour, count(*) as orders
      from sales, hour_day
      where sales.day = hour_day.day group by 1
    ),
    product_events as (
      select c.day, coalesce(nullif(btrim(l.product), ''), 'Unspecified') as product, 1 as calls, 0 as orders
      from calls c join public.leads l on l.id = c.lead_id
      union all
      select s.day, coalesce(nullif(btrim(s.product), ''), 'Unspecified'), 0, 1
      from sales s
    ),
    products as (
      select day, product, sum(calls) as calls, sum(orders) as orders
      from product_events group by day, product
    )
    select jsonb_build_object(
      'from', v_start,
      'to', v_end,
      'days', (select jsonb_agg(jsonb_build_object(
        'date', d.day,
        'calls', coalesce(c.calls, 0),
        'answered', coalesce(c.answered, 0),
        'orders', coalesce(s.orders, 0),
        'ordered', coalesce(c.ordered, 0),
        'not_answered', coalesce(c.not_answered, 0),
        'callback', coalesce(c.callback, 0),
        'not_interested', coalesce(c.not_interested, 0),
        'other', coalesce(c.other, 0)
      ) order by d.day)
      from days d left join daily_calls c on c.day = d.day left join daily_sales s on s.day = d.day),
      'hours', (select jsonb_agg(jsonb_build_object(
        'hour', h,
        'calls', coalesce(c.calls, 0),
        'answered', coalesce(c.answered, 0),
        'orders', coalesce(s.orders, 0)
      ) order by h)
      from generate_series(0, 23) h
      left join hourly_calls c on c.hour = h
      left join hourly_sales s on s.hour = h),
      'products', coalesce((select jsonb_agg(jsonb_build_object(
        'date', p.day, 'product', p.product, 'calls', p.calls, 'orders', p.orders
      )) from products p), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.start_break(text) from public, anon;
revoke all on function public.end_break() from public, anon;
revoke all on function public.miss_active_lead() from public, anon;
revoke all on function public.get_agent_analytics(date, date) from public, anon;
revoke all on function public.get_admin_analytics(date, date) from public, anon;
revoke all on function public.set_presence(text) from public, anon;
revoke all on function public.heartbeat() from public, anon;
revoke all on function public.get_agent_home() from public, anon;
revoke all on function public.fetch_lead() from public, anon;
revoke all on function public.save_outcome(text, text, text, timestamptz, text, integer, numeric, text, boolean) from public, anon;
revoke all on function public.get_admin_agents(integer, integer) from public, anon;
revoke all on function public.get_agent_history() from public, anon;

grant execute on function public.start_break(text) to authenticated;
grant execute on function public.end_break() to authenticated;
grant execute on function public.miss_active_lead() to authenticated;
grant execute on function public.get_agent_analytics(date, date) to authenticated;
grant execute on function public.get_admin_analytics(date, date) to authenticated;
grant execute on function public.set_presence(text) to authenticated;
grant execute on function public.heartbeat() to authenticated;
grant execute on function public.get_agent_home() to authenticated;
grant execute on function public.fetch_lead() to authenticated;
grant execute on function public.save_outcome(text, text, text, timestamptz, text, integer, numeric, text, boolean) to authenticated;
grant execute on function public.get_admin_agents(integer, integer) to authenticated;
grant execute on function public.get_agent_history() to authenticated;
