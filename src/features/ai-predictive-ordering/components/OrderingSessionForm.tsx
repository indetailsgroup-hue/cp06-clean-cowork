// src/features/ai-predictive-ordering/components/OrderingSessionForm.tsx
// Ordering-session generation form: a manager picks a target Site_Code and a
// coverage window (start Horizon_Day 1–14 + number of days), validated client-side
// by sessionSchema via react-hook-form + zodResolver. On submit it invokes
// useGenerateSession().mutateAsync — which reads the forecast contract, explodes to
// ingredient demand, nets against on-hand + projected, and groups one draft PO per
// supplier — then lifts the new ordering_session id to the parent via
// onSessionGenerated so the per-supplier PO list can render.
//
// For the MVP form, on_hand / projected are sent as empty arrays: the generation
// RPC treats a missing on-hand as zero (Req 3.5), so the suggested quantities equal
// the full net requirement until a manager applies session-scoped on-hand
// adjustments per line afterwards (OnHandAdjustControl).
//
// Permission-denied (42501) and validation (23514) failures are surfaced as
// NON-RETRYABLE inline warnings; the form does not auto-retry them.
// Validates: Requirements 1.6, 2.1, 4.1, 4.5, 8.1, 10.1

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useGenerateSession } from '../hooks/useGenerateSession';
import { isOrderingRpcError } from '../hooks/orderingErrors';
import { sessionSchema, type SessionFormInput } from '../schemas/sessionSchema';

interface OrderingSessionFormProps {
  /** Optional initial Site_Code (e.g. the manager's current branch). */
  defaultSiteCode?: string;
  /**
   * Called with the new ordering_session id once generation succeeds, so the
   * parent can switch to / render the per-supplier PO list for that session.
   */
  onSessionGenerated: (sessionId: string) => void;
}

// Default to a 7-day window starting tomorrow (Horizon_Day 1) — a sensible
// weekly ordering cadence that fits the 14-day forecast horizon.
const DEFAULT_COVERAGE_START_DAY = 1;
const DEFAULT_COVERAGE_DAYS = 7;

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isOrderingRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์สร้างรอบสั่งซื้อสำหรับสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations'
        : 'ข้อมูลไม่ผ่านการตรวจสอบ — โปรดตรวจสอบรหัสสาขาและช่วงเวลาคุ้มครอง (ต้องอยู่ภายใน 14 วัน)',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้างรอบสั่งซื้อ';
  return { kind: 'retryable', message };
}

export function OrderingSessionForm({
  defaultSiteCode,
  onSessionGenerated,
}: OrderingSessionFormProps) {
  const generate = useGenerateSession();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SessionFormInput>({
    resolver: zodResolver(sessionSchema),
    defaultValues: {
      site_code: defaultSiteCode ?? '',
      coverage_start_day: DEFAULT_COVERAGE_START_DAY,
      coverage_days: DEFAULT_COVERAGE_DAYS,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      // on_hand / projected are empty for the MVP form (missing on-hand => 0 in
      // the RPC); managers refine per-line afterwards via OnHandAdjustControl.
      const sessionId = await generate.mutateAsync({
        site_code: values.site_code,
        coverage_start_day: values.coverage_start_day,
        coverage_days: values.coverage_days,
        on_hand: [],
        projected: [],
      });
      onSessionGenerated(sessionId);
    } catch (error) {
      const feedback = classifyError(error);
      // Surface non-retryable policy/validation failures at the form root.
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || generate.isPending;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label="สร้างรอบสั่งซื้อ (Generate ordering session)"
      className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm"
    >
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">สร้างรอบสั่งซื้อใหม่</h2>
        <p className="mt-1 text-sm text-stone-500">
          เลือกสาขาและช่วงเวลาคุ้มครอง ระบบจะอ่านพยากรณ์ยอดขาย แปลงเป็นความต้องการวัตถุดิบ
          และจัดกลุ่มเป็นใบสั่งซื้อหนึ่งใบต่อซัพพลายเออร์
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Site_Code */}
        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <label htmlFor="session-site-code" className="text-xs font-medium text-stone-700">
            รหัสสาขา (Site Code)
          </label>
          <input
            id="session-site-code"
            type="text"
            inputMode="text"
            placeholder="BKK-SILOM-01"
            aria-invalid={errors.site_code ? 'true' : 'false'}
            aria-describedby={errors.site_code ? 'session-site-code-error' : undefined}
            {...register('site_code')}
            className="border border-stone-200 rounded-xl p-2.5 text-sm font-mono focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
          />
          {errors.site_code && (
            <p id="session-site-code-error" role="alert" className="text-xs text-red-600">
              {errors.site_code.message}
            </p>
          )}
        </div>

        {/* coverage_start_day */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="session-start-day" className="text-xs font-medium text-stone-700">
            วันเริ่มต้น (Horizon Day 1–14)
          </label>
          <input
            id="session-start-day"
            type="number"
            min={1}
            max={14}
            step={1}
            aria-invalid={errors.coverage_start_day ? 'true' : 'false'}
            aria-describedby={
              errors.coverage_start_day ? 'session-start-day-error' : undefined
            }
            {...register('coverage_start_day', { valueAsNumber: true })}
            className="border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
          />
          {errors.coverage_start_day && (
            <p id="session-start-day-error" role="alert" className="text-xs text-red-600">
              {errors.coverage_start_day.message}
            </p>
          )}
        </div>

        {/* coverage_days */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="session-coverage-days" className="text-xs font-medium text-stone-700">
            จำนวนวันคุ้มครอง (Coverage Days)
          </label>
          <input
            id="session-coverage-days"
            type="number"
            min={1}
            max={14}
            step={1}
            aria-invalid={errors.coverage_days ? 'true' : 'false'}
            aria-describedby={
              errors.coverage_days ? 'session-coverage-days-error' : undefined
            }
            {...register('coverage_days', { valueAsNumber: true })}
            className="border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
          />
          {errors.coverage_days && (
            <p id="session-coverage-days-error" role="alert" className="text-xs text-red-600">
              {errors.coverage_days.message}
            </p>
          )}
        </div>

        {/* Submit */}
        <div className="flex items-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-2.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {busy ? 'กำลังสร้าง...' : 'สร้างรอบสั่งซื้อ'}
          </button>
        </div>
      </div>

      {/* Non-retryable policy / validation warning (permission / check). */}
      {rootError?.type === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">ไม่สามารถสร้างรอบสั่งซื้อได้</span>
          <span>{rootError.message}</span>
          <span className="text-xs text-amber-600">
            การกระทำนี้ถูกปฏิเสธตามนโยบายและจะไม่ลองใหม่อัตโนมัติ
          </span>
        </div>
      )}

      {rootError?.type === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {rootError.message}
        </div>
      )}
    </form>
  );
}
