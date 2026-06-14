// src/features/ai-assistant-autonomy-ladder/hooks/autonomyErrors.ts
// Shared error handling for the autonomy-ladder hooks (read + mutation, tasks 9.1/9.2).
//
// The mutating RPCs are SECURITY DEFINER and re-check the caller, so an
// unauthorized caller surfaces as a Postgres permission-denied error
// (SQLSTATE 42501 / insufficient_privilege), and a value that fails a CHECK
// constraint (e.g. a tier above the registry ceiling, an r02_bound action that
// is not high, an L2/L3 row without a guardrail pass) surfaces as a
// check_violation (SQLSTATE 23514). Neither will succeed on retry, so both are
// classified NON-RETRYABLE: re-issuing the identical RPC with the same JWT /
// arguments cannot change the outcome.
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
export class AutonomyRpcError extends Error {
  readonly code: string | null;
  readonly details: string | null;
  readonly hint: string | null;
  readonly nonRetryable: boolean;

  constructor(error: PostgrestError) {
    super(error.message);
    this.name = 'AutonomyRpcError';
    this.code = error.code ?? null;
    this.details = error.details ?? null;
    this.hint = error.hint ?? null;
    this.nonRetryable =
      this.code !== null && NON_RETRYABLE_PG_CODES.has(this.code);
  }
}

// Convert a Supabase/PostgREST RPC error into a typed AutonomyRpcError that
// preserves the SQLSTATE and the non-retryable classification.
export function toAutonomyRpcError(error: PostgrestError): AutonomyRpcError {
  return new AutonomyRpcError(error);
}

// Type guard for the typed error.
export function isAutonomyRpcError(error: unknown): error is AutonomyRpcError {
  return error instanceof AutonomyRpcError;
}

// Whether an error must not be retried (permission-denied / validation).
export function isNonRetryableError(error: unknown): boolean {
  return isAutonomyRpcError(error) && error.nonRetryable;
}

// Maximum automatic retries for a transient failure (network blip, timeout).
// Permission-denied and validation errors bypass this entirely.
const MAX_AUTONOMY_RETRIES = 1;

// Retry predicate shared by every autonomy query/mutation hook: never retry a
// non-retryable error (42501 / 23514); otherwise allow a small number of
// retries for transient failures.
export function retryAutonomyQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (isNonRetryableError(error)) {
    return false;
  }
  return failureCount < MAX_AUTONOMY_RETRIES;
}
