-- Record each agent login and logout, including more than one session in a day.

create table if not exists public.agent_login_sessions (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.profiles(id) on delete cascade,
  logged_in_at timestamptz not null default now(),
  logged_out_at timestamptz,
  last_seen_at timestamptz not null default now(),
  constraint agent_login_sessions_logout_check check (logged_out_at is null or logged_out_at >= logged_in_at)
);

create unique index if not exists agent_login_sessions_one_open_idx
  on public.agent_login_sessions (agent_id)
  where logged_out_at is null;

create index if not exists agent_login_sessions_agent_login_idx
  on public.agent_login_sessions (agent_id, logged_in_at);

alter table public.agent_login_sessions enable row level security;

revoke all on table public.agent_login_sessions from public, anon, authenticated;

create or replace function private.close_stale_login_sessions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agent_login_sessions
  set logged_out_at = last_seen_at
  where logged_out_at is null
    and last_seen_at < now() - interval '3 minutes';
end;
$$;

create or replace function private.touch_login_session(p_agent_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.close_stale_login_sessions();

  update public.agent_login_sessions
  set last_seen_at = now()
  where agent_id = p_agent_id
    and logged_out_at is null;

  if not found then
    begin
      insert into public.agent_login_sessions (agent_id, logged_in_at, last_seen_at)
      values (p_agent_id, now(), now());
    exception
      when unique_violation then
        update public.agent_login_sessions
        set last_seen_at = now()
        where agent_id = p_agent_id
          and logged_out_at is null;
    end;
  end if;
end;
$$;

create or replace function public.record_agent_login()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then
    return;
  end if;
  perform private.touch_login_session(v_profile.id);
end;
$$;

create or replace function public.record_agent_logout()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return;
  end if;

  update public.agent_login_sessions
  set logged_out_at = now(),
      last_seen_at = now()
  where agent_id = v_uid
    and logged_out_at is null;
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
    perform private.touch_login_session(v_profile.id);
  end if;
  update public.profiles set last_seen_at = now() where id = v_profile.id;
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
  perform private.close_stale_login_sessions();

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

revoke all on function private.close_stale_login_sessions() from public, anon, authenticated;
revoke all on function private.touch_login_session(uuid) from public, anon, authenticated;
revoke all on function public.record_agent_login() from public, anon;
revoke all on function public.record_agent_logout() from public, anon;
revoke all on function public.heartbeat() from public, anon;
revoke all on function public.get_admin_agents(integer, integer) from public, anon;

grant execute on function public.record_agent_login() to authenticated;
grant execute on function public.record_agent_logout() to authenticated;
grant execute on function public.heartbeat() to authenticated;
grant execute on function public.get_admin_agents(integer, integer) to authenticated;
