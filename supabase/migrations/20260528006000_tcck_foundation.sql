-- 20260528006000_tcck_foundation.sql
-- ============================================================================
-- TCCK governance foundation tables (artifacts / gates / evidence / audit logs).
--
-- BACKFILL MIGRATION: these tables were referenced by later migrations
--   20260528007000_tcck_approve_gate_rpc.sql (+ ...007500, ...008000)
-- and by application code (src/features/tcck/**, src/data/gateApprovalBackend.ts,
-- src/components/composition/GovernancePreviewRoute.tsx) but no migration ever
-- created them — so `supabase db reset` failed with
--   relation "public.tcck_gates" does not exist (SQLSTATE 42P01).
-- This migration creates the missing foundation, reverse-engineered from those
-- references, and is versioned (…006000) to run BEFORE the RPCs that need it.
--
-- Column contract derived from:
--   • tcck_approve_gate RPC: tcck_gates(id, artifact_id, current_state,
--     requested_state); tcck_artifacts(id, state); tcck_audit_logs(actor_id,
--     action, target_id, metadata)
--   • RecipeDetailScreen.tsx / IngredientListScreen.tsx: tcck_artifacts(human_id,
--     display_name, module_type, state, owner_id, risk_level, verification_label,
--     boundary_caveat, created_at, updated_at); tcck_evidence(human_id,
--     artifact_id, evidence_type, source_type, verification_label, uploaded_by,
--     review_status, caveat); tcck_gates(human_id, gate_type, current_state,
--     requested_state, missing_evidence, risk_labels, boundary_statements)
--   • GovernancePreviewRoute.tsx: tcck_gates(gate_type, artifact_id, status,
--     owner_id) read defensively with fallbacks
--
-- ⚠️ SECURITY REVIEW NEEDED: this feature uses a DIFFERENT auth model from the
-- rest of the codebase — app_metadata.role with values 'L4' | 'L5' | 'L6'
-- (not app_metadata.roles[]). The app performs client-side INSERT/SELECT against
-- these tables, so RLS below grants authenticated users CRUD. Tighten to the
-- intended level model (e.g. INSERT/UPDATE for L4+, governance-only deletes)
-- once the TCCK governance spec is authored.
--
-- Depends on:
--   public.set_updated_at()  (20260404143000_knowledge_quality_foundation.sql)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Table: tcck_artifacts — master-data artifacts (ingredients, recipes, …)
-- ---------------------------------------------------------------------------
create table if not exists public.tcck_artifacts (
  id uuid primary key default gen_random_uuid(),
  human_id text not null,
  display_name text not null,
  module_type text not null,
  state text not null default 'DRAFT',
  owner_id text,
  risk_level text,
  verification_label text,
  boundary_caveat text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tcck_artifacts_module_type_idx
  on public.tcck_artifacts (module_type);
create index if not exists tcck_artifacts_state_idx
  on public.tcck_artifacts (state);

drop trigger if exists tcck_artifacts_set_updated_at on public.tcck_artifacts;
create trigger tcck_artifacts_set_updated_at
  before update on public.tcck_artifacts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Table: tcck_gates — governance state-transition gates for an artifact
-- ---------------------------------------------------------------------------
create table if not exists public.tcck_gates (
  id uuid primary key default gen_random_uuid(),
  human_id text,
  artifact_id uuid not null references public.tcck_artifacts(id) on delete cascade,
  gate_type text,
  current_state text not null,
  requested_state text not null,
  status text,
  owner_id text,
  missing_evidence jsonb not null default '[]'::jsonb,
  risk_labels jsonb not null default '[]'::jsonb,
  boundary_statements jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tcck_gates_artifact_id_idx
  on public.tcck_gates (artifact_id);

drop trigger if exists tcck_gates_set_updated_at on public.tcck_gates;
create trigger tcck_gates_set_updated_at
  before update on public.tcck_gates
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Table: tcck_evidence — evidence records attached to an artifact
-- ---------------------------------------------------------------------------
create table if not exists public.tcck_evidence (
  id uuid primary key default gen_random_uuid(),
  human_id text,
  artifact_id uuid not null references public.tcck_artifacts(id) on delete cascade,
  evidence_type text,
  source_type text,
  verification_label text,
  uploaded_by text,
  review_status text,
  caveat text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tcck_evidence_artifact_id_idx
  on public.tcck_evidence (artifact_id);

drop trigger if exists tcck_evidence_set_updated_at on public.tcck_evidence;
create trigger tcck_evidence_set_updated_at
  before update on public.tcck_evidence
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Table: tcck_audit_logs — append-only governance action log
-- ---------------------------------------------------------------------------
create table if not exists public.tcck_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id text not null,
  action text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists tcck_audit_logs_target_id_idx
  on public.tcck_audit_logs (target_id);
create index if not exists tcck_audit_logs_created_at_idx
  on public.tcck_audit_logs (created_at);

-- ============================================================================
-- RLS — authenticated CRUD (see SECURITY REVIEW note in the header)
-- ============================================================================
alter table public.tcck_artifacts enable row level security;
alter table public.tcck_gates enable row level security;
alter table public.tcck_evidence enable row level security;
alter table public.tcck_audit_logs enable row level security;

-- tcck_artifacts: authenticated read + write
create policy tcck_artifacts_authenticated_read on public.tcck_artifacts
  for select to authenticated using (true);
create policy tcck_artifacts_authenticated_insert on public.tcck_artifacts
  for insert to authenticated with check (true);
create policy tcck_artifacts_authenticated_update on public.tcck_artifacts
  for update to authenticated using (true) with check (true);

-- tcck_gates: authenticated read + write
create policy tcck_gates_authenticated_read on public.tcck_gates
  for select to authenticated using (true);
create policy tcck_gates_authenticated_insert on public.tcck_gates
  for insert to authenticated with check (true);
create policy tcck_gates_authenticated_update on public.tcck_gates
  for update to authenticated using (true) with check (true);

-- tcck_evidence: authenticated read + write
create policy tcck_evidence_authenticated_read on public.tcck_evidence
  for select to authenticated using (true);
create policy tcck_evidence_authenticated_insert on public.tcck_evidence
  for insert to authenticated with check (true);
create policy tcck_evidence_authenticated_update on public.tcck_evidence
  for update to authenticated using (true) with check (true);

-- tcck_audit_logs: authenticated read; inserts happen via SECURITY DEFINER RPC
-- (tcck_approve_gate) and service_role. No client UPDATE/DELETE (append-only).
create policy tcck_audit_logs_authenticated_read on public.tcck_audit_logs
  for select to authenticated using (true);
create policy tcck_audit_logs_service_insert on public.tcck_audit_logs
  for insert to service_role with check (true);
