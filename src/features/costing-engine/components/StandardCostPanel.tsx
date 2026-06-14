// src/features/costing-engine/components/StandardCostPanel.tsx
// Standard cost panel (A14). Computes a StandardCost for a RecipeVersion + Sales_Type as
// of a costing date and scope via useComputeStandardCost (compute_standard_cost, a
// SECURITY DEFINER RPC that consumes the A3 Explosion_Contract, FAILS CLOSED on
// explosion_failed, and sums leafQty × resolved CostRate into a DRAFT snapshot), then
// reads the resulting snapshot + provenance via useStandardCost (get_standard_cost,
// SECURITY INVOKER + RLS-scoped). The fail-closed state (server explosion_failed
// surfaced as check_violation) renders a clear "cannot cost: recipe explosion failed"
// banner, and an unresolved-cost-rate reject (no rate in effect) is surfaced inline —
// both are NON-RETRYABLE. Validation + scope/site coherence come from
// computeStandardCostSchema (Req 2.1).
// Validates: Requirements 2.1, 7.1

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useComputeStandardCost } from '../hooks/useComputeStandardCost';
import { useStandardCost } from '../hooks/useStandardCost';
import { isCostingRpcError } from '../hooks/costingErrors';
import {
  computeStandardCostSchema,
  type ComputeStandardCostInput,
} from '../schemas/computeStandardCostSchema';
import type { CostScope, CostSnapshot, SalesType } from '../types/costing';

// ===== Display constants =====

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

const SCOPE_LABELS: Record<CostScope, string> = {
  site: 'ระดับสาขา (Site)',
  brand: 'ระดับแบรนด์ (Brand)',
};

const STATUS_BADGE_STYLES: Record<CostSnapshot['status'], string> = {
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  posted: 'bg-green-50 text-green-700 border-green-200',
};

const STATUS_LABELS: Record<CostSnapshot['status'], string> = {
  draft: 'ฉบับร่าง (Draft)',
  posted: 'เผยแพร่แล้ว (Posted)',
};

// ===== Helpers =====

const currency = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

function formatMoney(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return currency.format(value);
}

// The compute RPC surfaces both the FAIL-CLOSED explosion_failed state and an
// unresolved-cost-rate reject as a NON-RETRYABLE check_violation (23514). We branch on
// the message text so the UI can be explicit about each (Req 2.3, 1.5).
type Feedback =
  | { kind: 'explosion_failed'; message: string }
  | { kind: 'unresolved_rate'; message: string }
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyComputeError(error: unknown): Feedback {
  if (isCostingRpcError(error)) {
    if (error.code === '42501') {
      return { kind: 'blocked', message: 'ไม่มีสิทธิ์ — ต้องเป็น Costing_Role' };
    }
    const lower = error.message.toLowerCase();
    if (lower.includes('explosion_failed')) {
      return {
        kind: 'explosion_failed',
        message:
          'ไม่สามารถคำนวณต้นทุนได้: การกระจายสูตร (BOM) ล้มเหลว — cannot cost: recipe explosion failed',
      };
    }
    if (lower.includes('no cost rate in effect') || lower.includes('no_rate')) {
      return {
        kind: 'unresolved_rate',
        message: `ไม่มีอัตราต้นทุน (CostRate) ที่มีผลสำหรับวัตถุดิบบางรายการในวันคิดต้นทุนที่เลือก — ${error.message}`,
      };
    }
    if (error.nonRetryable) {
      return { kind: 'blocked', message: error.message };
    }
  }
  const message = error instanceof Error ? error.message : 'คำนวณต้นทุนมาตรฐานไม่สำเร็จ';
  return { kind: 'retryable', message };
}

// ===== Sub-component: computed StandardCost view (get_standard_cost) =====

interface ViewParams {
  recipeVersionId: string;
  salesType: SalesType;
  costingDate: string;
}

function StandardCostView({ params }: { params: ViewParams }) {
  const { data, isLoading, isError, error } = useStandardCost(
    params.recipeVersionId,
    params.salesType,
    params.costingDate,
  );

  if (params.recipeVersionId.length === 0) {
    return null;
  }

  return (
    <div className="mt-5 border-t border-stone-100 pt-5">
      <h3 className="mb-3 text-sm font-bold text-stone-800">
        ต้นทุนมาตรฐานที่คำนวณได้ (Computed StandardCost)
      </h3>

      {isLoading && (
        <div className="py-6 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดสแนปช็อต...
        </div>
      )}

      {isError && (
        <div className="py-6 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถอ่านต้นทุนมาตรฐานได้'}
        </div>
      )}

      {!isLoading && !isError && !data && (
        <div className="py-6 text-center text-sm text-stone-500">
          ยังไม่มีสแนปช็อตต้นทุนมาตรฐานสำหรับเงื่อนไขนี้
        </div>
      )}

      {!isLoading && !isError && data && (
        <div className="flex flex-col gap-3 rounded-xl border border-stone-100 bg-stone-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[data.status]}`}
            >
              {STATUS_LABELS[data.status]}
            </span>
            <span className="text-base font-bold text-stone-800">
              {formatMoney(data.total_cost)}
            </span>
          </div>

          <dl className="grid grid-cols-1 gap-2 text-xs text-stone-600 sm:grid-cols-2">
            <div className="flex justify-between gap-2">
              <dt className="text-stone-400">วันคิดต้นทุน</dt>
              <dd className="font-mono">{data.costing_date}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-stone-400">Sales_Type</dt>
              <dd>{data.sales_type ? SALES_TYPE_LABELS[data.sales_type] : '—'}</dd>
            </div>
            {data.unit_cost !== null && (
              <div className="flex justify-between gap-2">
                <dt className="text-stone-400">ต้นทุนต่อหน่วย</dt>
                <dd className="font-semibold">{formatMoney(data.unit_cost)}</dd>
              </div>
            )}
          </dl>

          {/* Provenance — resolved cost-rate effective dates per ingredient (Req 2.4). */}
          {data.provenance.rate_effective_dates.length > 0 && (
            <div className="mt-1">
              <h4 className="mb-1.5 text-xs font-semibold text-stone-700">
                ที่มา (Provenance) — อัตราต้นทุนที่ใช้
              </h4>
              <ul className="flex flex-col gap-1.5">
                {data.provenance.rate_effective_dates.map((rate) => (
                  <li
                    key={`${rate.ingredient_ref}-${rate.effective_date}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-100 bg-white px-3 py-2 text-xs"
                  >
                    <span className="font-mono text-stone-500">{rate.ingredient_ref}</span>
                    <span className="text-stone-400">มีผล {rate.effective_date}</span>
                    <span className="font-semibold text-stone-700">
                      {formatMoney(rate.unit_cost)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ===== Main component =====

export function StandardCostPanel() {
  const computeStandardCost = useComputeStandardCost();
  const [viewParams, setViewParams] = useState<ViewParams | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ComputeStandardCostInput>({
    resolver: zodResolver(computeStandardCostSchema),
    defaultValues: {
      recipe_version_id: '',
      sales_type: 'dine_in',
      costing_date: '',
      scope: 'brand',
      site_code: null,
      brand_scope: '',
    },
  });

  const scope = watch('scope');

  const onSubmit = handleSubmit(async (values) => {
    try {
      await computeStandardCost.mutateAsync(values);
      setViewParams({
        recipeVersionId: values.recipe_version_id,
        salesType: values.sales_type,
        costingDate: values.costing_date,
      });
    } catch (error) {
      const feedback = classifyComputeError(error);
      setError('root.serverError', { type: feedback.kind, message: feedback.message });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || computeStandardCost.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        ต้นทุนมาตรฐาน (Standard Cost)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        คำนวณต้นทุนมาตรฐานจากการกระจาย BOM (A3) คูณอัตราต้นทุนที่มีผล — A14 ไม่คำนวณ BOM เอง
        และจะหยุดทันที (fail closed) เมื่อการกระจายสูตรล้มเหลว
      </p>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-label="คำนวณต้นทุนมาตรฐาน"
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-recipe-version" className="text-xs font-medium text-stone-700">
              Recipe Version ID
            </label>
            <input
              id="sc-recipe-version"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.recipe_version_id ? 'true' : 'false'}
              {...register('recipe_version_id')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.recipe_version_id && (
              <p role="alert" className="text-xs text-red-600">
                {errors.recipe_version_id.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-sales-type" className="text-xs font-medium text-stone-700">
              Sales_Type
            </label>
            <select
              id="sc-sales-type"
              {...register('sales_type')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {(Object.keys(SALES_TYPE_LABELS) as SalesType[]).map((value) => (
                <option key={value} value={value}>
                  {SALES_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-costing-date" className="text-xs font-medium text-stone-700">
              วันคิดต้นทุน (Costing Date)
            </label>
            <input
              id="sc-costing-date"
              type="date"
              aria-invalid={errors.costing_date ? 'true' : 'false'}
              {...register('costing_date')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.costing_date && (
              <p role="alert" className="text-xs text-red-600">
                {errors.costing_date.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="sc-scope"
              {...register('scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {(Object.keys(SCOPE_LABELS) as CostScope[]).map((value) => (
                <option key={value} value={value}>
                  {SCOPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="sc-brand-scope" className="text-xs font-medium text-stone-700">
              Brand_Scope (UUID)
            </label>
            <input
              id="sc-brand-scope"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.brand_scope ? 'true' : 'false'}
              {...register('brand_scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.brand_scope && (
              <p role="alert" className="text-xs text-red-600">
                {errors.brand_scope.message}
              </p>
            )}
          </div>

          {/* Site_Code only applies to a site-scoped computation (coherence in schema). */}
          {scope === 'site' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="sc-site-code" className="text-xs font-medium text-stone-700">
                Site_Code
              </label>
              <input
                id="sc-site-code"
                type="text"
                placeholder="BKK-SILOM-01"
                aria-invalid={errors.site_code ? 'true' : 'false'}
                {...register('site_code', {
                  setValueAs: (v) =>
                    v === '' || v == null ? null : String(v).trim(),
                })}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.site_code && (
                <p role="alert" className="text-xs text-red-600">
                  {errors.site_code.message}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'กำลังคำนวณ...' : 'คำนวณต้นทุนมาตรฐาน'}
          </button>
        </div>

        {/* FAIL-CLOSED banner (explosion_failed) is visually distinct from other rejects. */}
        {rootError?.type === 'explosion_failed' && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-[1.25rem] border border-red-300 bg-red-50/80 p-4"
          >
            <h3 className="text-sm font-bold text-red-800">
              หยุดการคำนวณ (Fail Closed) — Explosion Failed
            </h3>
            <p className="mt-1 text-xs text-red-700">{rootError.message}</p>
          </div>
        )}

        {rootError?.type === 'unresolved_rate' && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          >
            {rootError.message}
          </div>
        )}

        {(rootError?.type === 'blocked' || rootError?.type === 'retryable') && (
          <div
            role="alert"
            aria-live="assertive"
            className={`rounded-lg border px-3 py-2 text-xs ${
              rootError.type === 'blocked'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-red-200 bg-red-50 font-medium text-red-800'
            }`}
          >
            {rootError.message}
          </div>
        )}
      </form>

      {viewParams && <StandardCostView params={viewParams} />}
    </div>
  );
}
