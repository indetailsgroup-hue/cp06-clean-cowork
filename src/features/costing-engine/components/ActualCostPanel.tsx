// src/features/costing-engine/components/ActualCostPanel.tsx
// Actual cost panel (A14). Rolls up an ActualCost for a period (useComputeActualCost →
// compute_actual_cost) OR a per-Batch BatchCostSnapshot (useComputeBatchCostSnapshot →
// compute_batch_cost_snapshot) from consumed quantities, Waste, Output_Yield, and
// resolved Actual_Purchase_Prices. The roll-up shape (≥1 consumed line, waste ≥ 0,
// output_yield > 0, scope/site coherence) is validated by actualCostSchema, so an
// invalid Output_Yield (≤ 0) is surfaced inline as a field error before the RPC. A
// missing required Actual_Purchase_Price is surfaced inline as a NON-RETRYABLE
// check_violation from the server (it NEVER silently substitutes the standard CostRate).
// Validates: Requirements 3.2, 7.1

import { useState } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useComputeActualCost } from '../hooks/useComputeActualCost';
import { useComputeBatchCostSnapshot } from '../hooks/useComputeBatchCostSnapshot';
import { isCostingRpcError } from '../hooks/costingErrors';
import { actualCostSchema, type ActualCostInput } from '../schemas/actualCostSchema';
import type { CostScope, SalesType } from '../types/costing';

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

type RollupMode = 'period' | 'batch';

// ===== Helpers =====

// A missing Actual_Purchase_Price and an invalid Output_Yield both surface as a
// NON-RETRYABLE check_violation (23514) from the server; we branch on the message text
// so each is explicit (Req 3.3, 3.4). The output_yield ≤ 0 case is also caught earlier
// by the Zod field validation.
type Feedback =
  | { kind: 'missing_price'; message: string }
  | { kind: 'invalid_yield'; message: string }
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyRollupError(error: unknown): Feedback {
  if (isCostingRpcError(error)) {
    if (error.code === '42501') {
      return { kind: 'blocked', message: 'ไม่มีสิทธิ์ — ต้องเป็น Costing_Role' };
    }
    const lower = error.message.toLowerCase();
    if (lower.includes('missing actual price')) {
      return {
        kind: 'missing_price',
        message: `ไม่มีราคาซื้อจริง (Actual_Purchase_Price) สำหรับวัตถุดิบบางรายการ — ระบบจะไม่แทนที่ด้วยอัตราต้นทุนมาตรฐาน — ${error.message}`,
      };
    }
    if (lower.includes('output_yield') || lower.includes('valid output_yield')) {
      return {
        kind: 'invalid_yield',
        message: `ต้องระบุ Output_Yield ที่มากกว่าศูนย์ — ${error.message}`,
      };
    }
    if (error.nonRetryable) {
      return { kind: 'blocked', message: error.message };
    }
  }
  const message = error instanceof Error ? error.message : 'คำนวณต้นทุนจริงไม่สำเร็จ';
  return { kind: 'retryable', message };
}

// ===== Main component =====

export function ActualCostPanel() {
  const computeActualCost = useComputeActualCost();
  const computeBatchSnapshot = useComputeBatchCostSnapshot();
  const [mode, setMode] = useState<RollupMode>('period');
  // batch_ref is only meaningful in batch mode; kept outside the shared roll-up schema.
  const [batchRef, setBatchRef] = useState('');
  const [batchRefError, setBatchRefError] = useState<string | null>(null);
  const [lastSnapshotId, setLastSnapshotId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ActualCostInput>({
    resolver: zodResolver(actualCostSchema),
    defaultValues: {
      recipe_version_id: '',
      sales_type: 'dine_in',
      period: '',
      consumed: [{ ingredient_ref: '', consumed_qty: 0 }],
      waste: 0,
      output_yield: 1,
      scope: 'brand',
      site_code: null,
      brand_scope: '',
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'consumed' });
  const scope = watch('scope');

  const onSubmit = handleSubmit(async (values) => {
    setLastSnapshotId(null);
    setBatchRefError(null);

    // Batch mode requires a batch handle (validated server-side too).
    if (mode === 'batch' && batchRef.trim().length === 0) {
      setBatchRefError('ต้องระบุ Batch reference สำหรับ BatchCostSnapshot');
      return;
    }

    try {
      const snapshotId =
        mode === 'batch'
          ? await computeBatchSnapshot.mutateAsync({
              ...values,
              batch_ref: batchRef.trim(),
            })
          : await computeActualCost.mutateAsync(values);
      setLastSnapshotId(snapshotId);
    } catch (error) {
      const feedback = classifyRollupError(error);
      setError('root.serverError', { type: feedback.kind, message: feedback.message });
    }
  });

  const rootError = errors.root?.serverError;
  const busy =
    isSubmitting || computeActualCost.isPending || computeBatchSnapshot.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        ต้นทุนจริง (Actual Cost / Batch Snapshot)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        รวมต้นทุนจริงจากปริมาณที่ใช้ (consumed), ของเสีย (Waste), ผลผลิต (Output_Yield)
        และราคาซื้อจริง — ต้นทุนต่อหน่วย = ต้นทุนรวม / Output_Yield
      </p>

      {/* Roll-up mode toggle: period ActualCost vs per-Batch snapshot. */}
      <div
        role="radiogroup"
        aria-label="โหมดการรวมต้นทุน"
        className="mb-5 inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1"
      >
        {(['period', 'batch'] as RollupMode[]).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              mode === value
                ? 'bg-[#2D5A27] text-white'
                : 'text-stone-600 hover:text-[#2D5A27]'
            }`}
          >
            {value === 'period' ? 'ตามรอบ (Period)' : 'ตามแบตช์ (Batch)'}
          </button>
        ))}
      </div>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-label="รวมต้นทุนจริง"
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ac-recipe-version" className="text-xs font-medium text-stone-700">
              Recipe Version ID
            </label>
            <input
              id="ac-recipe-version"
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
            <label htmlFor="ac-sales-type" className="text-xs font-medium text-stone-700">
              Sales_Type
            </label>
            <select
              id="ac-sales-type"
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
            <label htmlFor="ac-period" className="text-xs font-medium text-stone-700">
              รอบคิดต้นทุน (Period)
            </label>
            <input
              id="ac-period"
              type="text"
              placeholder="2026-05"
              aria-invalid={errors.period ? 'true' : 'false'}
              {...register('period')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.period && (
              <p role="alert" className="text-xs text-red-600">
                {errors.period.message}
              </p>
            )}
          </div>

          {mode === 'batch' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ac-batch-ref" className="text-xs font-medium text-stone-700">
                Batch reference (A5)
              </label>
              <input
                id="ac-batch-ref"
                type="text"
                placeholder="00000000-0000-0000-0000-000000000000"
                value={batchRef}
                onChange={(event) => setBatchRef(event.target.value)}
                aria-invalid={batchRefError ? 'true' : 'false'}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {batchRefError && (
                <p role="alert" className="text-xs text-red-600">
                  {batchRefError}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ac-waste" className="text-xs font-medium text-stone-700">
              ของเสีย (Waste)
            </label>
            <input
              id="ac-waste"
              type="number"
              step="any"
              aria-invalid={errors.waste ? 'true' : 'false'}
              {...register('waste', { valueAsNumber: true })}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.waste && (
              <p role="alert" className="text-xs text-red-600">
                {errors.waste.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ac-output-yield" className="text-xs font-medium text-stone-700">
              ผลผลิต (Output_Yield) — ต้องมากกว่า 0
            </label>
            <input
              id="ac-output-yield"
              type="number"
              step="any"
              aria-invalid={errors.output_yield ? 'true' : 'false'}
              {...register('output_yield', { valueAsNumber: true })}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.output_yield && (
              <p role="alert" className="text-xs text-red-600">
                {errors.output_yield.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ac-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="ac-scope"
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
            <label htmlFor="ac-brand-scope" className="text-xs font-medium text-stone-700">
              Brand_Scope (UUID)
            </label>
            <input
              id="ac-brand-scope"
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

          {scope === 'site' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ac-site-code" className="text-xs font-medium text-stone-700">
                Site_Code
              </label>
              <input
                id="ac-site-code"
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

        {/* Consumed lines (≥ 1 enforced by the schema). */}
        <fieldset className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 p-4">
          <legend className="px-1 text-xs font-semibold text-stone-700">
            วัตถุดิบที่ใช้ (Consumed)
          </legend>

          {fields.map((field, index) => (
            <div key={field.id} className="flex flex-wrap items-start gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <input
                  type="text"
                  placeholder="Ingredient ref (UUID)"
                  aria-label={`Ingredient ref แถวที่ ${index + 1}`}
                  aria-invalid={errors.consumed?.[index]?.ingredient_ref ? 'true' : 'false'}
                  {...register(`consumed.${index}.ingredient_ref` as const)}
                  className="w-full rounded-lg border border-stone-200 bg-white p-2 font-mono text-xs outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
                />
                {errors.consumed?.[index]?.ingredient_ref && (
                  <p role="alert" className="text-xs text-red-600">
                    {errors.consumed[index]?.ingredient_ref?.message}
                  </p>
                )}
              </div>
              <div className="flex w-32 flex-col gap-1">
                <input
                  type="number"
                  step="any"
                  placeholder="ปริมาณ"
                  aria-label={`ปริมาณที่ใช้ แถวที่ ${index + 1}`}
                  aria-invalid={errors.consumed?.[index]?.consumed_qty ? 'true' : 'false'}
                  {...register(`consumed.${index}.consumed_qty` as const, {
                    valueAsNumber: true,
                  })}
                  className="w-full rounded-lg border border-stone-200 bg-white p-2 text-xs outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
                />
                {errors.consumed?.[index]?.consumed_qty && (
                  <p role="alert" className="text-xs text-red-600">
                    {errors.consumed[index]?.consumed_qty?.message}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => remove(index)}
                disabled={fields.length <= 1}
                aria-label={`ลบแถวที่ ${index + 1}`}
                className="rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs text-stone-500 transition-colors hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ลบ
              </button>
            </div>
          ))}

          {typeof errors.consumed?.message === 'string' && (
            <p role="alert" className="text-xs text-red-600">
              {errors.consumed.message}
            </p>
          )}

          <button
            type="button"
            onClick={() => append({ ingredient_ref: '', consumed_qty: 0 })}
            className="mt-1 self-start rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-[#2D5A27] hover:text-[#2D5A27]"
          >
            + เพิ่มวัตถุดิบ
          </button>
        </fieldset>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? 'กำลังรวมต้นทุน...'
              : mode === 'batch'
                ? 'สร้าง BatchCostSnapshot'
                : 'รวมต้นทุนจริง'}
          </button>
        </div>

        {lastSnapshotId && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800"
          >
            สร้างสแนปช็อต (ฉบับร่าง) สำเร็จ — รหัส{' '}
            <span className="font-mono">{lastSnapshotId}</span>
          </div>
        )}

        {rootError?.type === 'missing_price' && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          >
            {rootError.message}
          </div>
        )}

        {rootError?.type === 'invalid_yield' && (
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
    </div>
  );
}
