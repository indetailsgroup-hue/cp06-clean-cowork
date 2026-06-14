-- Enterprise Structure & Topology (Module A1) — Audit Log Table
-- Creates enterprise_audit_log table with append-only immutability trigger
-- Uses enterprise_audit_action enum type from 20260602000000 migration
-- Does NOT include RLS policies or indexes (separate migrations)

-- =============================================================================
-- Table: enterprise_audit_log
-- =============================================================================

create table public.enterprise_audit_log (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  action_type public.enterprise_audit_action not null,
  changed_fields jsonb not null default '{}'::jsonb,
  performed_by text not null,
  performed_at timestamptz not null default now()
);

-- =============================================================================
-- Function: prevent_audit_mutation
-- Raises an exception if any UPDATE or DELETE is attempted on the audit log
-- =============================================================================

create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'enterprise_audit_log is append-only: % not allowed', tg_op;
end;
$$;

-- =============================================================================
-- Trigger: enterprise_audit_log_immutable
-- Fires BEFORE UPDATE or DELETE to block mutation of audit records
-- =============================================================================

create trigger enterprise_audit_log_immutable
  before update or delete on public.enterprise_audit_log
  for each row execute function public.prevent_audit_mutation();
