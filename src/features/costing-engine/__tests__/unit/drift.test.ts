// src/features/costing-engine/__tests__/unit/drift.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Costing Engine (A14) pure top-Drift_Items
// ranking (utils/drift.ts -> rankDriftItems). In-memory, no DB. Covers:
//   - magnitude ranking by |CostVariance| descending
//   - threshold flag: only subjects with |Variance_Percent| > threshold qualify
//   - canonical tie-break by ascending subjectId for determinism
// (Req 5.1, 5.2, 5.3)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { rankDriftItems } from '../../utils/drift';
import { type DriftSubject } from '../../utils/types';

function subject(
  subjectId: string,
  totalVariance: number,
  variancePercent: number | undefined,
): DriftSubject {
  return {
    subjectId,
    variance: {
      totalVariance,
      priceVariance: 0,
      usageYieldVariance: totalVariance,
      variancePercent,
    },
    foodCostPercent: undefined,
  };
}

const ids = (subjects: DriftSubject[]): string[] => subjects.map((s) => s.subjectId);

describe('rankDriftItems — magnitude ranking (Req 5.1)', () => {
  it('ranks qualifying subjects by |totalVariance| descending', () => {
    const subjects = [
      subject('a', 5, 0.5),
      subject('b', -20, 0.9),
      subject('c', 12, 0.6),
    ];
    expect(ids(rankDriftItems(subjects, 0.1, 10))).toEqual(['b', 'c', 'a']);
  });

  it('ranks by absolute magnitude (a large negative outranks a small positive)', () => {
    const subjects = [subject('a', 3, 0.5), subject('b', -30, 0.5)];
    expect(ids(rankDriftItems(subjects, 0.1, 10))).toEqual(['b', 'a']);
  });

  it('respects the limit, returning only the top-N', () => {
    const subjects = [
      subject('a', 5, 0.5),
      subject('b', 20, 0.5),
      subject('c', 12, 0.5),
    ];
    expect(ids(rankDriftItems(subjects, 0.1, 2))).toEqual(['b', 'c']);
  });

  it('does not mutate the input array', () => {
    const subjects = [subject('a', 5, 0.5), subject('b', 20, 0.5)];
    const before = ids(subjects);
    rankDriftItems(subjects, 0.1, 10);
    expect(ids(subjects)).toEqual(before);
  });
});

describe('rankDriftItems — threshold flag (Req 5.2)', () => {
  it('includes only subjects whose |variancePercent| strictly exceeds the threshold', () => {
    const subjects = [
      subject('over', 10, 0.3),
      subject('under', 99, 0.1),
      subject('at', 50, 0.2), // exactly at threshold => excluded (strict)
    ];
    expect(ids(rankDriftItems(subjects, 0.2, 10))).toEqual(['over']);
  });

  it('flags a subject with a negative variancePercent below -threshold', () => {
    const subjects = [subject('a', 10, -0.5)];
    expect(ids(rankDriftItems(subjects, 0.2, 10))).toEqual(['a']);
  });

  it('excludes a subject whose variancePercent is undefined (zero standard cost)', () => {
    const subjects = [subject('defined', 10, 0.5), subject('undef', 999, undefined)];
    expect(ids(rankDriftItems(subjects, 0.1, 10))).toEqual(['defined']);
  });

  it('returns an empty list when no subject exceeds the threshold', () => {
    const subjects = [subject('a', 10, 0.05), subject('b', 20, 0.1)];
    expect(rankDriftItems(subjects, 0.2, 10)).toEqual([]);
  });
});

describe('rankDriftItems — canonical tie-break (Req 5.1-5.3)', () => {
  it('breaks ties in equal |totalVariance| by ascending subjectId', () => {
    const subjects = [
      subject('z', 10, 0.5),
      subject('a', 10, 0.5),
      subject('m', 10, 0.5),
    ];
    expect(ids(rankDriftItems(subjects, 0.1, 10))).toEqual(['a', 'm', 'z']);
  });

  it('breaks ties between equal-magnitude opposite signs by subjectId', () => {
    const subjects = [subject('b', -10, 0.5), subject('a', 10, 0.5)];
    expect(ids(rankDriftItems(subjects, 0.1, 10))).toEqual(['a', 'b']);
  });
});
