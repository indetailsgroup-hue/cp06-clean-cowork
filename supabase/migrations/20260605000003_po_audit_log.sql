-- AI Predictive Ordering — Append-only po_audit_log
-- Creates the append-only audit table for the ordering module:
--   po_audit_log, the prevent_po_audit_mutation() guard function, the
--   po_audit_log_immutable trigger (rejects UPDATE/DELETE at the DB level),
--   and the event/site/performed_by/performed_at/session indexes.
-- Mirrors the A1/C12/forecasting append-only audit pattern (Req 14.1, 14.2).
-- Depends on the public.po_event_type enum from 20260605000000.
-- Does NOT define RLS policies (those live in a later RLS migration).

-- =============================================================================
-- Table: po_audit_log (append-only)
-- =============================================================================

create table public.po_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.po_event_type not null,
  site_code text not null,
  entity_ref uuid,
  session_ref uuid,
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,
  after_state jsonb,
  detail jsonb not null default '{}'::jsonb
);

-- =============================================================================
-- Append-only guard: reject UPDATE/DELETE at the database level
-- =============================================================================

create or replace function public.prevent_po_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'po_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger po_audit_log_immutable
  before update or delete on public.po_audit_log
  for each row execute function public.prevent_po_audit_mutation();

-- =============================================================================
-- Indexes
-- =============================================================================

create index idx_po_audit_event on public.po_audit_log(event_type);
create index idx_po_audit_site on public.po_audit_log(site_code);
create index idx_po_audit_performed_by on public.po_audit_log(performed_by);
create index idx_po_audit_performed_at on public.po_audit_log(performed_at);
create index idx_po_audit_session on public.po_audit_log(session_ref);
