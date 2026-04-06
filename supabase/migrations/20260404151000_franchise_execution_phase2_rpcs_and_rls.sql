-- Franchise Execution Phase 2 RPCs and RLS
-- Depends on:
--   20260404150000_franchise_execution_phase2_foundation.sql

create or replace function public.current_capabilities()
returns jsonb
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'capabilities', '[]'::jsonb);
$$;

create or replace function public.current_employee_code()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'employee_code', '');
$$;

create or replace function public.has_capability(p_capability text)
returns boolean
language sql
stable
as $$
  select public.current_capabilities() ? p_capability;
$$;

create or replace function public.is_current_employee(p_employee_code text)
returns boolean
language sql
stable
as $$
  select public.current_employee_code() is not null
    and public.current_employee_code() = p_employee_code;
$$;

create or replace function public.can_request_operational_override_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
    );
$$;

create or replace function public.can_approve_operational_override_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['central_operator', 'qa_release', 'executive_owner', 'admin'])
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('override.approve_site')
    );
$$;

create or replace function public.can_manage_training_verification_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('training.verify')
    );
$$;

create or replace function public.can_manage_station_certification_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('station.certify')
    );
$$;

create or replace function public.can_record_dispatch_handover_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_operator', 'branch_manager'])
      and public.has_site_access(p_site_code)
      and public.has_capability('dispatch.handover')
    );
$$;

create or replace function public.request_operational_override(
  p_override_code text,
  p_site_code text,
  p_request_type text,
  p_title text,
  p_target_scope public.operational_override_scope default 'site_only',
  p_target_key text default null,
  p_runtime_key text default null,
  p_release_projection_id uuid default null,
  p_package_id uuid default null,
  p_risk_level public.risk_level default 'low',
  p_requested_adjustment jsonb default '{}'::jsonb,
  p_justification text default '',
  p_effective_from timestamptz default timezone('utc', now()),
  p_effective_until timestamptz default (timezone('utc', now()) + interval '4 hours'),
  p_evidence_uri text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_override_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_request_operational_override_for_site(p_site_code) then
    raise exception 'current actor is not allowed to request operational override for site %', p_site_code;
  end if;

  if p_risk_level not in ('low', 'medium') then
    raise exception 'operational override flow only supports low or medium risk requests';
  end if;

  if jsonb_typeof(coalesce(p_requested_adjustment, '{}'::jsonb)) <> 'object' then
    raise exception 'requested adjustment payload must be a json object';
  end if;

  if p_effective_until < p_effective_from then
    raise exception 'effective override window is invalid';
  end if;

  if p_target_scope = 'site_only' and p_target_key is not null then
    raise exception 'site_only override must not provide target_key';
  end if;

  if p_target_scope <> 'site_only' and p_target_key is null then
    raise exception 'non-site_only override must provide target_key';
  end if;

  insert into public.operational_override_requests (
    override_code,
    site_code,
    runtime_key,
    release_projection_id,
    package_id,
    target_scope,
    target_key,
    request_type,
    title,
    risk_level,
    requested_adjustment,
    justification,
    requested_by,
    request_status,
    effective_from,
    effective_until,
    evidence_uri
  )
  values (
    p_override_code,
    p_site_code,
    p_runtime_key,
    p_release_projection_id,
    p_package_id,
    p_target_scope,
    p_target_key,
    p_request_type,
    p_title,
    p_risk_level,
    coalesce(p_requested_adjustment, '{}'::jsonb),
    p_justification,
    v_actor,
    'submitted',
    p_effective_from,
    p_effective_until,
    p_evidence_uri
  )
  returning id into v_override_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'operational_override_request',
    v_override_id,
    'operational_override_requested',
    v_actor,
    jsonb_build_object(
      'site_code', p_site_code,
      'request_type', p_request_type,
      'target_scope', p_target_scope,
      'target_key', p_target_key,
      'risk_level', p_risk_level
    )
  );

  return v_override_id;
end;
$$;

create or replace function public.approve_operational_override_request(
  p_override_id uuid,
  p_approve boolean,
  p_review_notes text default null,
  p_activate_immediately boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site_code text;
  v_request_status public.operational_override_status;
  v_effective_from timestamptz;
  v_effective_until timestamptz;
  v_actor text := public.resolve_actor('system');
  v_next_status public.operational_override_status;
begin
  select site_code, request_status, effective_from, effective_until
  into v_site_code, v_request_status, v_effective_from, v_effective_until
  from public.operational_override_requests
  where id = p_override_id
  for update;

  if not found then
    raise exception 'operational override request % not found', p_override_id;
  end if;

  if not public.can_approve_operational_override_for_site(v_site_code) then
    raise exception 'current actor is not allowed to approve operational override for site %', v_site_code;
  end if;

  if v_request_status not in ('submitted', 'approved', 'active') then
    raise exception 'operational override request % cannot transition from status %', p_override_id, v_request_status;
  end if;

  if not p_approve then
    update public.operational_override_requests
    set
      request_status = 'rejected',
      review_notes = p_review_notes,
      approved_by = v_actor,
      approved_at = timezone('utc', now())
    where id = p_override_id;

    insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
    values (
      'operational_override_request',
      p_override_id,
      'operational_override_rejected',
      v_actor,
      jsonb_build_object('site_code', v_site_code, 'previous_status', v_request_status)
    );

    return p_override_id;
  end if;

  v_next_status := case
    when p_activate_immediately
      and v_effective_from <= timezone('utc', now())
      and v_effective_until >= timezone('utc', now()) then 'active'
    else 'approved'
  end;

  update public.operational_override_requests
  set
    request_status = v_next_status,
    review_notes = p_review_notes,
    approved_by = v_actor,
    approved_at = timezone('utc', now()),
    activated_at = case when v_next_status = 'active' then timezone('utc', now()) else activated_at end
  where id = p_override_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'operational_override_request',
    p_override_id,
    case when v_next_status = 'active' then 'operational_override_activated' else 'operational_override_approved' end,
    v_actor,
    jsonb_build_object('site_code', v_site_code, 'previous_status', v_request_status, 'next_status', v_next_status)
  );

  return p_override_id;
end;
$$;

create or replace function public.record_training_verification(
  p_verification_code text,
  p_operator_employee_code text,
  p_site_code text,
  p_station_code text,
  p_training_step public.training_verification_step,
  p_verification_status public.training_verification_status,
  p_runtime_key text default null,
  p_release_projection_id uuid default null,
  p_quiz_score numeric default null,
  p_target_score numeric default null,
  p_evidence_uri text default null,
  p_sensor_payload jsonb default '{}'::jsonb,
  p_review_notes text default null,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_verification_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_training_verification_for_site(p_site_code) then
    raise exception 'current actor is not allowed to manage training verification for site %', p_site_code;
  end if;

  if jsonb_typeof(coalesce(p_sensor_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'training sensor payload must be a json object';
  end if;

  insert into public.training_verifications (
    verification_code,
    operator_employee_code,
    site_code,
    station_code,
    runtime_key,
    release_projection_id,
    training_step,
    verification_status,
    quiz_score,
    target_score,
    evidence_uri,
    sensor_payload,
    review_notes,
    verified_by,
    verified_at,
    expires_at
  )
  values (
    p_verification_code,
    p_operator_employee_code,
    p_site_code,
    p_station_code,
    p_runtime_key,
    p_release_projection_id,
    p_training_step,
    p_verification_status,
    p_quiz_score,
    p_target_score,
    p_evidence_uri,
    coalesce(p_sensor_payload, '{}'::jsonb),
    p_review_notes,
    case when p_verification_status = 'pending' then null else v_actor end,
    case when p_verification_status = 'pending' then null else timezone('utc', now()) end,
    p_expires_at
  )
  returning id into v_verification_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'training_verification',
    v_verification_id,
    'training_verification_recorded',
    v_actor,
    jsonb_build_object(
      'operator_employee_code', p_operator_employee_code,
      'site_code', p_site_code,
      'station_code', p_station_code,
      'training_step', p_training_step,
      'verification_status', p_verification_status
    )
  );

  return v_verification_id;
end;
$$;

create or replace function public.issue_station_certification(
  p_certification_code text,
  p_operator_employee_code text,
  p_site_code text,
  p_station_code text,
  p_release_projection_id uuid default null,
  p_runtime_key text default null,
  p_source_verification_ids uuid[] default '{}',
  p_valid_from timestamptz default timezone('utc', now()),
  p_valid_until timestamptz default null,
  p_requirements_snapshot jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_certification_id uuid;
  v_actor text := public.resolve_actor('system');
  v_step_count integer;
begin
  if not public.can_manage_station_certification_for_site(p_site_code) then
    raise exception 'current actor is not allowed to manage station certification for site %', p_site_code;
  end if;

  if jsonb_typeof(coalesce(p_requirements_snapshot, '{}'::jsonb)) <> 'object' then
    raise exception 'station certification requirements snapshot must be a json object';
  end if;

  select count(distinct training_step)::integer
  into v_step_count
  from public.training_verifications
  where id = any(coalesce(p_source_verification_ids, array[]::uuid[]))
    and operator_employee_code = p_operator_employee_code
    and site_code = p_site_code
    and station_code = p_station_code
    and verification_status in ('passed', 'waived');

  if v_step_count < 3 then
    raise exception 'station certification requires passed or waived verification for see_it, try_it, and check_it';
  end if;

  insert into public.station_certifications (
    certification_code,
    operator_employee_code,
    site_code,
    station_code,
    runtime_key,
    release_projection_id,
    certification_status,
    issued_by,
    issued_at,
    valid_from,
    valid_until,
    requirements_snapshot,
    source_verification_ids
  )
  values (
    p_certification_code,
    p_operator_employee_code,
    p_site_code,
    p_station_code,
    p_runtime_key,
    p_release_projection_id,
    'active',
    v_actor,
    timezone('utc', now()),
    p_valid_from,
    p_valid_until,
    coalesce(p_requirements_snapshot, '{}'::jsonb),
    coalesce(p_source_verification_ids, '{}')
  )
  returning id into v_certification_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'station_certification',
    v_certification_id,
    'station_certification_issued',
    v_actor,
    jsonb_build_object(
      'operator_employee_code', p_operator_employee_code,
      'site_code', p_site_code,
      'station_code', p_station_code,
      'source_verification_count', cardinality(coalesce(p_source_verification_ids, '{}'))
    )
  );

  return v_certification_id;
end;
$$;

create or replace function public.authorize_station_login(
  p_operator_employee_code text,
  p_site_code text,
  p_station_code text
)
returns table (
  is_authorized boolean,
  certification_id uuid,
  reason text,
  valid_until timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (
    public.is_governance_role()
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
    )
    or (
      public.is_current_employee(p_operator_employee_code)
      and public.has_site_access(p_site_code)
    )
  ) then
    raise exception 'current actor is not allowed to authorize station login for site %', p_site_code;
  end if;

  return query
  select
    true,
    sc.id,
    'authorized'::text,
    sc.valid_until
  from public.station_certifications sc
  where sc.operator_employee_code = p_operator_employee_code
    and sc.site_code = p_site_code
    and sc.station_code = p_station_code
    and sc.certification_status = 'active'
    and (sc.valid_until is null or sc.valid_until >= timezone('utc', now()))
  order by sc.issued_at desc nulls last, sc.id desc
  limit 1;

  if not found then
    return query
    select false, null::uuid, 'no_active_certification'::text, null::timestamptz;
  end if;
end;
$$;

create or replace function public.record_dispatch_handover(
  p_order_reference text,
  p_site_code text,
  p_menu_key text,
  p_runtime_key text,
  p_batch_id uuid,
  p_handover_status public.dispatch_handover_status,
  p_release_projection_id uuid default null,
  p_rider_reference text default null,
  p_packaging_type text default null,
  p_seal_check public.measure_pass_fail default 'na',
  p_final_temp_c numeric default null,
  p_dispatch_window_min integer default null,
  p_delay_minutes integer default null,
  p_delay_reason text default null,
  p_handover_evidence_uri text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
  v_batch_site_code text;
  v_batch_release_projection_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_record_dispatch_handover_for_site(p_site_code) then
    raise exception 'current actor is not allowed to record dispatch handover for site %', p_site_code;
  end if;

  select site_code, release_projection_id
  into v_batch_site_code, v_batch_release_projection_id
  from public.production_batches
  where id = p_batch_id;

  if not found then
    raise exception 'production batch % not found', p_batch_id;
  end if;

  if v_batch_site_code <> p_site_code then
    raise exception 'dispatch handover site % does not match batch site %', p_site_code, v_batch_site_code;
  end if;

  if p_handover_status = 'delayed' and p_delay_reason is null then
    raise exception 'delay reason is required when handover status is delayed';
  end if;

  insert into public.dispatch_handover_events (
    order_reference,
    site_code,
    menu_key,
    runtime_key,
    batch_id,
    release_projection_id,
    handover_status,
    rider_reference,
    packaging_type,
    seal_check,
    final_temp_c,
    dispatch_window_min,
    delay_minutes,
    delay_reason,
    handover_evidence_uri,
    recorded_by,
    recorded_at,
    notes
  )
  values (
    p_order_reference,
    p_site_code,
    p_menu_key,
    p_runtime_key,
    p_batch_id,
    coalesce(p_release_projection_id, v_batch_release_projection_id),
    p_handover_status,
    p_rider_reference,
    p_packaging_type,
    p_seal_check,
    p_final_temp_c,
    p_dispatch_window_min,
    p_delay_minutes,
    p_delay_reason,
    p_handover_evidence_uri,
    v_actor,
    timezone('utc', now()),
    p_notes
  )
  returning id into v_event_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'dispatch_handover_event',
    v_event_id,
    'dispatch_handover_recorded',
    v_actor,
    jsonb_build_object(
      'order_reference', p_order_reference,
      'site_code', p_site_code,
      'menu_key', p_menu_key,
      'handover_status', p_handover_status,
      'delay_minutes', p_delay_minutes
    )
  );

  return v_event_id;
end;
$$;

alter table public.operational_override_requests enable row level security;
alter table public.training_verifications enable row level security;
alter table public.station_certifications enable row level security;
alter table public.dispatch_handover_events enable row level security;

revoke all on function public.request_operational_override(text, text, text, text, public.operational_override_scope, text, text, uuid, uuid, public.risk_level, jsonb, text, timestamptz, timestamptz, text) from public;
revoke all on function public.approve_operational_override_request(uuid, boolean, text, boolean) from public;
revoke all on function public.record_training_verification(text, text, text, text, public.training_verification_step, public.training_verification_status, text, uuid, numeric, numeric, text, jsonb, text, timestamptz) from public;
revoke all on function public.issue_station_certification(text, text, text, text, uuid, text, uuid[], timestamptz, timestamptz, jsonb) from public;
revoke all on function public.authorize_station_login(text, text, text) from public;
revoke all on function public.record_dispatch_handover(text, text, text, text, uuid, public.dispatch_handover_status, uuid, text, text, public.measure_pass_fail, numeric, integer, integer, text, text, text) from public;

grant execute on function public.request_operational_override(text, text, text, text, public.operational_override_scope, text, text, uuid, uuid, public.risk_level, jsonb, text, timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function public.approve_operational_override_request(uuid, boolean, text, boolean) to authenticated, service_role;
grant execute on function public.record_training_verification(text, text, text, text, public.training_verification_step, public.training_verification_status, text, uuid, numeric, numeric, text, jsonb, text, timestamptz) to authenticated, service_role;
grant execute on function public.issue_station_certification(text, text, text, text, uuid, text, uuid[], timestamptz, timestamptz, jsonb) to authenticated, service_role;
grant execute on function public.authorize_station_login(text, text, text) to authenticated, service_role;
grant execute on function public.record_dispatch_handover(text, text, text, text, uuid, public.dispatch_handover_status, uuid, text, text, public.measure_pass_fail, numeric, integer, integer, text, text, text) to authenticated, service_role;

create policy operational_override_requests_site_or_governance_read_authenticated
  on public.operational_override_requests
  for select
  to authenticated
  using (
    public.is_governance_role()
    or (
      public.has_site_access(site_code)
      and (
        public.has_any_app_role(array['branch_manager'])
        or request_status = 'active'
      )
    )
  );

create policy training_verifications_site_self_or_governance_read_authenticated
  on public.training_verifications
  for select
  to authenticated
  using (
    public.is_governance_role()
    or (
      public.can_manage_training_verification_for_site(site_code)
    )
    or (
      public.is_current_employee(operator_employee_code)
      and public.has_site_access(site_code)
    )
  );

create policy station_certifications_site_self_or_governance_read_authenticated
  on public.station_certifications
  for select
  to authenticated
  using (
    public.is_governance_role()
    or (
      public.can_manage_station_certification_for_site(site_code)
    )
    or (
      public.is_current_employee(operator_employee_code)
      and public.has_site_access(site_code)
    )
  );

create policy dispatch_handover_events_site_or_governance_read_authenticated
  on public.dispatch_handover_events
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(site_code)
  );

comment on function public.current_capabilities()
  is 'Returns JWT app capabilities from auth.jwt().app_metadata.capabilities for phase-2 franchise execution guards.';

comment on function public.current_employee_code()
  is 'Returns the employee_code claim from JWT app_metadata for self-scope station and training access checks.';

comment on function public.request_operational_override(text, text, text, text, public.operational_override_scope, text, text, uuid, uuid, public.risk_level, jsonb, text, timestamptz, timestamptz, text)
  is 'Creates and submits a low/medium-risk site-scoped operational override request with audit logging.';

comment on function public.approve_operational_override_request(uuid, boolean, text, boolean)
  is 'Approves, activates, or rejects an operational override request under site/governance policy.';

comment on function public.record_training_verification(text, text, text, text, public.training_verification_step, public.training_verification_status, text, uuid, numeric, numeric, text, jsonb, text, timestamptz)
  is 'Records a See it / Try it / Check it verification event for an operator at a site/station.';

comment on function public.issue_station_certification(text, text, text, text, uuid, text, uuid[], timestamptz, timestamptz, jsonb)
  is 'Issues an active station certification after validating required training verification steps.';

comment on function public.authorize_station_login(text, text, text)
  is 'Returns whether an operator currently has an active station certification for a given site/station.';

comment on function public.record_dispatch_handover(text, text, text, text, uuid, public.dispatch_handover_status, uuid, text, text, public.measure_pass_fail, numeric, integer, integer, text, text, text)
  is 'Stores append-only dispatch handover evidence including final temp, seal check, rider reference, and delay data.';