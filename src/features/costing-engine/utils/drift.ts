// src/features/costing-engine/utils/drift.ts
//
// Pure top-Drift_Items ranking for the Costing Engine (A14) (Req 5.1, 5.2, 5.3).
// An Ops Director wants the costing subjects with the largest cost drift
// surfaced so investigation can be prioritized.
//
// A subject is classified as a Drift_Item WHERE its |Variance_Percent| exceeds
// the configured drift threshold (Req 5.2). The Drift_Items are then ranked by
// the magnitude of their CostVariance — `|variance.totalVariance|` —
// descending, and the top `limit` are returned (Req 5.1).
//
// DETERMINISM & THE THRESHOLD
// ---------------------------
// `rankDriftItems` returns `DriftSubject[]`, so "flagging" Drift_Items is
// expressed by FILTERING the returned set to the classified Drift_Items: only
// subjects whose |Variance_Percent| strictly exceeds the threshold are
// included, then ranked and sliced to `limit`. A subject whose Variance_Percent
// is `undefined` (StandardCost was zero — Req 4.4) cannot be classified against
// a threshold, so it is never a Drift_Item and is excluded.
//
// Ranking is made deterministic by a canonical tie-break: when two subjects
// have equal |CostVariance|, the one with the lexicographically smaller
// `subjectId` ranks first (Req 5.1–5.3). This module is pure: no IO, no side
// effects, and it does not mutate the input array.

import { type DriftSubject } from './types';

/**
 * Rank costing subjects by the magnitude of their CostVariance and return the
 * top `limit` Drift_Items.
 *
 *   1. Classify Drift_Items: keep only subjects whose Variance_Percent is
 *      defined and whose |Variance_Percent| strictly exceeds `threshold`
 *      (Req 5.2).
 *   2. Rank by |variance.totalVariance| descending, breaking ties by ascending
 *      `subjectId` for a deterministic order (Req 5.1).
 *   3. Return at most `limit` subjects.
 *
 * @param subjects  the candidate costing subjects (not mutated)
 * @param threshold the drift threshold a subject's |Variance_Percent| must
 *   exceed to be a Drift_Item (same fractional units as Variance_Percent)
 * @param limit     the maximum number of ranked Drift_Items to return
 * @returns the top Drift_Items, ranked by |CostVariance| descending
 */
export function rankDriftItems(
  subjects: readonly DriftSubject[],
  threshold: number,
  limit: number,
): DriftSubject[] {
  return subjects
    .filter(
      (subject) =>
        subject.variance.variancePercent !== undefined &&
        Math.abs(subject.variance.variancePercent) > threshold,
    )
    .slice() // copy before sorting so the input is never mutated
    .sort((a, b) => {
      const magnitudeDiff =
        Math.abs(b.variance.totalVariance) - Math.abs(a.variance.totalVariance);
      if (magnitudeDiff !== 0) {
        return magnitudeDiff;
      }
      // Canonical tie-break by subjectId for determinism (Req 5.1–5.3).
      return a.subjectId < b.subjectId ? -1 : a.subjectId > b.subjectId ? 1 : 0;
    })
    .slice(0, Math.max(0, limit));
}
