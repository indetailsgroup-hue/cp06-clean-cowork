// src/features/security-access-federation/hooks/useAccessReviews.ts
// Hooks for Access_Review entity using TanStack React Query + Supabase

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  AccessReview,
  AccessReviewStatus,
} from '../types/federation';

// ===== Query Key Factory =====

export const accessReviewKeys = {
  all: ['access_reviews'] as const,
  lists: () => [...accessReviewKeys.all, 'list'] as const,
  list: (params: AccessReviewListParams) =>
    [...accessReviewKeys.lists(), params] as const,
  status: (reviewId: string) =>
    [...accessReviewKeys.all, 'status', reviewId] as const,
};

// ===== Parameter Types =====

export interface AccessReviewListParams {
  status?: AccessReviewStatus;
}

export interface CreateAccessReviewInput {
  period_start: string;
  period_due: string;
}

export interface AccessReviewStatusResult {
  total_grants: number;
  decided_grants: number;
  undecided_grants: number;
  status: AccessReviewStatus;
}

// ===== List Hook =====

async function fetchAccessReviews(
  params: AccessReviewListParams
): Promise<AccessReview[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  let query = supabase.from('access_reviews').select('*');

  if (params.status !== undefined) {
    query = query.eq('status', params.status);
  }

  query = query.order('review_period_due', { ascending: false });

  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as AccessReview[];
}

export function useAccessReviews(
  params: AccessReviewListParams = {},
  options?: Omit<UseQueryOptions<AccessReview[]>, 'queryKey' | 'queryFn'>
) {
  return useQuery<AccessReview[]>({
    queryKey: accessReviewKeys.list(params),
    queryFn: () => fetchAccessReviews(params),
    ...options,
  });
}

// ===== Status Hook =====

async function fetchAccessReviewStatus(
  reviewId: string
): Promise<AccessReviewStatusResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_access_review_status', {
    p_review_id: reviewId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as AccessReviewStatusResult;
}

export function useAccessReviewStatus(
  reviewId: string,
  options?: Omit<
    UseQueryOptions<AccessReviewStatusResult>,
    'queryKey' | 'queryFn'
  >
) {
  return useQuery<AccessReviewStatusResult>({
    queryKey: accessReviewKeys.status(reviewId),
    queryFn: () => fetchAccessReviewStatus(reviewId),
    enabled: Boolean(reviewId),
    ...options,
  });
}

// ===== Create Mutation =====

async function createAccessReview(
  input: CreateAccessReviewInput
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_access_review', {
    p_period_start: input.period_start,
    p_period_due: input.period_due,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateAccessReview() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateAccessReviewInput>({
    mutationFn: createAccessReview,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: accessReviewKeys.all });
    },
  });
}

// ===== Complete Mutation =====

async function completeAccessReview(reviewId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('complete_access_review', {
    p_review_id: reviewId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCompleteAccessReview() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: completeAccessReview,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: accessReviewKeys.all });
    },
  });
}
