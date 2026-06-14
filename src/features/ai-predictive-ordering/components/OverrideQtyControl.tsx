// src/features/ai-predictive-ordering/components/OverrideQtyControl.tsx
// Editable whole-pack Override_Quantity entry for a Purchase_Order_Line. The
// AI_Suggested_Quantity is preserved and shown alongside the editable override,
// and the effective Order_Quantity is always derived as
// coalesce(override, suggestion) via the pure orderMath.effectiveQty (Req 6.2; P9).
//
// Submits through useLineOverride (set_line_override / remove_line_override) with
// overrideSchema validation. The "reset to AI suggestion" action calls
// removeOverride so the effective qty reverts to the AI suggestion (Req 6.3).
//
// Permission-denied (Req 6.6) and validation (Req 6.4) failures surface as
// NON-RETRYABLE inline warnings; the control does not auto-retry them.
// Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.6

import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import {
  overrideSchema,
  type OverrideFormInput,
} from '../schemas/overrideSchema';
import { useLineOverride } from '../hooks/useLineOverride';
import { isOrderingRpcError } from '../hooks/orderingErrors';
import { effectiveQty } from '../utils/orderMath';

interface OverrideQtyControlProps {
  /** The purchase_order_line id (get_po_lines projects this as `line_id`). */
  lineId: string;
  /** The immutable AI_Suggested_Quantity in whole packs (never mutated). */
  aiSuggestedQty: number;
  /** The currently persisted Override_Quantity, or null when none is applied. */
  overrideQty?: number | null;
  /** Optional formatter for quantity values. */
  formatValue?: (value: number) => string;
  /** Optional unit suffix (e.g. "แพ็ค"). */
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
          'ไม่มีสิทธิ์ปรับจำนวนสั่งซื้อสำหรับสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations',
      };
    }
    if (error.code === '23514' || error.nonRetryable) {
      return {
        kind: 'validation',
        message:
          'จำนวนที่ปรับต้องเป็นจำนวนเต็มของแพ็ค (ไม่ติดลบ) และสั่งซื้อได้เฉพาะตอนสถานะ draft หรือ under_review',
      };
    }
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึกจำนวนสั่งซื้อ';
  return { kind: 'retryable', message };
}

export function OverrideQtyControl({
  lineId,
  aiSuggestedQty,
  overrideQty,
  formatValue = defaultFormat,
  unitLabel,
}: OverrideQtyControlProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const { setOverride, removeOverride } = useLineOverride();

  const hasOverride = overrideQty != null;
  const suffix = unitLabel ? ` ${unitLabel}` : '';

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OverrideFormInput>({
    resolver: zodResolver(overrideSchema),
    defaultValues: {
      line_id: lineId,
      // Pre-fill with the current effective qty so the suggestion is the baseline.
      override_qty: effectiveQty(aiSuggestedQty, overrideQty),
    },
  });

  // Live preview of the effective Order_Quantity as the user types (the AI
  // suggestion is never mutated — both stay visible).
  const watchedQty = useWatch({ control, name: 'override_qty' });
  const previewQty = Number.isFinite(watchedQty) ? Number(watchedQty) : aiSuggestedQty;

  const blocked = feedback?.kind === 'permission' || feedback?.kind === 'validation';
  const busy = setOverride.isPending || removeOverride.isPending;

  async function onSubmit(data: OverrideFormInput) {
    setFeedback(null);
    try {
      await setOverride.mutateAsync(data);
      setFeedback({ kind: 'success', message: 'บันทึกจำนวนสั่งซื้อที่ปรับแล้วสำเร็จ' });
      reset({ line_id: lineId, override_qty: data.override_qty });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  async function handleReset() {
    setFeedback(null);
    try {
      await removeOverride.mutateAsync({ line_id: lineId });
      setFeedback({
        kind: 'success',
        message: 'ลบการปรับแล้ว — กลับไปใช้จำนวนที่ AI แนะนำ',
      });
      reset({ line_id: lineId, override_qty: aiSuggestedQty });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  return (
    <div className="bg-white p-5 rounded-[1.5rem] border border-stone-100 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-stone-800">ปรับจำนวนสั่งซื้อ (แพ็ค)</h3>
        {hasOverride && (
          <button
            type="button"
            onClick={handleReset}
            disabled={busy}
            aria-label="ลบการปรับและกลับไปใช้จำนวนที่ AI แนะนำ"
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            {removeOverride.isPending ? 'กำลังลบ...' : 'กลับไปใช้ค่า AI'}
          </button>
        )}
      </div>

      {/* The AI suggestion is preserved and always visible beside the override (P9). */}
      <div className="mb-4 flex flex-col gap-1 rounded-xl border border-stone-100 bg-stone-50/60 px-3 py-2 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="flex items-baseline gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
              AI แนะนำ
            </span>
            <span className="font-mono text-stone-700">
              {formatValue(aiSuggestedQty)}
              {suffix}
            </span>
          </span>

          <span aria-hidden="true" className="text-stone-300">
            →
          </span>

          <span className="flex items-baseline gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
              สั่งจริง
            </span>
            <span
              className={`font-mono font-semibold ${
                hasOverride ? 'text-[#2D5A27]' : 'text-stone-700'
              }`}
            >
              {formatValue(effectiveQty(aiSuggestedQty, overrideQty))}
              {suffix}
            </span>
          </span>

          {hasOverride && (
            <span className="rounded-full bg-[#2D5A27]/10 px-2 py-0.5 text-xs font-medium text-[#2D5A27]">
              ปรับแล้ว
            </span>
          )}
        </div>
        <p className="text-xs text-stone-400">
          {hasOverride
            ? 'จำนวนที่ AI แนะนำถูกเก็บไว้ไม่ถูกแก้ไข'
            : 'ยังไม่มีการปรับ (ใช้จำนวนที่ AI แนะนำ)'}
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
        <input type="hidden" {...register('line_id')} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`override-qty-${lineId}`} className="text-xs font-medium text-stone-700">
            จำนวนสั่งซื้อ (จำนวนเต็มของแพ็ค)
          </label>
          <input
            id={`override-qty-${lineId}`}
            type="number"
            step="1"
            min="0"
            inputMode="numeric"
            aria-required="true"
            aria-invalid={!!errors.override_qty}
            aria-describedby={
              errors.override_qty ? `override-qty-${lineId}-error` : undefined
            }
            className="border border-stone-200 rounded-xl p-2.5 font-mono text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('override_qty', { valueAsNumber: true })}
          />
          {errors.override_qty && (
            <span
              id={`override-qty-${lineId}-error`}
              className="text-xs text-red-500"
              role="alert"
            >
              {errors.override_qty.message}
            </span>
          )}
        </div>

        {/* Live preview of the effective Order_Quantity */}
        <p className="text-xs text-stone-500" aria-live="polite">
          จำนวนที่จะสั่ง:{' '}
          <span className="font-mono font-semibold text-[#2D5A27]">
            {formatValue(previewQty)}
            {suffix}
          </span>
        </p>

        <button
          type="submit"
          disabled={isSubmitting || busy}
          className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {setOverride.isPending ? 'กำลังบันทึก...' : 'บันทึกจำนวนที่ปรับ'}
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
            {feedback?.kind === 'permission' ? 'ไม่มีสิทธิ์ปรับจำนวน' : 'จำนวนไม่ถูกต้อง'}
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
