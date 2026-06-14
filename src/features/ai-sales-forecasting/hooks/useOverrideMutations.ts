// src/features/ai-sales-forecasting/hooks/useOverrideMutations.ts
// Mutation hooks for set_day_override / set_item_override / remove_override
// (SECURITY DEFINER RPCs) via TanStack React Query + Supabase.
// Overrides are layered records: the base forecast row is never mutated (P2).
// Requirements: 4.1, 4.2, 4.3, 4.5, 4.6, 4.7, 10.5, 11.1, 11.3

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  dayOverrideSchema,
  itemOverrideSchema,
  removeOverrideSchema,
  type DayOverrideFormInput,
  type ItemOverrideFormInput,
  type RemoveOverrideFormInput,
} from '../schemas/overrideSchema';
import {
  FORECAST_MUTATION_INVALIDATION,
  invalidateForecastQueries,
} from './forecastQueryKeys';

// ===== set_day_override =====

async function setDayOverride(input: DayOverrideFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the day-level override; a pct below -100 is rejected here, while
  // negative flat adjustments are rejected server-side against the base (Req 4.5).
  const { forecast_id, override_type, value } = dayOverrideSchema.parse(input);

  const { data, error } = await supabase.rpc('set_day_override', {
    p_forecast_id: forecast_id,
    p_override_type: override_type,
    p_value: value,
  });

  if (error) {
    throw new Error(error.message);
  }

  // Returns the new active override id.
  return data as string;
}

export function useSetDayOverride() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, DayOverrideFormInput>({
    mutationFn: setDayOverride,
    onSuccess: () => {
      invalidateForecastQueries(
        queryClient,
        FORECAST_MUTATION_INVALIDATION.override,
      );
    },
  });
}

// ===== set_item_override =====

async function setItemOverride(input: ItemOverrideFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { forecast_item_id, override_type, value } = itemOverrideSchema.parse(input);

  const { data, error } = await supabase.rpc('set_item_override', {
    p_forecast_item_id: forecast_item_id,
    p_override_type: override_type,
    p_value: value,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useSetItemOverride() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, ItemOverrideFormInput>({
    mutationFn: setItemOverride,
    onSuccess: () => {
      invalidateForecastQueries(
        queryClient,
        FORECAST_MUTATION_INVALIDATION.override,
      );
    },
  });
}

// ===== remove_override =====

async function removeOverride(input: RemoveOverrideFormInput): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Deactivating an override restores the adjusted value to the unchanged base
  // plus any remaining active overrides (Req 4.6); the base row stays intact.
  const { override_id } = removeOverrideSchema.parse(input);

  const { error } = await supabase.rpc('remove_override', {
    p_override_id: override_id,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export function useRemoveOverride() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, RemoveOverrideFormInput>({
    mutationFn: removeOverride,
    onSuccess: () => {
      invalidateForecastQueries(
        queryClient,
        FORECAST_MUTATION_INVALIDATION.override,
      );
    },
  });
}
