-- Agent Orchestration Control Plane Foundation
-- Scope: Blueprint section 23 and docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md
-- Target: Supabase / PostgreSQL
-- Note: This migration adds AI orchestration audit/control tables only. It does not replace review/release/runtime truth.

create type public.agent_workflow_status as enum (
  'draft',
  'queued',
  'running',
  'awaiting_human_input',
  'awaiting_review',
  'completed',
  'failed',
  'cancelled',
  'archived'
);

create type public.agent_run_status as enum (
  'queued',
  'running',
  'blocked',
  'awaiting_human_input',
  'awaiting_review',
  'succeeded',
  'failed',
  'cancelled'
);

create type public.agent_handoff_status as enum (
  'proposed',
  'accepted',
  'declined',
  'superseded',
  'expired'
);

create type public.agent_artifact_status as enum (
  'proposed',
  'attached',
  'approved',
  'rejected',
  'superseded',
  'emitted'
);

create type public.agent_artifact_type as enum (
  'document_draft',
  'knowledge_package_candidate',
  'review_packet',
  'runtime_patch',
  'sql_migration',
  'validation_report',
  'override_packet',
  'training_packet',
  'handover_report',
  'prompt_diff',
  'other'
);

create table public.agent_definitions (
  id uuid primary key default gen_random_uuid(),
  agent_key text not null unique,
  display_name text not null,
  responsibility_scope text not null,
  input_contract_json jsonb not null default '{}'::jsonb,
  output_contract_json jsonb not null default '{}'::jsonb,
  allowed_handoff_targets text[] not null default '{}',
  uses_prompt_package boolean not null default true,
  requires_human_review boolean not null default true,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint agent_definitions_input_contract_is_object check (jsonb_typeof(input_contract_json) = 'object'),
  constraint agent_definitions_output_contract_is_object check (jsonb_typeof(output_contract_json) = 'object')
);

create table public.agent_workflows (
  id uuid primary key default gen_random_uuid(),
  workflow_code text not null unique,
  workflow_type text not null,
  request_summary text not null,
  request_payload jsonb not null default '{}'::jsonb,
  workflow_status public.agent_workflow_status not null default 'draft',
  requested_by text not null,
  owning_role text,
  prompt_contract_version text not null default '1.0.0',
  site_code text,
  runtime_key text,
  package_id uuid references public.knowledge_packages(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  production_batch_id uuid references public.production_batches(id) on delete set null,
  override_request_id uuid references public.operational_override_requests(id) on delete set null,
  training_verification_id uuid references public.training_verifications(id) on delete set null,
  station_certification_id uuid references public.station_certifications(id) on delete set null,
  dispatch_handover_event_id uuid references public.dispatch_handover_events(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  result_summary text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint agent_workflows_request_payload_is_object check (jsonb_typeof(request_payload) = 'object'),
  constraint agent_workflows_completed_after_started_check check (
    completed_at is null
    or started_at is null
    or completed_at >= started_at
  ),
  constraint agent_workflows_cancelled_after_started_check check (
    cancelled_at is null
    or started_at is null
    or cancelled_at >= started_at
  )
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.agent_workflows(id) on delete cascade,
  parent_run_id uuid references public.agent_runs(id) on delete set null,
  agent_definition_id uuid references public.agent_definitions(id) on delete set null,
  agent_key text not null,
  run_sequence integer not null default 0,
  run_status public.agent_run_status not null default 'queued',
  triggered_by text not null,
  input_summary text not null default '',
  input_payload jsonb not null default '{}'::jsonb,
  output_summary text,
  output_payload jsonb,
  prompt_contract_version text not null default '1.0.0',
  model_name text,
  error_summary text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint agent_runs_workflow_sequence_key unique (workflow_id, run_sequence),
  constraint agent_runs_input_payload_is_object check (jsonb_typeof(input_payload) = 'object'),
  constraint agent_runs_output_payload_is_object check (
    output_payload is null
    or jsonb_typeof(output_payload) = 'object'
  ),
  constraint agent_runs_finished_after_started_check check (
    finished_at is null
    or started_at is null
    or finished_at >= started_at
  )
);

create table public.agent_handoffs (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.agent_workflows(id) on delete cascade,
  from_run_id uuid not null references public.agent_runs(id) on delete cascade,
  to_agent_definition_id uuid references public.agent_definitions(id) on delete set null,
  to_agent_key text not null,
  handoff_reason text not null,
  handoff_payload jsonb not null default '{}'::jsonb,
  handoff_status public.agent_handoff_status not null default 'proposed',
  accepted_run_id uuid references public.agent_runs(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  resolved_at timestamptz,
  constraint agent_handoffs_payload_is_object check (jsonb_typeof(handoff_payload) = 'object'),
  constraint agent_handoffs_resolved_after_created_check check (
    resolved_at is null
    or resolved_at >= created_at
  )
);

create table public.agent_artifacts (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.agent_workflows(id) on delete cascade,
  run_id uuid references public.agent_runs(id) on delete set null,
  artifact_type public.agent_artifact_type not null,
  artifact_title text not null,
  artifact_status public.agent_artifact_status not null default 'proposed',
  linked_entity_type text,
  linked_entity_id uuid,
  artifact_uri text,
  artifact_payload jsonb not null default '{}'::jsonb,
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint agent_artifacts_payload_is_object check (jsonb_typeof(artifact_payload) = 'object')
);

create view public.active_agent_definitions as
select *
from public.agent_definitions
where is_active = true;

create view public.open_agent_workflows as
select *
from public.agent_workflows
where workflow_status in ('draft', 'queued', 'running', 'awaiting_human_input', 'awaiting_review');

create index ix_agent_definitions_active on public.agent_definitions (is_active, agent_key);
create index ix_agent_workflows_status on public.agent_workflows (workflow_status, created_at desc);
create index ix_agent_workflows_package on public.agent_workflows (package_id, workflow_status);
create index ix_agent_workflows_release on public.agent_workflows (release_projection_id, workflow_status);
create index ix_agent_workflows_site on public.agent_workflows (site_code, workflow_status, created_at desc);
create index ix_agent_runs_workflow on public.agent_runs (workflow_id, run_sequence);
create index ix_agent_runs_status on public.agent_runs (run_status, created_at desc);
create index ix_agent_runs_agent_key on public.agent_runs (agent_key, created_at desc);
create index ix_agent_handoffs_workflow on public.agent_handoffs (workflow_id, handoff_status, created_at desc);
create index ix_agent_handoffs_from_run on public.agent_handoffs (from_run_id, created_at desc);
create index ix_agent_artifacts_workflow on public.agent_artifacts (workflow_id, artifact_status, created_at desc);
create index ix_agent_artifacts_linked_entity on public.agent_artifacts (linked_entity_type, linked_entity_id);

create trigger trg_agent_definitions_set_updated_at
before update on public.agent_definitions
for each row execute function public.set_updated_at();

create trigger trg_agent_workflows_set_updated_at
before update on public.agent_workflows
for each row execute function public.set_updated_at();

create trigger trg_agent_runs_set_updated_at
before update on public.agent_runs
for each row execute function public.set_updated_at();

create trigger trg_agent_artifacts_set_updated_at
before update on public.agent_artifacts
for each row execute function public.set_updated_at();

insert into public.agent_definitions (
  agent_key,
  display_name,
  responsibility_scope,
  input_contract_json,
  output_contract_json,
  allowed_handoff_targets,
  uses_prompt_package,
  requires_human_review,
  notes
)
values
  (
    'system_orchestrator',
    'System Orchestrator',
    'workflow_routing',
    jsonb_build_object('accepts', jsonb_build_array('broad_request', 'mixed_domain_request')),
    jsonb_build_object('emits', jsonb_build_array('routing_plan', 'handoff_request')),
    array['knowledge_curator', 'food_science_reviewer', 'schema_orchestrator', 'runtime_playbook_builder', 'franchise_execution_designer', 'release_qa_reviewer'],
    true,
    true,
    'Top-level routing agent for cross-domain Thai Curry Cloud Kitchen workflows.'
  ),
  (
    'knowledge_curator',
    'Knowledge Curator',
    'governance_docs',
    jsonb_build_object('accepts', jsonb_build_array('blueprint_change', 'prompt_contract_change', 'governance_alignment')),
    jsonb_build_object('emits', jsonb_build_array('doc_patch', 'package_governance_note', 'integration_note')),
    array['food_science_reviewer', 'schema_orchestrator', 'release_qa_reviewer'],
    true,
    true,
    'Owns docs, lifecycle boundaries, prompt-contract integration, and governance alignment.'
  ),
  (
    'food_science_reviewer',
    'Food Science Reviewer',
    'scientific_review',
    jsonb_build_object('accepts', jsonb_build_array('science_claim_review', 'haccp_review', 'fact_drift_check')),
    jsonb_build_object('emits', jsonb_build_array('finding_report', 'fact_drift_report')),
    array['knowledge_curator', 'runtime_playbook_builder', 'release_qa_reviewer'],
    true,
    true,
    'Reviews HACCP, FDA temperatures, CCP/OPRP wording, compound accuracy, and CP/CB semantics.'
  ),
  (
    'schema_orchestrator',
    'Schema Orchestrator',
    'schema_rls_rpc',
    jsonb_build_object('accepts', jsonb_build_array('schema_change', 'rls_change', 'rpc_change')),
    jsonb_build_object('emits', jsonb_build_array('sql_migration', 'policy_note', 'rpc_spec')),
    array['knowledge_curator', 'release_qa_reviewer', 'runtime_playbook_builder'],
    true,
    true,
    'Designs and changes Postgres schema, Supabase RLS, claim helpers, and orchestration RPCs.'
  ),
  (
    'runtime_playbook_builder',
    'Runtime Playbook Builder',
    'runtime_ui_and_reference',
    jsonb_build_object('accepts', jsonb_build_array('runtime_alignment', 'operator_surface_update', 'reference_patch')),
    jsonb_build_object('emits', jsonb_build_array('runtime_patch', 'reference_patch', 'validation_report')),
    array['food_science_reviewer', 'release_qa_reviewer', 'knowledge_curator'],
    true,
    true,
    'Owns React runtime surfaces, AI SOP tabs, access-control helpers, and operator-facing reference layers.'
  ),
  (
    'franchise_execution_designer',
    'Franchise Execution Designer',
    'franchise_execution_controls',
    jsonb_build_object('accepts', jsonb_build_array('override_design', 'training_gate_design', 'dispatch_proof_design', 'coa_workflow_design')),
    jsonb_build_object('emits', jsonb_build_array('override_packet', 'training_packet', 'execution_schema_note')),
    array['schema_orchestrator', 'release_qa_reviewer', 'knowledge_curator'],
    true,
    true,
    'Owns site overrides, training verification, station certification, dispatch proof, and branch-scale operating controls.'
  ),
  (
    'release_qa_reviewer',
    'Release QA Reviewer',
    'validation_and_release_readiness',
    jsonb_build_object('accepts', jsonb_build_array('release_review', 'regression_review', 'policy_drift_review')),
    jsonb_build_object('emits', jsonb_build_array('review_packet', 'validation_report', 'release_readiness_note')),
    array['knowledge_curator', 'schema_orchestrator', 'runtime_playbook_builder', 'franchise_execution_designer'],
    true,
    true,
    'Reviews regressions, missing tests, policy drift, and release readiness across docs, SQL, and runtime files.'
  )
on conflict (agent_key) do nothing;

-- Recommended next step:
-- 1) Add RLS policies for workflow visibility by governance role, requester, and site scope.
-- 2) Add RPC/service layer transactions for:
--    - start_agent_workflow(...)
--    - queue_agent_run(...)
--    - resolve_agent_handoff(...)
--    - complete_agent_run(...)
--    - register_agent_artifact(...)
-- 3) Connect promoted artifacts to business-layer workflows rather than letting agent tables act as runtime truth.