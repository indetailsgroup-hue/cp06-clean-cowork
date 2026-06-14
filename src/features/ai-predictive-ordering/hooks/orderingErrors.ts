// src/features/ai-predictive-ordering/hooks/orderingErrors.ts
// Shared error handling for the ordering mutation hooks (task 10.2).
//
// The mutating RPCs are SECURITY DEFINER and re-check the caller, so an
// unauthorized caller surfaces as a Postgres permission-denied error
// (SQLSTATE 42501 / insufficient_privilege), and a value that fails a CHECK
// constraint (e.g. a negative override, a non-whole pack, an out-of-horizon
// window) surfaces as a check_violation (SQLSTATE 23514). Neither will succeed
// on retry, so both are classified NON-RETRYABLE: re-issuing the identical RPC
// with the same JWT / arguments cannot change the outcome.
//
// We preserve the Postgres SQLSTATE on a typed error (PostgrestError loses it
// once wrapped in a plain Error) so the retry predicate below can decide.

import type { PostgrestError } from '@supabase/supabase-js';

// SQLSTATE codes that can never succeed on a blind retry.
export const NON_RETRYABLE_PG_CODES = new Set<string>([
  '42501', // insufficient_privilege — permission denied (failed caller re-check / RLS)
  '23514', // check_violation — a CHECK constraint rejected the value (validation)
]);

// Typed error that carries the originating Postgres SQLSTATE and a flag the
// retry predicate uses. `nonRetryable` is also useful to the UI for deciding
// whether to offer a "try again" affordance.
export class OrderingRpcError extends Error {
  readonly code: string | null;
  readonly details: string | null;
  readonly hint: string | null;
  readonly nonRetryable: boolean;

  constructor(error: PostgrestError) {
    super(error.message);
    this.name = 'OrderingRpcError';
    this.code = error.code ?? null;
    this.details = error.details ?? null;
    this.hint = error.hint ?? null;
    this.nonRetryable =
      this.code !== null && NON_RETRYABLE_PG_CODES.has(this.code);
  }
}

// Convert a Supabase/PostgREST RPC error into a typed OrderingRpcError that
// preserves the SQLSTATE and the non-retryable classification.
export function toOrderingRpcError(error: PostgrestError): OrderingRpcError {
  return new OrderingRpcError(error);
}

// Type guard for the typed error.
export function isOrderingRpcError(error: unknown): error is OrderingRpcError {
  return error instanceof OrderingRpcError;
}

// Whether an error must not be retried (permission-denied / validation).
export function isNonRetryableError(error: unknown): boolean {
  return isOrderingRpcError(error) && error.nonRetryable;
}

// Maximum automatic retries for a transient mutation failure (network blip,
// timeout). Permission-denied and validation errors bypass this entirely.
const MAX_MUTATION_RETRIES = 1;

// Retry predicate shared by every ordering mutation hook: never retry a
// non-retryable error (42501 / 23514); otherwise allow a small number of
// retries for transient failures.
export function retryOrderingMutation(
  failureCount: number,
  error: unknown,
): boolean {
  if (isNonRetryableError(error)) {
    return false;
  }
  return failureCount < MAX_MUTATION_RETRIES;
}
