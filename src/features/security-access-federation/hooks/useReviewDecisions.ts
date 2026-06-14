// src/features/security-access-federation/hooks/useReviewDecisions.ts
// Hooks for Access_Review_Decision entity using TanStack React Query + Supabase

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  AccessReviewDecision,
  ReviewDecision,
} from '../types/federation';

// ===== Query Key Factory =====

export const reviewDecisionKeys = {
  all: ['review_decisions'] as const,
  lists: () => [...reviewDecisionKeys.all, 'list'] as const,
  list: (reviewId: string) => [...reviewDecisionKeys.lists(), reviewId] as const,
};

// ===== Parameter Types =====

export interface SubmitReviewDecisionInput {
  review_id: string;
  grant_id: string;
  decision: ReviewDecision;
}

// ===== List Hook =====

async function fetchReviewDecisions(
  reviewId: string
): Promise<AccessReviewDecision[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase
    .from('access_review_decisions')
    .select('*')
    .eq('review_id', reviewId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as AccessReviewDecision[];
}

export function useReviewDecisions(
  reviewId: string,
  options?: Omit<
    UseQueryOptions<AccessReviewDecision[]>,
    'queryKey' | 'queryFn'
  >
) {
  return useQuery<AccessReviewDecision[]>({
    queryKey: reviewDecisionKeys.list(reviewId),
    queryFn: () => fetchReviewDecisions(reviewId),
    enabled: Boolean(reviewId),
    ...options,
  });
}

// ===== Submit Mutation =====

async function submitReviewDecision(
  input: SubmitReviewDecisionInput
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('submit_review_decision', {
    p_review_id: input.review_id,
    p_grant_id: input.grant_id,
    p_decision: input.decision,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useSubmitReviewDecision() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, SubmitReviewDecisionInput>({
    mutationFn: submitReviewDecision,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reviewDecisionKeys.all });
      queryClient.invalidateQueries({ queryKey: ['access_reviews'] });
      queryClient.invalidateQueries({ queryKey: ['grants'] });
    },
  });
}
