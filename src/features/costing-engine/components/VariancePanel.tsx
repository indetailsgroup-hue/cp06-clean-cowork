// src/features/costing-engine/components/VariancePanel.tsx
// Cost variance panel (A14). Computes a CostVariance against two POSTED snapshots via
// useComputeCostVariance (compute_cost_variance — decomposes total = Price_Variance +
// Usage_Yield_Variance, guaranteed to sum), then reads the variance rows for a subject +
// period via useCostVariance (get_cost_variance, SECURITY INVOKER + RLS-scoped). Each row
// renders the price + usage/yield decomposition and the Variance_Percent, which is shown
// as "undefined" when null (StandardCost was zero — never divide by zero, Req 4.4). A
// missing or unposted snapshot side surfaces inline as a NON-RETRYABLE check_violation.
// Validates: Requirements 4.1, 7.1

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  useComputeCostVariance,
  type ComputeCostVarianceInput,
} from '../hooks/useComputeCostVariance';
import { useCostVariance, type CostVarianceReadRow } from '../hooks/useCostVariance';
import { isCostingRpcError } from '../hooks/costingErrors';

// ===== Compute-form schema (two posted snapshot ids) =====

const computeVarianceFormSchema = z.object({
  standard_snapshot_id: z.string().uuid('Standard snapshot ID must be a valid UUID'),
  actual_snapshot_id: z.string().uuid('Actual snapshot ID must be a valid UUID'),
});

type ComputeVarianceFormInput = z.infer<typeof computeVarianceFormSchema>;

// ===== Helpers =====

const currency = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const percent = new Intl.NumberFormat('th-TH', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return currency.format(value);
}

// Variance_Percent is null when StandardCost was zero — render the literal "undefined"
// rather than 0% or ∞ (Req 4.4).
function formatVariancePercent(value: number | null): string {
  if (value === null) return 'undefined';
  return percent.format(value);
}

function classifyComputeError(error: unknown): string {
  if (isCostingRpcError(error)) {
    if (error.code === '42501') {
      return 'ไม่มีสิทธิ์ — ต้องเป็น Finance_Role จึงจะคำนวณส่วนต่างได้';
    }
    if (error.code === '23514') {
      return `คำนวณไม่ได้ — ต้องเป็นสแนปช็อตที่เผยแพร่แล้วทั้งสองฝั่ง (มาตรฐาน/จริง): ${error.message}`;
    }
  }
  return error instanceof Error ? error.message : 'คำนวณส่วนต่างต้นทุนไม่สำเร็จ';
}

// ===== Sub-component: a single variance row (decomposition) =====

function VarianceRow({ row }: { row: CostVarianceReadRow }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-stone-100 bg-stone-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-stone-800">
          ส่วนต่างรวม (Total Variance)
        </span>
        <span className="text-base font-bold text-stone-800">
          {formatMoney(row.total_variance)}
        </span>
      </div>

      {/* Price + usage/yield decomposition (sums to total — Req 4.2, 4.3). */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-100 bg-white px-3 py-2">
          <span className="text-xs text-stone-500">ส่วนต่างราคา (Price)</span>
          <span className="text-sm font-semibold text-stone-700">
            {formatMoney(row.price_variance)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-100 bg-white px-3 py-2">
          <span className="text-xs text-stone-500">ส่วนต่างการใช้/ผลผลิต (Usage/Yield)</span>
          <span className="text-sm font-semibold text-stone-700">
            {formatMoney(row.usage_yield_variance)}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 text-xs text-stone-500">
        <span>
          Variance_Percent:{' '}
          <span
            className={`font-semibold ${
              row.variance_percent === null ? 'text-stone-400 italic' : 'text-stone-700'
            }`}
          >
            {formatVariancePercent(row.variance_percent)}
          </span>
        </span>
        <span className="font-mono">รอบ {row.period}</span>
      </div>
    </li>
  );
}

// ===== Sub-component: variance reads (get_cost_variance) =====

interface ViewParams {
  subject: string;
  period: string;
}

function VarianceView({ params }: { params: ViewParams }) {
  const { data, isLoading, isError, error } = useCostVariance(
    params.subject,
    params.period,
  );

  return (
    <div className="mt-5 border-t border-stone-100 pt-5">
      <h3 className="mb-3 text-sm font-bold text-stone-800">
        ส่วนต่างต้นทุน (CostVariance) — {params.subject} / {params.period}
      </h3>

      {isLoading && (
        <div className="py-6 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดส่วนต่าง...
        </div>
      )}

      {isError && (
        <div className="py-6 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถอ่านส่วนต่างต้นทุนได้'}
        </div>
      )}

      {!isLoading && !isError && (data?.length ?? 0) === 0 && (
        <div className="py-6 text-center text-sm text-stone-500">
          ยังไม่มีส่วนต่างต้นทุนสำหรับเงื่อนไขนี้
        </div>
      )}

      {!isLoading && !isError && data && data.length > 0 && (
        <ul className="flex flex-col gap-3">
          {data.map((row) => (
            <VarianceRow key={row.id} row={row} />
          ))}
        </ul>
      )}
    </div>
  );
}

// ===== Main component =====

export function VariancePanel() {
  const computeVariance = useComputeCostVariance();
  const [viewParams, setViewParams] = useState<ViewParams | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ComputeVarianceFormInput>({
    resolver: zodResolver(computeVarianceFormSchema),
    defaultValues: {
      standard_snapshot_id: '',
      actual_snapshot_id: '',
    },
  });

  // ===== View-by-subject controls (drive the read hook) =====
  const [subject, setSubject] = useState('');
  const [period, setPeriod] = useState('');

  const onCompute = handleSubmit(async (values) => {
    const input: ComputeCostVarianceInput = {
      standard_snapshot_id: values.standard_snapshot_id,
      actual_snapshot_id: values.actual_snapshot_id,
    };
    try {
      await computeVariance.mutateAsync(input);
    } catch (error) {
      setError('root.serverError', {
        type: 'server',
        message: classifyComputeError(error),
      });
    }
  });

  const onView = (event: React.FormEvent) => {
    event.preventDefault();
    if (subject.trim().length > 0 && period.trim().length > 0) {
      setViewParams({ subject: subject.trim(), period: period.trim() });
    }
  };

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || computeVariance.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        ส่วนต่างต้นทุน (Cost Variance)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        คำนวณส่วนต่างจากสแนปช็อตที่เผยแพร่แล้วสองฝั่ง (มาตรฐาน/จริง) แล้วแยกเป็นส่วนต่างราคา
        และส่วนต่างการใช้/ผลผลิต — Variance_Percent แสดง "undefined" เมื่อต้นทุนมาตรฐานเป็นศูนย์
      </p>

      {/* Compute against two posted snapshots. */}
      <form
        onSubmit={onCompute}
        noValidate
        aria-label="คำนวณส่วนต่างต้นทุน"
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cv-standard" className="text-xs font-medium text-stone-700">
              Standard Snapshot ID (posted)
            </label>
            <input
              id="cv-standard"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.standard_snapshot_id ? 'true' : 'false'}
              {...register('standard_snapshot_id')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.standard_snapshot_id && (
              <p role="alert" className="text-xs text-red-600">
                {errors.standard_snapshot_id.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="cv-actual" className="text-xs font-medium text-stone-700">
              Actual Snapshot ID (posted)
            </label>
            <input
              id="cv-actual"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.actual_snapshot_id ? 'true' : 'false'}
              {...register('actual_snapshot_id')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.actual_snapshot_id && (
              <p role="alert" className="text-xs text-red-600">
                {errors.actual_snapshot_id.message}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'กำลังคำนวณ...' : 'คำนวณส่วนต่าง'}
          </button>
        </div>

        {computeVariance.isSuccess && !rootError && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800"
          >
            คำนวณส่วนต่างสำเร็จ — ค้นหาด้วย subject + period ด้านล่างเพื่อดูรายละเอียด
          </div>
        )}

        {rootError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {rootError.message}
          </div>
        )}
      </form>

      {/* View by subject + period. */}
      <form
        onSubmit={onView}
        className="mt-5 flex flex-col gap-3 border-t border-stone-100 pt-5"
        aria-label="ดูส่วนต่างต้นทุนตาม subject และ period"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cv-subject" className="text-xs font-medium text-stone-700">
              Subject (recipe_version_id / menu_item_id)
            </label>
            <input
              id="cv-subject"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cv-period" className="text-xs font-medium text-stone-700">
              รอบ (Period)
            </label>
            <input
              id="cv-period"
              type="text"
              placeholder="2026-05"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={subject.trim().length === 0 || period.trim().length === 0}
            aria-disabled={subject.trim().length === 0 || period.trim().length === 0}
            className="rounded-xl border border-stone-200 bg-white px-5 py-2 text-sm font-medium text-stone-700 transition-colors hover:border-[#2D5A27] hover:text-[#2D5A27] disabled:cursor-not-allowed disabled:opacity-50"
          >
            ดูส่วนต่าง
          </button>
        </div>
      </form>

      {viewParams && <VarianceView params={viewParams} />}
    </div>
  );
}
