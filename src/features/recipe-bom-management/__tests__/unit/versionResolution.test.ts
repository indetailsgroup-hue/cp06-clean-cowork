// src/features/recipe-bom-management/__tests__/unit/versionResolution.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure Active_Published_Version resolution
// (utils/versionResolution.ts). In-memory, no DB. Covers the DB activation rule
// "published, effective_date <= asOf, latest effective_date" over a half-open
// window [effective_date, effective_end):
//   - picks the latest effective_date on or before asOf (Req 3.1)
//   - half-open window: effective_end is exclusive (Req 3.1)
//   - a future-dated version is not yet active (Req 3.4)
//   - null when no published version covers asOf (Req 3.1)
//   - tiebreak by versionNumber on equal effective_date
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { resolveActiveVersion } from '../../utils/versionResolution';
import { type PublishedVersionMeta } from '../../utils/types';

const asOf = new Date('2026-06-15T00:00:00.000Z');

describe('resolveActiveVersion — latest effective_date on or before asOf (Req 3.1)', () => {
  it('picks the version with the latest effective_date among those active', () => {
    const versions: PublishedVersionMeta[] = [
      { recipeVersionId: 'v1', effectiveDate: '2026-01-01', effectiveEnd: null, versionNumber: 1 },
      { recipeVersionId: 'v2', effectiveDate: '2026-06-01', effectiveEnd: null, versionNumber: 2 },
      { recipeVersionId: 'v3', effectiveDate: '2026-03-01', effectiveEnd: null, versionNumber: 3 },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v2');
  });

  it('activates a version whose effective_date equals asOf (inclusive lower bound)', () => {
    const versions: PublishedVersionMeta[] = [
      { recipeVersionId: 'v1', effectiveDate: '2026-06-15', effectiveEnd: null, versionNumber: 1 },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v1');
  });
});

describe('resolveActiveVersion — half-open window, effective_end exclusive (Req 3.1)', () => {
  it('treats a version whose window covers asOf as active', () => {
    const versions: PublishedVersionMeta[] = [
      {
        recipeVersionId: 'v1',
        effectiveDate: '2026-06-01',
        effectiveEnd: '2026-07-01',
        versionNumber: 1,
      },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v1');
  });

  it('excludes a version whose effective_end equals asOf (end is exclusive)', () => {
    const versions: PublishedVersionMeta[] = [
      {
        recipeVersionId: 'v1',
        effectiveDate: '2026-06-01',
        effectiveEnd: '2026-06-15',
        versionNumber: 1,
      },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBeNull();
  });

  it('selects the open successor over an already-closed prior window', () => {
    const versions: PublishedVersionMeta[] = [
      {
        recipeVersionId: 'v1',
        effectiveDate: '2026-01-01',
        effectiveEnd: '2026-06-01',
        versionNumber: 1,
      },
      { recipeVersionId: 'v2', effectiveDate: '2026-06-01', effectiveEnd: null, versionNumber: 2 },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v2');
  });
});

describe('resolveActiveVersion — future-dated version not yet active (Req 3.4)', () => {
  it('does not activate a version whose effective_date is after asOf', () => {
    const versions: PublishedVersionMeta[] = [
      { recipeVersionId: 'v1', effectiveDate: '2026-07-01', effectiveEnd: null, versionNumber: 2 },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBeNull();
  });

  it('retains the current active version while a future version waits', () => {
    const versions: PublishedVersionMeta[] = [
      { recipeVersionId: 'v1', effectiveDate: '2026-05-01', effectiveEnd: null, versionNumber: 1 },
      { recipeVersionId: 'v2', effectiveDate: '2026-07-01', effectiveEnd: null, versionNumber: 2 },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v1');
  });
});

describe('resolveActiveVersion — none active (Req 3.1)', () => {
  it('returns null for an empty version list', () => {
    expect(resolveActiveVersion([], asOf)).toBeNull();
  });

  it('returns null when every published window has closed before asOf', () => {
    const versions: PublishedVersionMeta[] = [
      {
        recipeVersionId: 'v1',
        effectiveDate: '2026-01-01',
        effectiveEnd: '2026-03-01',
        versionNumber: 1,
      },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBeNull();
  });
});

describe('resolveActiveVersion — tiebreak by versionNumber', () => {
  it('prefers the higher versionNumber when effective_dates are equal', () => {
    const versions: PublishedVersionMeta[] = [
      { recipeVersionId: 'v-low', effectiveDate: '2026-06-01', effectiveEnd: null, versionNumber: 1 },
      { recipeVersionId: 'v-high', effectiveDate: '2026-06-01', effectiveEnd: null, versionNumber: 2 },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v-high');
  });

  it('accepts Date instances as effective bounds', () => {
    const versions: PublishedVersionMeta[] = [
      {
        recipeVersionId: 'v1',
        effectiveDate: new Date('2026-06-01T00:00:00.000Z'),
        effectiveEnd: new Date('2026-07-01T00:00:00.000Z'),
        versionNumber: 1,
      },
    ];
    expect(resolveActiveVersion(versions, asOf)).toBe('v1');
  });
});
