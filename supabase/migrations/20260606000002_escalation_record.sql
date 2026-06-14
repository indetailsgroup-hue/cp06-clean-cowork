-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 3/12: escalation_record.
--
-- Exactly one escalation_record is written per guardrail failure (P4): a failed
-- guardrail demotes the action to L1_propose, records the escalation, and mutates
-- no business state. A permitted human later resolves the escalation (sets
-- resolved_at/resolved_by) without any retroactive autonomous execution.
--
-- Layered on 20260606000000 (enum autonomy_ladder_tier) and 20260606000001
-- (autonomous_action_log). Reuses the existing public.set_updated_at() trigger
-- function; never redefines it.
-- Requirements: 5.1, 5.2
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Table: escalation_record
-- action_log_id softly correlates an escalation to its triggering execution
-- attempt; demoted_to_tier defaults to L1_propose (the guardrail-failure demote
-- target). resolved_at is null while the escalation is open.
-- -----------------------------------------------------------------------------
create table public.escalation_record (
  id uuid primary key default gen_random_uuid(),
  action_log_id uuid references public.autonomous_action_log(id),
  action_type text not null,
  reason text not null,
  demoted_to_tier public.autonomy_ladder_tier not null default 'L1_propose',
  escalated_to_role text not null,
  site_code text,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- Indexes
-- idx_escalation_record_open accelerates the open-queue lookup (resolved_at null).
-- -----------------------------------------------------------------------------
create index idx_escalation_record_action_type on public.escalation_record(action_type);
create index idx_escalation_record_site on public.escalation_record(site_code);
create index idx_escalation_record_open on public.escalation_record(resolved_at);

-- -----------------------------------------------------------------------------
-- updated_at maintenance: reuse the existing public.set_updated_at() (do NOT
-- redefine it).
-- -----------------------------------------------------------------------------
create trigger escalation_record_set_updated_at
  before update on public.escalation_record
  for each row execute function public.set_updated_at();
