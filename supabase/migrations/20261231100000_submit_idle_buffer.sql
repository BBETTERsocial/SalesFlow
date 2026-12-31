-- After a saved lead, keep a 1-minute wrap-up. Idle starts when that minute ends.
-- Missed leads still start idle immediately. Break and idle clocks are shown on the agent desk.

alter table public.profiles
  add column if not exists idle_after timestamptz;

create or replace function private.wrap_up_seconds()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 60;
$$;

create or replace function private.maybe_start_idle(p_agent_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_start timestamptz;
begin
  select * into v_profile from public.profiles where id = p_agent_id for update;
  if v_profile.id is null or v_profile.role <> 'agent' then
    return;
  end if;
  if v_profile.presence = 'on_break' then
    return;
  end if;
  if v_profile.idle_started_at is not null then
    return;
  end if;
  if v_profile.idle_after is null or v_profile.idle_after > now() then
    return;
  end if;
  if v_profile.active_lead_id is not null or exists (
    select 1 from public.assignments where agent_id = p_agent_id and status = 'active'
  ) then
    return;
  end if;
  if v_profile.last_seen_at is not null and v_profile.last_seen_at < now() - interval '3 minutes' then
    return;
  end if;

  v_start := v_profile.idle_after;

  update public.profiles
  set idle_started_at = v_start,
      idle_after = null
  where id = p_agent_id;

  perform private.close_open_slice(p_agent_id, v_start);
  insert into public.agent_time_slices (agent_id, kind, started_at)
  values (p_agent_id, 'idle', v_start);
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
  perform private.maybe_start_idle(p_agent_id);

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
begin
  select * into v_assignment
  from public.assignments
  where id = p_assignment_id
  for update;

  if v_assignment.id is null or v_assignment.status <> 'active' then
    return false;
  end if;

  -- Leads assigned before this rule keep their current work until saved.
  if v_assignment.assigned_at < timestamptz '2026-12-29 06:15:00+00' then
    return false;
  end if;

  if v_assignment.assigned_at > now() - interval '5 minutes' then
    return false;
  end if;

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
      idle_after = null,
      last_seen_at = now()
  where id = v_assignment.agent_id;

  perform private.close_open_slice(v_assignment.agent_id, v_assignment.assigned_at);
  insert into public.agent_time_slices (agent_id, kind, started_at)
  values (v_assignment.agent_id, 'idle', v_assignment.assigned_at);

  return true;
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
  v_remaining jsonb;
  v_consumed integer := 0;
  v_can_cancel boolean := false;
  v_cancel_remaining integer := null;
  v_wrap_remaining integer := null;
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

  if v_profile.idle_after is not null and v_profile.idle_started_at is null and v_profile.presence <> 'on_break' then
    v_wrap_remaining := greatest(extract(epoch from (v_profile.idle_after - now()))::int, 0);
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
    'idle_after', v_profile.idle_after,
    'wrap_up_remaining_seconds', v_wrap_remaining,
    'breaks_used', to_jsonb(v_used),
    'break_remaining', coalesce(v_remaining, '{}'::jsonb),
    'can_cancel_break', v_can_cancel,
    'cancel_remaining_seconds', v_cancel_remaining
  );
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
      'idle_started_at', v_profile.idle_started_at,
      'idle_after', v_profile.idle_after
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
  v_agent_id uuid;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'admin' then raise exception 'Admin access only'; end if;
  perform private.expire_overdue_assignments(null);
  perform private.close_stale_login_sessions();

  for v_agent_id in
    select p.id
    from public.profiles p
    where p.role = 'agent'
      and p.approval_status = 'APPROVED'
      and p.idle_after is not null
      and p.idle_after <= now()
  loop
    perform private.maybe_start_idle(v_agent_id);
  end loop;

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
      select jsonb_agg(row_data order by sort_number nulls last, full_name)
      from (
        select
          p.full_name,
          nullif(regexp_replace(p.full_name, '\D', '', 'g'), '')::int as sort_number,
          jsonb_build_object(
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
            'login_sessions', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', s.id,
                'logged_in_at', s.logged_in_at,
                'logged_out_at', s.logged_out_at
              ) order by s.logged_in_at)
              from public.agent_login_sessions s
              where s.agent_id = p.id
                and s.logged_in_at < v_to
                and (s.logged_out_at is null or s.logged_out_at >= v_from)
            ), '[]'::jsonb),
            'metrics', private.agent_day_metrics(p.id, v_from, v_to)
          ) as row_data
        from public.profiles p
        where p.role = 'agent' and p.approval_status = 'APPROVED'
        order by nullif(regexp_replace(p.full_name, '\D', '', 'g'), '')::int nulls last, p.full_name
        limit v_limit offset v_offset
      ) s
    ), '[]'::jsonb)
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
  perform private.maybe_start_idle(v_uid);
  select * into v_profile from public.profiles where id = v_uid;

  select * into v_active
  from public.assignments
  where agent_id = v_uid and status = 'active'
  limit 1;

  if v_active.id is not null then
    update public.profiles
    set active_lead_id = v_active.lead_id,
        idle_after = null
    where id = v_uid;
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
    -- Fetch still ends idle and wrap-up even when the queue is empty.
    if v_profile.idle_started_at is not null or v_profile.idle_after is not null then
      update public.profiles
      set idle_started_at = null,
          idle_after = null
      where id = v_uid;
      if v_profile.idle_started_at is not null then
        perform private.open_slice(v_uid, 'available', null, now());
      end if;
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
      idle_started_at = null,
      idle_after = null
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
  p_callback_at timestamp with time zone default null,
  p_product text default null,
  p_quantity integer default null,
  p_amount_inr numeric default null,
  p_order_ref text default null,
  p_do_not_contact boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to ''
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
  v_order_ref text := nullif(btrim(coalesce(p_order_ref, '')), '');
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

  if p_outcome not in ('callback', 'order_confirmed', 'no_answer', 'not_interested') then
    raise exception 'Invalid outcome';
  end if;
  if p_outcome = 'order_confirmed' and v_order_ref is null then
    raise exception 'Enter the order ID';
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
    if exists (select 1 from public.orders where order_ref = v_order_ref) then
      raise exception 'That order ID is already used';
    end if;
    insert into public.orders (
      lead_id, customer_id, agent_id, interaction_id, product, quantity, amount_inr, order_ref
    ) values (
      v_lead.id, v_customer.id, v_uid, v_interaction_id,
      coalesce(nullif(btrim(p_product), ''), v_lead.product),
      coalesce(p_quantity, 1),
      coalesce(p_amount_inr, 1),
      v_order_ref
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
      values (v_lead.id, v_customer.id, v_uid, 'retry', 'open', v_retry_at, coalesce(v_remark, 'Not Answered'));
      update public.leads
      set attempt_count = v_attempts, status = 'retry_scheduled', current_reason = coalesce(v_remark, 'Not Answered'),
          next_callback_at = v_retry_at, callback_status = 'PENDING', assigned_agent_id = v_uid
      where id = v_lead.id;
    end if;
    v_log_outcome := 'NOT_ANSWERED';

  else
    if p_do_not_contact then
      update public.customers set is_do_not_contact = true where id = v_customer.id;
    end if;
    update public.leads
    set status = case when p_do_not_contact then 'do_not_contact' else 'not_interested' end,
        current_reason = v_remark, next_callback_at = null, callback_status = 'NONE', assigned_agent_id = v_uid
    where id = v_lead.id;
    v_log_outcome := 'NOT_INTERESTED';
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
  update public.profiles
  set last_seen_at = now(),
      active_lead_id = null,
      idle_started_at = null,
      idle_after = now() + make_interval(secs => private.wrap_up_seconds())
  where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'interaction_id', v_interaction_id,
    'outcome', p_outcome,
    'order_ref', case when p_outcome = 'order_confirmed' then v_order_ref else null end
  );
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

  perform private.maybe_start_idle(v_uid);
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

revoke all on function private.wrap_up_seconds() from public, anon, authenticated;
revoke all on function private.maybe_start_idle(uuid) from public, anon, authenticated;
revoke all on function public.get_agent_home() from public, anon;
revoke all on function public.get_admin_agents(integer, integer) from public, anon;
revoke all on function public.fetch_lead() from public, anon;
revoke all on function public.save_outcome(text, text, text, timestamp with time zone, text, integer, numeric, text, boolean) from public, anon;
revoke all on function public.end_break() from public, anon;
revoke all on function public.cancel_break() from public, anon;

grant execute on function public.get_agent_home() to authenticated;
grant execute on function public.get_admin_agents(integer, integer) to authenticated;
grant execute on function public.fetch_lead() to authenticated;
grant execute on function public.save_outcome(text, text, text, timestamp with time zone, text, integer, numeric, text, boolean) to authenticated, service_role;
grant execute on function public.end_break() to authenticated;
grant execute on function public.cancel_break() to authenticated;
