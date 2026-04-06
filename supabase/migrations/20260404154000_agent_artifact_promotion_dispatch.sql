-- Agent Artifact Promotion Dispatcher
-- Depends on:
--   20260404151000_franchise_execution_phase2_rpcs_and_rls.sql
--   20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql

create type public.agent_artifact_promotion_target as enum (
  'operational_override_request_request',
  'training_verification_record',
  'dispatch_handover_event_record'
);

create or replace function public.promote_agent_artifact_to_business_entity(
  p_artifact_id uuid,
  p_promotion_target public.agent_artifact_promotion_target,
  p_target_payload jsonb default '{}'::jsonb
)
returns table (
  artifact_id uuid,
  promoted_entity_type text,
  promoted_entity_id uuid,
  artifact_status public.agent_artifact_status
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workflow_id uuid;
  v_artifact_type public.agent_artifact_type;
  v_current_artifact_status public.agent_artifact_status;
  v_artifact_title text;
  v_artifact_payload jsonb;
  v_artifact_uri text;
  v_linked_entity_type text;
  v_linked_entity_id uuid;
  v_workflow_site_code text;
  v_workflow_runtime_key text;
  v_workflow_package_id uuid;
  v_workflow_release_projection_id uuid;
  v_workflow_production_batch_id uuid;
  v_payload jsonb;
  v_payload_site_code text;
  v_payload_runtime_key text;
  v_payload_package_id uuid;
  v_payload_release_projection_id uuid;
  v_payload_batch_id uuid;
  v_promoted_entity_type text;
  v_promoted_entity_id uuid;
  v_actor text := public.resolve_actor('system');
  v_effective_site_code text;
  v_effective_runtime_key text;
  v_effective_release_projection_id uuid;
  v_effective_batch_id uuid;
  v_generated_code text;
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to promote agent artifacts';
  end if;

  if jsonb_typeof(coalesce(p_target_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'promotion target payload must be a json object';
  end if;

  v_promoted_entity_type := case p_promotion_target
    when 'operational_override_request_request' then 'operational_override_request'
    when 'training_verification_record' then 'training_verification'
    when 'dispatch_handover_event_record' then 'dispatch_handover_event'
  end;

  select
    aa.workflow_id,
    aa.artifact_type,
    aa.artifact_status,
    aa.artifact_title,
    aa.artifact_payload,
    aa.artifact_uri,
    aa.linked_entity_type,
    aa.linked_entity_id,
    aw.site_code,
    aw.runtime_key,
    aw.package_id,
    aw.release_projection_id,
    aw.production_batch_id
  into
    v_workflow_id,
    v_artifact_type,
    v_current_artifact_status,
    v_artifact_title,
    v_artifact_payload,
    v_artifact_uri,
    v_linked_entity_type,
    v_linked_entity_id,
    v_workflow_site_code,
    v_workflow_runtime_key,
    v_workflow_package_id,
    v_workflow_release_projection_id,
    v_workflow_production_batch_id
  from public.agent_artifacts aa
  join public.agent_workflows aw on aw.id = aa.workflow_id
  where aa.id = p_artifact_id
  for update of aa, aw;

  if not found then
    raise exception 'agent artifact % not found', p_artifact_id;
  end if;

  if v_current_artifact_status in ('rejected', 'superseded') then
    raise exception 'agent artifact % cannot be promoted from status %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_current_artifact_status = 'emitted' then
    if v_linked_entity_type = v_promoted_entity_type and v_linked_entity_id is not null then
      return query
      select p_artifact_id, v_linked_entity_type, v_linked_entity_id, v_current_artifact_status;
      return;
    end if;

    raise exception 'agent artifact % is already emitted to % (%)', p_artifact_id, v_linked_entity_type, v_linked_entity_id;
  end if;

  if v_current_artifact_status <> 'approved' then
    raise exception 'agent artifact % must be approved before promotion; current status is %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_linked_entity_type is not null or v_linked_entity_id is not null then
    raise exception 'agent artifact % is already linked to % (%)', p_artifact_id, v_linked_entity_type, v_linked_entity_id;
  end if;

  v_payload := coalesce(v_artifact_payload, '{}'::jsonb) || coalesce(p_target_payload, '{}'::jsonb);

  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'merged promotion payload must be a json object';
  end if;

  v_payload_site_code := nullif(v_payload ->> 'site_code', '');
  v_payload_runtime_key := nullif(v_payload ->> 'runtime_key', '');
  v_payload_package_id := nullif(v_payload ->> 'package_id', '')::uuid;
  v_payload_release_projection_id := nullif(v_payload ->> 'release_projection_id', '')::uuid;
  v_payload_batch_id := nullif(v_payload ->> 'batch_id', '')::uuid;

  if v_payload_site_code is not null and v_workflow_site_code is not null and v_payload_site_code <> v_workflow_site_code then
    raise exception 'promotion site_code % does not match workflow site_code %', v_payload_site_code, v_workflow_site_code;
  end if;

  if v_payload_runtime_key is not null and v_workflow_runtime_key is not null and v_payload_runtime_key <> v_workflow_runtime_key then
    raise exception 'promotion runtime_key % does not match workflow runtime_key %', v_payload_runtime_key, v_workflow_runtime_key;
  end if;

  if v_payload_package_id is not null and v_workflow_package_id is not null and v_payload_package_id <> v_workflow_package_id then
    raise exception 'promotion package_id % does not match workflow package_id %', v_payload_package_id, v_workflow_package_id;
  end if;

  if v_payload_release_projection_id is not null
    and v_workflow_release_projection_id is not null
    and v_payload_release_projection_id <> v_workflow_release_projection_id then
    raise exception 'promotion release_projection_id % does not match workflow release_projection_id %', v_payload_release_projection_id, v_workflow_release_projection_id;
  end if;

  if v_payload_batch_id is not null and v_workflow_production_batch_id is not null and v_payload_batch_id <> v_workflow_production_batch_id then
    raise exception 'promotion batch_id % does not match workflow production_batch_id %', v_payload_batch_id, v_workflow_production_batch_id;
  end if;

  case p_promotion_target
    when 'operational_override_request_request' then
      if v_artifact_type <> 'override_packet' then
        raise exception 'promotion target % only accepts override_packet artifacts, got %', p_promotion_target, v_artifact_type;
      end if;

      v_effective_site_code := coalesce(v_payload_site_code, v_workflow_site_code);
      v_effective_runtime_key := coalesce(v_payload_runtime_key, v_workflow_runtime_key);

      if v_effective_site_code is null then
        raise exception 'promotion target % requires site_code in workflow or payload', p_promotion_target;
      end if;

      v_generated_code := coalesce(
        nullif(v_payload ->> 'override_code', ''),
        'OVR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
      );

      v_promoted_entity_id := public.request_operational_override(
        p_override_code => v_generated_code,
        p_site_code => v_effective_site_code,
        p_request_type => coalesce(nullif(v_payload ->> 'request_type', ''), 'agent_override'),
        p_title => coalesce(nullif(v_payload ->> 'title', ''), nullif(v_artifact_title, ''), 'Promoted agent override packet'),
        p_target_scope => coalesce(nullif(v_payload ->> 'target_scope', '')::public.operational_override_scope, 'site_only'::public.operational_override_scope),
        p_target_key => nullif(v_payload ->> 'target_key', ''),
        p_runtime_key => v_effective_runtime_key,
        p_release_projection_id => coalesce(v_payload_release_projection_id, v_workflow_release_projection_id),
        p_package_id => coalesce(v_payload_package_id, v_workflow_package_id),
        p_risk_level => coalesce(nullif(v_payload ->> 'risk_level', '')::public.risk_level, 'low'::public.risk_level),
        p_requested_adjustment => coalesce(v_payload -> 'requested_adjustment', '{}'::jsonb),
        p_justification => coalesce(nullif(v_payload ->> 'justification', ''), 'Promoted from agent artifact ' || p_artifact_id::text),
        p_effective_from => coalesce(nullif(v_payload ->> 'effective_from', '')::timestamptz, timezone('utc', now())),
        p_effective_until => coalesce(nullif(v_payload ->> 'effective_until', '')::timestamptz, timezone('utc', now()) + interval '4 hours'),
        p_evidence_uri => coalesce(nullif(v_payload ->> 'evidence_uri', ''), v_artifact_uri)
      );

      update public.agent_workflows
      set override_request_id = coalesce(override_request_id, v_promoted_entity_id)
      where id = v_workflow_id;

    when 'training_verification_record' then
      if v_artifact_type <> 'training_packet' then
        raise exception 'promotion target % only accepts training_packet artifacts, got %', p_promotion_target, v_artifact_type;
      end if;

      v_effective_site_code := coalesce(v_payload_site_code, v_workflow_site_code);
      v_effective_runtime_key := coalesce(v_payload_runtime_key, v_workflow_runtime_key);

      if v_effective_site_code is null then
        raise exception 'promotion target % requires site_code in workflow or payload', p_promotion_target;
      end if;

      if nullif(v_payload ->> 'operator_employee_code', '') is null then
        raise exception 'promotion target % requires operator_employee_code', p_promotion_target;
      end if;

      if nullif(v_payload ->> 'station_code', '') is null then
        raise exception 'promotion target % requires station_code', p_promotion_target;
      end if;

      if nullif(v_payload ->> 'training_step', '') is null then
        raise exception 'promotion target % requires training_step', p_promotion_target;
      end if;

      v_generated_code := coalesce(
        nullif(v_payload ->> 'verification_code', ''),
        'TRN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
      );

      v_promoted_entity_id := public.record_training_verification(
        p_verification_code => v_generated_code,
        p_operator_employee_code => nullif(v_payload ->> 'operator_employee_code', ''),
        p_site_code => v_effective_site_code,
        p_station_code => nullif(v_payload ->> 'station_code', ''),
        p_training_step => nullif(v_payload ->> 'training_step', '')::public.training_verification_step,
        p_verification_status => coalesce(nullif(v_payload ->> 'verification_status', '')::public.training_verification_status, 'pending'::public.training_verification_status),
        p_runtime_key => v_effective_runtime_key,
        p_release_projection_id => coalesce(v_payload_release_projection_id, v_workflow_release_projection_id),
        p_quiz_score => nullif(v_payload ->> 'quiz_score', '')::numeric,
        p_target_score => nullif(v_payload ->> 'target_score', '')::numeric,
        p_evidence_uri => coalesce(nullif(v_payload ->> 'evidence_uri', ''), v_artifact_uri),
        p_sensor_payload => coalesce(v_payload -> 'sensor_payload', '{}'::jsonb),
        p_review_notes => coalesce(nullif(v_payload ->> 'review_notes', ''), 'Promoted from agent artifact ' || p_artifact_id::text),
        p_expires_at => nullif(v_payload ->> 'expires_at', '')::timestamptz
      );

      update public.agent_workflows
      set training_verification_id = coalesce(training_verification_id, v_promoted_entity_id)
      where id = v_workflow_id;

    when 'dispatch_handover_event_record' then
      if v_artifact_type <> 'handover_report' then
        raise exception 'promotion target % only accepts handover_report artifacts, got %', p_promotion_target, v_artifact_type;
      end if;

      v_effective_site_code := coalesce(v_payload_site_code, v_workflow_site_code);
      v_effective_runtime_key := coalesce(v_payload_runtime_key, v_workflow_runtime_key);
      v_effective_release_projection_id := coalesce(v_payload_release_projection_id, v_workflow_release_projection_id);
      v_effective_batch_id := coalesce(v_payload_batch_id, v_workflow_production_batch_id);

      if v_effective_site_code is null then
        raise exception 'promotion target % requires site_code in workflow or payload', p_promotion_target;
      end if;

      if v_effective_runtime_key is null then
        raise exception 'promotion target % requires runtime_key in workflow or payload', p_promotion_target;
      end if;

      if v_effective_batch_id is null then
        raise exception 'promotion target % requires batch_id in workflow or payload', p_promotion_target;
      end if;

      if nullif(v_payload ->> 'order_reference', '') is null then
        raise exception 'promotion target % requires order_reference', p_promotion_target;
      end if;

      if nullif(v_payload ->> 'menu_key', '') is null then
        raise exception 'promotion target % requires menu_key', p_promotion_target;
      end if;

      v_promoted_entity_id := public.record_dispatch_handover(
        p_order_reference => nullif(v_payload ->> 'order_reference', ''),
        p_site_code => v_effective_site_code,
        p_menu_key => nullif(v_payload ->> 'menu_key', ''),
        p_runtime_key => v_effective_runtime_key,
        p_batch_id => v_effective_batch_id,
        p_handover_status => coalesce(nullif(v_payload ->> 'handover_status', '')::public.dispatch_handover_status, 'prepared'::public.dispatch_handover_status),
        p_release_projection_id => v_effective_release_projection_id,
        p_rider_reference => nullif(v_payload ->> 'rider_reference', ''),
        p_packaging_type => nullif(v_payload ->> 'packaging_type', ''),
        p_seal_check => coalesce(nullif(v_payload ->> 'seal_check', '')::public.measure_pass_fail, 'na'::public.measure_pass_fail),
        p_final_temp_c => nullif(v_payload ->> 'final_temp_c', '')::numeric,
        p_dispatch_window_min => nullif(v_payload ->> 'dispatch_window_min', '')::integer,
        p_delay_minutes => nullif(v_payload ->> 'delay_minutes', '')::integer,
        p_delay_reason => nullif(v_payload ->> 'delay_reason', ''),
        p_handover_evidence_uri => coalesce(nullif(v_payload ->> 'handover_evidence_uri', ''), v_artifact_uri),
        p_notes => coalesce(nullif(v_payload ->> 'notes', ''), 'Promoted from agent artifact ' || p_artifact_id::text)
      );

      update public.agent_workflows
      set dispatch_handover_event_id = coalesce(dispatch_handover_event_id, v_promoted_entity_id)
      where id = v_workflow_id;
  end case;

  update public.agent_artifacts
  set
    artifact_status = 'emitted',
    linked_entity_type = v_promoted_entity_type,
    linked_entity_id = v_promoted_entity_id
  where id = p_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_artifact',
    p_artifact_id,
    'agent_artifact_promoted',
    v_actor,
    jsonb_build_object(
      'workflow_id', v_workflow_id,
      'promotion_target', p_promotion_target,
      'artifact_type', v_artifact_type,
      'promoted_entity_type', v_promoted_entity_type,
      'promoted_entity_id', v_promoted_entity_id
    )
  );

  return query
  select p_artifact_id, v_promoted_entity_type, v_promoted_entity_id, 'emitted'::public.agent_artifact_status;
end;
$$;

revoke all on function public.promote_agent_artifact_to_business_entity(uuid, public.agent_artifact_promotion_target, jsonb) from public;

grant execute on function public.promote_agent_artifact_to_business_entity(uuid, public.agent_artifact_promotion_target, jsonb) to authenticated, service_role;

comment on function public.promote_agent_artifact_to_business_entity(uuid, public.agent_artifact_promotion_target, jsonb)
  is 'Promotes an approved agent artifact into a governed business-layer RPC for override requests, training verification records, or dispatch handover events, then marks the artifact as emitted and linked.';