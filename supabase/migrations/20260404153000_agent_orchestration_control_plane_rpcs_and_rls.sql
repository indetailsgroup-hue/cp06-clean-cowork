-- Agent Orchestration Control Plane RPCs and RLS
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql
--   20260404151000_franchise_execution_phase2_rpcs_and_rls.sql
--   20260404152000_agent_orchestration_control_plane_foundation.sql

create or replace function public.can_view_agent_workflow(
  p_requested_by text,
  p_site_code text
)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      p_requested_by is not null
      and nullif(public.resolve_actor(''), '') is not null
      and p_requested_by = public.resolve_actor('')
    )
    or (
      p_site_code is not null
      and public.has_site_access(p_site_code)
    );
$$;

create or replace function public.can_start_agent_workflow(
  p_site_code text
)
returns boolean
language sql
stable
as $$
  select public.is_governance_role()
    or (
      p_site_code is not null
      and public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
    );
$$;

create or replace function public.can_operate_agent_control_plane()
returns boolean
language sql
stable
as $$
  select public.is_governance_role();
$$;

create or replace function public.start_agent_workflow(
  p_workflow_code text,
  p_workflow_type text,
  p_request_summary text,
  p_request_payload jsonb default '{}'::jsonb,
  p_site_code text default null,
  p_runtime_key text default null,
  p_package_id uuid default null,
  p_release_projection_id uuid default null,
  p_production_batch_id uuid default null,
  p_override_request_id uuid default null,
  p_training_verification_id uuid default null,
  p_station_certification_id uuid default null,
  p_dispatch_handover_event_id uuid default null,
  p_owning_role text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workflow_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_start_agent_workflow(p_site_code) then
    raise exception 'current actor is not allowed to start agent workflow for site %', p_site_code;
  end if;

  if jsonb_typeof(coalesce(p_request_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'agent workflow request payload must be a json object';
  end if;

  insert into public.agent_workflows (
    workflow_code,
    workflow_type,
    request_summary,
    request_payload,
    workflow_status,
    requested_by,
    owning_role,
    site_code,
    runtime_key,
    package_id,
    release_projection_id,
    production_batch_id,
    override_request_id,
    training_verification_id,
    station_certification_id,
    dispatch_handover_event_id,
    started_at
  )
  values (
    p_workflow_code,
    p_workflow_type,
    p_request_summary,
    coalesce(p_request_payload, '{}'::jsonb),
    'queued',
    v_actor,
    p_owning_role,
    p_site_code,
    p_runtime_key,
    p_package_id,
    p_release_projection_id,
    p_production_batch_id,
    p_override_request_id,
    p_training_verification_id,
    p_station_certification_id,
    p_dispatch_handover_event_id,
    timezone('utc', now())
  )
  returning id into v_workflow_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_workflow',
    v_workflow_id,
    'agent_workflow_started',
    v_actor,
    jsonb_build_object(
      'workflow_code', p_workflow_code,
      'workflow_type', p_workflow_type,
      'site_code', p_site_code,
      'runtime_key', p_runtime_key
    )
  );

  return v_workflow_id;
end;
$$;

create or replace function public.queue_agent_run(
  p_workflow_id uuid,
  p_agent_key text,
  p_input_summary text default '',
  p_input_payload jsonb default '{}'::jsonb,
  p_parent_run_id uuid default null,
  p_model_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workflow_status public.agent_workflow_status;
  v_agent_definition_id uuid;
  v_run_id uuid;
  v_run_sequence integer;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to queue agent runs';
  end if;

  if jsonb_typeof(coalesce(p_input_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'agent run input payload must be a json object';
  end if;

  select workflow_status
  into v_workflow_status
  from public.agent_workflows
  where id = p_workflow_id
  for update;

  if not found then
    raise exception 'agent workflow % not found', p_workflow_id;
  end if;

  if v_workflow_status in ('completed', 'failed', 'cancelled', 'archived') then
    raise exception 'agent workflow % cannot queue new runs from status %', p_workflow_id, v_workflow_status;
  end if;

  if p_parent_run_id is not null and not exists (
    select 1
    from public.agent_runs
    where id = p_parent_run_id
      and workflow_id = p_workflow_id
  ) then
    raise exception 'parent run % does not belong to workflow %', p_parent_run_id, p_workflow_id;
  end if;

  select id
  into v_agent_definition_id
  from public.agent_definitions
  where agent_key = p_agent_key
    and is_active = true;

  if not found then
    raise exception 'agent definition % not found or inactive', p_agent_key;
  end if;

  select coalesce(max(run_sequence), 0) + 1
  into v_run_sequence
  from public.agent_runs
  where workflow_id = p_workflow_id;

  insert into public.agent_runs (
    workflow_id,
    parent_run_id,
    agent_definition_id,
    agent_key,
    run_sequence,
    run_status,
    triggered_by,
    input_summary,
    input_payload,
    model_name,
    started_at
  )
  values (
    p_workflow_id,
    p_parent_run_id,
    v_agent_definition_id,
    p_agent_key,
    v_run_sequence,
    'queued',
    v_actor,
    p_input_summary,
    coalesce(p_input_payload, '{}'::jsonb),
    p_model_name,
    timezone('utc', now())
  )
  returning id into v_run_id;

  update public.agent_workflows
  set
    workflow_status = 'running',
    started_at = coalesce(started_at, timezone('utc', now()))
  where id = p_workflow_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_run',
    v_run_id,
    'agent_run_queued',
    v_actor,
    jsonb_build_object(
      'workflow_id', p_workflow_id,
      'agent_key', p_agent_key,
      'run_sequence', v_run_sequence,
      'parent_run_id', p_parent_run_id
    )
  );

  return v_run_id;
end;
$$;

create or replace function public.resolve_agent_handoff(
  p_workflow_id uuid,
  p_from_run_id uuid,
  p_to_agent_key text,
  p_handoff_reason text,
  p_handoff_payload jsonb default '{}'::jsonb,
  p_handoff_status public.agent_handoff_status default 'proposed',
  p_accepted_run_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handoff_id uuid;
  v_to_agent_definition_id uuid;
  v_actor text := public.resolve_actor('system');
  v_resolved_at timestamptz;
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to resolve agent handoffs';
  end if;

  if jsonb_typeof(coalesce(p_handoff_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'agent handoff payload must be a json object';
  end if;

  if not exists (
    select 1
    from public.agent_runs
    where id = p_from_run_id
      and workflow_id = p_workflow_id
  ) then
    raise exception 'from_run % does not belong to workflow %', p_from_run_id, p_workflow_id;
  end if;

  if p_accepted_run_id is not null and not exists (
    select 1
    from public.agent_runs
    where id = p_accepted_run_id
      and workflow_id = p_workflow_id
  ) then
    raise exception 'accepted_run % does not belong to workflow %', p_accepted_run_id, p_workflow_id;
  end if;

  if p_handoff_status = 'accepted' and p_accepted_run_id is null then
    raise exception 'accepted handoff requires accepted_run_id';
  end if;

  select id
  into v_to_agent_definition_id
  from public.agent_definitions
  where agent_key = p_to_agent_key
    and is_active = true;

  if not found then
    raise exception 'target agent definition % not found or inactive', p_to_agent_key;
  end if;

  v_resolved_at := case when p_handoff_status = 'proposed' then null else timezone('utc', now()) end;

  insert into public.agent_handoffs (
    workflow_id,
    from_run_id,
    to_agent_definition_id,
    to_agent_key,
    handoff_reason,
    handoff_payload,
    handoff_status,
    accepted_run_id,
    resolved_at
  )
  values (
    p_workflow_id,
    p_from_run_id,
    v_to_agent_definition_id,
    p_to_agent_key,
    p_handoff_reason,
    coalesce(p_handoff_payload, '{}'::jsonb),
    p_handoff_status,
    p_accepted_run_id,
    v_resolved_at
  )
  returning id into v_handoff_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_handoff',
    v_handoff_id,
    'agent_handoff_recorded',
    v_actor,
    jsonb_build_object(
      'workflow_id', p_workflow_id,
      'from_run_id', p_from_run_id,
      'to_agent_key', p_to_agent_key,
      'handoff_status', p_handoff_status
    )
  );

  return v_handoff_id;
end;
$$;

create or replace function public.complete_agent_run(
  p_run_id uuid,
  p_run_status public.agent_run_status,
  p_output_summary text default null,
  p_output_payload jsonb default null,
  p_error_summary text default null,
  p_mark_workflow_status public.agent_workflow_status default null,
  p_result_summary text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workflow_id uuid;
  v_actor text := public.resolve_actor('system');
  v_now timestamptz := timezone('utc', now());
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to complete agent runs';
  end if;

  if p_run_status in ('queued', 'running') then
    raise exception 'complete_agent_run cannot leave run in status %', p_run_status;
  end if;

  if p_output_payload is not null and jsonb_typeof(p_output_payload) <> 'object' then
    raise exception 'agent run output payload must be a json object';
  end if;

  select workflow_id
  into v_workflow_id
  from public.agent_runs
  where id = p_run_id
  for update;

  if not found then
    raise exception 'agent run % not found', p_run_id;
  end if;

  update public.agent_runs
  set
    run_status = p_run_status,
    output_summary = p_output_summary,
    output_payload = p_output_payload,
    error_summary = p_error_summary,
    finished_at = v_now
  where id = p_run_id;

  if p_mark_workflow_status is not null then
    update public.agent_workflows
    set
      workflow_status = p_mark_workflow_status,
      result_summary = coalesce(p_result_summary, result_summary),
      started_at = coalesce(started_at, v_now),
      completed_at = case when p_mark_workflow_status = 'completed' then v_now else completed_at end,
      cancelled_at = case when p_mark_workflow_status = 'cancelled' then v_now else cancelled_at end
    where id = v_workflow_id;
  end if;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_run',
    p_run_id,
    'agent_run_completed',
    v_actor,
    jsonb_build_object(
      'workflow_id', v_workflow_id,
      'run_status', p_run_status,
      'workflow_status', p_mark_workflow_status
    )
  );

  return p_run_id;
end;
$$;

create or replace function public.register_agent_artifact(
  p_workflow_id uuid,
  p_run_id uuid default null,
  p_artifact_type public.agent_artifact_type default 'other',
  p_artifact_title text default '',
  p_artifact_payload jsonb default '{}'::jsonb,
  p_linked_entity_type text default null,
  p_linked_entity_id uuid default null,
  p_artifact_uri text default null,
  p_artifact_status public.agent_artifact_status default 'proposed'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_artifact_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to register agent artifacts';
  end if;

  if jsonb_typeof(coalesce(p_artifact_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'agent artifact payload must be a json object';
  end if;

  if p_run_id is not null and not exists (
    select 1
    from public.agent_runs
    where id = p_run_id
      and workflow_id = p_workflow_id
  ) then
    raise exception 'agent run % does not belong to workflow %', p_run_id, p_workflow_id;
  end if;

  insert into public.agent_artifacts (
    workflow_id,
    run_id,
    artifact_type,
    artifact_title,
    artifact_status,
    linked_entity_type,
    linked_entity_id,
    artifact_uri,
    artifact_payload,
    created_by
  )
  values (
    p_workflow_id,
    p_run_id,
    p_artifact_type,
    p_artifact_title,
    p_artifact_status,
    p_linked_entity_type,
    p_linked_entity_id,
    p_artifact_uri,
    coalesce(p_artifact_payload, '{}'::jsonb),
    v_actor
  )
  returning id into v_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'agent_artifact',
    v_artifact_id,
    'agent_artifact_registered',
    v_actor,
    jsonb_build_object(
      'workflow_id', p_workflow_id,
      'run_id', p_run_id,
      'artifact_type', p_artifact_type,
      'artifact_status', p_artifact_status,
      'linked_entity_type', p_linked_entity_type,
      'linked_entity_id', p_linked_entity_id
    )
  );

  return v_artifact_id;
end;
$$;

grant execute on function public.start_agent_workflow(text, text, text, jsonb, text, text, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text) to authenticated, service_role;
grant execute on function public.queue_agent_run(uuid, text, text, jsonb, uuid, text) to authenticated, service_role;
grant execute on function public.resolve_agent_handoff(uuid, uuid, text, text, jsonb, public.agent_handoff_status, uuid) to authenticated, service_role;
grant execute on function public.complete_agent_run(uuid, public.agent_run_status, text, jsonb, text, public.agent_workflow_status, text) to authenticated, service_role;
grant execute on function public.register_agent_artifact(uuid, uuid, public.agent_artifact_type, text, jsonb, text, uuid, text, public.agent_artifact_status) to authenticated, service_role;

alter table public.agent_definitions enable row level security;
alter table public.agent_workflows enable row level security;
alter table public.agent_runs enable row level security;
alter table public.agent_handoffs enable row level security;
alter table public.agent_artifacts enable row level security;

create policy agent_definitions_active_read_authenticated
  on public.agent_definitions
  for select
  to authenticated
  using (is_active = true);

create policy agent_definitions_governance_read_authenticated
  on public.agent_definitions
  for select
  to authenticated
  using (public.is_governance_role());

create policy agent_workflows_requester_site_or_governance_read_authenticated
  on public.agent_workflows
  for select
  to authenticated
  using (
    public.can_view_agent_workflow(requested_by, site_code)
  );

create policy agent_runs_workflow_scope_read_authenticated
  on public.agent_runs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.agent_workflows aw
      where aw.id = workflow_id
        and public.can_view_agent_workflow(aw.requested_by, aw.site_code)
    )
  );

create policy agent_handoffs_workflow_scope_read_authenticated
  on public.agent_handoffs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.agent_workflows aw
      where aw.id = workflow_id
        and public.can_view_agent_workflow(aw.requested_by, aw.site_code)
    )
  );

create policy agent_artifacts_workflow_scope_read_authenticated
  on public.agent_artifacts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.agent_workflows aw
      where aw.id = workflow_id
        and public.can_view_agent_workflow(aw.requested_by, aw.site_code)
    )
  );

comment on function public.can_view_agent_workflow(text, text)
  is 'Returns whether the current actor may view a multi-agent workflow based on governance role, requester identity, or site scope.';

comment on function public.can_start_agent_workflow(text)
  is 'Returns whether the current actor may open a new agent workflow. Governance roles may start any workflow; branch managers may start site-scoped workflows for sites they can access.';

comment on function public.can_operate_agent_control_plane()
  is 'Returns whether the current actor may queue, hand off, complete, and register artifacts inside the agent orchestration control plane.';

comment on function public.start_agent_workflow(text, text, text, jsonb, text, text, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text)
  is 'Creates a queued agent workflow with optional links to package, release, batch, override, training, certification, or handover context.';

comment on function public.queue_agent_run(uuid, text, text, jsonb, uuid, text)
  is 'Queues a specific agent run under an existing workflow and moves the workflow into running state.';

comment on function public.resolve_agent_handoff(uuid, uuid, text, text, jsonb, public.agent_handoff_status, uuid)
  is 'Records an agent-to-agent handoff including target agent, reason, payload, and optional accepted run reference.';

comment on function public.complete_agent_run(uuid, public.agent_run_status, text, jsonb, text, public.agent_workflow_status, text)
  is 'Completes or pauses an agent run with output summary, structured payload, error summary, and optional workflow status update.';

comment on function public.register_agent_artifact(uuid, uuid, public.agent_artifact_type, text, jsonb, text, uuid, text, public.agent_artifact_status)
  is 'Registers an agent artifact such as a document draft, validation report, SQL patch, or linked business-layer proposal.';