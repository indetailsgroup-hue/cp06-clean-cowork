-- Agent Artifact Review-Task Promotion Package-ID Fix
-- Depends on:
--   20260404156000_agent_artifact_review_task_promotion.sql
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql
--   20260404155000_agent_artifact_review_action.sql

create or replace function public.promote_agent_artifact_to_review_task_decision(
  p_artifact_id uuid,
  p_task_id uuid,
  p_decision public.review_decision,
  p_review_notes text default null,
  p_blocking_issues jsonb default '[]'::jsonb
)
returns table (
  artifact_id uuid,
  task_id uuid,
  package_id uuid,
  review_decision public.review_decision,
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
  v_linked_entity_type text;
  v_linked_entity_id uuid;
  v_workflow_package_id uuid;
  v_task_package_id uuid;
  v_task_decision public.review_decision;
  v_effective_notes text;
  v_effective_blocking_issues jsonb;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to promote agent artifacts into review tasks';
  end if;

  if jsonb_typeof(coalesce(p_blocking_issues, '[]'::jsonb)) <> 'array' then
    raise exception 'blocking issues payload must be a json array';
  end if;

  select
    aa.workflow_id,
    aa.artifact_type,
    aa.artifact_status,
    aa.artifact_title,
    aa.artifact_payload,
    aa.linked_entity_type,
    aa.linked_entity_id,
    aw.package_id
  into
    v_workflow_id,
    v_artifact_type,
    v_current_artifact_status,
    v_artifact_title,
    v_artifact_payload,
    v_linked_entity_type,
    v_linked_entity_id,
    v_workflow_package_id
  from public.agent_artifacts aa
  join public.agent_workflows aw on aw.id = aa.workflow_id
  where aa.id = p_artifact_id
  for update of aa, aw;

  if not found then
    raise exception 'agent artifact % not found', p_artifact_id;
  end if;

  if v_artifact_type <> 'review_packet' then
    raise exception 'promote_agent_artifact_to_review_task_decision only accepts review_packet artifacts, got %', v_artifact_type;
  end if;

  if v_current_artifact_status in ('rejected', 'superseded') then
    raise exception 'agent artifact % cannot be promoted from status %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_current_artifact_status = 'emitted' then
    if v_linked_entity_type = 'review_task' and v_linked_entity_id = p_task_id then
      select rt.package_id, rt.decision
      into v_task_package_id, v_task_decision
      from public.review_tasks rt
      where rt.id = p_task_id;

      if not found then
        raise exception 'review task % linked from emitted artifact % no longer exists', p_task_id, p_artifact_id;
      end if;

      return query
      select p_artifact_id, p_task_id, v_task_package_id, v_task_decision, v_current_artifact_status;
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

  select review_tasks.package_id
  into v_task_package_id
  from public.review_tasks
  where id = p_task_id
  for update;

  if not found then
    raise exception 'review task % not found', p_task_id;
  end if;

  if v_workflow_package_id is not null and v_task_package_id <> v_workflow_package_id then
    raise exception 'review task % belongs to package %, but workflow is scoped to package %', p_task_id, v_task_package_id, v_workflow_package_id;
  end if;

  v_effective_notes := coalesce(
    nullif(p_review_notes, ''),
    nullif(v_artifact_payload ->> 'review_notes', ''),
    nullif(v_artifact_title, ''),
    'Promoted from agent artifact ' || p_artifact_id::text
  );

  v_effective_blocking_issues := case
    when jsonb_array_length(coalesce(p_blocking_issues, '[]'::jsonb)) > 0 then coalesce(p_blocking_issues, '[]'::jsonb)
    when jsonb_typeof(v_artifact_payload -> 'blocking_issues') = 'array' then v_artifact_payload -> 'blocking_issues'
    else '[]'::jsonb
  end;

  perform public.submit_review_task_decision(
    p_task_id => p_task_id,
    p_decision => p_decision,
    p_review_notes => v_effective_notes,
    p_blocking_issues => v_effective_blocking_issues
  );

  update public.agent_artifacts
  set
    artifact_status = 'emitted',
    linked_entity_type = 'review_task',
    linked_entity_id = p_task_id
  where id = p_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_artifact',
    p_artifact_id,
    'agent_artifact_promoted_to_review_task',
    v_actor,
    jsonb_build_object(
      'workflow_id', v_workflow_id,
      'task_id', p_task_id,
      'package_id', v_task_package_id,
      'decision', p_decision
    )
  );

  return query
  select p_artifact_id, p_task_id, v_task_package_id, p_decision, 'emitted'::public.agent_artifact_status;
end;
$$;

revoke all on function public.promote_agent_artifact_to_review_task_decision(uuid, uuid, public.review_decision, text, jsonb) from public;

grant execute on function public.promote_agent_artifact_to_review_task_decision(uuid, uuid, public.review_decision, text, jsonb) to authenticated, service_role;

comment on function public.promote_agent_artifact_to_review_task_decision(uuid, uuid, public.review_decision, text, jsonb)
  is 'Promotes an approved review_packet artifact into submit_review_task_decision(...), then marks the artifact as emitted and linked to the review_task.';