-- Agent Artifact Release-Projection Activation Bridge
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql
--   20260404155000_agent_artifact_review_action.sql

create or replace function public.promote_agent_artifact_to_release_projection_activation(
  p_artifact_id uuid,
  p_projection_id uuid default null,
  p_allow_high_risk boolean default false
)
returns table (
  artifact_id uuid,
  projection_id uuid,
  runtime_key text,
  release_status public.release_status,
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
  v_linked_entity_type text;
  v_linked_entity_id uuid;
  v_workflow_runtime_key text;
  v_workflow_package_id uuid;
  v_workflow_release_projection_id uuid;
  v_effective_projection_id uuid;
  v_projection_runtime_key text;
  v_projection_package_id uuid;
  v_projection_status public.release_status;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to promote agent artifacts into release activation';
  end if;

  select
    aa.workflow_id,
    aa.artifact_type,
    aa.artifact_status,
    aa.linked_entity_type,
    aa.linked_entity_id,
    aw.runtime_key,
    aw.package_id,
    aw.release_projection_id
  into
    v_workflow_id,
    v_artifact_type,
    v_current_artifact_status,
    v_linked_entity_type,
    v_linked_entity_id,
    v_workflow_runtime_key,
    v_workflow_package_id,
    v_workflow_release_projection_id
  from public.agent_artifacts aa
  join public.agent_workflows aw on aw.id = aa.workflow_id
  where aa.id = p_artifact_id
  for update of aa, aw;

  if not found then
    raise exception 'agent artifact % not found', p_artifact_id;
  end if;

  if v_artifact_type not in ('runtime_patch', 'validation_report') then
    raise exception 'promote_agent_artifact_to_release_projection_activation only accepts runtime_patch or validation_report artifacts, got %', v_artifact_type;
  end if;

  v_effective_projection_id := coalesce(p_projection_id, v_workflow_release_projection_id, v_linked_entity_id);

  if v_current_artifact_status = 'emitted' then
    if v_linked_entity_type = 'release_projection'
      and v_effective_projection_id is not null
      and v_linked_entity_id = v_effective_projection_id then
      select rp.runtime_key, rp.release_status
      into v_projection_runtime_key, v_projection_status
      from public.release_projections rp
      where rp.id = v_linked_entity_id;

      if not found then
        raise exception 'release projection % linked from emitted artifact % no longer exists', v_linked_entity_id, p_artifact_id;
      end if;

      return query
      select p_artifact_id, v_linked_entity_id, v_projection_runtime_key, v_projection_status, v_current_artifact_status;
      return;
    end if;

    raise exception 'agent artifact % is already emitted to % (%)', p_artifact_id, v_linked_entity_type, v_linked_entity_id;
  end if;

  if v_current_artifact_status in ('rejected', 'superseded') then
    raise exception 'agent artifact % cannot be promoted from status %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_current_artifact_status <> 'approved' then
    raise exception 'agent artifact % must be approved before promotion; current status is %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_linked_entity_type is not null or v_linked_entity_id is not null then
    raise exception 'agent artifact % is already linked to % (%)', p_artifact_id, v_linked_entity_type, v_linked_entity_id;
  end if;

  if v_effective_projection_id is null then
    raise exception 'release projection promotion requires projection_id in workflow or payload';
  end if;

  if p_projection_id is not null
    and v_workflow_release_projection_id is not null
    and p_projection_id <> v_workflow_release_projection_id then
    raise exception 'promotion projection_id % does not match workflow release_projection_id %', p_projection_id, v_workflow_release_projection_id;
  end if;

  select rp.runtime_key, rp.package_id, rp.release_status
  into v_projection_runtime_key, v_projection_package_id, v_projection_status
  from public.release_projections rp
  where rp.id = v_effective_projection_id
  for update;

  if not found then
    raise exception 'release projection % not found', v_effective_projection_id;
  end if;

  if v_workflow_runtime_key is not null and v_projection_runtime_key <> v_workflow_runtime_key then
    raise exception 'promotion release projection runtime_key % does not match workflow runtime_key %', v_projection_runtime_key, v_workflow_runtime_key;
  end if;

  if v_workflow_package_id is not null and v_projection_package_id <> v_workflow_package_id then
    raise exception 'promotion release projection package_id % does not match workflow package_id %', v_projection_package_id, v_workflow_package_id;
  end if;

  perform public.activate_release_projection(v_effective_projection_id, v_actor, p_allow_high_risk);

  select rp.runtime_key, rp.release_status
  into v_projection_runtime_key, v_projection_status
  from public.release_projections rp
  where rp.id = v_effective_projection_id;

  update public.agent_workflows
  set release_projection_id = coalesce(release_projection_id, v_effective_projection_id)
  where id = v_workflow_id;

  update public.agent_artifacts
  set
    artifact_status = 'emitted',
    linked_entity_type = 'release_projection',
    linked_entity_id = v_effective_projection_id
  where id = p_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_artifact',
    p_artifact_id,
    'agent_artifact_promoted_to_release_projection',
    v_actor,
    jsonb_build_object(
      'workflow_id', v_workflow_id,
      'projection_id', v_effective_projection_id,
      'runtime_key', v_projection_runtime_key,
      'allow_high_risk', p_allow_high_risk
    )
  );

  return query
  select p_artifact_id, v_effective_projection_id, v_projection_runtime_key, v_projection_status, 'emitted'::public.agent_artifact_status;
end;
$$;

revoke all on function public.promote_agent_artifact_to_release_projection_activation(uuid, uuid, boolean) from public;

grant execute on function public.promote_agent_artifact_to_release_projection_activation(uuid, uuid, boolean) to authenticated, service_role;

comment on function public.promote_agent_artifact_to_release_projection_activation(uuid, uuid, boolean)
  is 'Promotes an approved runtime_patch or validation_report artifact into activate_release_projection(...), then marks the artifact as emitted and linked to the target release_projection.';