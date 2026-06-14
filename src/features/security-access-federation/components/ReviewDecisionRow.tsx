// src/features/security-access-federation/components/ReviewDecisionRow.tsx
// One in-scope grant row within an access review, with Certify / Revoke actions
// Validates: Requirements 6.2, 6.3

import { useCallback } from 'react';
import {
  useSubmitReviewDecision,
} from '../hooks/useReviewDecisions';
import type { AccessReviewDecision, ReviewDecision } from '../types/federation';

export interface ReviewDecisionRowProps {
  /** The access review this decision belongs to */
  reviewId: string;
  /** The snapshotted in-scope grant + its current decision */
  decision: AccessReviewDecision;
  /** When true, the row is read-only (e.g. the review is completed) */
  disabled?: boolean;
}

export function ReviewDecisionRow({
  reviewId,
  decision,
  disabled = false,
}: ReviewDecisionRowProps) {
  const submitDecision = useSubmitReviewDecision();
  const grant = decision.grant_snapshot;
  const isDecided = decision.decision !== null;

  const handleDecision = useCallback(
    async (value: ReviewDecision) => {
      try {
        await submitDecision.mutateAsync({
          review_id: reviewId,
          grant_id: decision.grant_id,
          decision: value,
        });
      } catch {
        // Error surfaced via submitDecision.error
      }
    },
    [submitDecision, reviewId, decision.grant_id]
  );

  const isBusy = submitDecision.isPending;

  return (
    <tr className="border-b border-stone-100 hover:bg-stone-50/50 transition-colors">
      <td className="px-4 py-3 text-stone-800 font-medium">
        {grant.role_key}
      </td>
      <td className="px-4 py-3 text-stone-600">
        {grant.site_code ?? <span className="text-stone-400">—</span>}
      </td>
      <td className="px-4 py-3 text-stone-600 font-mono text-xs">
        {grant.principal_id}
      </td>
      <td className="px-4 py-3 text-center">
        {decision.decision === 'certified' && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
            รับรองแล้ว
          </span>
        )}
        {decision.decision === 'revoked' && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
            เพิกถอนแล้ว
          </span>
        )}
        {!isDecided && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
            ยังไม่ตัดสิน
          </span>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-center gap-2">
          <button
            type="button"
            onClick={() => handleDecision('certified')}
            disabled={disabled || isBusy}
            aria-label={`รับรองสิทธิ์ ${grant.role_key} ของ ${grant.principal_id}`}
            className="px-3 py-1.5 text-xs font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg hover:bg-green-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            รับรอง
          </button>
          <button
            type="button"
            onClick={() => handleDecision('revoked')}
            disabled={disabled || isBusy}
            aria-label={`เพิกถอนสิทธิ์ ${grant.role_key} ของ ${grant.principal_id}`}
            className="px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            เพิกถอน
          </button>
        </div>
        {submitDecision.isError && (
          <p className="mt-1 text-xs text-red-500 text-center" role="alert">
            {submitDecision.error.message}
          </p>
        )}
      </td>
    </tr>
  );
}
