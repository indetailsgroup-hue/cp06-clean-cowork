// src/features/security-access-federation/components/AccessReviewForm.tsx
// Access review creation form with Zod validation and react-hook-form
// Validates: Requirements 6.1

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  accessReviewSchema,
  type AccessReviewFormInput,
} from '../schemas/accessReviewSchema';
import { useCreateAccessReview } from '../hooks/useAccessReviews';

export interface AccessReviewFormProps {
  /** Callback fired after a review is opened, receives the new review id */
  onSuccess?: (reviewId: string) => void;
  /** Callback fired when the user cancels the form */
  onCancel?: () => void;
}

export function AccessReviewForm({ onSuccess, onCancel }: AccessReviewFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AccessReviewFormInput>({
    resolver: zodResolver(accessReviewSchema),
    defaultValues: {
      review_period_start: '',
      review_period_due: '',
    },
  });

  const createAccessReview = useCreateAccessReview();

  const onSubmit = async (data: AccessReviewFormInput) => {
    try {
      const reviewId = await createAccessReview.mutateAsync({
        period_start: data.review_period_start,
        period_due: data.review_period_due,
      });
      reset();
      onSuccess?.(reviewId);
    } catch {
      // Error is available via createAccessReview.error
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-5"
      aria-label="เปิดรอบทบทวนสิทธิ์การเข้าถึง"
      noValidate
    >
      {/* Review Period Start */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="review-period-start"
          className="text-sm font-medium text-stone-700"
        >
          วันเริ่มรอบทบทวน <span className="text-red-500">*</span>
        </label>
        <input
          id="review-period-start"
          type="date"
          {...register('review_period_start')}
          aria-invalid={errors.review_period_start ? 'true' : undefined}
          aria-describedby={
            errors.review_period_start ? 'review-period-start-error' : undefined
          }
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
        />
        {errors.review_period_start && (
          <span
            id="review-period-start-error"
            className="text-xs text-red-500 ml-1"
            role="alert"
          >
            {errors.review_period_start.message}
          </span>
        )}
      </div>

      {/* Review Period Due */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="review-period-due"
          className="text-sm font-medium text-stone-700"
        >
          วันครบกำหนดรอบทบทวน <span className="text-red-500">*</span>
        </label>
        <input
          id="review-period-due"
          type="date"
          {...register('review_period_due')}
          aria-invalid={errors.review_period_due ? 'true' : undefined}
          aria-describedby={
            errors.review_period_due
              ? 'review-period-due-error'
              : 'review-period-due-hint'
          }
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
        />
        <span id="review-period-due-hint" className="text-xs text-stone-400 ml-1">
          ต้องเป็นวันที่หลังวันเริ่มรอบทบทวน
        </span>
        {errors.review_period_due && (
          <span
            id="review-period-due-error"
            className="text-xs text-red-500 ml-1"
            role="alert"
          >
            {errors.review_period_due.message}
          </span>
        )}
      </div>

      {/* Mutation Error */}
      {createAccessReview.isError && (
        <div
          className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3"
          role="alert"
        >
          {createAccessReview.error.message}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={isSubmitting || createAccessReview.isPending}
          className="px-6 py-3 bg-[#2D5A27] text-white rounded-xl font-medium hover:bg-[#234A1F] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {createAccessReview.isPending ? 'กำลังเปิดรอบทบทวน...' : 'เปิดรอบทบทวน'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-3 bg-stone-100 text-stone-700 rounded-xl font-medium hover:bg-stone-200 transition-colors"
          >
            ยกเลิก
          </button>
        )}
      </div>
    </form>
  );
}
