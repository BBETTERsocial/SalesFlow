-- A missed lead returns to the fetch queue after 10 minutes.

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
  values (v_assignment.lead_id, v_assignment.agent_id, v_assignment.id, now(), now() + interval '10 minutes');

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

update public.lead_misses
set reassign_after = missed_at + interval '10 minutes'
where reassign_after > missed_at + interval '10 minutes';
