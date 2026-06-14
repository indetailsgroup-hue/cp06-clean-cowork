-- AI Predictive Ordering — Session-Scoped On-Hand Adjustment Table
-- Creates the on_hand_adjustment table.
-- Applies AFTER 20260605000001 (ordering_session / purchase_order / purchase_order_line).
-- Reuses the ordering_session and ingredient tables created in 20260605000000/000001.
--
-- NON-DESTRUCTIVE / SESSION-SCOPED INVARIANT:
--   This table is the ONLY place an on-hand correction lives, and every row is scoped
--   to a single ordering_session (FK on delete cascade). The module owns no canonical
--   stock table and writes to none, so an on-hand adjustment recorded here mutates NO
--   external stock held elsewhere. The session's effective on-hand is derived from the
--   latest adjustment per (session, ingredient). (Req 5.1, 5.2, 5.4; P5/P10)

-- =============================================================================
-- Table: on_hand_adjustment
-- =============================================================================

create table public.on_hand_adjustment (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ordering_session(id) on delete cascade,
  site_code text not null,
  ingredient_id uuid not null references public.ingredient(id),
  original_on_hand numeric(14,4) not null check (original_on_hand >= 0),
  adjusted_on_hand numeric(14,4) not null check (adjusted_on_hand >= 0),
  adjusted_by text not null,
  adjusted_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  -- The latest adjustment per (session, ingredient) is the effective one.
  constraint on_hand_adjustment_session_ingredient_unique unique (session_id, ingredient_id)
);

create index idx_on_hand_adjustment_session on public.on_hand_adjustment(session_id);
create index idx_on_hand_adjustment_ingredient on public.on_hand_adjustment(ingredient_id);

comment on table public.on_hand_adjustment is
  'Session-scoped, non-destructive on-hand correction. This is the ONLY place an on-hand '
  'correction lives; each row is scoped to a single ordering_session and mutates NO external '
  'stock (the module owns no canonical stock table). The latest adjustment per '
  '(session, ingredient) is the effective on-hand for that session. (Req 5.1, 5.2, 5.4)';
