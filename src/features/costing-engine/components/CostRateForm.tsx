// src/features/costing-engine/components/CostRateForm.tsx
// Create-an-effective-dated-CostRate form. A react-hook-form form captures the
// ingredient ref, scope (site | brand), an optional site_code, the brand scope,
// the per-base-UOM unit cost, the base UOM, and a half-open effective window, then
// validates the candidate CLIENT-SIDE with the conjunctive costRateSchema (positive
// unit cost, effective_end > effective_date, scope/site coherence; Req 1.1, 1.3)
// before calling useCreateCostRate().mutateAsync (create_cost_rate).
//
// The SECURITY DEFINER RPC re-checks the Costing_Role (42501), re-validates the A2
// ingredient and A1 site/brand and the per-row window order (check_violation), and
// rejects an overlapping effective window via the `exclude using gist` constraint +
// explicit pre-check (unique_violation). All three SQLSTATEs surface as a typed,
// NON-RETRYABLE CostingRpcError shown inline (mirrors MenuForm / BomLineEditor).
// Validates: Requirements 1.1, 1.3

import { useForm } from 'react-hook-form';
import { useCreateCostRate } from '../hooks/useCreateCostRate';
import { isCostingRpcError } from '../hooks/costingErrors';
import { costRateSchema } from '../schemas/costRateSchema';
import type { CostScope } from '../types/costing';

// Local form shape: numbers + nullable fields are captured as text so an empty box
// is a clean validation error rather than NaN/undefined, then normalised into the
// conjunctive costRateSchema candidate on submit (mirrors BomLineEditor).
interface CostRateFormFields {
  ingredient_ref: string;
  scope: CostScope;
  site_code: string;
  brand_scope: string;
  unit_cost: string;
  base_uom: string;
  effective_date: string;
  effective_end: string;
}

const SCOPE_OPTIONS: { value: CostScope; label: string }[] = [
  { value: 'site', label: 'เฉพาะสาขา (Site-scoped)' },
  { value: 'brand', label: 'ทั้งแบรนด์ (Brand-wide)' },
];

// ===== Error classification (mirrors the recipe-bom-management house pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isCostingRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message:
          'ไม่มีสิทธิ์สร้างอัตราต้นทุน — ต้องเป็น Costing_Role (finance / operations / admin)',
      };
    }
    // check_violation (23514) / unique_violation (23505): surface the server's own
    // message, which reports an unknown A2 ingredient, a non-coherent scope/site, an
    // invalid window order, or an overlapping effective window (Req 1.2, 1.3).
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ข้อมูลไม่ผ่านการตรวจสอบ — ตรวจสอบวัตถุดิบ (A2) ขอบเขต/สาขา และช่วงวันที่ซ้อนทับ',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้างอัตราต้นทุน';
  return { kind: 'retryable', message };
}

// ===== Main component =====

interface CostRateFormProps {
  /** Default Ingredient ref (A2 uuid) to pre-fill; remains editable. */
  ingredientRef?: string;
  /** Default Brand_Scope (A1 company_id) to pre-fill; remains editable. */
  brandScope?: string;
  /** Called with the new cost_rate id after a successful create. */
  onCreated?: (costRateId: string) => void;
}

export function CostRateForm({
  ingredientRef = '',
  brandScope = '',
  onCreated,
}: CostRateFormProps) {
  const createCostRate = useCreateCostRate();

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<CostRateFormFields>({
    defaultValues: {
      ingredient_ref: ingredientRef,
      scope: 'site',
      site_code: '',
      brand_scope: brandScope,
      unit_cost: '',
      base_uom: '',
      effective_date: '',
      effective_end: '',
    },
  });

  const selectedScope = watch('scope');

  const onSubmit = handleSubmit(async (values) => {
    clearErrors('root.serverError');

    // Normalise empty inputs to null and discriminate site_code by scope so the
    // schema's coherence + window-order rules hold (Req 1.1, 1.3).
    const candidate = {
      ingredient_ref: values.ingredient_ref.trim(),
      scope: values.scope,
      site_code:
        values.scope === 'site' ? values.site_code.trim() || null : null,
      brand_scope: values.brand_scope.trim(),
      unit_cost: values.unit_cost.trim() === '' ? NaN : Number(values.unit_cost),
      base_uom: values.base_uom.trim(),
      effective_date: values.effective_date,
      effective_end:
        values.effective_end.trim() === '' ? null : values.effective_end,
    };

    const result = costRateSchema.safeParse(candidate);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (
          field === 'ingredient_ref' ||
          field === 'scope' ||
          field === 'site_code' ||
          field === 'brand_scope' ||
          field === 'unit_cost' ||
          field === 'base_uom' ||
          field === 'effective_date' ||
          field === 'effective_end'
        ) {
          setError(field, { type: 'validation', message: issue.message });
        } else {
          setError('root.serverError', {
            type: 'blocked',
            message: issue.message,
          });
        }
      }
      return;
    }

    try {
      const costRateId = await createCostRate.mutateAsync(result.data);
      reset({
        ingredient_ref: result.data.ingredient_ref,
        scope: result.data.scope,
        site_code: result.data.site_code ?? '',
        brand_scope: result.data.brand_scope,
        unit_cost: '',
        base_uom: result.data.base_uom,
        effective_date: '',
        effective_end: '',
      });
      onCreated?.(costRateId);
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || createCostRate.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          สร้างอัตราต้นทุน (Create Cost Rate)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          อัตราต้นทุนแบบกำหนดช่วงวันที่ (effective-dated) ต่อวัตถุดิบและขอบเขต —
          สำหรับวันคิดต้นทุนหนึ่งวันจะมีอัตราที่ใช้ได้เพียงหนึ่งเดียว
          ระบบจะปฏิเสธช่วงวันที่ที่ซ้อนทับกัน
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate aria-label="สร้างอัตราต้นทุน (Create cost rate)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* ingredient_ref */}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="rate-ingredient-ref" className="text-xs font-medium text-stone-700">
              รหัสวัตถุดิบ A2 (Ingredient ref)
            </label>
            <input
              id="rate-ingredient-ref"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.ingredient_ref ? 'true' : 'false'}
              aria-describedby={errors.ingredient_ref ? 'rate-ingredient-ref-error' : undefined}
              {...register('ingredient_ref')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.ingredient_ref && (
              <p id="rate-ingredient-ref-error" role="alert" className="text-xs text-red-600">
                {errors.ingredient_ref.message}
              </p>
            )}
          </div>

          {/* scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="rate-scope"
              {...register('scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* site_code (only meaningful when scope = site) */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-site-code" className="text-xs font-medium text-stone-700">
              รหัสสาขา (Site_Code){selectedScope === 'brand' ? ' — ไม่ใช้กับขอบเขตแบรนด์' : ''}
            </label>
            <input
              id="rate-site-code"
              type="text"
              placeholder="BKK-SILOM-01"
              disabled={selectedScope === 'brand'}
              aria-invalid={errors.site_code ? 'true' : 'false'}
              aria-describedby={errors.site_code ? 'rate-site-code-error' : undefined}
              {...register('site_code')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20 disabled:cursor-not-allowed disabled:opacity-50"
            />
            {errors.site_code && (
              <p id="rate-site-code-error" role="alert" className="text-xs text-red-600">
                {errors.site_code.message}
              </p>
            )}
          </div>

          {/* brand_scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-brand-scope" className="text-xs font-medium text-stone-700">
              ขอบเขตแบรนด์ (Brand_Scope / company_id)
            </label>
            <input
              id="rate-brand-scope"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.brand_scope ? 'true' : 'false'}
              aria-describedby={errors.brand_scope ? 'rate-brand-scope-error' : undefined}
              {...register('brand_scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.brand_scope && (
              <p id="rate-brand-scope-error" role="alert" className="text-xs text-red-600">
                {errors.brand_scope.message}
              </p>
            )}
          </div>

          {/* base_uom */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-base-uom" className="text-xs font-medium text-stone-700">
              หน่วยฐาน (Base UOM)
            </label>
            <input
              id="rate-base-uom"
              type="text"
              placeholder="g, ml, ea ..."
              aria-invalid={errors.base_uom ? 'true' : 'false'}
              aria-describedby={errors.base_uom ? 'rate-base-uom-error' : undefined}
              {...register('base_uom')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.base_uom && (
              <p id="rate-base-uom-error" role="alert" className="text-xs text-red-600">
                {errors.base_uom.message}
              </p>
            )}
          </div>

          {/* unit_cost */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-unit-cost" className="text-xs font-medium text-stone-700">
              ต้นทุนต่อหน่วย (Unit Cost / base UOM)
            </label>
            <input
              id="rate-unit-cost"
              type="number"
              step="any"
              min="0"
              placeholder="0.0000"
              aria-invalid={errors.unit_cost ? 'true' : 'false'}
              aria-describedby={errors.unit_cost ? 'rate-unit-cost-error' : undefined}
              {...register('unit_cost')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.unit_cost && (
              <p id="rate-unit-cost-error" role="alert" className="text-xs text-red-600">
                {errors.unit_cost.message}
              </p>
            )}
          </div>

          {/* effective_date */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-effective-date" className="text-xs font-medium text-stone-700">
              วันที่เริ่มมีผล (Effective Date)
            </label>
            <input
              id="rate-effective-date"
              type="date"
              aria-invalid={errors.effective_date ? 'true' : 'false'}
              aria-describedby={errors.effective_date ? 'rate-effective-date-error' : undefined}
              {...register('effective_date')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.effective_date && (
              <p id="rate-effective-date-error" role="alert" className="text-xs text-red-600">
                {errors.effective_date.message}
              </p>
            )}
          </div>

          {/* effective_end (optional — open window when blank) */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rate-effective-end" className="text-xs font-medium text-stone-700">
              วันที่สิ้นสุด (Effective End — เว้นว่างหากยังเปิดอยู่)
            </label>
            <input
              id="rate-effective-end"
              type="date"
              aria-invalid={errors.effective_end ? 'true' : 'false'}
              aria-describedby={errors.effective_end ? 'rate-effective-end-error' : undefined}
              {...register('effective_end')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.effective_end && (
              <p id="rate-effective-end-error" role="alert" className="text-xs text-red-600">
                {errors.effective_end.message}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'กำลังบันทึก...' : 'สร้างอัตราต้นทุน'}
          </button>
        </div>

        {rootError?.type === 'blocked' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <span className="font-semibold">ไม่สามารถสร้างอัตราต้นทุนได้</span>
            <span>{rootError.message}</span>
            <span className="text-xs text-amber-600">
              คำขอนี้ถูกปฏิเสธตามการตรวจสอบและจะไม่ลองใหม่อัตโนมัติ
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
    </div>
  );
}
