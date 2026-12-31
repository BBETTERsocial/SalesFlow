-- Faster admin lead search, assigned-lead agent filter, and no Other outcome on save.

create extension if not exists pg_trgm;

create index if not exists customers_full_name_trgm_idx
  on public.customers using gin (full_name gin_trgm_ops);

drop function if exists public.get_admin_leads(boolean, integer, integer, text);

create or replace function public.get_admin_leads(
  p_assigned boolean default false,
  p_page integer default 1,
  p_limit integer default 20,
  p_query text default null,
  p_agent_id uuid default null,
  p_status text default null,
  p_product text default null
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
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_product text := nullif(btrim(coalesce(p_product, '')), '');
  v_agent_id uuid := case when p_assigned then p_agent_id else null end;
  v_phone text;
  v_hash text;
  v_lead_id bigint;
  v_like text;
  v_agent_query boolean := false;
  v_total int;
  v_rows jsonb;
  v_statuses jsonb;
  v_products jsonb;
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
    v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_agent_query := v_query ~* '^agent[[:space:]]*[0-9]+$';
  end if;

  select count(*)::int
  into v_total
  from public.leads l
  join public.customers c on c.id = l.customer_id
  left join public.profiles p on p.id = l.assigned_agent_id
  where case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
    and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
    and (v_status is null or l.status = v_status)
    and (v_product is null or l.product = v_product)
    and (
      v_query is null
      or (v_lead_id is not null and l.id = v_lead_id)
      or (v_hash is not null and c.phone_hash = v_hash)
      or c.full_name ilike v_like escape '\'
      or l.product ilike v_like escape '\'
      or (
        case
          when v_agent_query then lower(regexp_replace(coalesce(p.full_name, ''), '[[:space:]]+', ' ', 'g'))
            = lower(regexp_replace(v_query, '[[:space:]]+', ' ', 'g'))
          else coalesce(p.full_name, '') ilike v_like escape '\'
        end
      )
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
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
      and (v_status is null or l.status = v_status)
      and (v_product is null or l.product = v_product)
      and (
        v_query is null
        or (v_lead_id is not null and l.id = v_lead_id)
        or (v_hash is not null and c.phone_hash = v_hash)
        or c.full_name ilike v_like escape '\'
        or l.product ilike v_like escape '\'
        or (
          case
            when v_agent_query then lower(regexp_replace(coalesce(p.full_name, ''), '[[:space:]]+', ' ', 'g'))
              = lower(regexp_replace(v_query, '[[:space:]]+', ' ', 'g'))
            else coalesce(p.full_name, '') ilike v_like escape '\'
          end
        )
      )
    order by l.created_at desc, l.id desc
    limit v_limit
    offset v_offset
  ) page_rows;

  select coalesce(jsonb_agg(status order by status), '[]'::jsonb)
  into v_statuses
  from (
    select distinct l.status
    from public.leads l
    where case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
  ) s;

  select coalesce(jsonb_agg(product order by product), '[]'::jsonb)
  into v_products
  from (
    select distinct l.product
    from public.leads l
    where l.product is not null
      and case when p_assigned then l.assigned_agent_id is not null else l.assigned_agent_id is null end
      and (v_agent_id is null or l.assigned_agent_id = v_agent_id)
  ) p;

  return jsonb_build_object(
    'total', v_total,
    'page', greatest(coalesce(p_page, 1), 1),
    'limit', v_limit,
    'rows', v_rows,
    'statuses', v_statuses,
    'products', v_products
  );
end;
$$;

revoke all on function public.get_admin_leads(boolean, integer, integer, text, uuid, text, text) from public, anon;
grant execute on function public.get_admin_leads(boolean, integer, integer, text, uuid, text, text) to authenticated, service_role;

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
  update public.profiles set last_seen_at = now(), active_lead_id = null where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'interaction_id', v_interaction_id,
    'outcome', p_outcome,
    'order_ref', case when p_outcome = 'order_confirmed' then v_order_ref else null end
  );
end;
$$;

revoke all on function public.save_outcome(text, text, text, timestamp with time zone, text, integer, numeric, text, boolean) from public, anon;
grant execute on function public.save_outcome(text, text, text, timestamp with time zone, text, integer, numeric, text, boolean) to authenticated, service_role;
