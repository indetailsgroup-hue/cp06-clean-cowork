-- Franchise Execution Phase 2B Quality + Compliance Foundation
-- Depends on:
--   20260404143000_knowledge_quality_foundation.sql
--   20260404150000_franchise_execution_phase2_foundation.sql

create type public.vendor_approval_status as enum (
  'pending_review',
  'approved',
  'conditionally_approved',
  'suspended',
  'revoked'
);

create type public.coa_verification_status as enum (
  'pending',
  'accepted',
  'accepted_with_deviation',
  'rejected',
  'superseded'
);

create type public.sensory_attribute as enum (
  'appearance',
  'color',
  'aroma',
  'texture',
  'mouthfeel',
  'flavor',
  'aftertaste',
  'overall'
);

create type public.capa_case_status as enum (
  'open',
  'in_progress',
  'awaiting_verification',
  'closed',
  'void'
);

create type public.digital_label_status as enum (
  'draft',
  'approved',
  'released',
  'superseded',
  'retired'
);

create table public.approved_vendors (
  id uuid primary key default gen_random_uuid(),
  vendor_code text not null unique,
  vendor_name text not null,
  legal_entity_name text,
  country_code text,
  ingredient_scope text[] not null default '{}',
  risk_level public.risk_level not null default 'medium',
  approval_status public.vendor_approval_status not null default 'pending_review',
  qualification_payload jsonb not null default '{}'::jsonb,
  approved_by text,
  approved_at timestamptz,
  suspended_by text,
  suspended_at timestamptz,
  suspension_reason text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint approved_vendors_qualification_payload_is_object check (jsonb_typeof(qualification_payload) = 'object'),
  constraint approved_vendors_approved_actor_check check (approved_at is null or approved_by is not null),
  constraint approved_vendors_suspended_actor_check check (suspended_at is null or suspended_by is not null)
);

alter table public.source_lots
  add column approved_vendor_id uuid references public.approved_vendors(id) on delete set null;

create table public.supplier_coa_records (
  id uuid primary key default gen_random_uuid(),
  coa_code text not null unique,
  vendor_id uuid not null references public.approved_vendors(id) on delete restrict,
  source_lot_id uuid not null references public.source_lots(id) on delete restrict,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  certificate_reference text,
  sampled_at timestamptz,
  expires_at timestamptz,
  lab_name text,
  method_summary text,
  marker_results_json jsonb not null default '{}'::jsonb,
  deviation_summary text,
  verification_status public.coa_verification_status not null default 'pending',
  verified_by text,
  verified_at timestamptz,
  document_uri text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint supplier_coa_records_marker_results_is_object check (jsonb_typeof(marker_results_json) = 'object'),
  constraint supplier_coa_records_sampling_window_check check (expires_at is null or sampled_at is null or expires_at >= sampled_at),
  constraint supplier_coa_records_verified_actor_check check (verified_at is null or verified_by is not null)
);

create table public.phytochem_specs (
  id uuid primary key default gen_random_uuid(),
  quality_spec_id uuid references public.quality_specs(id) on delete set null,
  ingredient_key text not null,
  marker_name text not null,
  measurement_unit text not null,
  min_value numeric,
  max_value numeric,
  preferred_target numeric,
  method_summary text,
  release_scope text not null default 'incoming_qc',
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint phytochem_specs_range_check check (min_value is null or max_value is null or max_value >= min_value),
  constraint phytochem_specs_preferred_target_check check (
    preferred_target is null
    or min_value is null
    or max_value is null
    or (preferred_target >= min_value and preferred_target <= max_value)
  ),
  constraint phytochem_specs_marker_scope_key unique (ingredient_key, marker_name, release_scope)
);

create table public.sensory_panel_sessions (
  id uuid primary key default gen_random_uuid(),
  session_code text not null unique,
  batch_id uuid references public.production_batches(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  site_code text,
  panel_type text not null,
  facilitator text,
  evaluated_at timestamptz not null default timezone('utc', now()),
  panel_notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint sensory_panel_sessions_parent_presence_check check (
    batch_id is not null or release_projection_id is not null
  )
);

create table public.sensory_scores (
  session_id uuid not null references public.sensory_panel_sessions(id) on delete cascade,
  panelist_id text not null,
  attribute public.sensory_attribute not null,
  score numeric not null,
  comment text,
  primary key (session_id, panelist_id, attribute),
  constraint sensory_scores_score_range_check check (score >= 0 and score <= 10)
);

create table public.objective_sensory_measurements (
  session_id uuid not null references public.sensory_panel_sessions(id) on delete cascade,
  metric_name text not null,
  measured_value numeric not null,
  measurement_unit text not null,
  instrument_calibration_id uuid references public.instrument_calibrations(id) on delete set null,
  notes text,
  primary key (session_id, metric_name)
);

create table public.environmental_checks (
  id uuid primary key default gen_random_uuid(),
  check_code text not null unique,
  site_code text not null,
  zone_code text not null,
  station_code text,
  batch_id uuid references public.production_batches(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  check_type text not null,
  measured_value numeric,
  measurement_unit text,
  result_status public.measure_pass_fail not null default 'na',
  observed_at timestamptz not null default timezone('utc', now()),
  observed_by text not null,
  evidence_uri text,
  follow_up_required boolean not null default false,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.capa_cases (
  id uuid primary key default gen_random_uuid(),
  capa_code text not null unique,
  site_code text not null,
  trigger_type text not null,
  trigger_reference_id uuid,
  title text not null,
  problem_statement text not null,
  containment_action text,
  root_cause text,
  corrective_action text,
  preventive_action text,
  owner_employee_code text not null,
  due_at timestamptz,
  status public.capa_case_status not null default 'open',
  context_json jsonb not null default '{}'::jsonb,
  verified_by text,
  verified_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint capa_cases_context_is_object check (jsonb_typeof(context_json) = 'object'),
  constraint capa_cases_verified_actor_check check (verified_at is null or verified_by is not null),
  constraint capa_cases_closed_status_check check (closed_at is null or status = 'closed')
);

create table public.capa_evidence (
  id uuid primary key default gen_random_uuid(),
  capa_case_id uuid not null references public.capa_cases(id) on delete cascade,
  evidence_type text not null,
  evidence_uri text,
  note text,
  recorded_by text not null,
  recorded_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

create table public.training_modules (
  id uuid primary key default gen_random_uuid(),
  module_code text not null unique,
  title text not null,
  station_code text,
  runtime_key text,
  audience text not null default 'operator',
  content_package_id uuid references public.knowledge_packages(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  pass_threshold numeric,
  module_payload jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint training_modules_module_payload_is_object check (jsonb_typeof(module_payload) = 'object'),
  constraint training_modules_pass_threshold_range_check check (
    pass_threshold is null or (pass_threshold >= 0 and pass_threshold <= 100)
  )
);

alter table public.training_verifications
  add column module_id uuid references public.training_modules(id) on delete set null;

create table public.digital_labels (
  id uuid primary key default gen_random_uuid(),
  label_code text not null unique,
  package_id uuid references public.knowledge_packages(id) on delete set null,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  menu_key text not null,
  locale text not null default 'th',
  label_type text not null,
  label_status public.digital_label_status not null default 'draft',
  payload_json jsonb not null default '{}'::jsonb,
  artifact_uri text,
  checksum_sha256 text,
  approved_by text,
  approved_at timestamptz,
  released_at timestamptz,
  superseded_by_label_id uuid references public.digital_labels(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint digital_labels_parent_presence_check check (
    package_id is not null or release_projection_id is not null
  ),
  constraint digital_labels_payload_is_object check (jsonb_typeof(payload_json) = 'object'),
  constraint digital_labels_approved_actor_check check (approved_at is null or approved_by is not null)
);

create table public.geographical_origins (
  id uuid primary key default gen_random_uuid(),
  origin_code text not null unique,
  ingredient_key text not null,
  country_code text not null,
  region_name text not null,
  claim_text text not null,
  evidence_requirements jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint geographical_origins_evidence_requirements_is_array check (jsonb_typeof(evidence_requirements) = 'array')
);

create table public.lot_origin_claims (
  id uuid primary key default gen_random_uuid(),
  source_lot_id uuid not null references public.source_lots(id) on delete cascade,
  origin_id uuid not null references public.geographical_origins(id) on delete restrict,
  claim_reference text,
  evidence_uri text,
  verified boolean not null default false,
  verified_by text,
  verified_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lot_origin_claims_verified_actor_check check (verified_at is null or verified_by is not null),
  constraint lot_origin_claims_source_origin_key unique (source_lot_id, origin_id)
);

create index ix_approved_vendors_status_risk
  on public.approved_vendors (approval_status, risk_level, vendor_name);

create index ix_source_lots_approved_vendor
  on public.source_lots (approved_vendor_id, received_at desc);

create index ix_supplier_coa_records_vendor_status_time
  on public.supplier_coa_records (vendor_id, verification_status, created_at desc);

create index ix_supplier_coa_records_source_lot
  on public.supplier_coa_records (source_lot_id, created_at desc);

create unique index ux_supplier_coa_records_lot_certificate
  on public.supplier_coa_records (source_lot_id, coalesce(certificate_reference, coa_code));

create index ix_phytochem_specs_ingredient_marker
  on public.phytochem_specs (ingredient_key, marker_name, release_scope);

create index ix_sensory_panel_sessions_batch_time
  on public.sensory_panel_sessions (batch_id, evaluated_at desc);

create index ix_sensory_panel_sessions_release_time
  on public.sensory_panel_sessions (release_projection_id, evaluated_at desc);

create index ix_environmental_checks_site_time
  on public.environmental_checks (site_code, observed_at desc);

create index ix_environmental_checks_status_type
  on public.environmental_checks (result_status, check_type);

create index ix_capa_cases_site_status_due
  on public.capa_cases (site_code, status, due_at);

create index ix_capa_evidence_case_time
  on public.capa_evidence (capa_case_id, recorded_at desc);

create index ix_training_modules_station_runtime
  on public.training_modules (station_code, runtime_key, active);

create index ix_training_verifications_module_status
  on public.training_verifications (module_id, verification_status, verified_at desc)
  where module_id is not null;

create index ix_digital_labels_menu_status
  on public.digital_labels (menu_key, label_status, created_at desc);

create index ix_digital_labels_release
  on public.digital_labels (release_projection_id, label_status, created_at desc);

create index ix_geographical_origins_ingredient_region
  on public.geographical_origins (ingredient_key, country_code, region_name);

create index ix_lot_origin_claims_source_verified
  on public.lot_origin_claims (source_lot_id, verified, created_at desc);

create trigger trg_approved_vendors_set_updated_at
before update on public.approved_vendors
for each row execute function public.set_updated_at();

create trigger trg_supplier_coa_records_set_updated_at
before update on public.supplier_coa_records
for each row execute function public.set_updated_at();

create trigger trg_phytochem_specs_set_updated_at
before update on public.phytochem_specs
for each row execute function public.set_updated_at();

create trigger trg_sensory_panel_sessions_set_updated_at
before update on public.sensory_panel_sessions
for each row execute function public.set_updated_at();

create trigger trg_environmental_checks_set_updated_at
before update on public.environmental_checks
for each row execute function public.set_updated_at();

create trigger trg_capa_cases_set_updated_at
before update on public.capa_cases
for each row execute function public.set_updated_at();

create trigger trg_training_modules_set_updated_at
before update on public.training_modules
for each row execute function public.set_updated_at();

create trigger trg_digital_labels_set_updated_at
before update on public.digital_labels
for each row execute function public.set_updated_at();

create trigger trg_geographical_origins_set_updated_at
before update on public.geographical_origins
for each row execute function public.set_updated_at();

create trigger trg_lot_origin_claims_set_updated_at
before update on public.lot_origin_claims
for each row execute function public.set_updated_at();