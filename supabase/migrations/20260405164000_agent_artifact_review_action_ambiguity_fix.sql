-- Agent Artifact Review Action Ambiguity Fix
-- Depends on:
--   20260404155000_agent_artifact_review_action.sql

create or replace function public.review_agent_artifact(
  p_artifact_id uuid,
  p_review_status public.agent_artifact_status,
  p_review_notes text default null
)
returns table (
  artifact_id uuid,
  artifact_status public.agent_artifact_status,
  reviewed_by text,
  reviewed_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.agent_artifact_status;
  v_actor text := public.resolve_actor('system');
  v_reviewed_at timestamptz := timezone('utc', now());
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to review agent artifacts';
  end if;

  if p_review_status not in ('approved', 'rejected') then
    raise exception 'review_agent_artifact only accepts approved or rejected status, got %', p_review_status;
  end if;

  select aa.artifact_status
  into v_current_status
  from public.agent_artifacts as aa
  where aa.id = p_artifact_id
  for update of aa;

  if not found then
    raise exception 'agent artifact % not found', p_artifact_id;
  end if;

  if v_current_status in ('emitted', 'superseded') then
    raise exception 'agent artifact % cannot transition from status %', p_artifact_id, v_current_status;
  end if;

  update public.agent_artifacts
  set
    artifact_status = p_review_status,
    review_notes = p_review_notes,
    reviewed_by = v_actor,
    reviewed_at = v_reviewed_at
  where id = p_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_artifact',
    p_artifact_id,
    'agent_artifact_reviewed',
    v_actor,
    jsonb_build_object(
      'previous_status', v_current_status,
      'next_status', p_review_status,
      'review_notes', p_review_notes
    )
  );

  return query
  select p_artifact_id, p_review_status, v_actor, v_reviewed_at;
end;
$$;