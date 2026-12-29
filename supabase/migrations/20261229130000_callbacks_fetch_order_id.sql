-- Not Answered retries appear in Call Back lists.
-- Ordered saves keep the agent-entered order ID.

create or replace function public.get_agent_callbacks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'agent' then raise exception 'Agent access only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'lead_id', l.id,
      'name', c.full_name,
      'phone', private.decrypt_phone(c.phone_encrypted),
      'first_called', (
        select min(cl.called_at) from public.call_logs cl
        where cl.lead_id = l.id and cl.agent_id = v_profile.id
      ),
      'reason', case
        when cb.kind = 'retry' then coalesce(
          nullif(btrim(cb.last_remark), ''),
          nullif(btrim(l.current_reason), ''),
          'Not Answered'
        )
        else coalesce(nullif(btrim(cb.last_remark), ''), nullif(btrim(l.current_reason), ''), (
          select cl.remark from public.call_logs cl
          where cl.lead_id = l.id and cl.agent_id = v_profile.id
          order by cl.called_at desc
          limit 1
        ))
      end,
      'callback_at', cb.due_at,
      'kind', cb.kind
    ) order by cb.due_at)
    from public.callbacks cb
    join public.leads l on l.id = cb.lead_id
    join public.customers c on c.id = cb.customer_id
    where cb.agent_id = v_profile.id
      and l.assigned_agent_id = v_profile.id
      and cb.status = 'open'
      and cb.kind in ('callback', 'retry')
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_admin_callbacks(p_scope text default 'today', p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'admin' then raise exception 'Admin access only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'lead_id', l.id,
      'name', c.full_name,
      'phone', private.decrypt_phone(c.phone_encrypted),
      'agent_name', p.full_name,
      'callback_at', cb.due_at,
      'reason', case
        when cb.kind = 'retry' then coalesce(
          nullif(btrim(cb.last_remark), ''),
          nullif(btrim(l.current_reason), ''),
          'Not Answered'
        )
        else coalesce(nullif(btrim(cb.last_remark), ''), nullif(btrim(l.current_reason), ''))
      end,
      'kind', cb.kind,
      'status', case
        when cb.status = 'done' then 'Completed'
        when cb.due_at < now() then 'Overdue'
        else 'Pending'
      end
    ) order by cb.due_at)
    from public.callbacks cb
    join public.leads l on l.id = cb.lead_id
    join public.customers c on c.id = cb.customer_id
    join public.profiles p on p.id = cb.agent_id
    where cb.kind in ('callback', 'retry')
      and (
        (coalesce(p_scope, 'today') = 'today' and (cb.due_at at time zone 'Asia/Kolkata')::date = v_today)
        or (p_scope = 'past' and p_date is null and (cb.due_at at time zone 'Asia/Kolkata')::date < v_today)
        or (p_scope = 'past' and p_date is not null and (cb.due_at at time zone 'Asia/Kolkata')::date = p_date)
      )
  ), '[]'::jsonb);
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

  if p_outcome not in ('callback', 'order_confirmed', 'no_answer', 'not_interested', 'other') then
    raise exception 'Invalid outcome';
  end if;
  if p_outcome = 'other' and v_remark is null then
    raise exception 'Remark is required for Other';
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

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'interaction_id', v_interaction_id,
    'outcome', p_outcome,
    'order_ref', case when p_outcome = 'order_confirmed' then v_order_ref else null end
  );
end;
$$;

revoke all on function public.get_agent_callbacks() from public, anon;
revoke all on function public.get_admin_callbacks(text, date) from public, anon;
revoke all on function public.save_outcome(text, text, text, timestamptz, text, integer, numeric, text, boolean) from public, anon;
grant execute on function public.get_agent_callbacks() to authenticated;
grant execute on function public.get_admin_callbacks(text, date) to authenticated;
grant execute on function public.save_outcome(text, text, text, timestamptz, text, integer, numeric, text, boolean) to authenticated;

notify pgrst, 'reload schema';
