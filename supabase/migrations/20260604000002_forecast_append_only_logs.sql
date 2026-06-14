-- AI Sales Forecasting — Append-only Input Sync Log and Audit Log
-- Creates the forecast_input_sync_log and forecast_audit_log tables, each with an
-- append-only immutability trigger (mirrors the A1 enterprise_audit_log / C12
-- federation_audit_log pattern). Append-only is enforced at the database via a
-- BEFORE UPDATE OR DELETE trigger that raises (Req 3.2, 11.2).
-- Reuses the sync_source, sync_status, and forecast_event_type enums created in
-- 20260604000000 — does NOT recreate them.
-- Applies AFTER A1 (20260602*) and C12 (20260603*) and the forecast core tables
-- (20260604000000); does NOT redefine the auth model.

-- =============================================================================
-- Table: forecast_input_sync_log (append-only)
-- =============================================================================
-- Records each input synchronization attempt (POS, LINE, aggregator) per branch
-- with status, ingested record count, optional error detail, and timing.
-- A failed sync is appended without disturbing prior successful syncs (Req 3.4).

create table public.forecast_input_sync_log (
  id uuid primary key default gen_random_uuid(),
  source public.sync_source not null,
  site_code text not null,
  status public.sync_status not null,
  record_count integer not null default 0
    constraint forecast_sync_log_record_count_non_negative check (record_count >= 0),
  error_detail jsonb,
  synced_at timestamptz not null default timezone('utc', now())
);

-- =============================================================================
-- Function: prevent_sync_log_mutation
-- Raises an exception if any UPDATE or DELETE is attempted on the sync log
-- =============================================================================

create or replace function public.prevent_sync_log_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'forecast_input_sync_log is append-only: % not allowed', tg_op;
end;
$$;

-- =============================================================================
-- Trigger: forecast_input_sync_log_immutable
-- Fires BEFORE UPDATE or DELETE to block mutation of sync-log records
-- =============================================================================

create trigger forecast_input_sync_log_immutable
  before update or delete on public.forecast_input_sync_log
  for each row execute function public.prevent_sync_log_mutation();

-- =============================================================================
-- Indexes: forecast_input_sync_log
-- =============================================================================

create index idx_sync_log_site on public.forecast_input_sync_log(site_code);
create index idx_sync_log_source on public.forecast_input_sync_log(source);
create index idx_sync_log_synced_at on public.forecast_input_sync_log(synced_at);
create index idx_sync_log_site_source_status on public.forecast_input_sync_log(site_code, source, status);

-- =============================================================================
-- Table: forecast_audit_log (append-only)
-- =============================================================================
-- Immutable record of generation, override, accuracy, and sync events. Override
-- events carry before/after state plus the unchanged Base_Forecast value to prove
-- the base was not mutated (Req 11.1, 11.3).

create table public.forecast_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.forecast_event_type not null,
  site_code text not null,
  entity_ref uuid,
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,
  after_state jsonb,
  detail jsonb not null default '{}'::jsonb
);

-- =============================================================================
-- Function: prevent_forecast_audit_mutation
-- Raises an exception if any UPDATE or DELETE is attempted on the audit log
-- =============================================================================

create or replace function public.prevent_forecast_audit_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'forecast_audit_log is append-only: % not allowed', tg_op;
end;
$$;

-- =============================================================================
-- Trigger: forecast_audit_log_immutable
-- Fires BEFORE UPDATE or DELETE to block mutation of audit records
-- =============================================================================

create trigger forecast_audit_log_immutable
  before update or delete on public.forecast_audit_log
  for each row execute function public.prevent_forecast_audit_mutation();

-- =============================================================================
-- Indexes: forecast_audit_log
-- =============================================================================

create index idx_forecast_audit_event on public.forecast_audit_log(event_type);
create index idx_forecast_audit_site on public.forecast_audit_log(site_code);
create index idx_forecast_audit_performed_by on public.forecast_audit_log(performed_by);
create index idx_forecast_audit_performed_at on public.forecast_audit_log(performed_at);
