-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 2/12: Append-only autonomous_action_log.
--
-- One immutable row per autonomous execution. UPDATE/DELETE are rejected at the
-- database level (append-only by trigger), mirroring A1/C12/forecasting/ordering.
-- Reversals are recorded as new rows, never mutations (P5). The guardrail check
-- constraint enforces P3 structurally: an L2/L3 execution row cannot exist
-- unless guardrail_result = 'pass'.
--
-- Layered on 20260606000000 (enums autonomy_ladder_tier, guardrail_result).
-- agent_run_id is a soft reference to public.agent_runs(id) -- no hard FK, the
-- control plane is not duplicated here.
-- Requirements: 6.1, 6.2, 6.3, 4.6
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Table: autonomous_action_log (append-only)
-- -----------------------------------------------------------------------------
create table public.autonomous_action_log (
  id uuid primary key default gen_random_uuid(),
  action_type text not null,
  principal text not null,
  agent_run_id uuid,                      -- soft ref to public.agent_runs(id); control plane not duplicated
  site_code text,
  tier_used public.autonomy_ladder_tier not null,
  guardrail_result public.guardrail_result not null,
  payload_before jsonb,
  payload_after jsonb,
  executed_at timestamptz not null default timezone('utc', now()),
  reversible_until timestamptz,
  reversed_by text,
  reversed_at timestamptz,
  detail jsonb not null default '{}'::jsonb,
  -- An L2/L3 execution row must carry a passing guardrail (Req 4.6; P3).
  constraint autonomous_action_log_guardrail_pass_for_exec check (
    tier_used in ('L0_advisory', 'L1_propose')
    or guardrail_result = 'pass'
  )
);

-- -----------------------------------------------------------------------------
-- Append-only enforcement: reject any UPDATE/DELETE at the database level (P5).
-- -----------------------------------------------------------------------------
create or replace function public.prevent_autonomous_action_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'autonomous_action_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger autonomous_action_log_immutable
  before update or delete on public.autonomous_action_log
  for each row execute function public.prevent_autonomous_action_mutation();

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
create index idx_autonomous_action_log_action on public.autonomous_action_log(action_type);
create index idx_autonomous_action_log_site on public.autonomous_action_log(site_code);
create index idx_autonomous_action_log_executed_at on public.autonomous_action_log(executed_at);
create index idx_autonomous_action_log_agent_run on public.autonomous_action_log(agent_run_id);
