-- Recipe / BOM Management (A3) — publish_recipe_version overlap/supersede reconciliation
-- =============================================================================
-- CORRECTION (Req 3.2 vs Req 3.5 reconciliation)
-- =============================================================================
-- The original publish_recipe_version (20260607000008) implemented the design's
-- overlap check and the supersede/archive step over the SAME predicate, BOTH guarded
-- by `p_effective_date <= current_date`:
--
--   (a) overlap reject:  EXISTS published o WHERE o.effective_date <= p_effective_date
--                          AND (o.effective_end IS NULL OR o.effective_end > p_effective_date)
--                          AND p_effective_date <= current_date  -> raise
--   (b) supersede+archive: UPDATE the SAME prior published row, closing its window
--                          and archiving it -- but only AFTER (a) had already raised.
--
-- For a clean same-day / forward supersede (a prior version is currently active with an
-- OPEN effective_end and effective_date <= the new date), step (a) matched the prior
-- active row and REJECTED the publish before step (b) could ever run. The Req 3.2
-- "supersede now and archive prior" path was therefore UNREACHABLE for any
-- `p_effective_date <= current_date`.
--
-- RECONCILIATION using clean half-open [effective_date, effective_end) windows:
--   1. APPEND-ONLY DATING (Req 3.5, 3.3): reject the publish only when another PUBLISHED
--      version of this recipe has `effective_date >= p_effective_date`. A new version may
--      only be appended STRICTLY AFTER every existing published date. Publishing at or
--      behind an existing published date is the real overlap / out-of-order case (two
--      simultaneously-active versions) and is rejected. This no longer matches a prior
--      version whose effective_date is strictly LESS than the new date.
--   2. FORWARD SUPERSEDE — now reachable (Req 3.2, 3.6): when the new version takes effect
--      now or in the past (`p_effective_date <= current_date`), close the prior still-open
--      active window at the new effective moment and archive it. The prior's effective_date
--      is strictly < the new date (guaranteed by step 1), so the hand-off is a clean
--      half-open split [prior.effective_date, p_effective_date) -> [p_effective_date, ...).
--   3. FUTURE-DATED PUBLISH (Req 3.4): when `p_effective_date > current_date` the prior
--      active version is intentionally LEFT OPEN so it remains the Active_Published_Version
--      until the future date arrives. Active_Published_Version is resolved by
--      "published, effective_date <= current_date, latest effective_date", so the future
--      version activates by date without prematurely archiving the still-current one.
--
-- Invariant check after the fix:
--   * P2 at-most-one-active: the `>=` append-only reject + half-open windows + the
--     "latest effective_date <= today" resolution rule guarantee at most one active.
--   * Req 3.2: forward supersede now archives the prior (reachable).
--   * Req 3.4: future-dated publish retains the current active version.
--   * Req 3.6: the superseded version is archived as an immutable historical record.
--
-- CREATE OR REPLACE is order-independent; only publish_recipe_version is redefined.
-- Everything else (auth re-check, draft check, effective_date>=today, readiness gate,
-- propagation fan-out, audit) is unchanged from 20260607000008.
-- Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6.

create or replace function public.publish_recipe_version(
  p_recipe_version_id uuid,
  p_effective_date date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_id uuid;
  v_brand_scope uuid;
  v_r02 boolean;
  v_allergen_complete boolean;
begin
  -- Authorization re-check (Req 13.2, 13.3, 13.6)
  if not public.is_recipe_publisher() then
    raise exception 'permission denied: publishing role required' using errcode = '42501';
  end if;

  -- Version must exist and be in draft (Req 2.3)
  select rv.recipe_id, r.brand_scope into v_recipe_id, v_brand_scope
    from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id and rv.status = 'draft';
  if v_recipe_id is null then
    raise exception 'recipe version not found or not in draft' using errcode = 'check_violation';
  end if;

  -- Effective date no earlier than today (Req 2.3)
  if p_effective_date < current_date then
    raise exception 'effective_date may not precede the current date' using errcode = 'check_violation';
  end if;

  -- Recipe_Readiness_Gate: HACCP/R-02 (read, never recompute) AND allergen completeness
  -- (Req 9.1-9.4). Both resolved via the seam resolvers from 20260607000008.
  v_r02 := public.get_r02_readiness(p_recipe_version_id);
  if not v_r02 then
    raise exception 'food-safety readiness incomplete (R-02 gate)' using errcode = 'check_violation';
  end if;
  v_allergen_complete := public.compute_allergen_completeness(p_recipe_version_id);
  if not v_allergen_complete then
    raise exception 'allergen completeness unresolved: %',
      public.unresolved_allergen_ingredients(p_recipe_version_id) using errcode = 'check_violation';
  end if;

  -- (1) APPEND-ONLY DATING / single-active enforcement (Req 3.5, 3.3).
  -- Reject the publish when ANY existing published version of this recipe has an
  -- effective_date on or after the new date: a new version may only be appended STRICTLY
  -- after every existing published date. Publishing at or behind an existing published
  -- date is the true overlap / out-of-order case (two simultaneously-active versions).
  -- This deliberately does NOT match a prior version whose effective_date is strictly
  -- LESS than p_effective_date, so the forward-supersede path below is reachable.
  if exists (
    select 1 from public.recipe_version o
     where o.recipe_id = v_recipe_id and o.status = 'published'
       and o.effective_date >= p_effective_date
  ) then
    raise exception 'overlapping or out-of-order active window for this recipe'
      using errcode = 'check_violation';
  end if;

  -- (2) FORWARD SUPERSEDE — now reachable (Req 3.2, 3.6).
  -- When the new version takes effect now or in the past, close the prior STILL-OPEN
  -- active window at the new effective moment and archive it. The prior's effective_date
  -- is strictly < p_effective_date (guaranteed by step 1), giving a clean half-open
  -- hand-off [prior.effective_date, p_effective_date) -> [p_effective_date, ...).
  -- (3) FUTURE-DATED PUBLISH (Req 3.4): when p_effective_date > current_date we DO NOT
  -- touch the prior active version; it stays open and remains the Active_Published_Version
  -- until the future date is reached (resolution = published, effective_date <= today,
  -- latest effective_date).
  if p_effective_date <= current_date then
    update public.recipe_version
       set effective_end = p_effective_date, status = 'archived'
     where recipe_id = v_recipe_id and status = 'published'
       and effective_end is null
       and effective_date < p_effective_date;
  end if;

  -- Set the new version published with effective dating + readiness snapshot (Req 2.3, 3.1, 9.5)
  update public.recipe_version
     set status = 'published', effective_date = p_effective_date,
         r02_ready = v_r02, allergen_complete = v_allergen_complete,
         published_by = v_actor, published_at = timezone('utc', now())
   where id = p_recipe_version_id;

  -- Auto-propagation: flag every dependent version review_required without mutating them
  -- (Req 10.1, 10.2, 10.6)
  perform public.flag_dependents_for_review(v_recipe_id, p_recipe_version_id, v_actor);

  -- Audit the publish WITH the readiness determination (Req 12.1, 12.3, 9.5)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('version_published', p_recipe_version_id, v_brand_scope, v_actor,
    jsonb_build_object(
      'version_number', (select version_number from public.recipe_version where id = p_recipe_version_id),
      'effective_date', p_effective_date,
      'r02_ready', v_r02,
      'allergen_complete', v_allergen_complete));

  return p_recipe_version_id;
end;
$$;
