-- Security & Access Federation (Module C12) — Access Reviews, Review Decisions, Projection Cache
-- Creates the access_reviews table (recertification campaigns), the access_review_decisions
-- table (per-grant snapshot + decision, where decision IS NULL = undecided), and the
-- app_metadata_projections cache table (last successfully computed projection per principal,
-- enabling graceful degradation per Req 4.8).
-- Reuses existing helpers (public.set_updated_at) — does NOT redefine them.
-- Applies after the C12 grants migration (20260603000001) and A1 (20260602000000+).

-- =============================================================================
-- Table: access_reviews
-- =============================================================================

create table public.access_reviews (
  id uuid primary key default gen_random_uuid(),
  review_period_start date not null,
  review_period_due date not null,
  status public.access_review_status not null default 'open',
  created_by text not null,
  completed_by text,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint access_reviews_period_order check (review_period_due > review_period_start),
  constraint access_reviews_completed_fields check (
    (status <> 'completed' and completed_by is null and completed_at is null)
    or (status = 'completed' and completed_by is not null and completed_at is not null)
  )
);

create trigger access_reviews_set_updated_at
  before update on public.access_reviews
  for each row execute function public.set_updated_at();

create index idx_access_reviews_status on public.access_reviews(status);
create index idx_access_reviews_due on public.access_reviews(review_period_due);

-- =============================================================================
-- Table: access_review_decisions
-- =============================================================================
-- Holds the snapshot of in-scope grants (seeded when the review opens) and the
-- decision against each. decision IS NULL means undecided — this directly powers
-- the "undecided grants remain" gate (Req 6.4).

create table public.access_review_decisions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.access_reviews(id),
  grant_id uuid not null references public.access_grants(id),
  grant_snapshot jsonb not null,
  decision public.access_review_decision,
  reviewed_by text,
  decided_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint access_review_decisions_review_grant_unique unique (review_id, grant_id),
  constraint access_review_decisions_decided_fields check (
    (decision is null and reviewed_by is null and decided_at is null)
    or (decision is not null and reviewed_by is not null and decided_at is not null)
  )
);

create trigger access_review_decisions_set_updated_at
  before update on public.access_review_decisions
  for each row execute function public.set_updated_at();

create index idx_review_decisions_review on public.access_review_decisions(review_id);
create index idx_review_decisions_grant on public.access_review_decisions(grant_id);
create index idx_review_decisions_undecided on public.access_review_decisions(review_id) where decision is null;

-- =============================================================================
-- Table: app_metadata_projections (projection cache)
-- =============================================================================
-- Stores the last successfully computed projection per principal. Enables graceful
-- degradation (Req 4.8): if a recompute fails, the previous row remains and is marked
-- stale, while auth.users.raw_app_meta_data keeps the last good value.

create table public.app_metadata_projections (
  principal_id uuid primary key references auth.users(id),
  roles text[] not null default '{}',
  site_codes text[] not null default '{}',
  is_stale boolean not null default false,
  computed_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger app_metadata_projections_set_updated_at
  before update on public.app_metadata_projections
  for each row execute function public.set_updated_at();
