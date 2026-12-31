-- Export leads created in the selected IST date range.

drop function if exists public.export_admin_leads(boolean, integer, integer, text, uuid, text, text);
drop function if exists public.export_admin_leads(boolean, integer, integer, text, uuid, text, text, date);

create function public.export_admin_leads(
  p_assigned boolean default false,
  p_page integer default 1,
  p_limit integer default 500,
  p_query text default null,
  p_agent_id uuid default null,
  p_status text default null,
  p_product text default null,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_profile public.profiles;
  v_limit int := greatest(1, least(coalesce(p_limit, 500), 1000));
  v_offset int := greatest(coalesce(p_page, 1) - 1, 0) * v_limit;
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_product text := nullif(btrim(coalesce(p_product, '')), '');
  v_agent_id uuid := case when p_assigned then p_agent_id else null end;
  v_from timestamptz;
  v_to timestamptz;
  v_phone text;
  v_hash text;
  v_lead_id bigint;
  v_like text;
  v_agent_query boolean := false;
  v_match_products text[] := '{}';
  v_match_agents uuid[] := '{}';
  v_ids bigint[] := '{}';
  v_total int := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'admin' then
    raise exception 'Admin access only';
  end if;

  if p_from is null or p_to is null then
    raise exception 'Choose an export date';
  end if;

  if p_from > p_to then
    raise exception 'Export start date must be on or before the end date';
  end if;

  v_from := private.ist_day_start(p_from);
  v_to := private.ist_day_start(p_to + 1);

  if v_query is not null then
    v_phone := public.normalize_in_phone(v_query);
    if v_phone ~ '^[6-9][0-9]{9}$' then
      v_hash := private.hash_phone(v_phone);
    end if;
    if v_query ~ '^[0-9]+$' then
      v_lead_id := v_query::bigint;
    end if;
    v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_agent_query := v_query ~* '^agent[[:space:]]*[0-9]+$';
  end if;

  if v_query is null then
    if p_assigned then
      select count(*)::int into v_total
      from public.leads l
      where l.assigned_agent_id is not null
        and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
        and (v_status is null or l.status = v_status)
        and (v_product is null or l.product = v_product)
        and l.created_at >= v_from
        and l.created_at < v_to;

      select coalesce(array_agg(lead_id order by created_at desc, lead_id desc), '{}')
      into v_ids
      from (
        select l.id as lead_id, l.created_at
        from public.leads l
        where l.assigned_agent_id is not null
          and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
          and (v_status is null or l.status = v_status)
          and (v_product is null or l.product = v_product)
          and l.created_at >= v_from
          and l.created_at < v_to
        order by l.created_at desc, l.id desc
        limit v_limit offset v_offset
      ) page_ids;
    else
      select count(*)::int into v_total
      from public.leads l
      where l.assigned_agent_id is null
        and (v_status is null or l.status = v_status)
        and (v_product is null or l.product = v_product)
        and l.created_at >= v_from
        and l.created_at < v_to;

      select coalesce(array_agg(lead_id order by created_at desc, lead_id desc), '{}')
      into v_ids
      from (
        select l.id as lead_id, l.created_at
        from public.leads l
        where l.assigned_agent_id is null
          and (v_status is null or l.status = v_status)
          and (v_product is null or l.product = v_product)
          and l.created_at >= v_from
          and l.created_at < v_to
        order by l.created_at desc, l.id desc
        limit v_limit offset v_offset
      ) page_ids;
    end if;

  elsif v_hash is not null then
    select count(*)::int into v_total
    from public.customers c
    join public.leads l on l.customer_id = c.id
    where c.phone_hash = v_hash
      and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
      and (v_status is null or l.status = v_status)
      and (v_product is null or l.product = v_product)
      and l.created_at >= v_from
      and l.created_at < v_to;

    select coalesce(array_agg(l.id), '{}')
    into v_ids
    from public.customers c
    join public.leads l on l.customer_id = c.id
    where c.phone_hash = v_hash
      and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
      and (v_status is null or l.status = v_status)
      and (v_product is null or l.product = v_product)
      and l.created_at >= v_from
      and l.created_at < v_to;

  elsif v_lead_id is not null then
    select count(*)::int into v_total
    from public.leads l
    where l.id = v_lead_id
      and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
      and (v_status is null or l.status = v_status)
      and (v_product is null or l.product = v_product)
      and l.created_at >= v_from
      and l.created_at < v_to;

    select coalesce(array_agg(l.id), '{}')
    into v_ids
    from public.leads l
    where l.id = v_lead_id
      and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
      and (v_status is null or l.status = v_status)
      and (v_product is null or l.product = v_product)
      and l.created_at >= v_from
      and l.created_at < v_to;

  else
    if v_agent_query and p_assigned then
      select coalesce(array_agg(p.id), '{}')
      into v_match_agents
      from public.profiles p
      where p.role = 'agent'
        and lower(regexp_replace(p.full_name, '[[:space:]]+', ' ', 'g'))
          = lower(regexp_replace(v_query, '[[:space:]]+', ' ', 'g'));
    elsif p_assigned then
      select coalesce(array_agg(p.id), '{}')
      into v_match_agents
      from public.profiles p
      where p.role = 'agent'
        and p.full_name ilike v_like escape '\';
    end if;

    if not v_agent_query then
      with recursive product_names as (
        select min(l.product) as product
        from public.leads l
        where l.product is not null
        union all
        select (
          select min(l.product)
          from public.leads l
          where l.product is not null
            and l.product > product_names.product
        )
        from product_names
        where product_names.product is not null
      )
      select coalesce(array_agg(product), '{}')
      into v_match_products
      from product_names
      where product is not null
        and product ilike v_like escape '\';
    end if;

    select count(*)::int into v_total
    from (
      select l.id
      from public.customers c
      join public.leads l on l.customer_id = c.id
      where not v_agent_query
        and c.full_name ilike v_like escape '\'
        and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
        and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
        and (v_status is null or l.status = v_status)
        and (v_product is null or l.product = v_product)
        and l.created_at >= v_from
        and l.created_at < v_to
      union
      select l.id
      from public.leads l
      where cardinality(v_match_products) > 0
        and l.product = any (v_match_products)
        and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
        and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
        and (v_status is null or l.status = v_status)
        and (v_product is null or l.product = v_product)
        and l.created_at >= v_from
        and l.created_at < v_to
      union
      select l.id
      from public.leads l
      where cardinality(v_match_agents) > 0
        and l.assigned_agent_id = any (v_match_agents)
        and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
        and (v_status is null or l.status = v_status)
        and (v_product is null or l.product = v_product)
        and l.created_at >= v_from
        and l.created_at < v_to
    ) matched;

    select coalesce(array_agg(lead_id order by created_at desc, lead_id desc), '{}')
    into v_ids
    from (
      select matched.id as lead_id, matched.created_at
      from (
        select l.id, l.created_at
        from public.customers c
        join public.leads l on l.customer_id = c.id
        where not v_agent_query
          and c.full_name ilike v_like escape '\'
          and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
          and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
          and (v_status is null or l.status = v_status)
          and (v_product is null or l.product = v_product)
          and l.created_at >= v_from
          and l.created_at < v_to
        union
        select l.id, l.created_at
        from public.leads l
        where cardinality(v_match_products) > 0
          and l.product = any (v_match_products)
          and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
          and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
          and (v_status is null or l.status = v_status)
          and (v_product is null or l.product = v_product)
          and l.created_at >= v_from
          and l.created_at < v_to
        union
        select l.id, l.created_at
        from public.leads l
        where cardinality(v_match_agents) > 0
          and l.assigned_agent_id = any (v_match_agents)
          and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
          and (v_status is null or l.status = v_status)
          and (v_product is null or l.product = v_product)
          and l.created_at >= v_from
          and l.created_at < v_to
      ) matched
      order by matched.created_at desc, matched.id desc
      limit v_limit offset v_offset
    ) page_ids;
  end if;

  select coalesce(jsonb_agg(row_data order by ord), '[]'::jsonb)
  into v_rows
  from (
    select
      x.ord,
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
    from unnest(v_ids) with ordinality as x(lead_id, ord)
    join public.leads l on l.id = x.lead_id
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
  ) page_rows;

  return jsonb_build_object(
    'total', v_total,
    'page', greatest(coalesce(p_page, 1), 1),
    'limit', v_limit,
    'rows', v_rows
  );
end;
$$;

revoke all on function public.export_admin_leads(boolean, integer, integer, text, uuid, text, text, date, date) from public, anon;
grant execute on function public.export_admin_leads(boolean, integer, integer, text, uuid, text, text, date, date) to authenticated, service_role;
