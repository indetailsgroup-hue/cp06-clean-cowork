-- Agent Artifact Review Action
-- Depends on:
--   20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql
--   20260404154000_agent_artifact_promotion_dispatch.sql

alter table public.agent_artifacts
  add column if not exists review_notes text,
  add column if not exists reviewed_by text,
  add column if not exists reviewed_at timestamptz;

alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_review_actor_check;

alter table public.agent_artifacts
  add constraint agent_artifacts_review_actor_check
  check (reviewed_at is null or reviewed_by is not null);

create index if not exists ix_agent_artifacts_review_status
  on public.agent_artifacts (artifact_status, reviewed_at desc, created_at desc);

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

  select artifact_status
  into v_current_status
  from public.agent_artifacts
  where id = p_artifact_id
  for update;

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

revoke all on function public.review_agent_artifact(uuid, public.agent_artifact_status, text) from public;

grant execute on function public.review_agent_artifact(uuid, public.agent_artifact_status, text) to authenticated, service_role;

comment on function public.review_agent_artifact(uuid, public.agent_artifact_status, text)
  is 'Approves or rejects a non-emitted agent artifact, storing review actor/notes for later promotion audit.';