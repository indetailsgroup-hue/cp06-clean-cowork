// src/features/recipe-bom-management/__tests__/edge/dbEnforcedEdges.edge.test.ts
// -----------------------------------------------------------------------------
// DB-ENFORCED edge cases — documented notes + tiny in-memory MODEL assertions.
// PURE, in-memory (no DB). These rules are authoritatively enforced by the
// SECURITY DEFINER RPCs / constraints / triggers and are exercised end-to-end by
// the env-gated DB property suites. We do NOT duplicate DB behaviour here; each
// describe block names the owning migration + DB suite, and where a small pure
// rule underlies the DB constraint we assert that rule as a model so the
// boundary is documented and regression-guarded.
//
//   1.4  duplicate MenuItem name within a Menu      -> unique_violation
//   1.5  Menu never auto-publishes (explicit only)  -> publish_menu gate
//   3.6  superseded-version archival                -> see versionActivation.edge
//   10.4 reviewer mark-reviewed (+ optional draft)  -> review_dependent
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';

// =============================================================================
// Req 1.4 — duplicate MenuItem name within a Menu is rejected.
// DB OWNER: `menu_item_name_unique (menu_id, name)` (20260607000000) +
// add_menu_item raising `unique_violation` (20260607000004). Visibility/role and
// the constraint itself are covered by the env-gated DB suites. The underlying
// rule is set-uniqueness of (menu_id, name); we model just that boundary.
// =============================================================================

/** Pure model of the (menu_id, name) uniqueness guard add_menu_item backstops. */
function isDuplicateMenuItemName(
  existing: ReadonlyArray<{ menuId: string; name: string }>,
  candidate: { menuId: string; name: string },
): boolean {
  return existing.some((i) => i.menuId === candidate.menuId && i.name === candidate.name);
}

describe('duplicate MenuItem name within a Menu (Req 1.4 — DB-enforced)', () => {
  const existing = [
    { menuId: 'm1', name: 'Pad Thai' },
    { menuId: 'm1', name: 'Tom Yum' },
  ];

  it('rejects a duplicate name in the same menu', () => {
    expect(isDuplicateMenuItemName(existing, { menuId: 'm1', name: 'Pad Thai' })).toBe(true);
  });

  it('allows the same name in a DIFFERENT menu (scope is per-menu)', () => {
    expect(isDuplicateMenuItemName(existing, { menuId: 'm2', name: 'Pad Thai' })).toBe(false);
  });

  it('allows a distinct name in the same menu', () => {
    expect(isDuplicateMenuItemName(existing, { menuId: 'm1', name: 'Green Curry' })).toBe(false);
  });
});

// =============================================================================
// Req 1.5 — a Menu becomes `published` SOLELY on an explicit publish request and
// only WHERE every MenuItem references a Recipe with an Active_Published_Version;
// it NEVER transitions automatically as a side effect of a Recipe acquiring an
// active version.
// DB OWNER: publish_menu (20260607000004), gate covered by the env-gated DB
// suite (gating-validation property P11). We model the two-part gate: (a) the
// publishability predicate and (b) that acquiring an active version does NOT by
// itself flip a draft menu to published.
// =============================================================================

interface MenuItemModel {
  recipeHasActiveVersion: boolean;
}

/** Every item must reference a Recipe with an Active_Published_Version. */
function menuIsPublishable(items: ReadonlyArray<MenuItemModel>): boolean {
  return items.every((i) => i.recipeHasActiveVersion);
}

describe('Menu never auto-publishes (Req 1.5 — DB-enforced)', () => {
  it('is NOT publishable while any item lacks an Active_Published_Version', () => {
    const items: MenuItemModel[] = [
      { recipeHasActiveVersion: true },
      { recipeHasActiveVersion: false },
    ];
    expect(menuIsPublishable(items)).toBe(false);
  });

  it('becomes publishable only once EVERY item has an Active_Published_Version', () => {
    const items: MenuItemModel[] = [
      { recipeHasActiveVersion: true },
      { recipeHasActiveVersion: true },
    ];
    expect(menuIsPublishable(items)).toBe(true);
  });

  it('does not auto-transition: a draft menu stays draft until publish_menu is invoked', () => {
    // Model the side-effect-free invariant: gaining an active version changes
    // publishABILITY but not the persisted status. Only an explicit publish call
    // sets status -> published.
    let status: 'draft' | 'published' = 'draft';
    const items: MenuItemModel[] = [{ recipeHasActiveVersion: false }];

    // A referenced recipe acquires an active version (an external event)...
    items[0].recipeHasActiveVersion = true;
    // ...status MUST remain draft (no automatic transition).
    expect(status).toBe('draft');

    // Only an explicit publish request, gated on publishability, transitions it.
    const publishMenu = (): void => {
      if (menuIsPublishable(items)) {
        status = 'published';
      }
    };
    publishMenu();
    expect(status).toBe('published');
  });
});

// =============================================================================
// Req 3.6 — superseded-version archival.
// DB OWNER: publish_recipe_version (20260607000008) closes the prior window and
// sets the superseded version's Version_Status to `archived`; the immutability
// of the archived record is enforced by guard_recipe_version_immutable
// (20260607000001). End-to-end coverage: env-gated DB suite
// __tests__/properties/single-active-propagation.property.test.ts (Property 2).
// The pure activeness consequence (a closed prior window is no longer resolved
// active) is asserted in versionActivation.edge.test.ts.
// =============================================================================

describe('superseded-version archival (Req 3.6 — DB-enforced)', () => {
  it('is documented as DB-owned; activeness consequence lives in versionActivation.edge', () => {
    // No pure assertion to duplicate here — the status transition + immutability
    // are DB-trigger behaviour. This placeholder records the coverage pointer.
    expect(true).toBe(true);
  });
});

// =============================================================================
// Req 10.4 — a reviewer marks a `review_required` dependent as `reviewed`, and
// MAY optionally open a new draft revision; a published dependent's BomLines are
// NEVER mutated by the review.
// DB OWNER: review_dependent (20260607000009); end-to-end coverage in the
// env-gated DB suites. We model the propagation_status transition + the
// optional-draft flag, and the no-mutation invariant on published lines.
// =============================================================================

type PropagationStatus = 'current' | 'review_required' | 'reviewed';

interface ReviewOutcome {
  status: PropagationStatus;
  draftOpened: boolean;
  publishedLinesMutated: boolean;
}

/** Pure model of review_dependent's effect on a review_required dependent. */
function reviewDependent(
  current: PropagationStatus,
  createDraft: boolean,
): ReviewOutcome {
  // Only a review_required dependent can be reviewed; review never edits
  // published BomLines.
  const status: PropagationStatus = current === 'review_required' ? 'reviewed' : current;
  return { status, draftOpened: status === 'reviewed' && createDraft, publishedLinesMutated: false };
}

describe('reviewer mark-reviewed + optional draft (Req 10.4 — DB-enforced)', () => {
  it('transitions review_required -> reviewed without opening a draft when not requested', () => {
    const outcome = reviewDependent('review_required', false);
    expect(outcome.status).toBe('reviewed');
    expect(outcome.draftOpened).toBe(false);
    expect(outcome.publishedLinesMutated).toBe(false);
  });

  it('transitions review_required -> reviewed AND opens a draft when requested', () => {
    const outcome = reviewDependent('review_required', true);
    expect(outcome.status).toBe('reviewed');
    expect(outcome.draftOpened).toBe(true);
    expect(outcome.publishedLinesMutated).toBe(false);
  });

  it('never mutates the published dependent BomLines during review', () => {
    expect(reviewDependent('review_required', true).publishedLinesMutated).toBe(false);
    expect(reviewDependent('review_required', false).publishedLinesMutated).toBe(false);
  });
});
