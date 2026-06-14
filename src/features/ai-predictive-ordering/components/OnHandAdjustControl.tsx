// src/features/ai-predictive-ordering/components/OnHandAdjustControl.tsx
// Session-scoped On_Hand_Stock correction for a single ingredient. Submits
// through useOnHandAdjust (adjust_on_hand) with onHandAdjustSchema validation.
// On success the affected Purchase_Order_Line is recomputed server-side (the
// hook invalidates the po-lines read), and the line is dropped if Net_Requirement
// reaches zero.
//
// This correction applies to THIS ordering session ONLY and never mutates any
// external stock record held elsewhere (Req 5.2; non-destructive).
//
// Permission-denied (Req 5.5) and validation failures surface as NON-RETRYABLE
// inline warnings; the control does not auto-retry them.
// Validates: Requirements 5.1, 5.2, 5.5

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import {
  onHandAdjustSchema,
  type OnHandAdjustFormInput,
} from '../schemas/onHandAdjustSchema';
import { useOnHandAdjust } from '../hooks/useOnHandAdjust';
import { isOrderingRpcError } from '../hooks/orderingErrors';

interface OnHandAdjustControlProps {
  /** The ordering_session id this adjustment is scoped to. */
  sessionId: string;
  /** The ingredient id whose session on-hand is being corrected. */
  ingredientId: string;
  /** The effective On_Hand_Stock currently used for the line (the baseline). */
  currentOnHand: number;
  /** Optional formatter for quantity values. */
  formatValue?: (value: number) => string;
  /** Optional unit suffix (e.g. the ingredient base unit "กก."). */
  unitLabel?: string;
}

type Feedback =
  | { kind: 'permission'; message: string }
  | { kind: 'validation'; message: string }
  | { kind: 'retryable'; message: string }
  | { kind: 'success'; message: string };

const defaultFormat = (value: number): string =>
  value.toLocaleString('th-TH', { maximumFractionDigits: 2 });

/**
 * Classify a mutation error. A SECURITY DEFINER permission re-check failure
 * (SQLSTATE 42501) and a CHECK-constraint / validation failure (SQLSTATE 23514)
 * are deterministic policy rejections — re-issuing the same RPC cannot succeed,
 * so they are treated as non-retryable warnings.
 */
function classifyError(error: unknown): Feedback {
  if (isOrderingRpcError(error)) {
    if (error.code === '42501') {
      return {
        kind: 'permission',
        message:
          'ไม่มีสิทธิ์แก้ไขสต๊อกคงเหลือสำหรับสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations',
      };
    }
    if (error.code === '23514' || error.nonRetryable) {
      return {
        kind: 'validation',
        message: 'สต๊อกคงเหลือที่ปรับต้องเป็นจำนวนที่ไม่ติดลบ',
      };
    }
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการแก้ไขสต๊อกคงเหลือ';
  return { kind: 'retryable', message };
}

export function OnHandAdjustControl({
  sessionId,
  ingredientId,
  currentOnHand,
  formatValue = defaultFormat,
  unitLabel,
}: OnHandAdjustControlProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const adjustOnHand = useOnHandAdjust();

  const suffix = unitLabel ? ` ${unitLabel}` : '';

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OnHandAdjustFormInput>({
    resolver: zodResolver(onHandAdjustSchema),
    defaultValues: {
      session_id: sessionId,
      ingredient_id: ingredientId,
      adjusted_on_hand: currentOnHand,
    },
  });

  const blocked = feedback?.kind === 'permission' || feedback?.kind === 'validation';
  const busy = adjustOnHand.isPending;

  async function onSubmit(data: OnHandAdjustFormInput) {
    setFeedback(null);
    try {
      await adjustOnHand.mutateAsync(data);
      setFeedback({
        kind: 'success',
        message: 'แก้ไขสต๊อกคงเหลือสำหรับเซสชันนี้แล้ว — คำนวณจำนวนสั่งซื้อใหม่',
      });
      reset({
        session_id: sessionId,
        ingredient_id: ingredientId,
        adjusted_on_hand: data.adjusted_on_hand,
      });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  return (
    <div className="bg-white p-5 rounded-[1.5rem] border border-stone-100 shadow-sm">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-stone-800">แก้ไขสต๊อกคงเหลือ (เฉพาะเซสชันนี้)</h3>
      </div>

      {/* Make the session-scoped, non-destructive nature explicit (Req 5.2). */}
      <p className="mb-4 text-xs text-stone-400">
        การแก้ไขนี้ใช้กับเซสชันการสั่งซื้อนี้เท่านั้น และจะไม่เปลี่ยนแปลงสต๊อกจริงในระบบอื่น
      </p>

      <div className="mb-4 flex items-baseline gap-1 rounded-xl border border-stone-100 bg-stone-50/60 px-3 py-2 text-sm">
        <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
          สต๊อกที่ใช้คำนวณ
        </span>
        <span className="font-mono text-stone-700">
          {formatValue(currentOnHand)}
          {suffix}
        </span>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
        <input type="hidden" {...register('session_id')} />
        <input type="hidden" {...register('ingredient_id')} />

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`on-hand-${sessionId}-${ingredientId}`}
            className="text-xs font-medium text-stone-700"
          >
            สต๊อกคงเหลือที่ถูกต้อง
          </label>
          <input
            id={`on-hand-${sessionId}-${ingredientId}`}
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            aria-required="true"
            aria-invalid={!!errors.adjusted_on_hand}
            aria-describedby={
              errors.adjusted_on_hand
                ? `on-hand-${sessionId}-${ingredientId}-error`
                : undefined
            }
            className="border border-stone-200 rounded-xl p-2.5 font-mono text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('adjusted_on_hand', { valueAsNumber: true })}
          />
          {errors.adjusted_on_hand && (
            <span
              id={`on-hand-${sessionId}-${ingredientId}-error`}
              className="text-xs text-red-500"
              role="alert"
            >
              {errors.adjusted_on_hand.message}
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || busy}
          className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {adjustOnHand.isPending ? 'กำลังคำนวณใหม่...' : 'แก้ไขและคำนวณใหม่'}
        </button>
      </form>

      {/* Non-retryable policy warnings (permission denied / validation) */}
      {blocked && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-3 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">
            {feedback?.kind === 'permission' ? 'ไม่มีสิทธิ์แก้ไข' : 'ค่าไม่ถูกต้อง'}
          </span>
          <span>{feedback?.message}</span>
          <span className="text-xs text-amber-600">
            การกระทำนี้ถูกปฏิเสธตามนโยบายและจะไม่ลองใหม่อัตโนมัติ
          </span>
        </div>
      )}

      {feedback?.kind === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}

      {feedback?.kind === 'success' && (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
