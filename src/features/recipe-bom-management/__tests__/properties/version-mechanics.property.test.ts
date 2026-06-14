// src/features/recipe-bom-management/__tests__/properties/version-mechanics.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Recipe / BOM Management (A3) version lifecycle +
// draft mechanics. (Feature: recipe-bom-management)
//
// **Validates: Requirements 2.2, 2.4, 2.5, 2.6**
//   - Property 1:  Published-version immutability — a version is editable iff its
//                  status is `draft`; `published`/`archived` versions are frozen,
//                  and Active_Published_Version resolution only ever resolves to a
//                  `published` version and never depends on a draft. (Req 2.2, 2.4)
//   - Property 13: Draft revision number and BOM copy — a new draft revision has a
//                  version number one greater than the highest existing version
//                  (strictly greater than all) and copies the source BOM lines
//                  byte-for-byte into an independent list. (Req 2.5)
//   - Property 14: At most one open draft per recipe — across any sequence of
//                  open/publish operations the rule permits, at most one version is
//                  ever in status `draft`, and a second open while a draft exists is
//                  rejected. (Req 2.6)
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// P1/P13/P14 are primarily DB-enforced invariants (an immutability BEFORE
// UPDATE/DELETE trigger, a `version_number = max + 1` + BOM-copy RPC, and a
// partial unique index for one-open-draft). The DB-backed behaviour runs under
// the env-gated integration suites; THIS suite property-checks the in-memory
// LOGIC the design specifies, entirely in memory with fast-check (>= 100 runs).
//
// Reused from production code (pure core):
//   - `resolveActiveVersion` (utils/versionResolution.ts) — exercised for P1 to
//     show activation resolves only `published` versions and never a draft.
//   - `PublishedVersionMeta`, `BomLineInput`, `SalesType`, `ComponentKind`
//     (utils/types.ts) — the shared pure-core shapes the generators build.
//
// Modeled as in-test pure helpers (the production write path is RPC/DB-only, so
// the rule the design specifies is mirrored here as a tiny pure function):
//   - `isEditable(status)`           — the immutability predicate (P1).
//   - `nextVersionNumber(existing)`  — `max(existing) + 1` (P13).
//   - `createDraftRevision(...)`     — new `draft`, max+1, copied BOM lines (P13).
//   - `applyDraftOps(...)`           — the one-open-draft state machine (P14).
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { resolveActiveVersion } from '../../utils/versionResolution';
import {
  type BomLineInput,
  type ComponentKind,
  type PublishedVersionMeta,
  type SalesType,
} from '../../utils/types';

// Pure properties are cheap, so we run above the 100-iteration minimum.
const PURE_RUNS = 250;

// ===========================================================================
// Domain model + in-test pure helpers (mirror the design's DB-enforced rules)
// ===========================================================================

// The RecipeVersion lifecycle states (mirrors public.version_status).
type VersionStatus = 'draft' | 'published' | 'archived';

/**
 * P1 immutability predicate: a RecipeVersion is editable (its BOM lines, yield,
 * and metadata may be mutated) if and only if its status is `draft`. Published
 * and archived versions are frozen (Req 2.2, 2.4).
 */
function isEditable(status: VersionStatus): boolean {
  return status === 'draft';
}

/**
 * P13 helper: the next version number is one greater than the highest existing
 * version number (Req 2.5). `existing` is assumed non-empty (a recipe always has
 * at least its initial version 1).
 */
function nextVersionNumber(existing: number[]): number {
  return Math.max(...existing) + 1;
}

interface DraftRevision {
  status: VersionStatus;
  versionNumber: number;
  lines: BomLineInput[];
}

/**
 * P13 helper: model `create_draft_revision` as a pure function — produce a new
 * version in status `draft`, numbered `max(existing) + 1`, whose BOM lines are a
 * deep copy of the chosen source version's lines (Req 2.5). The copy is an
 * independent array of independent line objects (mirrors the DB row-copy).
 */
function createDraftRevision(existing: number[], sourceLines: BomLineInput[]): DraftRevision {
  return {
    status: 'draft',
    versionNumber: nextVersionNumber(existing),
    lines: sourceLines.map((line) => ({ ...line })),
  };
}

type DraftOp = 'open' | 'publish';

interface DraftStep {
  op: DraftOp;
  accepted: boolean;
  draftCount: number;
}

/**
 * P14 helper: model the one-open-draft rule as a state machine over a sequence
 * of operations (Req 2.6).
 *   - `open`:    accepted only when no open draft exists; opening one makes the
 *                draft count 1. A second `open` while a draft exists is rejected.
 *   - `publish`: publishes the open draft (draft count back to 0); a no-op
 *                (rejected) when no draft is open.
 * Returns the per-step trace so the property can assert the invariant at every
 * intermediate state.
 */
function applyDraftOps(ops: DraftOp[]): DraftStep[] {
  let openDraft = false;
  const steps: DraftStep[] = [];
  for (const op of ops) {
    let accepted = false;
    if (op === 'open') {
      if (!openDraft) {
        openDraft = true;
        accepted = true;
      }
    } else {
      // publish
      if (openDraft) {
        openDraft = false;
        accepted = true;
      }
    }
    steps.push({ op, accepted, draftCount: openDraft ? 1 : 0 });
  }
  return steps;
}

// ===========================================================================
// Smart generators
// ===========================================================================

const versionStatusArb: fc.Arbitrary<VersionStatus> = fc.constantFrom(
  'draft',
  'published',
  'archived',
);

const salesTypeArb: fc.Arbitrary<SalesType> = fc.constantFrom('dine_in', 'delivery', 'takeaway');
const componentKindArb: fc.Arbitrary<ComponentKind> = fc.constantFrom('ingredient', 'sub_recipe');
const uomArb: fc.Arbitrary<string> = fc.constantFrom('g', 'kg', 'ml', 'l', 'each', 'portion');

// A BOM line in the pure-core shape, with the kind/ref invariant respected
// (exactly one of ingredientRef / subRecipeId is non-null).
const bomLineArb: fc.Arbitrary<BomLineInput> = fc
  .record({
    id: fc.uuid(),
    componentKind: componentKindArb,
    ref: fc.uuid(),
    quantity: fc.double({ min: 0.001, max: 10_000, noNaN: true, noDefaultInfinity: true }),
    uom: uomArb,
    salesType: fc.option(salesTypeArb, { nil: null }),
    isPackaging: fc.boolean(),
  })
  .map(({ ref, ...rest }) => ({
    id: rest.id,
    componentKind: rest.componentKind,
    ingredientRef: rest.componentKind === 'ingredient' ? ref : null,
    subRecipeId: rest.componentKind === 'sub_recipe' ? ref : null,
    quantity: rest.quantity,
    uom: rest.uom,
    salesType: rest.salesType,
    isPackaging: rest.isPackaging,
  }));

// A full version record carrying a status + the publish-relevant window/number.
// We separate `status` from `PublishedVersionMeta` because the production
// resolver only ever receives the already-`published`-filtered metadata; this
// generator lets us prove that filtering holds (P1).
interface VersionRecord {
  recipeVersionId: string;
  status: VersionStatus;
  versionNumber: number;
  effectiveDate: string;
  effectiveEnd: string | null;
}

// Generate a date in a bounded range as an ISO date string (UTC midnight).
const isoDateArb: fc.Arbitrary<string> = fc
  .date({
    min: new Date('2023-01-01T00:00:00.000Z'),
    max: new Date('2027-12-31T00:00:00.000Z'),
    noInvalidDate: true,
  })
  .map((d) => `${d.toISOString().slice(0, 10)}T00:00:00.000Z`);

const versionRecordArb: fc.Arbitrary<VersionRecord> = fc
  .record({
    recipeVersionId: fc.uuid(),
    status: versionStatusArb,
    versionNumber: fc.integer({ min: 1, max: 50 }),
    effectiveDate: isoDateArb,
    effectiveEnd: fc.option(isoDateArb, { nil: null }),
  })
  .map((rec) => {
    // Keep the half-open window coherent: if an end bound exists, make sure it
    // is not before the start (an incoherent window is a separate concern).
    if (rec.effectiveEnd !== null && Date.parse(rec.effectiveEnd) < Date.parse(rec.effectiveDate)) {
      return { ...rec, effectiveEnd: null };
    }
    return rec;
  });

// A non-empty set of version records with unique ids (one recipe's versions).
const versionSetArb: fc.Arbitrary<VersionRecord[]> = fc
  .uniqueArray(versionRecordArb, {
    minLength: 1,
    maxLength: 8,
    selector: (v) => v.recipeVersionId,
  });

// ===========================================================================
// Property 1: Published-version immutability
// ===========================================================================

// Feature: recipe-bom-management, Property 1: Published-version immutability
describe('Feature: recipe-bom-management, Property 1: Published-version immutability', () => {
  it('a version is editable iff status is draft, and Active_Published_Version resolution never returns a draft/archived version', () => {
    fc.assert(
      fc.property(versionSetArb, fc.date({ noInvalidDate: true }), (versions, asOf) => {
        // (a) Immutability predicate: editable exactly while `draft`; `published`
        // and `archived` are frozen (Req 2.2, 2.4; P1).
        for (const v of versions) {
          expect(isEditable(v.status)).toBe(v.status === 'draft');
        }

        // (b) Activation resolves over the published-only metadata — the design
        // makes drafts/archived versions invisible to activation. Build the
        // published-only view the DB read path would supply.
        const publishedMetas: PublishedVersionMeta[] = versions
          .filter((v) => v.status === 'published')
          .map((v) => ({
            recipeVersionId: v.recipeVersionId,
            effectiveDate: v.effectiveDate,
            effectiveEnd: v.effectiveEnd,
            versionNumber: v.versionNumber,
          }));

        const activeId = resolveActiveVersion(publishedMetas, asOf);

        if (activeId !== null) {
          const resolved = versions.find((v) => v.recipeVersionId === activeId);
          // The resolved active version must exist and be `published` — never a
          // `draft` and never an `archived` version (P1).
          expect(resolved).toBeDefined();
          expect(resolved?.status).toBe('published');
        }

        // (c) Activation never depends on a draft: no draft version's id is ever
        // returned as the Active_Published_Version.
        const draftIds = new Set(
          versions.filter((v) => v.status === 'draft').map((v) => v.recipeVersionId),
        );
        if (activeId !== null) {
          expect(draftIds.has(activeId)).toBe(false);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 13: Draft revision number and BOM copy
// ===========================================================================

// Feature: recipe-bom-management, Property 13: Draft revision number and BOM copy
describe('Feature: recipe-bom-management, Property 13: Draft revision number and BOM copy', () => {
  it('a new draft revision is status draft, numbered strictly greater than every existing version (max+1), and deep-copies the source BOM lines', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), { minLength: 1, maxLength: 12 }),
        fc.array(bomLineArb, { maxLength: 15 }),
        (existingNumbers, sourceLines) => {
          const revision = createDraftRevision(existingNumbers, sourceLines);

          // New revision opens in `draft` (Req 2.5).
          expect(revision.status).toBe('draft');

          // Version number is max(existing) + 1 — hence strictly greater than
          // EVERY existing version number (Req 2.5).
          expect(revision.versionNumber).toBe(Math.max(...existingNumbers) + 1);
          for (const n of existingNumbers) {
            expect(revision.versionNumber).toBeGreaterThan(n);
          }

          // BOM lines equal the chosen source version's lines, value-for-value,
          // and in the same order (the copy is a faithful starting point).
          expect(revision.lines).toEqual(sourceLines);
          expect(revision.lines).toHaveLength(sourceLines.length);

          // The copy is independent: a distinct array of distinct objects, so a
          // later draft edit cannot mutate the immutable source version.
          expect(revision.lines).not.toBe(sourceLines);
          revision.lines.forEach((line, i) => {
            expect(line).not.toBe(sourceLines[i]);
          });
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 14: At most one open draft per recipe
// ===========================================================================

// Feature: recipe-bom-management, Property 14: At most one open draft per recipe
describe('Feature: recipe-bom-management, Property 14: At most one open draft per recipe', () => {
  it('for any sequence of open/publish ops the rule permits, at most one draft is ever open and a second open while a draft exists is rejected', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<DraftOp>('open', 'publish'), { maxLength: 30 }),
        (ops) => {
          const steps = applyDraftOps(ops);

          let openDraft = false;
          steps.forEach((step) => {
            // Invariant: at every single instant at most one version is `draft`
            // (Req 2.6; P14).
            expect(step.draftCount).toBeLessThanOrEqual(1);

            if (step.op === 'open') {
              // A second open while a draft exists is rejected; an open with no
              // existing draft is accepted.
              expect(step.accepted).toBe(!openDraft);
              openDraft = true; // a draft is open afterwards regardless
            } else {
              // publish: accepted iff there was an open draft to publish.
              expect(step.accepted).toBe(openDraft);
              openDraft = false;
            }

            // The reported state agrees with the modeled rule.
            expect(step.draftCount).toBe(openDraft ? 1 : 0);
          });
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});
