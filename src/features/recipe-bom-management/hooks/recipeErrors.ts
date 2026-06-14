// src/features/recipe-bom-management/hooks/recipeErrors.ts
// Shared error handling for the Recipe / BOM Management (A3) hooks (read + mutation,
// tasks 15.1/15.2).
//
// The mutating RPCs are SECURITY DEFINER and re-check the caller, so an unauthorized
// caller surfaces as a Postgres permission-denied error (SQLSTATE 42501 /
// insufficient_privilege). A value that fails a CHECK constraint — an immutable
// published version edit, an effective_date < today, an overlapping active window, a
// readiness-gate rejection, a self/transitive cycle, a non-convertible UOM — surfaces
// as a check_violation (SQLSTATE 23514). A duplicate menu-item name or a second open
// draft surfaces as a unique_violation (SQLSTATE 23505). None of these can succeed on a
// blind retry, so all three are classified NON-RETRYABLE: re-issuing the identical RPC
// with the same JWT / arguments cannot change the outcome.
//
// We preserve the Postgres SQLSTATE on a typed error (PostgrestError loses it once
// wrapped in a plain Error) so the retry predicate below can decide.

import type { PostgrestError } from '@supabase/supabase-js';

// SQLSTATE codes that can never succeed on a blind retry.
export const NON_RETRYABLE_PG_CODES = new Set<string>([
  '42501', // insufficient_privilege — permission denied (failed caller re-check / RLS)
  '23514', // check_violation — a CHECK constraint rejected the value (validation)
  '23505', // unique_violation — a UNIQUE constraint rejected the value (validation)
]);

// Typed error that carries the originating Postgres SQLSTATE and a flag the retry
// predicate uses. `nonRetryable` is also useful to the UI for deciding whether to offer
// a "try again" affordance.
export class RecipeRpcError extends Error {
  readonly code: string | null;
  readonly details: string | null;
  readonly hint: string | null;
  readonly nonRetryable: boolean;

  constructor(error: PostgrestError) {
    super(error.message);
    this.name = 'RecipeRpcError';
    this.code = error.code ?? null;
    this.details = error.details ?? null;
    this.hint = error.hint ?? null;
    this.nonRetryable =
      this.code !== null && NON_RETRYABLE_PG_CODES.has(this.code);
  }
}

// Convert a Supabase/PostgREST RPC error into a typed RecipeRpcError that preserves the
// SQLSTATE and the non-retryable classification.
export function toRecipeRpcError(error: PostgrestError): RecipeRpcError {
  return new RecipeRpcError(error);
}

// Type guard for the typed error.
export function isRecipeRpcError(error: unknown): error is RecipeRpcError {
  return error instanceof RecipeRpcError;
}

// Whether an error must not be retried (permission-denied / validation).
export function isNonRetryableError(error: unknown): boolean {
  return isRecipeRpcError(error) && error.nonRetryable;
}

// Maximum automatic retries for a transient failure (network blip, timeout).
// Permission-denied and validation errors bypass this entirely.
const MAX_RECIPE_RETRIES = 1;

// Retry predicate shared by every recipe query/mutation hook: never retry a
// non-retryable error (42501 / 23514 / 23505); otherwise allow a small number of
// retries for transient failures.
export function retryRecipeQuery(failureCount: number, error: unknown): boolean {
  if (isNonRetryableError(error)) {
    return false;
  }
  return failureCount < MAX_RECIPE_RETRIES;
}
