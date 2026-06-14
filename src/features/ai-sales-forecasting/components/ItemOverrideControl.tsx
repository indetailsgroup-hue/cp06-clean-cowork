// src/features/ai-sales-forecasting/components/ItemOverrideControl.tsx
// Item-level Forecast_Override entry: pct/flat override on a Sales_Forecast_Item.
// Shows the Base_Forecast qty vs the live Adjusted_Forecast preview (via
// overrideMath.applyOverride), submits through useSetItemOverride, and removes an
// active override through useRemoveOverride. The Base_Forecast is never mutated —
// base and adjusted are always both visible (P2).
//
// Negative-adjusted (Req 4.5) and permission-denied (Req 4.7) failures are
// surfaced as NON-RETRYABLE inline warnings; the control does not auto-retry them.
// Validates: Requirements 4.1, 4.2, 4.3, 4.5, 4.7

import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import {
  itemOverrideSchema,
  type ItemOverrideFormInput,
} from '../schemas/overrideSchema';
import { useSetItemOverride, useRemoveOverride } from '../hooks/useOverrideMutations';
import { applyOverride } from '../utils/overrideMath';
import type { ForecastOverride } from '../types/forecasting';
import { OverrideBadge } from './OverrideBadge';

interface ItemOverrideControlProps {
  /** The Sales_Forecast_Item row id being overridden. */
  forecastItemId: string;
  /** The immutable Base_Forecast quantity for this menu item. */
  base: number;
  /** A label for the item (e.g. menu_item_ref) shown in the header. */
  menuItemRef?: string;
  /** The currently active item-level override, if any (for who/when + removal). */
  activeOverride?: ForecastOverride | null;
  /** Optional formatter for quantity values. */
  formatValue?: (value: number) => string;
  /** Optional unit suffix (e.g. "จาน"). */
  unitLabel?: string;
}

type Feedback =
  | { kind: 'negative'; message: string }
  | { kind: 'permission'; message: string }
  | { kind: 'retryable'; message: string }
  | { kind: 'success'; message: string };

/**
 * Classify a mutation error. Negative-adjusted and permission-denied rejections
 * are deterministic policy failures — retrying the same input always fails, so
 * they are treated as non-retryable warnings.
 */
function classifyError(message: string): Feedback {
  const normalized = message.toLowerCase();

  if (
    normalized.includes('permission') ||
    normalized.includes('denied') ||
    normalized.includes('not authorized') ||
    normalized.includes('forbidden')
  ) {
    return {
      kind: 'permission',
      message:
        'ไม่มีสิทธิ์ปรับค่าพยากรณ์สำหรับสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations',
    };
  }

  if (normalized.includes('negative') || normalized.includes('non-negative')) {
    return {
      kind: 'negative',
      message: 'จำนวนที่ปรับแล้วต้องไม่ติดลบ — โปรดปรับเปอร์เซ็นต์หรือค่าคงที่ใหม่',
    };
  }

  return { kind: 'retryable', message };
}

export function ItemOverrideControl({
  forecastItemId,
  base,
  menuItemRef,
  activeOverride,
  formatValue,
  unitLabel,
}: ItemOverrideControlProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const setItemOverride = useSetItemOverride();
  const removeOverride = useRemoveOverride();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ItemOverrideFormInput>({
    resolver: zodResolver(itemOverrideSchema),
    defaultValues: {
      forecast_item_id: forecastItemId,
      override_type: 'pct',
      value: 0,
    },
  });

  // Live preview of the candidate Adjusted_Forecast as the user types.
  const watchedType = useWatch({ control, name: 'override_type' });
  const watchedValue = useWatch({ control, name: 'value' });
  const previewType = watchedType === 'flat' ? 'flat' : 'pct';
  const previewValue = Number.isFinite(watchedValue) ? Number(watchedValue) : 0;
  const previewAdjusted = applyOverride(base, previewType, previewValue);

  // The persisted adjusted value reflecting the active override (base untouched).
  const persistedAdjusted = activeOverride?.is_active
    ? applyOverride(base, activeOverride.override_type, activeOverride.value)
    : base;

  const blocked = feedback?.kind === 'negative' || feedback?.kind === 'permission';
  const busy = setItemOverride.isPending || removeOverride.isPending;

  async function onSubmit(data: ItemOverrideFormInput) {
    setFeedback(null);
    try {
      await setItemOverride.mutateAsync(data);
      setFeedback({ kind: 'success', message: 'บันทึกการปรับค่าระดับเมนูสำเร็จ' });
      reset({
        forecast_item_id: forecastItemId,
        override_type: data.override_type,
        value: data.value,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึกการปรับค่า';
      setFeedback(classifyError(message));
    }
  }

  async function handleRemove() {
    if (!activeOverride) {
      return;
    }
    setFeedback(null);
    try {
      await removeOverride.mutateAsync({ override_id: activeOverride.id });
      setFeedback({ kind: 'success', message: 'ลบการปรับค่าแล้ว — กลับไปใช้ค่าฐาน AI' });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการลบการปรับค่า';
      setFeedback(classifyError(message));
    }
  }

  return (
    <div className="bg-white p-5 rounded-[1.5rem] border border-stone-100 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-stone-800">
          ปรับค่าพยากรณ์ระดับเมนู
          {menuItemRef && (
            <span className="ml-1 font-mono text-xs font-normal text-stone-400">
              ({menuItemRef})
            </span>
          )}
        </h3>
        {activeOverride?.is_active && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy}
            aria-label="ลบการปรับค่าระดับเมนูและกลับไปใช้ค่าฐาน AI"
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            {removeOverride.isPending ? 'กำลังลบ...' : 'ลบการปรับค่า'}
          </button>
        )}
      </div>

      {/* Always show base vs adjusted (persisted) — base is never mutated (P2). */}
      <OverrideBadge
        base={base}
        adjusted={persistedAdjusted}
        override={activeOverride}
        formatValue={formatValue}
        unitLabel={unitLabel}
        className="mb-4"
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
        <input type="hidden" {...register('forecast_item_id')} />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {/* Override type */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="item-override-type" className="text-xs font-medium text-stone-700">
              ประเภท
            </label>
            <select
              id="item-override-type"
              aria-invalid={!!errors.override_type}
              aria-describedby={errors.override_type ? 'item-override-type-error' : undefined}
              className="border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
              {...register('override_type')}
            >
              <option value="pct">เปอร์เซ็นต์ (%)</option>
              <option value="flat">ค่าคงที่ (flat)</option>
            </select>
            {errors.override_type && (
              <span id="item-override-type-error" className="text-xs text-red-500" role="alert">
                {errors.override_type.message}
              </span>
            )}
          </div>

          {/* Value */}
          <div className="flex flex-1 flex-col gap-1.5">
            <label htmlFor="item-override-value" className="text-xs font-medium text-stone-700">
              ค่า {previewType === 'pct' ? '(หน่วยเป็น %)' : '(ส่วนต่างแบบคงที่)'}
            </label>
            <input
              id="item-override-value"
              type="number"
              step="any"
              inputMode="decimal"
              aria-required="true"
              aria-invalid={!!errors.value}
              aria-describedby={errors.value ? 'item-override-value-error' : undefined}
              className="border border-stone-200 rounded-xl p-2.5 font-mono text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
              {...register('value', { valueAsNumber: true })}
            />
            {errors.value && (
              <span id="item-override-value-error" className="text-xs text-red-500" role="alert">
                {errors.value.message}
              </span>
            )}
          </div>
        </div>

        {/* Live preview of the candidate adjusted value */}
        <p className="text-xs text-stone-500" aria-live="polite">
          ตัวอย่างจำนวนที่ปรับแล้ว:{' '}
          <span className="font-mono font-semibold text-[#2D5A27]">
            {(formatValue ?? ((v: number) => v.toLocaleString('th-TH', { maximumFractionDigits: 2 })))(
              previewAdjusted,
            )}
            {unitLabel ? ` ${unitLabel}` : ''}
          </span>
        </p>

        <button
          type="submit"
          disabled={isSubmitting || busy}
          className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {setItemOverride.isPending ? 'กำลังบันทึก...' : 'บันทึกการปรับค่า'}
        </button>
      </form>

      {/* Non-retryable policy warnings (negative-adjusted / permission denied) */}
      {blocked && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-3 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">
            {feedback?.kind === 'permission' ? 'ไม่มีสิทธิ์ปรับค่า' : 'จำนวนที่ปรับแล้วติดลบ'}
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
