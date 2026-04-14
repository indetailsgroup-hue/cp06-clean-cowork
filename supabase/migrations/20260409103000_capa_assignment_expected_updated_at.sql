drop function if exists public.update_capa_case_assignment(uuid, text, timestamptz, boolean);

create or replace function public.update_capa_case_assignment(
  p_capa_case_id uuid,
  p_owner_employee_code text,
  p_due_at timestamptz default null,
  p_clear_due_at boolean default false,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site_code text;
  v_current_status public.capa_case_status;
  v_current_owner_employee_code text;
  v_current_due_at timestamptz;
  v_current_updated_at timestamptz;
  v_next_owner_employee_code text;
  v_next_due_at timestamptz;
  v_actor text := public.resolve_actor('system');
begin
  select site_code, status, owner_employee_code, due_at, updated_at
  into v_site_code, v_current_status, v_current_owner_employee_code, v_current_due_at, v_current_updated_at
  from public.capa_cases
  where id = p_capa_case_id
  for update;

  if not found then
    raise exception 'CAPA case % not found', p_capa_case_id;
  end if;

  if not public.can_manage_capa_for_site(v_site_code) then
    raise exception 'current actor is not allowed to update CAPA case assignment for site %', v_site_code;
  end if;

  if v_current_status in ('closed', 'void') then
    raise exception 'terminal CAPA case % cannot update assignment or due date', p_capa_case_id;
  end if;

  v_next_owner_employee_code := nullif(trim(coalesce(p_owner_employee_code, '')), '');
  if v_next_owner_employee_code is null then
    raise exception 'CAPA case % requires a non-empty owner employee code', p_capa_case_id;
  end if;

  v_next_due_at := case
    when p_clear_due_at then null
    when p_due_at is not null then p_due_at
    else v_current_due_at
  end;

  if v_next_owner_employee_code = v_current_owner_employee_code
    and (
      (v_next_due_at is null and v_current_due_at is null)
      or v_next_due_at = v_current_due_at
    ) then
    return p_capa_case_id;
  end if;

  if p_expected_updated_at is not null and v_current_updated_at is distinct from p_expected_updated_at then
    raise exception 'stale CAPA assignment update';
  end if;

  update public.capa_cases
  set
    owner_employee_code = v_next_owner_employee_code,
    due_at = v_next_due_at
  where id = p_capa_case_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    p_capa_case_id,
    'capa_case_assignment_updated',
    v_actor,
    jsonb_build_object(
      'previous_owner_employee_code', v_current_owner_employee_code,
      'next_owner_employee_code', v_next_owner_employee_code,
      'previous_due_at', v_current_due_at,
      'next_due_at', v_next_due_at,
      'previous_updated_at', v_current_updated_at,
      'expected_updated_at', p_expected_updated_at,
      'cleared_due_at', p_clear_due_at
    )
  );

  return p_capa_case_id;
end;
$$;

revoke all on function public.update_capa_case_assignment(uuid, text, timestamptz, boolean, timestamptz) from public;

grant execute on function public.update_capa_case_assignment(uuid, text, timestamptz, boolean, timestamptz) to authenticated, service_role;

comment on function public.update_capa_case_assignment(uuid, text, timestamptz, boolean, timestamptz)
  is 'Updates CAPA case owner assignment and due date under the existing can_manage_capa_for_site guard with stale-write protection on updated_at and audit logging.';