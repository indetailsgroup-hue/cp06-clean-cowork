// src/features/recipe-bom-management/__tests__/edge/versionActivation.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the future-dated activation boundary in
// resolveActiveVersion (utils/versionResolution.ts). PURE, in-memory (no DB).
// This pins the exact day a future-dated published version flips from "not yet
// active" to "active" — the in-memory mirror of the DB activation rule
// (Req 3.4): a version effective tomorrow is NOT active today, becomes active
// AT its effective_date, and supersedes the prior open window from that instant.
//
// DB-ONLY note (Req 3.6 — superseded-version archival): when a later version
// becomes active, publish_recipe_version (20260607000008) closes the prior
// active window and sets that prior version's Version_Status to `archived` as an
// immutable historical record. The status transition + immutability are enforced
// by the DB trigger guard_recipe_version_immutable and are covered by the
// env-gated DB suite __tests__/properties/single-active-propagation.property.test.ts
// (Property 2). resolveActiveVersion models only the *activeness* consequence
// below: once the prior window closes, it is no longer the resolved active
// version.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { resolveActiveVersion } from '../../utils/versionResolution';
import { type PublishedVersionMeta } from '../../utils/types';

describe('future-dated activation boundary (Req 3.4)', () => {
  // A version that takes effect tomorrow, open-ended.
  const futureVersions: PublishedVersionMeta[] = [
    { recipeVersionId: 'v-future', effectiveDate: '2026-06-16', effectiveEnd: null, versionNumber: 2 },
  ];

  it('is NOT active the instant before its effective_date', () => {
    const justBefore = new Date('2026-06-15T23:59:59.999Z');
    expect(resolveActiveVersion(futureVersions, justBefore)).toBeNull();
  });

  it('becomes active exactly at the start of its effective_date (inclusive)', () => {
    const atStart = new Date('2026-06-16T00:00:00.000Z');
    expect(resolveActiveVersion(futureVersions, atStart)).toBe('v-future');
  });

  it('remains active after its effective_date for an open-ended window', () => {
    const later = new Date('2026-12-31T00:00:00.000Z');
    expect(resolveActiveVersion(futureVersions, later)).toBe('v-future');
  });
});

describe('future version waits while the current active version is retained (Req 3.4)', () => {
  // v-current is active now; v-future flips on 2026-06-16.
  const versions: PublishedVersionMeta[] = [
    { recipeVersionId: 'v-current', effectiveDate: '2026-05-01', effectiveEnd: null, versionNumber: 1 },
    { recipeVersionId: 'v-future', effectiveDate: '2026-06-16', effectiveEnd: null, versionNumber: 2 },
  ];

  it('resolves the current version the day before the future date', () => {
    const dayBefore = new Date('2026-06-15T12:00:00.000Z');
    expect(resolveActiveVersion(versions, dayBefore)).toBe('v-current');
  });

  it('switches to the future version at its effective_date', () => {
    const switchDay = new Date('2026-06-16T00:00:00.000Z');
    expect(resolveActiveVersion(versions, switchDay)).toBe('v-future');
  });
});

describe('superseded prior window is no longer active (Req 3.6 — activeness consequence)', () => {
  // Once the prior version's window is closed at the successor's start, it is
  // never resolved as active again (the DB additionally archives it).
  const versions: PublishedVersionMeta[] = [
    { recipeVersionId: 'v1', effectiveDate: '2026-01-01', effectiveEnd: '2026-06-16', versionNumber: 1 },
    { recipeVersionId: 'v2', effectiveDate: '2026-06-16', effectiveEnd: null, versionNumber: 2 },
  ];

  it('resolves the prior version before the supersession instant', () => {
    expect(resolveActiveVersion(versions, new Date('2026-06-15T00:00:00.000Z'))).toBe('v1');
  });

  it('resolves the successor (not the superseded prior) at and after the supersession instant', () => {
    expect(resolveActiveVersion(versions, new Date('2026-06-16T00:00:00.000Z'))).toBe('v2');
    expect(resolveActiveVersion(versions, new Date('2026-07-01T00:00:00.000Z'))).toBe('v2');
  });
});
