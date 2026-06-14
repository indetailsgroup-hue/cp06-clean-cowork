// src/features/channel-profitability/hooks/channelProfitabilityErrors.ts
// Shared error handling for the Channel Profitability (A15) hooks (read + mutation,
// tasks 10.1/10.2).
//
// The mutating RPCs are SECURITY DEFINER and re-check the caller, so an unauthorized
// caller (failed is_costing_role() re-check, or an RLS denial) surfaces as a Postgres
// permission-denied error (SQLSTATE 42501 / insufficient_privilege). A value that fails a
// CHECK constraint — an unknown/inactive site_code, a non-coherent scope/site, an
// effective_end <= effective_date, an out-of-range value, the immutable posted-snapshot
// guard, OR the fail-closed channel_cost_unavailable outcome (compute_channel_profitability
// raises it `using errcode = 'check_violation'`) — surfaces as a check_violation
// (SQLSTATE 23514). An overlapping effective-dated channel-input window that hits the
// `exclude using gist` constraint surfaces as a unique_violation (SQLSTATE 23505). None of
// these can succeed on a blind retry, so all three are classified NON-RETRYABLE: re-issuing
// the identical RPC with the same JWT / arguments cannot change the outcome — the UI must
// FAIL CLOSED rather than spin on retries.
//
// We preserve the Postgres SQLSTATE on a typed error (PostgrestError loses it once wrapped
// in a plain Error) so the retry predicate below can decide, and we additionally detect the
// channel_cost_unavailable outcome (a check_violation whose message carries that marker) so
// the UI can render its dedicated fail-closed banner rather than a generic validation error
// (Req 2.7).
//
// Mirrors costing-engine's costingErrors.ts house pattern exactly.

import type { PostgrestError } from '@supabase/supabase-js';

// SQLSTATE codes that can never succeed on a blind retry.
export const NON_RETRYABLE_PG_CODES = new Set<string>([
  '42501', // insufficient_privilege — permission denied (failed caller re-check / RLS)
  '23514', // check_violation — a CHECK constraint rejected the value (validation / fail-closed)
  '23505', // unique_violation — a UNIQUE / exclusion constraint rejected the value (overlap)
]);

// The marker compute_channel_profitability raises (as a check_violation) when the required
// A14 cost basis is missing, unposted, or otherwise unavailable and A15 fails closed (Req 2.7).
export const CHANNEL_COST_UNAVAILABLE_MARKER = 'channel_cost_unavailable';

// Whether a Postgres error message carries the channel_cost_unavailable fail-closed marker.
function messageIsChannelCostUnavailable(message: string | null | undefined): boolean {
  return typeof message === 'string' && message.includes(CHANNEL_COST_UNAVAILABLE_MARKER);
}

// Typed error that carries the originating Postgres SQLSTATE and a flag the retry predicate
// uses. `nonRetryable` is also useful to the UI for deciding whether to offer a "try again"
// affordance; `channelCostUnavailable` lets the UI render the dedicated fail-closed banner.
export class ChannelProfitabilityRpcError extends Error {
  readonly code: string | null;
  readonly details: string | null;
  readonly hint: string | null;
  readonly nonRetryable: boolean;
  readonly channelCostUnavailable: boolean;

  constructor(error: PostgrestError) {
    super(error.message);
    this.name = 'ChannelProfitabilityRpcError';
    this.code = error.code ?? null;
    this.details = error.details ?? null;
    this.hint = error.hint ?? null;
    this.nonRetryable = this.code !== null && NON_RETRYABLE_PG_CODES.has(this.code);
    this.channelCostUnavailable = messageIsChannelCostUnavailable(error.message);
  }
}

// Convert a Supabase/PostgREST RPC error into a typed ChannelProfitabilityRpcError that
// preserves the SQLSTATE and the non-retryable / fail-closed classification.
export function toChannelProfitabilityRpcError(
  error: PostgrestError,
): ChannelProfitabilityRpcError {
  return new ChannelProfitabilityRpcError(error);
}

// Type guard for the typed error.
export function isChannelProfitabilityRpcError(
  error: unknown,
): error is ChannelProfitabilityRpcError {
  return error instanceof ChannelProfitabilityRpcError;
}

// Whether an error must not be retried (permission-denied / validation / overlap /
// fail-closed channel_cost_unavailable).
export function isNonRetryableError(error: unknown): boolean {
  return isChannelProfitabilityRpcError(error) && error.nonRetryable;
}

// Whether an error is the fail-closed channel_cost_unavailable outcome (Req 2.7).
export function isChannelCostUnavailableError(error: unknown): boolean {
  return isChannelProfitabilityRpcError(error) && error.channelCostUnavailable;
}

// Maximum automatic retries for a transient failure (network blip, timeout).
// Permission-denied, validation, overlap, and fail-closed errors bypass this entirely.
const MAX_CHANNEL_RETRIES = 1;

// Retry predicate shared by every channel-profitability query/mutation hook: never retry a
// non-retryable error (42501 / 23514 / 23505, which includes channel_cost_unavailable);
// otherwise allow a small number of retries for transient failures.
export function retryChannelProfitabilityQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (isNonRetryableError(error)) {
    return false;
  }
  return failureCount < MAX_CHANNEL_RETRIES;
}
