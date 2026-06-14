// src/features/recipe-bom-management/utils/versionResolution.ts
//
// Pure Active_Published_Version resolution for Recipe / BOM Management (A3)
// (Req 3.1; P2). This is the in-memory mirror of the DB activation rule:
// "published, effective_date <= asOf, latest effective_date" with a half-open
// effective window `[effective_date, effective_end)`.
//
// Given the published versions of a single recipe and an `asOf` instant, the
// Active_Published_Version is the published version whose half-open window
// covers `asOf` and that has the latest `effective_date`; ties are broken by the
// latest `versionNumber`. When no published version covers `asOf`, the recipe
// has no Active_Published_Version and `null` is returned. This module is pure:
// no IO, no side effects, deterministic.

import { type PublishedVersionMeta } from './types';

/**
 * Coerce an ISO 8601 string or `Date` to epoch milliseconds, or `null` when the
 * value is absent or unparseable. A `null` end bound (open-ended window) is the
 * caller's concern and is not routed through here.
 */
function toMs(value: string | Date): number | null {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * True when `asOf` lies within the half-open window `[effectiveDate,
 * effectiveEnd)`: `effectiveDate <= asOf < effectiveEnd`. An absent/`null`
 * `effectiveEnd` means the window is open-ended (still active). A version with
 * an unparseable `effectiveDate` is treated as not covering `asOf`.
 */
function windowCovers(version: PublishedVersionMeta, asOfMs: number): boolean {
  const fromMs = toMs(version.effectiveDate);
  if (fromMs === null || fromMs > asOfMs) {
    return false;
  }
  if (version.effectiveEnd == null) {
    return true;
  }
  const toEndMs = toMs(version.effectiveEnd);
  if (toEndMs === null) {
    // An unparseable end bound cannot be shown to cover `asOf`; fail closed.
    return false;
  }
  return asOfMs < toEndMs;
}

/**
 * Resolve the Active_Published_Version of a recipe at `asOf` (Req 3.1; P2).
 *
 *   1. Keep only published versions whose half-open window `[effective_date,
 *      effective_end)` covers `asOf`.
 *   2. Choose the one with the latest `effectiveDate`; on a tie, the latest
 *      `versionNumber`.
 *   3. Return its `recipeVersionId`, or `null` when none covers `asOf`.
 *
 * @param versions the recipe's published version metadata (any order)
 * @param asOf     the evaluation instant
 * @returns the active version id, or `null` when no published version is active
 */
export function resolveActiveVersion(versions: PublishedVersionMeta[], asOf: Date): string | null {
  const asOfMs = asOf.getTime();
  if (Number.isNaN(asOfMs)) {
    return null;
  }

  let winner: PublishedVersionMeta | null = null;
  let winnerFromMs = Number.NEGATIVE_INFINITY;

  for (const version of versions) {
    if (!windowCovers(version, asOfMs)) {
      continue;
    }
    const fromMs = toMs(version.effectiveDate);
    if (fromMs === null) {
      continue;
    }
    if (
      winner === null ||
      fromMs > winnerFromMs ||
      (fromMs === winnerFromMs && version.versionNumber > winner.versionNumber)
    ) {
      winner = version;
      winnerFromMs = fromMs;
    }
  }

  return winner === null ? null : winner.recipeVersionId;
}
