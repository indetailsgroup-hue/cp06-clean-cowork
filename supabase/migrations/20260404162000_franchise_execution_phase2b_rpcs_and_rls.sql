-- Franchise Execution Phase 2B RPCs and RLS
-- Depends on:
--   20260404151000_franchise_execution_phase2_rpcs_and_rls.sql
--   20260404160000_franchise_execution_phase2b_quality_compliance_foundation.sql
--   20260404161000_release_projection_rollback.sql

create or replace function public.current_market_scopes()
returns jsonb
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'market_scopes', '[]'::jsonb);
$$;

create or replace function public.has_market_scope(p_market_scope text)
returns boolean
language sql
stable
as $$
  select p_market_scope is not null and public.current_market_scopes() ? p_market_scope;
$$;

create or replace function public.is_active_release_projection(p_release_projection_id uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.release_projections rp
    where rp.id = p_release_projection_id
      and rp.release_status = 'active'
  );
$$;

create or replace function public.has_source_lot_site_access(p_source_lot_id uuid)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or exists (
      select 1
      from public.batch_lot_links bll
      join public.production_batches pb on pb.id = bll.batch_id
      where bll.source_lot_id = p_source_lot_id
        and public.has_site_access(pb.site_code)
    );
$$;

create or replace function public.can_manage_vendor_approval()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['food_science', 'finance', 'qa_release', 'executive_owner', 'admin']);
$$;

create or replace function public.can_verify_supplier_coa()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['food_science', 'qa_release', 'executive_owner', 'admin']);
$$;

create or replace function public.can_record_sensory_session_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('sensory.record')
    );
$$;

create or replace function public.can_record_environmental_check_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_operator', 'branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('environmental.record')
    );
$$;

create or replace function public.can_manage_capa_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('capa.manage')
    );
$$;

create or replace function public.can_manage_digital_labels()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['knowledge_curator', 'qa_release', 'executive_owner', 'admin']);
$$;

create or replace function public.set_vendor_approval_status(
  p_vendor_id uuid,
  p_next_status public.vendor_approval_status,
  p_notes text default null,
  p_suspension_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.vendor_approval_status;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_vendor_approval() then
    raise exception 'current actor is not allowed to manage vendor approval';
  end if;

  select approval_status
  into v_current_status
  from public.approved_vendors
  where id = p_vendor_id
  for update;

  if not found then
    raise exception 'approved vendor % not found', p_vendor_id;
  end if;

  if v_current_status = p_next_status then
    return p_vendor_id;
  end if;

  if v_current_status = 'revoked' then
    raise exception 'revoked vendor % cannot transition to %', p_vendor_id, p_next_status;
  end if;

  if p_next_status = 'pending_review' and v_current_status <> 'pending_review' then
    raise exception 'vendor % cannot transition back to pending_review from %', p_vendor_id, v_current_status;
  end if;

  if p_next_status = 'suspended' and nullif(coalesce(p_suspension_reason, ''), '') is null then
    raise exception 'suspension reason is required when suspending vendor %', p_vendor_id;
  end if;

  update public.approved_vendors
  set
    approval_status = p_next_status,
    approved_by = case when p_next_status in ('approved', 'conditionally_approved') then v_actor else approved_by end,
    approved_at = case when p_next_status in ('approved', 'conditionally_approved') then timezone('utc', now()) else approved_at end,
    suspended_by = case when p_next_status = 'suspended' then v_actor else null end,
    suspended_at = case when p_next_status = 'suspended' then timezone('utc', now()) else null end,
    suspension_reason = case when p_next_status = 'suspended' then p_suspension_reason else null end,
    notes = coalesce(p_notes, notes)
  where id = p_vendor_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'approved_vendor',
    p_vendor_id,
    'vendor_approval_status_changed',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_next_status,
      'suspension_reason', p_suspension_reason
    )
  );

  return p_vendor_id;
end;
$$;

create or replace function public.record_supplier_coa(
  p_coa_code text,
  p_vendor_id uuid,
  p_source_lot_id uuid,
  p_release_projection_id uuid default null,
  p_certificate_reference text default null,
  p_sampled_at timestamptz default null,
  p_expires_at timestamptz default null,
  p_lab_name text default null,
  p_method_summary text default null,
  p_marker_results_json jsonb default '{}'::jsonb,
  p_document_uri text default null,
  p_deviation_summary text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_status public.vendor_approval_status;
  v_source_lot_vendor_id uuid;
  v_coa_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_verify_supplier_coa() then
    raise exception 'current actor is not allowed to record supplier COA';
  end if;

  if jsonb_typeof(coalesce(p_marker_results_json, '{}'::jsonb)) <> 'object' then
    raise exception 'supplier COA marker results must be a json object';
  end if;

  if p_expires_at is not null and p_sampled_at is not null and p_expires_at < p_sampled_at then
    raise exception 'supplier COA sampling window is invalid';
  end if;

  select approval_status
  into v_vendor_status
  from public.approved_vendors
  where id = p_vendor_id;

  if not found then
    raise exception 'approved vendor % not found', p_vendor_id;
  end if;

  if v_vendor_status not in ('approved', 'conditionally_approved') then
    raise exception 'approved vendor % must be approved or conditionally approved before COA record; current status is %', p_vendor_id, v_vendor_status;
  end if;

  select approved_vendor_id
  into v_source_lot_vendor_id
  from public.source_lots
  where id = p_source_lot_id;

  if not found then
    raise exception 'source lot % not found', p_source_lot_id;
  end if;

  if v_source_lot_vendor_id is not null and v_source_lot_vendor_id <> p_vendor_id then
    raise exception 'source lot % is already linked to approved vendor %', p_source_lot_id, v_source_lot_vendor_id;
  end if;

  insert into public.supplier_coa_records (
    coa_code,
    vendor_id,
    source_lot_id,
    release_projection_id,
    certificate_reference,
    sampled_at,
    expires_at,
    lab_name,
    method_summary,
    marker_results_json,
    deviation_summary,
    verification_status,
    document_uri
  )
  values (
    p_coa_code,
    p_vendor_id,
    p_source_lot_id,
    p_release_projection_id,
    p_certificate_reference,
    p_sampled_at,
    p_expires_at,
    p_lab_name,
    p_method_summary,
    coalesce(p_marker_results_json, '{}'::jsonb),
    p_deviation_summary,
    'pending',
    p_document_uri
  )
  returning id into v_coa_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'supplier_coa_record',
    v_coa_id,
    'supplier_coa_recorded',
    v_actor,
    jsonb_build_object(
      'vendor_id', p_vendor_id,
      'source_lot_id', p_source_lot_id,
      'certificate_reference', p_certificate_reference
    )
  );

  return v_coa_id;
end;
$$;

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

create or replace function public.record_sensory_panel_session(
  p_session_code text,
  p_panel_type text,
  p_site_code text default null,
  p_batch_id uuid default null,
  p_release_projection_id uuid default null,
  p_facilitator text default null,
  p_evaluated_at timestamptz default timezone('utc', now()),
  p_panel_notes text default null,
  p_scores jsonb default '[]'::jsonb,
  p_objective_measurements jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_id uuid;
  v_batch_site_code text;
  v_batch_release_projection_id uuid;
  v_effective_site_code text;
  v_score_entry record;
  v_measurement_entry record;
  v_actor text := public.resolve_actor('system');
begin
  if jsonb_typeof(coalesce(p_scores, '[]'::jsonb)) <> 'array' then
    raise exception 'sensory scores payload must be a json array';
  end if;

  if jsonb_typeof(coalesce(p_objective_measurements, '[]'::jsonb)) <> 'array' then
    raise exception 'sensory objective measurement payload must be a json array';
  end if;

  if p_batch_id is not null then
    select site_code, release_projection_id
    into v_batch_site_code, v_batch_release_projection_id
    from public.production_batches
    where id = p_batch_id;

    if not found then
      raise exception 'production batch % not found', p_batch_id;
    end if;

    if p_site_code is not null and p_site_code <> v_batch_site_code then
      raise exception 'sensory session site % does not match batch site %', p_site_code, v_batch_site_code;
    end if;
  end if;

  v_effective_site_code := coalesce(p_site_code, v_batch_site_code);

  if v_effective_site_code is null and not public.is_governance_role() then
    raise exception 'non-governance actor must provide a site-bound sensory session';
  end if;

  if v_effective_site_code is not null and not public.can_record_sensory_session_for_site(v_effective_site_code) then
    raise exception 'current actor is not allowed to record sensory session for site %', v_effective_site_code;
  end if;

  insert into public.sensory_panel_sessions (
    session_code,
    batch_id,
    release_projection_id,
    site_code,
    panel_type,
    facilitator,
    evaluated_at,
    panel_notes
  )
  values (
    p_session_code,
    p_batch_id,
    coalesce(p_release_projection_id, v_batch_release_projection_id),
    v_effective_site_code,
    p_panel_type,
    p_facilitator,
    p_evaluated_at,
    p_panel_notes
  )
  returning id into v_session_id;

  for v_score_entry in
    select value
    from jsonb_array_elements(coalesce(p_scores, '[]'::jsonb))
  loop
    if jsonb_typeof(v_score_entry.value) <> 'object' then
      raise exception 'each sensory score entry must be a json object';
    end if;

    insert into public.sensory_scores (session_id, panelist_id, attribute, score, comment)
    values (
      v_session_id,
      nullif(v_score_entry.value ->> 'panelist_id', ''),
      (v_score_entry.value ->> 'attribute')::public.sensory_attribute,
      (v_score_entry.value ->> 'score')::numeric,
      nullif(v_score_entry.value ->> 'comment', '')
    );
  end loop;

  for v_measurement_entry in
    select value
    from jsonb_array_elements(coalesce(p_objective_measurements, '[]'::jsonb))
  loop
    if jsonb_typeof(v_measurement_entry.value) <> 'object' then
      raise exception 'each sensory objective measurement entry must be a json object';
    end if;

    insert into public.objective_sensory_measurements (
      session_id,
      metric_name,
      measured_value,
      measurement_unit,
      instrument_calibration_id,
      notes
    )
    values (
      v_session_id,
      nullif(v_measurement_entry.value ->> 'metric_name', ''),
      (v_measurement_entry.value ->> 'measured_value')::numeric,
      nullif(v_measurement_entry.value ->> 'measurement_unit', ''),
      nullif(v_measurement_entry.value ->> 'instrument_calibration_id', '')::uuid,
      nullif(v_measurement_entry.value ->> 'notes', '')
    );
  end loop;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'sensory_panel_session',
    v_session_id,
    'sensory_panel_session_recorded',
    v_actor,
    jsonb_build_object(
      'site_code', v_effective_site_code,
      'batch_id', p_batch_id,
      'score_count', jsonb_array_length(coalesce(p_scores, '[]'::jsonb)),
      'objective_measurement_count', jsonb_array_length(coalesce(p_objective_measurements, '[]'::jsonb))
    )
  );

  return v_session_id;
end;
$$;

create or replace function public.record_environmental_check(
  p_check_code text,
  p_site_code text,
  p_zone_code text,
  p_check_type text,
  p_station_code text default null,
  p_batch_id uuid default null,
  p_release_projection_id uuid default null,
  p_measured_value numeric default null,
  p_measurement_unit text default null,
  p_result_status public.measure_pass_fail default 'na',
  p_evidence_uri text default null,
  p_follow_up_required boolean default false,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_site_code text;
  v_batch_release_projection_id uuid;
  v_check_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_record_environmental_check_for_site(p_site_code) then
    raise exception 'current actor is not allowed to record environmental check for site %', p_site_code;
  end if;

  if p_batch_id is not null then
    select site_code, release_projection_id
    into v_batch_site_code, v_batch_release_projection_id
    from public.production_batches
    where id = p_batch_id;

    if not found then
      raise exception 'production batch % not found', p_batch_id;
    end if;

    if v_batch_site_code <> p_site_code then
      raise exception 'environmental check site % does not match batch site %', p_site_code, v_batch_site_code;
    end if;
  end if;

  insert into public.environmental_checks (
    check_code,
    site_code,
    zone_code,
    station_code,
    batch_id,
    release_projection_id,
    check_type,
    measured_value,
    measurement_unit,
    result_status,
    observed_at,
    observed_by,
    evidence_uri,
    follow_up_required,
    notes
  )
  values (
    p_check_code,
    p_site_code,
    p_zone_code,
    p_station_code,
    p_batch_id,
    coalesce(p_release_projection_id, v_batch_release_projection_id),
    p_check_type,
    p_measured_value,
    p_measurement_unit,
    p_result_status,
    timezone('utc', now()),
    v_actor,
    p_evidence_uri,
    p_follow_up_required,
    p_notes
  )
  returning id into v_check_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'environmental_check',
    v_check_id,
    'environmental_check_recorded',
    v_actor,
    jsonb_build_object(
      'site_code', p_site_code,
      'zone_code', p_zone_code,
      'check_type', p_check_type,
      'result_status', p_result_status,
      'follow_up_required', p_follow_up_required
    )
  );

  return v_check_id;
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
  v_capa_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_capa_for_site(p_site_code) then
    raise exception 'current actor is not allowed to manage CAPA for site %', p_site_code;
  end if;

  if jsonb_typeof(coalesce(p_context_json, '{}'::jsonb)) <> 'object' then
    raise exception 'CAPA context payload must be a json object';
  end if;

  if p_trigger_reference_id is not null then
    if p_trigger_type = 'environmental_check' then
      select site_code into v_reference_site_code
      from public.environmental_checks
      where id = p_trigger_reference_id;
    elsif p_trigger_type = 'dispatch_handover_event' then
      select site_code into v_reference_site_code
      from public.dispatch_handover_events
      where id = p_trigger_reference_id;
    elsif p_trigger_type = 'operational_override_request' then
      select site_code into v_reference_site_code
      from public.operational_override_requests
      where id = p_trigger_reference_id;
    end if;

    if v_reference_site_code is not null and v_reference_site_code <> p_site_code then
      raise exception 'CAPA trigger site % does not match case site %', v_reference_site_code, p_site_code;
    end if;
  end if;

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

create or replace function public.append_capa_evidence(
  p_capa_case_id uuid,
  p_evidence_type text,
  p_evidence_uri text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site_code text;
  v_evidence_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  select site_code
  into v_site_code
  from public.capa_cases
  where id = p_capa_case_id;

  if not found then
    raise exception 'CAPA case % not found', p_capa_case_id;
  end if;

  if not public.can_manage_capa_for_site(v_site_code) then
    raise exception 'current actor is not allowed to append CAPA evidence for site %', v_site_code;
  end if;

  insert into public.capa_evidence (
    capa_case_id,
    evidence_type,
    evidence_uri,
    note,
    recorded_by,
    recorded_at
  )
  values (
    p_capa_case_id,
    p_evidence_type,
    p_evidence_uri,
    p_note,
    v_actor,
    timezone('utc', now())
  )
  returning id into v_evidence_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    p_capa_case_id,
    'capa_evidence_appended',
    v_actor,
    jsonb_build_object(
      'capa_evidence_id', v_evidence_id,
      'evidence_type', p_evidence_type
    )
  );

  return v_evidence_id;
end;
$$;

create or replace function public.transition_capa_case(
  p_capa_case_id uuid,
  p_next_status public.capa_case_status,
  p_root_cause text default null,
  p_corrective_action text default null,
  p_preventive_action text default null,
  p_verification_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.capa_case_status;
  v_site_code text;
  v_actor text := public.resolve_actor('system');
begin
  select status, site_code
  into v_current_status, v_site_code
  from public.capa_cases
  where id = p_capa_case_id
  for update;

  if not found then
    raise exception 'CAPA case % not found', p_capa_case_id;
  end if;

  if not public.can_manage_capa_for_site(v_site_code) then
    raise exception 'current actor is not allowed to transition CAPA case for site %', v_site_code;
  end if;

  if v_current_status = p_next_status then
    return p_capa_case_id;
  end if;

  if not (
    (v_current_status = 'open' and p_next_status in ('in_progress', 'void'))
    or (v_current_status = 'in_progress' and p_next_status in ('awaiting_verification', 'void'))
    or (v_current_status = 'awaiting_verification' and p_next_status in ('in_progress', 'closed', 'void'))
  ) then
    raise exception 'CAPA case % cannot transition from % to %', p_capa_case_id, v_current_status, p_next_status;
  end if;

  if p_next_status = 'closed'
    and (
      nullif(coalesce(p_root_cause, ''), '') is null
      or nullif(coalesce(p_corrective_action, ''), '') is null
      or nullif(coalesce(p_preventive_action, ''), '') is null
    ) then
    raise exception 'closing CAPA case % requires root cause, corrective action, and preventive action', p_capa_case_id;
  end if;

  update public.capa_cases
  set
    status = p_next_status,
    root_cause = coalesce(p_root_cause, root_cause),
    corrective_action = coalesce(p_corrective_action, corrective_action),
    preventive_action = coalesce(p_preventive_action, preventive_action),
    context_json = case
      when nullif(coalesce(p_verification_notes, ''), '') is null then context_json
      else jsonb_set(context_json, '{verification_notes}', to_jsonb(p_verification_notes), true)
    end,
    verified_by = case when p_next_status = 'closed' then v_actor else verified_by end,
    verified_at = case when p_next_status = 'closed' then timezone('utc', now()) else verified_at end,
    closed_at = case when p_next_status = 'closed' then timezone('utc', now()) when p_next_status <> 'closed' then null else closed_at end
  where id = p_capa_case_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    p_capa_case_id,
    'capa_case_transitioned',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_next_status
    )
  );

  return p_capa_case_id;
end;
$$;

create or replace function public.set_digital_label_status(
  p_label_id uuid,
  p_next_status public.digital_label_status,
  p_superseded_by_label_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.digital_label_status;
  v_release_projection_id uuid;
  v_menu_key text;
  v_locale text;
  v_superseding_menu_key text;
  v_superseding_locale text;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_digital_labels() then
    raise exception 'current actor is not allowed to manage digital labels';
  end if;

  select label_status, release_projection_id, menu_key, locale
  into v_current_status, v_release_projection_id, v_menu_key, v_locale
  from public.digital_labels
  where id = p_label_id
  for update;

  if not found then
    raise exception 'digital label % not found', p_label_id;
  end if;

  if v_current_status = p_next_status then
    return p_label_id;
  end if;

  if not (
    (v_current_status = 'draft' and p_next_status in ('approved', 'retired'))
    or (v_current_status = 'approved' and p_next_status in ('released', 'retired'))
    or (v_current_status = 'released' and p_next_status in ('superseded', 'retired'))
  ) then
    raise exception 'digital label % cannot transition from % to %', p_label_id, v_current_status, p_next_status;
  end if;

  if p_next_status = 'released' then
    if not public.is_release_authority() then
      raise exception 'current actor is not allowed to release digital labels';
    end if;

    if v_release_projection_id is null or not public.is_active_release_projection(v_release_projection_id) then
      raise exception 'digital label % must point to an active release projection before release', p_label_id;
    end if;
  end if;

  if p_next_status = 'superseded' then
    if p_superseded_by_label_id is null then
      raise exception 'superseded digital label requires superseded_by_label_id';
    end if;

    select menu_key, locale
    into v_superseding_menu_key, v_superseding_locale
    from public.digital_labels
    where id = p_superseded_by_label_id;

    if not found then
      raise exception 'superseding digital label % not found', p_superseded_by_label_id;
    end if;

    if v_superseding_menu_key <> v_menu_key or v_superseding_locale <> v_locale then
      raise exception 'superseding digital label % must match menu_key % and locale %', p_superseded_by_label_id, v_menu_key, v_locale;
    end if;
  end if;

  update public.digital_labels
  set
    label_status = p_next_status,
    approved_by = case when p_next_status = 'approved' then v_actor else approved_by end,
    approved_at = case when p_next_status = 'approved' then timezone('utc', now()) else approved_at end,
    released_at = case when p_next_status = 'released' then timezone('utc', now()) else released_at end,
    superseded_by_label_id = case when p_next_status = 'superseded' then p_superseded_by_label_id else superseded_by_label_id end
  where id = p_label_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'digital_label',
    p_label_id,
    'digital_label_status_changed',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_next_status,
      'superseded_by_label_id', p_superseded_by_label_id
    )
  );

  return p_label_id;
end;
$$;

alter table public.approved_vendors enable row level security;
alter table public.supplier_coa_records enable row level security;
alter table public.phytochem_specs enable row level security;
alter table public.sensory_panel_sessions enable row level security;
alter table public.sensory_scores enable row level security;
alter table public.objective_sensory_measurements enable row level security;
alter table public.environmental_checks enable row level security;
alter table public.capa_cases enable row level security;
alter table public.capa_evidence enable row level security;
alter table public.training_modules enable row level security;
alter table public.digital_labels enable row level security;
alter table public.geographical_origins enable row level security;
alter table public.lot_origin_claims enable row level security;

revoke all on function public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text) from public;
revoke all on function public.record_supplier_coa(text, uuid, uuid, uuid, text, timestamptz, timestamptz, text, text, jsonb, text, text) from public;
revoke all on function public.verify_supplier_coa(uuid, public.coa_verification_status, text) from public;
revoke all on function public.record_sensory_panel_session(text, text, text, uuid, uuid, text, timestamptz, text, jsonb, jsonb) from public;
revoke all on function public.record_environmental_check(text, text, text, text, text, uuid, uuid, numeric, text, public.measure_pass_fail, text, boolean, text) from public;
revoke all on function public.open_capa_case(text, text, text, text, text, text, uuid, timestamptz, jsonb, text) from public;
revoke all on function public.append_capa_evidence(uuid, text, text, text) from public;
revoke all on function public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text) from public;
revoke all on function public.set_digital_label_status(uuid, public.digital_label_status, uuid) from public;

grant execute on function public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text) to authenticated, service_role;
grant execute on function public.record_supplier_coa(text, uuid, uuid, uuid, text, timestamptz, timestamptz, text, text, jsonb, text, text) to authenticated, service_role;
grant execute on function public.verify_supplier_coa(uuid, public.coa_verification_status, text) to authenticated, service_role;
grant execute on function public.record_sensory_panel_session(text, text, text, uuid, uuid, text, timestamptz, text, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.record_environmental_check(text, text, text, text, text, uuid, uuid, numeric, text, public.measure_pass_fail, text, boolean, text) to authenticated, service_role;
grant execute on function public.open_capa_case(text, text, text, text, text, text, uuid, timestamptz, jsonb, text) to authenticated, service_role;
grant execute on function public.append_capa_evidence(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text) to authenticated, service_role;
grant execute on function public.set_digital_label_status(uuid, public.digital_label_status, uuid) to authenticated, service_role;

create policy approved_vendors_governance_read_authenticated
  on public.approved_vendors
  for select
  to authenticated
  using (public.is_governance_role());

create policy supplier_coa_records_site_or_governance_read_authenticated
  on public.supplier_coa_records
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_source_lot_site_access(source_lot_id)
  );

create policy phytochem_specs_governance_read_authenticated
  on public.phytochem_specs
  for select
  to authenticated
  using (public.is_governance_role());

create policy sensory_panel_sessions_site_or_governance_read_authenticated
  on public.sensory_panel_sessions
  for select
  to authenticated
  using (
    public.is_governance_role()
    or (
      site_code is not null
      and public.has_site_access(site_code)
    )
    or (
      site_code is null
      and batch_id is not null
      and exists (
        select 1
        from public.production_batches pb
        where pb.id = sensory_panel_sessions.batch_id
          and public.has_site_access(pb.site_code)
      )
    )
  );

create policy sensory_scores_site_or_governance_read_authenticated
  on public.sensory_scores
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sensory_panel_sessions sps
      where sps.id = sensory_scores.session_id
        and (
          public.is_governance_role()
          or (
            sps.site_code is not null
            and public.has_site_access(sps.site_code)
          )
          or (
            sps.site_code is null
            and sps.batch_id is not null
            and exists (
              select 1
              from public.production_batches pb
              where pb.id = sps.batch_id
                and public.has_site_access(pb.site_code)
            )
          )
        )
    )
  );

create policy objective_sensory_measurements_site_or_governance_read_authenticated
  on public.objective_sensory_measurements
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sensory_panel_sessions sps
      where sps.id = objective_sensory_measurements.session_id
        and (
          public.is_governance_role()
          or (
            sps.site_code is not null
            and public.has_site_access(sps.site_code)
          )
          or (
            sps.site_code is null
            and sps.batch_id is not null
            and exists (
              select 1
              from public.production_batches pb
              where pb.id = sps.batch_id
                and public.has_site_access(pb.site_code)
            )
          )
        )
    )
  );

create policy environmental_checks_site_or_governance_read_authenticated
  on public.environmental_checks
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(site_code)
  );

create policy capa_cases_site_or_governance_read_authenticated
  on public.capa_cases
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(site_code)
  );

create policy capa_evidence_site_or_governance_read_authenticated
  on public.capa_evidence
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.capa_cases cc
      where cc.id = capa_evidence.capa_case_id
        and (
          public.is_governance_role()
          or public.has_site_access(cc.site_code)
        )
    )
  );

create policy training_modules_governance_or_live_release_read_authenticated
  on public.training_modules
  for select
  to authenticated
  using (
    public.is_governance_role()
    or (
      active = true
      and release_projection_id is not null
      and public.is_active_release_projection(release_projection_id)
    )
  );

create policy digital_labels_governance_or_released_read_authenticated
  on public.digital_labels
  for select
  to authenticated
  using (
    public.is_governance_role()
    or (
      label_status = 'released'
      and release_projection_id is not null
      and public.is_active_release_projection(release_projection_id)
    )
  );

create policy geographical_origins_governance_read_authenticated
  on public.geographical_origins
  for select
  to authenticated
  using (public.is_governance_role());

create policy lot_origin_claims_site_or_governance_read_authenticated
  on public.lot_origin_claims
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_source_lot_site_access(source_lot_id)
  );

comment on function public.current_market_scopes()
  is 'Returns JWT app market scopes from auth.jwt().app_metadata.market_scopes for future market-aware release filtering.';

comment on function public.has_market_scope(text)
  is 'Returns whether the current JWT app_metadata.market_scopes contains the provided market scope.';

comment on function public.is_active_release_projection(uuid)
  is 'Returns whether a release projection is currently active for runtime-safe read policies.';

comment on function public.has_source_lot_site_access(uuid)
  is 'Returns whether the current actor can see a source lot through linked production batch site access, or is a governance role.';

comment on function public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text)
  is 'Transitions an approved vendor through pending/approved/conditional/suspended/revoked states with audit logging.';

comment on function public.record_supplier_coa(text, uuid, uuid, uuid, text, timestamptz, timestamptz, text, text, jsonb, text, text)
  is 'Creates a supplier COA record for an approved vendor and source lot, leaving verification pending until an explicit verify step.';

comment on function public.verify_supplier_coa(uuid, public.coa_verification_status, text)
  is 'Verifies a pending supplier COA as accepted, accepted_with_deviation, rejected, or superseded with audit logging.';

comment on function public.record_sensory_panel_session(text, text, text, uuid, uuid, text, timestamptz, text, jsonb, jsonb)
  is 'Records a sensory panel session plus child sensory scores and objective measurements in one transaction.';

comment on function public.record_environmental_check(text, text, text, text, text, uuid, uuid, numeric, text, public.measure_pass_fail, text, boolean, text)
  is 'Records an environmental or hygiene check for a site, optionally linked to a batch or release projection.';

comment on function public.open_capa_case(text, text, text, text, text, text, uuid, timestamptz, jsonb, text)
  is 'Opens a CAPA case for a site and optional trigger reference with append-only audit logging.';

comment on function public.append_capa_evidence(uuid, text, text, text)
  is 'Appends evidence to a CAPA case without mutating prior evidence rows.';

comment on function public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text)
  is 'Transitions a CAPA case through open/in_progress/awaiting_verification/closed/void with closure validation and audit logging.';

comment on function public.set_digital_label_status(uuid, public.digital_label_status, uuid)
  is 'Transitions a digital label through draft/approved/released/superseded/retired states with release-authority checks for released labels.';