-- 20260419120000_sensory_panel_results.sql
-- ============================================================================
-- ISO 4120:2021 Triangle + QDA + Hedonic sensory panel results
-- Linked to CP recipe change proposals (first user: CP-06 citrate overlay).
-- 5-signature sign-off required before production_binding = true.
-- 5-year retention per Thai FDA GMP 420 — no delete policy.
-- ----------------------------------------------------------------------------
-- Column contract: MUST remain parse-safe against
--   src/components/tabs/SensoryPanelResultsTab.tsx :: SensoryPanelResultSchema
-- ----------------------------------------------------------------------------
-- RLS role model: this codebase uses JWT app_metadata.roles via
--   public.has_any_app_role(text[]) (see 20260404145000_..._auth_claims_...).
--   There is NO public.user_roles table. Mapping:
--     rd_lead      -> 'food_science'
--     panel_lead   -> 'food_science'
--     qa           -> 'qa_release'
--     food_safety  -> 'qa_release'
--     gm           -> 'executive_owner'
--   'admin' always retains full access.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table if not exists public.sensory_panel_results (
  id                    uuid primary key default gen_random_uuid(),
  panel_id              text not null unique,                 -- e.g. 'CP06-CITRATE-2026-04-25'
  cp_series             text not null,                        -- 'CP-06'
  session_date          date not null,
  -- panel_lead: FK to auth.users per Thai FDA GMP 420 (5-year immutable audit trail).
  --   Role check (must hold 'food_science' or 'qa_supervisor') is enforced at
  --   INSERT/UPDATE time via the RLS WITH CHECK policies below — PostgreSQL
  --   row-level CHECK constraints cannot read auth.* / app_metadata at row time.
  --   ON DELETE RESTRICT: never allow a panel-lead user to be deleted while any
  --   audit row references them.
  panel_lead            uuid not null references auth.users(id) on delete restrict,
  panelist_count        smallint not null check (panelist_count >= 24),  -- ISO 4120 n >= 24
  water_hardness        text not null check (water_hardness in ('soft','hard')),

  -- JSONB blobs matching the Zod schema in SensoryPanelResultsTab.tsx:
  --   arms    : TriangleTestArmSchema[]   (array)
  --   qda     : Record<arm_name, QdaAttributeSchema>   (object)
  --   hedonic : Record<arm_name, HedonicArmSchema>     (object)
  arms                  jsonb not null,
  qda                   jsonb not null,
  hedonic               jsonb not null,

  recommendation        text not null check (recommendation in (
    'ship_0_15',
    'ship_0_30_offset',
    'escalate_option_c',
    'reformulate'
  )),

  -- linked_proposal: enforced regex matches the recipe-change-proposal canonical id
  --   pattern: 'CP-NN-YYYY-MM-DD-<slug>'  (slug = lowercase a-z0-9 + dashes, 1..40 chars)
  -- Decision (2026-04-19, data-integrity-H1): no public.node_patch_proposals table
  --   exists in schema yet, so a hard FK is not possible. We enforce a strict
  --   regex CHECK now and migrate to a real FK in a follow-up migration once the
  --   proposals table lands. See COMMENT below for the freeform → FK migration path.
  linked_proposal       text not null
    constraint sensory_panel_results_linked_proposal_format_chk
    check (linked_proposal ~ '^CP-[0-9]{2}-[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9][a-z0-9-]{0,39}$'),

  -- TCCK audit-trail linter standard (8 columns incl. id, created_at/by, updated_at/by)
  created_at            timestamptz not null default now(),
  created_by            uuid not null references auth.users(id),
  updated_at            timestamptz not null default now(),
  updated_by            uuid references auth.users(id),

  -- 5-signature sign-off gate
  signoff_rd_lead       boolean not null default false,
  signoff_panel_lead    boolean not null default false,
  signoff_qa            boolean not null default false,
  signoff_food_safety   boolean not null default false,
  signoff_gm            boolean not null default false,

  production_binding    boolean generated always as (
    signoff_rd_lead
      and signoff_panel_lead
      and signoff_qa
      and signoff_food_safety
      and signoff_gm
  ) stored,

  -- Shape invariants (defensive; Zod is authoritative for element shape)
  constraint sensory_arms_nonempty  check (jsonb_typeof(arms) = 'array'  and jsonb_array_length(arms) >= 1),
  constraint sensory_qda_is_object     check (jsonb_typeof(qda)     = 'object'),
  constraint sensory_hedonic_is_object check (jsonb_typeof(hedonic) = 'object'),

  -- ISO 4120 n >= 24 enforced at DB layer for EVERY arm in arms[*].
  --   jsonb_path_exists requires Postgres >= 12; MONOLITH / Supabase run >= 15, so safe.
  --   The negated form ("no arm with panelist_count < 24") is equivalent to "all arms >= 24"
  --   and is robust against an arms array of any length (1..N).
  constraint sensory_arms_panelist_count_iso4120_chk check (
    not jsonb_path_exists(arms, '$[*] ? (@.panelist_count < 24)')
    and not jsonb_path_exists(arms, '$[*] ? (!exists(@.panelist_count))')
  )
);

comment on table public.sensory_panel_results is
  'ISO 4120:2021 triangle + QDA + hedonic panel results. Linked to CP recipe change proposals. '
  '5-signature sign-off required before production_binding = true. '
  '5-year retention per Thai FDA GMP 420 (no delete policy — immutable audit trail).';

comment on column public.sensory_panel_results.arms is
  'TriangleTestArmSchema[] — see SensoryPanelResultsTab.tsx';
comment on column public.sensory_panel_results.qda is
  'Record<arm_name, QdaAttributeSchema> — see SensoryPanelResultsTab.tsx';
comment on column public.sensory_panel_results.hedonic is
  'Record<arm_name, HedonicArmSchema> — see SensoryPanelResultsTab.tsx';
comment on column public.sensory_panel_results.production_binding is
  'Stored-generated gate — flips true only when all 5 signoff flags are true.';
comment on column public.sensory_panel_results.linked_proposal is
  'Canonical recipe-change-proposal id (pattern: CP-NN-YYYY-MM-DD-<slug>). '
  'Currently enforced by regex CHECK (sensory_panel_results_linked_proposal_format_chk). '
  'MIGRATION PATH: when public.node_patch_proposals (or equivalent proposals table) '
  'lands, replace this column with a uuid FK in a new additive migration — '
  '(a) add linked_proposal_id uuid references node_patch_proposals(id) on delete restrict, '
  '(b) backfill via lookup by canonical id, '
  '(c) deprecate the text column (keep 2 migration cycles), '
  '(d) finally drop the text column. Do NOT in-place rename.';
comment on column public.sensory_panel_results.panel_lead is
  'FK to auth.users(id). Holder MUST carry app_metadata.role in (food_science, qa_supervisor) '
  'at INSERT/UPDATE time — enforced via RLS WITH CHECK (see policies below). '
  'ON DELETE RESTRICT protects the 5-year Thai FDA GMP 420 audit trail.';

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
-- cp_series filter: panel_lead dashboards filter by 'CP-06' etc.
create index if not exists sensory_panel_results_cp_series_idx
  on public.sensory_panel_results (cp_series);

-- Most recent session lookup (desc).
create index if not exists sensory_panel_results_session_date_idx
  on public.sensory_panel_results (session_date desc);

-- Partial index — only production-binding rows matter for runtime feature-flag checks.
create index if not exists sensory_panel_results_production_binding_idx
  on public.sensory_panel_results (production_binding)
  where production_binding = true;

-- ---------------------------------------------------------------------------
-- updated_at / updated_by trigger
-- ---------------------------------------------------------------------------
create or replace function public.sensory_panel_results_set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

comment on function public.sensory_panel_results_set_updated_at() is
  'BEFORE UPDATE trigger — stamps updated_at/updated_by on every row mutation.';

drop trigger if exists sensory_panel_results_updated_at_trg
  on public.sensory_panel_results;

create trigger sensory_panel_results_updated_at_trg
  before update on public.sensory_panel_results
  for each row
  execute function public.sensory_panel_results_set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS (mandatory per TCCK code-agent-contract)
-- ---------------------------------------------------------------------------
alter table public.sensory_panel_results enable row level security;

-- SELECT: scoped to roles that legitimately consume CCP audit data.
--   Tightened from `using (true)` (data-integrity-H3) — CCP-06 sensory audit
--   must not leak to every authenticated session; only the food-science,
--   qa-supervisor, qa-release, executive-owner, admin, and auditor roles
--   have a business need. Helper: public.has_any_app_role(text[]) — see
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql.
drop policy if exists sensory_panel_results_select_authenticated
  on public.sensory_panel_results;
create policy sensory_panel_results_select_authenticated
  on public.sensory_panel_results
  for select
  to authenticated
  using (
    public.has_any_app_role(array[
      'food_science',
      'qa_supervisor',
      'qa_release',
      'executive_owner',
      'admin',
      'auditor'
    ])
  );

-- INSERT: only food_science (covers rd_lead + panel_lead) or elevated roles may insert.
-- Additional gate (data-integrity-H2): the panel_lead user MUST themselves carry
--   food_science or qa_supervisor at insertion time. We approximate via auth.uid()
--   when panel_lead = auth.uid() (self-signing). Cross-user assignment requires
--   admin or executive_owner, who are trusted to verify the assignee's role
--   out-of-band and hold accountability under Thai FDA GMP 420.
drop policy if exists sensory_panel_results_insert_food_science
  on public.sensory_panel_results;
create policy sensory_panel_results_insert_food_science
  on public.sensory_panel_results
  for insert
  to authenticated
  with check (
    public.has_any_app_role(array[
      'food_science',
      'qa_release',
      'executive_owner',
      'admin'
    ])
    and created_by = auth.uid()
    and (
      -- panel_lead is the acting user, and acting user holds food_science/qa_supervisor
      (panel_lead = auth.uid()
        and public.has_any_app_role(array['food_science','qa_supervisor']))
      -- OR: elevated role is assigning a panel_lead on behalf of another user
      or public.has_any_app_role(array['executive_owner','admin'])
    )
  );

-- UPDATE: food_science / qa_release / executive_owner / admin may update.
-- qa_release covers both 'qa' and 'food_safety' per codebase role model.
-- executive_owner covers 'gm'.
-- Production-binding freeze (data-integrity-M1): once production_binding flips true
--   (all 5 signoffs collected), the row becomes read-only. Postgres RLS policies
--   cannot reference OLD.* inside WITH CHECK — the USING clause sees the pre-update
--   row, so gating there blocks any UPDATE against an already-bound row.
drop policy if exists sensory_panel_results_update_signoff
  on public.sensory_panel_results;
create policy sensory_panel_results_update_signoff
  on public.sensory_panel_results
  for update
  to authenticated
  using (
    public.has_any_app_role(array[
      'food_science',
      'qa_release',
      'executive_owner',
      'admin'
    ])
    -- Freeze: cannot UPDATE a row that has already crossed the production-binding gate.
    and production_binding is distinct from true
  )
  with check (
    public.has_any_app_role(array[
      'food_science',
      'qa_release',
      'executive_owner',
      'admin'
    ])
    -- panel_lead role check re-applied on UPDATE (same rationale as INSERT).
    and (
      (panel_lead = auth.uid()
        and public.has_any_app_role(array['food_science','qa_supervisor']))
      or public.has_any_app_role(array['executive_owner','admin'])
    )
  );

-- No DELETE policy — panel results are an immutable audit trail
-- (Thai FDA GMP 420, 5-year retention). Purging is an out-of-band operation
-- performed via service_role + retention job, never via application code.

commit;
