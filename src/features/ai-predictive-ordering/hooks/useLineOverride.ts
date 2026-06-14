// src/features/ai-predictive-ordering/hooks/useLineOverride.ts
// Mutation hooks for set_line_override / remove_line_override (SECURITY DEFINER
// RPCs) via TanStack React Query + Supabase. The override is a layered,
// non-destructive value: ai_suggested_qty is never mutated (Req 6.2; P9).
// Requirements: 6.1, 6.3

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  overrideSchema,
  type OverrideFormInput,
} from '../schemas/overrideSchema';
import {
  ORDERING_MUTATION_INVALIDATION,
  invalidateOrderingQueries,
} from './orderingQueryKeys';
import {
  retryOrderingMutation,
  toOrderingRpcError,
  type OrderingRpcError,
} from './orderingErrors';

export interface RemoveOverrideInput {
  line_id: string;
}

// ===== set_line_override =====

async function setLineOverride(input: OverrideFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate a non-negative whole-pack override (Req 6.4); negative / non-whole
  // values and a parent PO not in (draft, under_review) are rejected server-side.
  const { line_id, override_qty } = overrideSchema.parse(input);

  const { data, error } = await supabase.rpc('set_line_override', {
    p_line_id: line_id,
    p_override_qty: override_qty,
  });

  if (error) {
    throw toOrderingRpcError(error);
  }

  // Returns the affected purchase_order_line id.
  return data as string;
}

// ===== remove_line_override =====

async function removeLineOverride(input: RemoveOverrideInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { line_id } = overrideSchema
    .pick({ line_id: true })
    .parse({ line_id: input.line_id });

  const { data, error } = await supabase.rpc('remove_line_override', {
    p_line_id: line_id,
  });

  if (error) {
    throw toOrderingRpcError(error);
  }

  // Effective qty reverts to ai_suggested_qty; returns the affected line id.
  return data as string;
}

/**
 * Exposes both override mutations for a purchase-order line:
 * - `setOverride`    -> set_line_override (layer a manager Override_Quantity)
 * - `removeOverride` -> remove_line_override (clear it; revert to AI suggestion)
 * Both invalidate the po-lines read on success (the AI suggestion is preserved).
 */
export function useLineOverride() {
  const queryClient = useQueryClient();

  const onSuccess = () => {
    invalidateOrderingQueries(
      queryClient,
      ORDERING_MUTATION_INVALIDATION.lineOverride,
    );
  };

  const setOverride = useMutation<string, OrderingRpcError, OverrideFormInput>({
    mutationFn: setLineOverride,
    retry: retryOrderingMutation,
    onSuccess,
  });

  const removeOverride = useMutation<
    string,
    OrderingRpcError,
    RemoveOverrideInput
  >({
    mutationFn: removeLineOverride,
    retry: retryOrderingMutation,
    onSuccess,
  });

  return { setOverride, removeOverride };
}
