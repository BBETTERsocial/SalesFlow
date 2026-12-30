-- Keep leaderboard ties in Agent 1, Agent 2, ... Agent 10 order.

create or replace function public.get_leaderboard(p_range text default 'today')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_from timestamptz := private.range_start(p_range);
  v_to timestamptz := (((now() at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata');
begin
  v_profile := private.require_active_profile();
  return coalesce((
    select jsonb_agg(row_data order by orders desc, conversion desc nulls last, handled_leads desc, sort_number nulls last, full_name)
    from (
      select
        p.full_name,
        nullif(regexp_replace(p.full_name, '\D', '', 'g'), '')::int as sort_number,
        (m->>'orders')::int as orders,
        (m->>'conversion')::numeric as conversion,
        (m->>'handled_leads')::int as handled_leads,
        jsonb_build_object(
          'agent_id', p.id,
          'agent_name', p.full_name,
          'orders', (m->>'orders')::int,
          'conversion', (m->>'conversion')::numeric,
          'handled_leads', (m->>'handled_leads')::int,
          'is_self', p.id = v_profile.id
        ) as row_data
      from public.profiles p
      cross join lateral private.agent_day_metrics(p.id, v_from, v_to) m
      where p.role = 'agent'
        and p.approval_status = 'APPROVED'
    ) s
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_leaderboard(text) from public, anon;
grant execute on function public.get_leaderboard(text) to authenticated;
