-- Security & Access Federation (Module C12) — Federation Audit Log
-- Creates the federation_audit_log table with an append-only immutability trigger
-- (mirrors A1 enterprise_audit_log pattern). Uses the federation_event_type enum
-- from 20260603000000. Append-only is enforced at the database via a BEFORE
-- UPDATE OR DELETE trigger that raises (Req 9.1, 9.2).
-- Retention (Req 9.4): entries are retained >= 3 years; no automated deletion is
-- implemented — the immutability trigger guarantees no premature loss. Any future
-- archival job must copy, never delete within the retention window.
-- Applies after the C12 reviews/projection migration (20260603000002).

-- =============================================================================
-- Table: federation_audit_log
-- =============================================================================

create table public.federation_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.federation_event_type not null,
  principal_id uuid,
  role_key text,
  site_code text,
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,
  after_state jsonb,
  detail jsonb not null default '{}'::jsonb
);

-- =============================================================================
-- Function: prevent_federation_audit_mutation
-- Raises an exception if any UPDATE or DELETE is attempted on the audit log
-- (mirrors A1 enterprise_audit_log)
-- =============================================================================

create or replace function public.prevent_federation_audit_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'federation_audit_log is append-only: % not allowed', tg_op;
end;
$$;

-- =============================================================================
-- Trigger: federation_audit_log_immutable
-- Fires BEFORE UPDATE or DELETE to block mutation of audit records
-- =============================================================================

create trigger federation_audit_log_immutable
  before update or delete on public.federation_audit_log
  for each row execute function public.prevent_federation_audit_mutation();

-- =============================================================================
-- Indexes
-- =============================================================================

create index idx_fed_audit_event_type on public.federation_audit_log(event_type);
create index idx_fed_audit_principal on public.federation_audit_log(principal_id);
create index idx_fed_audit_role on public.federation_audit_log(role_key);
create index idx_fed_audit_site on public.federation_audit_log(site_code);
create index idx_fed_audit_performed_by on public.federation_audit_log(performed_by);
create index idx_fed_audit_performed_at on public.federation_audit_log(performed_at);
