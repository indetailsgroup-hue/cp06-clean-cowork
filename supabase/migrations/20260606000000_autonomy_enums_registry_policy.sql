-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 1/12: Enum types, action_type_registry, and autonomy_policy.
--
-- Layered on the shipped foundations (applies after ai-predictive-ordering
-- 20260605*, ai-sales-forecasting 20260604*, C12 20260603*, A1 20260602*).
-- Reuses the existing public.set_updated_at() trigger function; never redefines
-- the auth, topology, or food-safety models.
-- Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.7, 2.1, 12.1
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enum types
-- Note: the tier enum is named autonomy_ladder_tier (not autonomy_tier) to avoid
-- a collision with the pre-existing public.autonomy_tier enum from AI Predictive
-- Ordering (20260605*), which is a different 2-value type already in use by
-- public.purchase_order. This module never redefines existing types.
-- -----------------------------------------------------------------------------
create type public.autonomy_ladder_tier as enum (
  'L0_advisory', 'L1_propose', 'L2_auto_within_guardrail', 'L3_auto_with_notify'
);

create type public.risk_class as enum ('low', 'medium', 'high');

create type public.policy_scope as enum ('global', 'role', 'site');

create type public.guardrail_result as enum ('pass', 'fail', 'not_evaluated');

create type public.autonomy_event_type as enum (
  'action_type_registered',
  'policy_set',
  'policy_retired',
  'autonomous_executed',
  'guardrail_escalated',
  'action_reversed',
  'escalation_resolved'
);

-- -----------------------------------------------------------------------------
-- Table: action_type_registry
-- Binds each AI-actionable operation to a risk class, an autonomy ceiling, and
-- the R-02 binding flag. The two check constraints enforce P2 at the DB level:
-- an r02_bound row must be high, and a non-low row can carry at most L1_propose.
-- -----------------------------------------------------------------------------
create table public.action_type_registry (
  id uuid primary key default gen_random_uuid(),
  action_type text not null,
  risk_class public.risk_class not null,
  max_allowed_tier public.autonomy_ladder_tier not null default 'L0_advisory',
  r02_bound boolean not null default false,
  description text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint action_type_registry_action_type_unique unique (action_type),
  -- A high (or r02_bound) action can never carry an autonomous ceiling (Req 1.3/1.4; P2).
  constraint action_type_registry_ceiling_for_risk check (
    (risk_class = 'low')
    or (max_allowed_tier in ('L0_advisory', 'L1_propose'))
  ),
  -- r02_bound implies high (Req 1.2; P2).
  constraint action_type_registry_r02_implies_high check (
    (not r02_bound) or (risk_class = 'high')
  )
);

create index idx_action_type_registry_risk on public.action_type_registry(risk_class);

create trigger action_type_registry_set_updated_at
  before update on public.action_type_registry
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Table: autonomy_policy
-- Scoped (global | role | site) autonomy tier configuration with an effective
-- window. The "policy tier within the registry ceiling" rule (Req 2.3) is
-- enforced in set_autonomy_policy (needs a cross-row registry lookup).
-- -----------------------------------------------------------------------------
create table public.autonomy_policy (
  id uuid primary key default gen_random_uuid(),
  action_type text not null,
  scope public.policy_scope not null,
  scope_ref text,                         -- null for global; role name for role; site_code for site
  tier public.autonomy_ladder_tier not null,
  effective_from timestamptz not null default timezone('utc', now()),
  effective_to timestamptz,
  set_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  -- global has no scope_ref; role/site require one (Req 2.1).
  constraint autonomy_policy_scope_ref_shape check (
    (scope = 'global' and scope_ref is null)
    or (scope in ('role', 'site') and scope_ref is not null)
  )
);

create index idx_autonomy_policy_action on public.autonomy_policy(action_type);
create index idx_autonomy_policy_scope on public.autonomy_policy(scope, scope_ref);
