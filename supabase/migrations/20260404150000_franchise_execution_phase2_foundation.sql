-- Franchise Execution Phase 2 Foundation
-- Depends on:
--   20260404143000_knowledge_quality_foundation.sql
--   20260404144000_knowledge_quality_orchestration_and_rls.sql
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql

create type public.operational_override_status as enum (
  'draft',
  'submitted',
  'approved',
  'active',
  'rejected',
  'cancelled',
  'expired',
  'reverted'
);

create type public.operational_override_scope as enum (
  'site_only',
  'site_runtime_key',
  'site_station',
  'site_dispatch'
);

create type public.training_verification_step as enum (
  'see_it',
  'try_it',
  'check_it'
);

create type public.training_verification_status as enum (
  'pending',
  'passed',
  'failed',
  'waived',
  'expired'
);

create type public.station_certification_status as enum (
  'pending',
  'active',
  'suspended',
  'revoked',
  'expired'
);

create type public.dispatch_handover_status as enum (
  'prepared',
  'sealed',
  'handed_over',
  'delayed',
  'returned',
  'cancelled'
);

create table public.operational_override_requests (
  id uuid primary key default gen_random_uuid(),
  override_code text not null unique,
  site_code text not null,
  runtime_key text,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  package_id uuid references public.knowledge_packages(id) on delete set null,
  target_scope public.operational_override_scope not null default 'site_only',
  target_key text,
  request_type text not null,
  title text not null,
  risk_level public.risk_level not null default 'low',
  requested_adjustment jsonb not null default '{}'::jsonb,
  justification text not null default '',
  requested_by text not null,
  request_status public.operational_override_status not null default 'draft',
  review_notes text,
  approved_by text,
  approved_at timestamptz,
  effective_from timestamptz not null default timezone('utc', now()),
  effective_until timestamptz not null,
  activated_at timestamptz,
  expired_at timestamptz,
  reverted_at timestamptz,
  revert_notes text,
  evidence_uri text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint operational_override_requested_adjustment_is_object check (jsonb_typeof(requested_adjustment) = 'object'),
  constraint operational_override_risk_level_check check (risk_level in ('low', 'medium')),
  constraint operational_override_effective_window_check check (effective_until >= effective_from),
  constraint operational_override_target_scope_check check (
    (target_scope = 'site_only' and target_key is null)
    or (target_scope <> 'site_only' and target_key is not null)
  ),
  constraint operational_override_approval_actor_check check (approved_at is null or approved_by is not null)
);

create unique index ux_operational_override_requests_one_active_target
  on public.operational_override_requests (
    site_code,
    request_type,
    target_scope,
    coalesce(target_key, ''),
    coalesce(runtime_key, '')
  )
  where request_status = 'active';

create table public.training_verifications (
  id uuid primary key default gen_random_uuid(),
  verification_code text not null unique,
  operator_employee_code text not null,
  site_code text not null,
  station_code text not null,
  runtime_key text,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  training_step public.training_verification_step not null,
  verification_status public.training_verification_status not null default 'pending',
  quiz_score numeric,
  target_score numeric,
  evidence_uri text,
  sensor_payload jsonb not null default '{}'::jsonb,
  review_notes text,
  verified_by text,
  verified_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint training_verifications_sensor_payload_is_object check (jsonb_typeof(sensor_payload) = 'object'),
  constraint training_verifications_quiz_score_range_check check (quiz_score is null or (quiz_score >= 0 and quiz_score <= 100)),
  constraint training_verifications_target_score_range_check check (target_score is null or (target_score >= 0 and target_score <= 100)),
  constraint training_verifications_verified_actor_check check (verified_at is null or verified_by is not null)
);

create table public.station_certifications (
  id uuid primary key default gen_random_uuid(),
  certification_code text not null unique,
  operator_employee_code text not null,
  site_code text not null,
  station_code text not null,
  runtime_key text,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  certification_status public.station_certification_status not null default 'pending',
  issued_by text,
  issued_at timestamptz,
  valid_from timestamptz not null default timezone('utc', now()),
  valid_until timestamptz,
  requirements_snapshot jsonb not null default '{}'::jsonb,
  source_verification_ids uuid[] not null default '{}',
  suspended_at timestamptz,
  suspended_by text,
  suspension_reason text,
  revoked_at timestamptz,
  revoked_by text,
  revoke_reason text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint station_certifications_requirements_snapshot_is_object check (jsonb_typeof(requirements_snapshot) = 'object'),
  constraint station_certifications_valid_window_check check (valid_until is null or valid_until >= valid_from),
  constraint station_certifications_issued_actor_check check (issued_at is null or issued_by is not null),
  constraint station_certifications_suspended_actor_check check (suspended_at is null or suspended_by is not null),
  constraint station_certifications_revoked_actor_check check (revoked_at is null or revoked_by is not null)
);

create unique index ux_station_certifications_one_active_per_station
  on public.station_certifications (operator_employee_code, site_code, station_code)
  where certification_status = 'active';

create table public.dispatch_handover_events (
  id uuid primary key default gen_random_uuid(),
  order_reference text not null,
  site_code text not null,
  menu_key text not null,
  runtime_key text not null,
  batch_id uuid not null references public.production_batches(id) on delete restrict,
  release_projection_id uuid references public.release_projections(id) on delete set null,
  handover_status public.dispatch_handover_status not null default 'prepared',
  rider_reference text,
  packaging_type text,
  seal_check public.measure_pass_fail not null default 'na',
  final_temp_c numeric,
  dispatch_window_min integer,
  delay_minutes integer,
  delay_reason text,
  handover_evidence_uri text,
  recorded_by text not null,
  recorded_at timestamptz not null default timezone('utc', now()),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint dispatch_handover_events_dispatch_window_check check (dispatch_window_min is null or dispatch_window_min >= 0),
  constraint dispatch_handover_events_delay_minutes_check check (delay_minutes is null or delay_minutes >= 0),
  constraint dispatch_handover_events_delay_reason_check check (
    handover_status <> 'delayed'
    or delay_reason is not null
  )
);

create view public.active_operational_override_requests as
select *
from public.operational_override_requests
where request_status = 'active'
  and effective_from <= timezone('utc', now())
  and effective_until >= timezone('utc', now())
  and reverted_at is null;

create view public.current_station_certifications as
select distinct on (operator_employee_code, site_code, station_code)
  id,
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
  source_verification_ids,
  created_at,
  updated_at
from public.station_certifications
where certification_status = 'active'
  and (valid_until is null or valid_until >= timezone('utc', now()))
order by operator_employee_code, site_code, station_code, issued_at desc, id desc;

create view public.current_dispatch_handover_events as
select distinct on (order_reference, site_code)
  id,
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
  notes,
  created_at,
  updated_at
from public.dispatch_handover_events
order by order_reference, site_code, recorded_at desc, id desc;

create index ix_operational_override_requests_site_status_time
  on public.operational_override_requests (site_code, request_status, effective_from desc);

create index ix_operational_override_requests_target
  on public.operational_override_requests (target_scope, target_key);

create index ix_training_verifications_employee_station_step
  on public.training_verifications (operator_employee_code, site_code, station_code, training_step, verified_at desc);

create index ix_station_certifications_employee_station_status
  on public.station_certifications (operator_employee_code, site_code, station_code, certification_status);

create index ix_dispatch_handover_events_order_time
  on public.dispatch_handover_events (order_reference, recorded_at desc);

create index ix_dispatch_handover_events_site_time
  on public.dispatch_handover_events (site_code, recorded_at desc);

create trigger trg_operational_override_requests_set_updated_at
before update on public.operational_override_requests
for each row execute function public.set_updated_at();

create trigger trg_training_verifications_set_updated_at
before update on public.training_verifications
for each row execute function public.set_updated_at();

create trigger trg_station_certifications_set_updated_at
before update on public.station_certifications
for each row execute function public.set_updated_at();

create trigger trg_dispatch_handover_events_set_updated_at
before update on public.dispatch_handover_events
for each row execute function public.set_updated_at();