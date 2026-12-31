-- Leaderboard Yesterday covers the previous IST day only.

create or replace function private.range_start(p_range text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case coalesce(p_range, 'today')
    when 'yesterday' then (((now() at time zone 'Asia/Kolkata')::date - 1)::timestamp at time zone 'Asia/Kolkata')
    when 'week' then (((now() at time zone 'Asia/Kolkata')::date - 6)::timestamp at time zone 'Asia/Kolkata')
    when 'month' then (date_trunc('month', (now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata')
    else (((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata')
  end;
$$;

create or replace function public.get_leaderboard(p_range text default 'today')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_range text := coalesce(p_range, 'today');
  v_from timestamptz := private.range_start(v_range);
  v_to timestamptz := case
    when v_range = 'yesterday' then (((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata')
    else (((now() at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata')
  end;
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
