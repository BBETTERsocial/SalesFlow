-- Page admin leads so large daily volumes do not decrypt every phone at once.

create index if not exists leads_unassigned_created_idx
  on public.leads (created_at desc, id desc)
  where assigned_agent_id is null;

create index if not exists leads_assigned_created_idx
  on public.leads (created_at desc, id desc)
  where assigned_agent_id is not null;

drop function if exists public.get_admin_leads(boolean);

create or replace function public.get_admin_leads(
  p_assigned boolean default false,
  p_page integer default 1,
  p_limit integer default 20,
  p_query text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_profile public.profiles;
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset int := greatest(coalesce(p_page, 1) - 1, 0) * v_limit;
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_phone text;
  v_hash text;
  v_lead_id bigint;
  v_total int;
  v_rows jsonb;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'admin' then
    raise exception 'Admin access only';
  end if;

  if v_query is not null then
    v_phone := public.normalize_in_phone(v_query);
    if v_phone ~ '^[6-9][0-9]{9}$' then
      v_hash := private.hash_phone(v_phone);
    end if;
    if v_query ~ '^[0-9]+$' then
      v_lead_id := v_query::bigint;
    end if;
  end if;

  select count(*)::int
  into v_total
  from public.leads l
  join public.customers c on c.id = l.customer_id
  left join public.profiles p on p.id = l.assigned_agent_id
  where case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
    and (
      v_query is null
      or (v_lead_id is not null and l.id = v_lead_id)
      or (v_hash is not null and c.phone_hash = v_hash)
      or c.full_name ilike '%' || v_query || '%'
      or l.product ilike '%' || v_query || '%'
      or coalesce(p.full_name, '') ilike '%' || v_query || '%'
    );

  select coalesce(jsonb_agg(row_data order by created_at desc, lead_id desc), '[]'::jsonb)
  into v_rows
  from (
    select
      l.created_at,
      l.id as lead_id,
      jsonb_build_object(
        'lead_id', l.id,
        'name', c.full_name,
        'phone', private.decrypt_phone(c.phone_encrypted),
        'product', l.product,
        'status', l.status,
        'reason', coalesce(l.current_reason, l.enquiry),
        'assigned_to', p.full_name,
        'assigned_start_at', times.assigned_start_at,
        'assigned_end_at', times.assigned_end_at,
        'assigned_in_progress', coalesce(times.assigned_in_progress, false),
        'callback_status', l.callback_status,
        'callback_at', l.next_callback_at
      ) as row_data
    from public.leads l
    join public.customers c on c.id = l.customer_id
    left join public.profiles p on p.id = l.assigned_agent_id
    left join lateral (
      select
        min(a.assigned_at) as assigned_start_at,
        case
          when bool_or(a.status = 'active') then null
          else max(a.completed_at)
        end as assigned_end_at,
        coalesce(bool_or(a.status = 'active'), false) as assigned_in_progress
      from public.assignments a
      where a.lead_id = l.id
    ) times on true
    where case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (
        v_query is null
        or (v_lead_id is not null and l.id = v_lead_id)
        or (v_hash is not null and c.phone_hash = v_hash)
        or c.full_name ilike '%' || v_query || '%'
        or l.product ilike '%' || v_query || '%'
        or coalesce(p.full_name, '') ilike '%' || v_query || '%'
      )
    order by l.created_at desc, l.id desc
    limit v_limit
    offset v_offset
  ) page_rows;

  return jsonb_build_object(
    'total', v_total,
    'page', greatest(coalesce(p_page, 1), 1),
    'limit', v_limit,
    'rows', v_rows
  );
end;
$$;

revoke all on function public.get_admin_leads(boolean, integer, integer, text) from public, anon;
grant execute on function public.get_admin_leads(boolean, integer, integer, text) to authenticated, service_role;
