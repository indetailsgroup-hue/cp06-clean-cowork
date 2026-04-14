do $$
begin
  with ranked_trigger_links as (
    select
      id,
      trigger_type,
      trigger_reference_id,
      row_number() over (
        partition by trigger_type, trigger_reference_id
        order by
          case when status in ('closed', 'void') then 1 else 0 end,
          updated_at desc,
          created_at desc,
          id desc
      ) as link_rank
    from public.capa_cases
    where trigger_reference_id is not null
  ), duplicate_trigger_links as (
    select id, trigger_type, trigger_reference_id
    from ranked_trigger_links
    where link_rank > 1
  )
  update public.capa_cases capa_case
  set
    trigger_reference_id = null,
    context_json = jsonb_set(
      coalesce(capa_case.context_json, '{}'::jsonb),
      '{historical_duplicate_trigger_link}',
      jsonb_build_object(
        'migration', '20260409063000_capa_supplier_runtime_guards',
        'previous_trigger_type', duplicate_trigger_link.trigger_type,
        'previous_trigger_reference_id', duplicate_trigger_link.trigger_reference_id,
        'deduplicated_at', timezone('utc', now())
      ),
      true
    )
  from duplicate_trigger_links duplicate_trigger_link
  where capa_case.id = duplicate_trigger_link.id;

  if exists (
    select 1
    from public.capa_cases
    where trigger_reference_id is not null
    group by trigger_type, trigger_reference_id
    having count(*) > 1
  ) then
    raise exception 'duplicate CAPA trigger links remain after migration remediation';
  end if;
end;
$$;


create unique index if not exists capa_cases_unique_trigger_reference_idx
on public.capa_cases (trigger_type, trigger_reference_id)
where trigger_reference_id is not null;

create or replace function public.verify_supplier_coa(
  p_coa_id uuid,
  p_verification_status public.coa_verification_status,
  p_deviation_summary text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.coa_verification_status;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_verify_supplier_coa() then
    raise exception 'current actor is not allowed to verify supplier COA';
  end if;

  if p_verification_status = 'pending' then
    raise exception 'supplier COA verification cannot transition back to pending';
  end if;

  if p_verification_status = 'superseded' then
    raise exception 'supplier COA supersede requires replacement-link contract';
  end if;

  select verification_status
  into v_current_status
  from public.supplier_coa_records
  where id = p_coa_id
  for update;

  if not found then
    raise exception 'supplier COA % not found', p_coa_id;
  end if;

  if v_current_status = p_verification_status then
    return p_coa_id;
  end if;

  if v_current_status = 'superseded' then
    raise exception 'supplier COA % is already superseded', p_coa_id;
  end if;

  if p_verification_status in ('accepted_with_deviation', 'rejected')
    and nullif(coalesce(p_deviation_summary, ''), '') is null then
    raise exception 'deviation summary is required when supplier COA verification becomes %', p_verification_status;
  end if;

  update public.supplier_coa_records
  set
    verification_status = p_verification_status,
    deviation_summary = coalesce(p_deviation_summary, deviation_summary),
    verified_by = v_actor,
    verified_at = timezone('utc', now())
  where id = p_coa_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'supplier_coa_record',
    p_coa_id,
    'supplier_coa_verified',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_verification_status
    )
  );

  return p_coa_id;
end;
$$;

create or replace function public.open_capa_case(
  p_capa_code text,
  p_site_code text,
  p_trigger_type text,
  p_title text,
  p_problem_statement text,
  p_owner_employee_code text,
  p_trigger_reference_id uuid default null,
  p_due_at timestamptz default null,
  p_context_json jsonb default '{}'::jsonb,
  p_containment_action text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reference_site_code text;
  v_existing_capa_id uuid;
  v_capa_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_capa_for_site(p_site_code) then
    raise exception 'current actor is not allowed to manage CAPA for site %', p_site_code;
  end if;

  if p_trigger_type not in ('environmental_check', 'dispatch_handover_event', 'operational_override_request') then
    raise exception 'unsupported CAPA trigger type %', p_trigger_type;
  end if;

  if jsonb_typeof(coalesce(p_context_json, '{}'::jsonb)) <> 'object' then
    raise exception 'CAPA context payload must be a json object';
  end if;

  if p_trigger_reference_id is not null then
    if p_trigger_type = 'environmental_check' then
      select site_code into v_reference_site_code
      from public.environmental_checks
      where id = p_trigger_reference_id;

      if not found then
        raise exception 'environmental check % not found', p_trigger_reference_id;
      end if;
    elsif p_trigger_type = 'dispatch_handover_event' then
      select site_code into v_reference_site_code
      from public.dispatch_handover_events
      where id = p_trigger_reference_id;

      if not found then
        raise exception 'dispatch handover event % not found', p_trigger_reference_id;
      end if;
    elsif p_trigger_type = 'operational_override_request' then
      select site_code into v_reference_site_code
      from public.operational_override_requests
      where id = p_trigger_reference_id;

      if not found then
        raise exception 'operational override request % not found', p_trigger_reference_id;
      end if;
    else
      raise exception 'unsupported CAPA trigger type %', p_trigger_type;
    end if;

    if v_reference_site_code is not null and v_reference_site_code <> p_site_code then
      raise exception 'CAPA trigger site % does not match case site %', v_reference_site_code, p_site_code;
    end if;

    select id
    into v_existing_capa_id
    from public.capa_cases
    where trigger_type = p_trigger_type
      and trigger_reference_id = p_trigger_reference_id
    limit 1;

    if v_existing_capa_id is not null then
      raise exception 'CAPA trigger % / % is already linked to case %', p_trigger_type, p_trigger_reference_id, v_existing_capa_id;
    end if;
  end if;

  begin
    insert into public.capa_cases (
      capa_code,
      site_code,
      trigger_type,
      trigger_reference_id,
      title,
      problem_statement,
      containment_action,
      owner_employee_code,
      due_at,
      status,
      context_json
    )
    values (
      p_capa_code,
      p_site_code,
      p_trigger_type,
      p_trigger_reference_id,
      p_title,
      p_problem_statement,
      p_containment_action,
      p_owner_employee_code,
      p_due_at,
      'open',
      coalesce(p_context_json, '{}'::jsonb)
    )
    returning id into v_capa_id;
  exception
    when unique_violation then
      if p_trigger_reference_id is not null then
        raise exception 'CAPA trigger % / % is already linked to another case', p_trigger_type, p_trigger_reference_id;
      end if;
      raise;
  end;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    v_capa_id,
    'capa_case_opened',
    v_actor,
    jsonb_build_object(
      'site_code', p_site_code,
      'trigger_type', p_trigger_type,
      'trigger_reference_id', p_trigger_reference_id
    )
  );

  return v_capa_id;
end;
$$;