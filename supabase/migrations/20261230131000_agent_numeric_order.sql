-- Keep Agent 1, Agent 2, ... Agent 10 in numeric order on the admin desk.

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

revoke all on function public.get_admin_agents(integer, integer) from public, anon;
grant execute on function public.get_admin_agents(integer, integer) to authenticated;
