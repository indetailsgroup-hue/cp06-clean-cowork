// src/features/costing-engine/hooks/costingErrors.ts
// Shared error handling for the Costing Engine (A14) hooks (read + mutation,
// tasks 15.1/15.2).
//
// The mutating RPCs are SECURITY DEFINER and re-check the caller, so an unauthorized
// caller (failed is_costing_role() / is_finance_reader() / is_approval_role() re-check,
// or an RLS denial) surfaces as a Postgres permission-denied error (SQLSTATE 42501 /
// insufficient_privilege). A value that fails a CHECK constraint — an unknown
// ingredient, a non-coherent scope/site, an effective_end <= effective_date, an
// output_yield <= 0, a missing actual price, a missing/unposted variance side, an
// immutable posted-snapshot edit — surfaces as a check_violation (SQLSTATE 23514). An
// overlapping effective-dated rate/price window that hits the `exclude using gist`
// constraint surfaces as a unique_violation (SQLSTATE 23505). None of these can succeed
// on a blind retry, so all three are classified NON-RETRYABLE: re-issuing the identical
// RPC with the same JWT / arguments cannot change the outcome.
//
// We preserve the Postgres SQLSTATE on a typed error (PostgrestError loses it once
// wrapped in a plain Error) so the retry predicate below can decide.
//
// Mirrors recipe-bom-management's recipeErrors.ts house pattern exactly.

import type { PostgrestError } from '@supabase/supabase-js';

// SQLSTATE codes that can never succeed on a blind retry.
export const NON_RETRYABLE_PG_CODES = new Set<string>([
  '42501', // insufficient_privilege — permission denied (failed caller re-check / RLS)
  '23514', // check_violation — a CHECK constraint rejected the value (validation)
  '23505', // unique_violation — a UNIQUE / exclusion constraint rejected the value
]);

// Typed error that carries the originating Postgres SQLSTATE and a flag the retry
// predicate uses. `nonRetryable` is also useful to the UI for deciding whether to offer
// a "try again" affordance.
export class CostingRpcError extends Error {
  readonly code: string | null;
  readonly details: string | null;
  readonly hint: string | null;
  readonly nonRetryable: boolean;

  constructor(error: PostgrestError) {
    super(error.message);
    this.name = 'CostingRpcError';
    this.code = error.code ?? null;
    this.details = error.details ?? null;
    this.hint = error.hint ?? null;
    this.nonRetryable =
      this.code !== null && NON_RETRYABLE_PG_CODES.has(this.code);
  }
}

// Convert a Supabase/PostgREST RPC error into a typed CostingRpcError that preserves the
// SQLSTATE and the non-retryable classification.
export function toCostingRpcError(error: PostgrestError): CostingRpcError {
  return new CostingRpcError(error);
}

// Type guard for the typed error.
export function isCostingRpcError(error: unknown): error is CostingRpcError {
  return error instanceof CostingRpcError;
}

// Whether an error must not be retried (permission-denied / validation).
export function isNonRetryableError(error: unknown): boolean {
  return isCostingRpcError(error) && error.nonRetryable;
}

// Maximum automatic retries for a transient failure (network blip, timeout).
// Permission-denied and validation errors bypass this entirely.
const MAX_COSTING_RETRIES = 1;

// Retry predicate shared by every costing query/mutation hook: never retry a
// non-retryable error (42501 / 23514 / 23505); otherwise allow a small number of
// retries for transient failures.
export function retryCostingQuery(failureCount: number, error: unknown): boolean {
  if (isNonRetryableError(error)) {
    return false;
  }
  return failureCount < MAX_COSTING_RETRIES;
}
