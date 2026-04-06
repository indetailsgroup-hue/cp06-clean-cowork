-- Knowledge + Quality Evidence Layer Schema Draft
-- Scope: Blueprint sections 5, 16, 17, 18 in AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md
-- Target: Supabase / PostgreSQL
-- Note: This is a draft schema for a clean database. RLS policies and auth wiring are intentionally omitted.

create extension if not exists pgcrypto;

create type public.package_status as enum (
  'ai_draft',
  'human_edited',
  'in_review',
  'approved',
  'released',
  'rejected',
  'archived'
);

create type public.source_channel as enum (
  'ai_generated',
  'human_authored',
  'lab_import',
  'legacy_manual',
  'hybrid'
);

create type public.document_type as enum (
  'science',
  'process',
  'branch',
  'yield',
  'costing',
  'lab',
  'qa'
);

create type public.review_role as enum (
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner'
);

create type public.review_decision as enum (
  'pending',
  'approved',
  'changes_requested',
  'rejected'
);

create type public.risk_level as enum (
  'low',
  'medium',
  'high',
  'red_zone'
);

create type public.projection_scope as enum (
  'reference_only',
  'runtime_manual',
  'guarded_master_data_change'
);

create type public.release_status as enum (
  'pending_release',
  'active',
  'superseded',
  'rolled_back'
);

create type public.spec_criticality as enum (
  'ccp',
  'oprp',
  'quality_release',
  'reference_only'
);

create type public.batch_process_state as enum (
  'in_process',
  'awaiting_qc',
  'closed'
);

create type public.measure_pass_fail as enum (
  'pass',
  'fail',
  'warning',
  'na'
);

create type public.batch_disposition_status as enum (
  'pending_qc',
  'released',
  'on_hold',
  'quarantine',
  'rework',
  'rejected',
  'discarded'
);

create type public.allergen_declaration_type as enum (
  'contains',
  'may_contain',
  'not_expected'
);

create type public.incoming_qc_status as enum (
  'pending',
  'accepted',
  'rejected',
  'conditional'
);

create type public.instrument_status as enum (
  'valid',
  'due_soon',
  'expired',
  'locked_out'
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table public.package_families (
  id uuid primary key default gen_random_uuid(),
  family_code text not null unique,
  canonical_name text not null,
  domain_type text not null,
  linked_paste_ids text[] not null default '{}',
  linked_menu_ids text[] not null default '{}',
  owner_role text not null,
  active_package_id uuid,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.knowledge_packages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.package_families(id) on delete restrict,
  version_label text not null,
  title text not null,
  objective text not null default '',
  source_channel public.source_channel not null,
  package_status public.package_status not null default 'ai_draft',
  risk_level public.risk_level not null default 'low',
  risk_flags_json jsonb not null default '[]'::jsonb,
  change_summary text not null default '',
  created_by text not null,
  human_owner text not null,
  supersedes_package_id uuid references public.knowledge_packages(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_packages_family_version_key unique (family_id, version_label),
  constraint knowledge_packages_risk_flags_is_array check (jsonb_typeof(risk_flags_json) = 'array')
);

alter table public.package_families
  add constraint package_families_active_package_fkey
  foreign key (active_package_id) references public.knowledge_packages(id) on delete set null;

create table public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.knowledge_packages(id) on delete cascade,
  doc_code text not null,
  document_type public.document_type not null,
  title text not null,
  source_uri text,
  source_checksum text,
  language text not null default 'th',
  version_note text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_documents_package_doc_code_key unique (package_id, doc_code),
  constraint knowledge_documents_metadata_is_object check (jsonb_typeof(metadata) = 'object')
);

create table public.document_sections (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  section_key text not null,
  heading text not null,
  body_md text not null default '',
  structured_payload jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint document_sections_document_section_key_key unique (document_id, section_key)
);

create table public.scientific_claims (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.document_sections(id) on delete cascade,
  claim_type text not null,
  statement text not null,
  evidence_level text not null,
  evidence_refs jsonb not null default '[]'::jsonb,
  operational_impact text not null default '',
  ccp_impact text,
  risk_if_wrong text not null default '',
  claim_review_decision public.review_decision not null default 'pending',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint scientific_claims_evidence_refs_is_array check (jsonb_typeof(evidence_refs) = 'array')
);

create table public.operational_modules (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.knowledge_packages(id) on delete cascade,
  module_code text not null,
  audience text not null,
  source_document_id uuid references public.knowledge_documents(id) on delete set null,
  title text not null,
  subtitle text,
  linked_paste_ids text[] not null default '{}',
  workflow_group text,
  projection_scope public.projection_scope not null default 'runtime_manual',
  payload_json jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint operational_modules_package_module_code_key unique (package_id, module_code),
  constraint operational_modules_audience_check check (audience in ('central', 'branch')),
  constraint operational_modules_payload_is_object check (jsonb_typeof(payload_json) = 'object')
);

create table public.branch_playbooks (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.knowledge_packages(id) on delete cascade,
  menu_code text not null,
  menu_name text not null,
  paste_id text not null,
  projection_scope public.projection_scope not null default 'runtime_manual',
  payload_json jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint branch_playbooks_package_menu_code_key unique (package_id, menu_code),
  constraint branch_playbooks_payload_is_object check (jsonb_typeof(payload_json) = 'object')
);

create table public.review_tasks (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.knowledge_packages(id) on delete cascade,
  stage text not null,
  review_role public.review_role not null,
  assignee text,
  checklist_json jsonb not null default '{}'::jsonb,
  decision public.review_decision not null default 'pending',
  blocking_issues jsonb not null default '[]'::jsonb,
  review_notes text,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint review_tasks_package_stage_role_key unique (package_id, stage, review_role),
  constraint review_tasks_checklist_is_object check (jsonb_typeof(checklist_json) = 'object'),
  constraint review_tasks_blocking_issues_is_array check (jsonb_typeof(blocking_issues) = 'array')
);

create table public.release_projections (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.knowledge_packages(id) on delete cascade,
  runtime_key text not null,
  bundle_type text not null,
  projection_scope public.projection_scope not null default 'runtime_manual',
  bundle_snapshot jsonb not null,
  release_status public.release_status not null default 'pending_release',
  released_by text,
  released_at timestamptz,
  supersedes_projection_id uuid references public.release_projections(id) on delete set null,
  rollback_projection_id uuid references public.release_projections(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint release_projections_package_runtime_bundle_key unique (package_id, runtime_key, bundle_type)
);

create unique index ux_release_projections_one_active_per_runtime_key
  on public.release_projections (runtime_key)
  where release_status = 'active';

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  event_type text not null,
  actor text not null,
  payload_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  constraint audit_events_payload_is_object check (jsonb_typeof(payload_json) = 'object')
);

create table public.quality_specs (
  id uuid primary key default gen_random_uuid(),
  package_id uuid references public.knowledge_packages(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  runtime_key text not null,
  spec_code text not null unique,
  applies_to_type text not null,
  applies_to_key text not null,
  control_domain text not null,
  parameter_name text not null,
  target_min numeric,
  target_max numeric,
  target_text text,
  unit text,
  criticality public.spec_criticality not null default 'quality_release',
  sampling_method text not null default '',
  test_frequency text not null default '',
  instrument_type text,
  disposition_rule text not null default '',
  is_release_blocker boolean not null default false,
  market_scope text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint quality_specs_parent_presence_check check (package_id is not null or release_projection_id is not null),
  constraint quality_specs_target_presence_check check (
    target_min is not null
    or target_max is not null
    or target_text is not null
  )
);

create table public.instrument_calibrations (
  id uuid primary key default gen_random_uuid(),
  instrument_code text not null,
  instrument_type text not null,
  serial_number text,
  calibrated_at timestamptz not null,
  due_at timestamptz not null,
  status public.instrument_status not null,
  standard_used text,
  result_summary text,
  locked_out_at timestamptz,
  is_current boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint instrument_calibrations_due_after_calibrated_check check (due_at >= calibrated_at)
);

create unique index ux_instrument_calibrations_current_per_instrument
  on public.instrument_calibrations (instrument_code)
  where is_current = true;

create table public.production_batches (
  id uuid primary key default gen_random_uuid(),
  batch_code text not null unique,
  runtime_key text not null,
  release_projection_id uuid not null references public.release_projections(id) on delete restrict,
  package_id uuid references public.knowledge_packages(id) on delete set null,
  stage_type text not null,
  site_code text not null,
  parent_batch_id uuid references public.production_batches(id) on delete set null,
  started_at timestamptz not null default timezone('utc', now()),
  finished_at timestamptz,
  operator_id text,
  process_state public.batch_process_state not null default 'in_process',
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint production_batches_finish_after_start_check check (finished_at is null or finished_at >= started_at)
);

create table public.batch_measurements (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.production_batches(id) on delete cascade,
  quality_spec_id uuid references public.quality_specs(id) on delete set null,
  measure_type text not null,
  sample_point text,
  observed_value numeric,
  observed_text text,
  unit text,
  pass_fail public.measure_pass_fail not null default 'na',
  measured_at timestamptz not null default timezone('utc', now()),
  measured_by text,
  instrument_code text,
  calibration_record_id uuid references public.instrument_calibrations(id) on delete set null,
  evidence_uri text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint batch_measurements_observation_presence_check check (
    observed_value is not null
    or observed_text is not null
  )
);

create table public.batch_dispositions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.production_batches(id) on delete cascade,
  disposition public.batch_disposition_status not null,
  reason_code text,
  trigger_measurement_id uuid references public.batch_measurements(id) on delete set null,
  decision_notes text,
  decided_by text not null,
  decided_at timestamptz not null default timezone('utc', now())
);

create table public.allergen_matrix (
  id uuid primary key default gen_random_uuid(),
  package_id uuid references public.knowledge_packages(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  entity_type text not null,
  entity_key text not null,
  market_profile text not null,
  allergen_code text not null,
  declaration_type public.allergen_declaration_type not null,
  source_component text,
  cross_contact_control text,
  label_statement text not null,
  verification_required boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint allergen_matrix_parent_presence_check check (package_id is not null or release_projection_id is not null)
);

create table public.source_lots (
  id uuid primary key default gen_random_uuid(),
  internal_lot_code text not null unique,
  supplier_code text not null,
  supplier_lot_code text not null,
  ingredient_key text not null,
  origin_region text,
  received_at timestamptz not null,
  expiry_at timestamptz,
  coa_reference text,
  incoming_qc_status public.incoming_qc_status not null default 'pending',
  storage_condition text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint source_lots_expiry_after_received_check check (expiry_at is null or expiry_at >= received_at)
);

create table public.batch_lot_links (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.production_batches(id) on delete cascade,
  source_lot_id uuid not null references public.source_lots(id) on delete restrict,
  usage_role text not null,
  quantity_used numeric,
  unit text,
  scanned_in_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  constraint batch_lot_links_batch_lot_role_key unique (batch_id, source_lot_id, usage_role)
);

create table public.delivery_profiles (
  id uuid primary key default gen_random_uuid(),
  package_id uuid references public.knowledge_packages(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  menu_key text not null,
  dispatch_window_min integer,
  delivery_hold_limit_min integer,
  hot_hold_temp_min_c numeric,
  packaging_type text,
  seal_type text,
  decay_model_notes text,
  delayed_rider_action text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint delivery_profiles_parent_presence_check check (package_id is not null or release_projection_id is not null)
);

create view public.live_release_projections as
select *
from public.release_projections
where release_status = 'active';

create view public.current_batch_dispositions as
select distinct on (batch_id)
  id,
  batch_id,
  disposition,
  reason_code,
  trigger_measurement_id,
  decision_notes,
  decided_by,
  decided_at
from public.batch_dispositions
order by batch_id, decided_at desc, id desc;

create index ix_knowledge_packages_family_status on public.knowledge_packages (family_id, package_status);
create index ix_knowledge_packages_risk_level on public.knowledge_packages (risk_level);
create index ix_knowledge_documents_package on public.knowledge_documents (package_id);
create index ix_document_sections_document on public.document_sections (document_id, sort_order);
create index ix_scientific_claims_section on public.scientific_claims (section_id, claim_type);
create index ix_operational_modules_package on public.operational_modules (package_id, sort_order);
create index ix_branch_playbooks_package on public.branch_playbooks (package_id, sort_order);
create index ix_review_tasks_package_role on public.review_tasks (package_id, review_role, decision);
create index ix_release_projections_runtime_status on public.release_projections (runtime_key, release_status);
create index ix_quality_specs_runtime on public.quality_specs (runtime_key, control_domain, is_release_blocker);
create index ix_production_batches_runtime_site on public.production_batches (runtime_key, site_code, started_at desc);
create index ix_batch_measurements_batch_type on public.batch_measurements (batch_id, measure_type, measured_at desc);
create index ix_batch_dispositions_batch_time on public.batch_dispositions (batch_id, decided_at desc);
create index ix_allergen_matrix_entity on public.allergen_matrix (entity_type, entity_key, market_profile);
create index ix_source_lots_supplier on public.source_lots (supplier_code, ingredient_key, received_at desc);
create index ix_batch_lot_links_batch on public.batch_lot_links (batch_id);
create index ix_batch_lot_links_lot on public.batch_lot_links (source_lot_id);
create index ix_delivery_profiles_menu on public.delivery_profiles (menu_key);
create index ix_audit_events_entity on public.audit_events (entity_type, entity_id, created_at desc);

create trigger trg_package_families_set_updated_at
before update on public.package_families
for each row execute function public.set_updated_at();

create trigger trg_knowledge_packages_set_updated_at
before update on public.knowledge_packages
for each row execute function public.set_updated_at();

create trigger trg_knowledge_documents_set_updated_at
before update on public.knowledge_documents
for each row execute function public.set_updated_at();

create trigger trg_document_sections_set_updated_at
before update on public.document_sections
for each row execute function public.set_updated_at();

create trigger trg_scientific_claims_set_updated_at
before update on public.scientific_claims
for each row execute function public.set_updated_at();

create trigger trg_operational_modules_set_updated_at
before update on public.operational_modules
for each row execute function public.set_updated_at();

create trigger trg_branch_playbooks_set_updated_at
before update on public.branch_playbooks
for each row execute function public.set_updated_at();

create trigger trg_review_tasks_set_updated_at
before update on public.review_tasks
for each row execute function public.set_updated_at();

create trigger trg_release_projections_set_updated_at
before update on public.release_projections
for each row execute function public.set_updated_at();

create trigger trg_quality_specs_set_updated_at
before update on public.quality_specs
for each row execute function public.set_updated_at();

create trigger trg_instrument_calibrations_set_updated_at
before update on public.instrument_calibrations
for each row execute function public.set_updated_at();

create trigger trg_production_batches_set_updated_at
before update on public.production_batches
for each row execute function public.set_updated_at();

create trigger trg_batch_measurements_set_updated_at
before update on public.batch_measurements
for each row execute function public.set_updated_at();

create trigger trg_allergen_matrix_set_updated_at
before update on public.allergen_matrix
for each row execute function public.set_updated_at();

create trigger trg_source_lots_set_updated_at
before update on public.source_lots
for each row execute function public.set_updated_at();

create trigger trg_delivery_profiles_set_updated_at
before update on public.delivery_profiles
for each row execute function public.set_updated_at();

-- Recommended next step:
-- 1) Add RLS policies after role mapping is finalized.
-- 2) Add helper functions or service-layer transactions for:
--    - synchronizing package_status from review_tasks
--    - activating a single release_projections row per runtime_key
--    - deriving current batch disposition from append-only batch_dispositions
-- 3) Add phase-2/3 objects later: sensory_panel_results, environmental_checks,
--    supplier_coa_records, approved_vendors, digital_labels, capa_cases,
--    operational_override_requests, training_verifications,
--    station_certifications, verification_events, dispatch_handover_events,
--    waste_events.