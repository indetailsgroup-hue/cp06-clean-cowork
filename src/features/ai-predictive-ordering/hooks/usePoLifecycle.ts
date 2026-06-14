// src/features/ai-predictive-ordering/hooks/usePoLifecycle.ts
// Mutation hooks for transition_po / submit_po (SECURITY DEFINER RPCs) via
// TanStack React Query + Supabase. Submission is human-gated and records intent
// only (submission_status = 'pending'); no transmission occurs (Req 8.3, 9.2).
// Requirements: 8.2, 9.1

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { submitSchema, type SubmitFormInput } from '../schemas/submitSchema';
import type { PoStatus } from '../types/ordering';
import {
  ORDERING_MUTATION_INVALIDATION,
  invalidateOrderingQueries,
} from './orderingQueryKeys';
import {
  retryOrderingMutation,
  toOrderingRpcError,
  type OrderingRpcError,
} from './orderingErrors';

// transition_po never sets `submitted` (submission is its own action), so the
// callable target excludes it; the RPC enforces the full transition graph.
export type TransitionTargetStatus = Exclude<PoStatus, 'submitted'>;

export interface TransitionPoInput {
  po_id: string;
  target_status: TransitionTargetStatus;
}

// ===== transition_po =====

async function transitionPo(input: TransitionPoInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('transition_po', {
    p_po_id: input.po_id,
    p_target_status: input.target_status,
  });

  if (error) {
    throw toOrderingRpcError(error);
  }

  // Returns the affected purchase_order id.
  return data as string;
}

// ===== submit_po (human-gated; intent + status only) =====

async function submitPo(input: SubmitFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // A submission channel is required at submit time (Req 9.1); the RPC requires
  // status `approved` and sets submission_status = 'pending'. No transmission.
  const { po_id, submission_channel } = submitSchema.parse(input);

  const { data, error } = await supabase.rpc('submit_po', {
    p_po_id: po_id,
    p_submission_channel: submission_channel,
  });

  if (error) {
    throw toOrderingRpcError(error);
  }

  return data as string;
}

/**
 * Exposes both lifecycle mutations for a purchase order:
 * - `transition` -> transition_po (move through draft → under_review → approved,
 *   or → cancelled; never to `submitted`)
 * - `submit`     -> submit_po (human-gated submission: status → submitted,
 *   submission_status → pending; performs no transmission)
 * Both invalidate the purchase-orders (+ session) reads on success.
 */
export function usePoLifecycle() {
  const queryClient = useQueryClient();

  const onSuccess = () => {
    invalidateOrderingQueries(
      queryClient,
      ORDERING_MUTATION_INVALIDATION.lifecycle,
    );
  };

  const transition = useMutation<string, OrderingRpcError, TransitionPoInput>({
    mutationFn: transitionPo,
    retry: retryOrderingMutation,
    onSuccess,
  });

  const submit = useMutation<string, OrderingRpcError, SubmitFormInput>({
    mutationFn: submitPo,
    retry: retryOrderingMutation,
    onSuccess,
  });

  return { transition, submit };
}
