// src/features/costing-engine/components/ActualPriceEditor.tsx
// Record a realized Actual_Purchase_Price into the A14-owned input table.
//
// ===========================================================================
// A11 UPGRADE-POINT SEAM (clearly labeled, per design decision 9 / Req 11.3):
// This editor writes into the A14-owned `actual_purchase_price` input table —
// the explicit seam for realized purchase prices and credit-note effects that
// feed A14's actual-cost roll-up. The minimal A2 reality has NO remote price
// feed, so today A14 owns this table and `set_actual_purchase_price` is the
// write path. WHEN A11 Procurement ships, this table becomes a read-through /
// projection of A11-owned purchase orders, receipts, and credit notes, and this
// editor's write path retires in favour of the A11 source. The visible banner
// below makes this seam explicit to operators.
// ===========================================================================
//
// A react-hook-form form captures the ingredient ref, scope, optional site_code,
// brand scope, per-base-UOM unit price, base UOM, a half-open effective window, and
// an optional a11_source_ref forward handle, validated CLIENT-SIDE with the
// conjunctive actualPriceSchema before calling useSetActualPurchasePrice().mutateAsync
// (set_actual_purchase_price). The SECURITY DEFINER RPC re-checks the Costing_Role
// (42501), re-validates the A2 ingredient / A1 site/brand and window order
// (check_violation), and rejects an overlapping window (unique_violation); all surface
// as a NON-RETRYABLE inline warning (mirrors MenuForm / BomLineEditor). Existing prices
// are listed via useActualPrices.
// Validates: Requirements 3.1, 11.3

import { useForm } from 'react-hook-form';
import { useSetActualPurchasePrice } from '../hooks/useSetActualPurchasePrice';
import { useActualPrices } from '../hooks/useActualPrices';
import { isCostingRpcError } from '../hooks/costingErrors';
import { actualPriceSchema } from '../schemas/actualPriceSchema';
import type { ActualPurchasePrice, CostScope } from '../types/costing';

// Local form shape: numbers + nullable/optional fields are captured as text, then
// normalised into the conjunctive actualPriceSchema candidate on submit.
interface ActualPriceFormFields {
  ingredient_ref: string;
  scope: CostScope;
  site_code: string;
  brand_scope: string;
  unit_price: string;
  base_uom: string;
  effective_date: string;
  effective_end: string;
  a11_source_ref: string;
}

const SCOPE_OPTIONS: { value: CostScope; label: string }[] = [
  { value: 'site', label: 'เฉพาะสาขา (Site-scoped)' },
  { value: 'brand', label: 'ทั้งแบรนด์ (Brand-wide)' },
];

// ===== Error classification (mirrors the costing/recipe house pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isCostingRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message:
          'ไม่มีสิทธิ์บันทึกราคาซื้อจริง — ต้องเป็น Costing_Role (finance / operations / admin)',
      };
    }
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ข้อมูลไม่ผ่านการตรวจสอบ — ตรวจสอบวัตถุดิบ (A2) ขอบเขต/สาขา และช่วงวันที่ซ้อนทับ',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึกราคาซื้อจริง';
  return { kind: 'retryable', message };
}

function formatDate(isoString: string | null): string {
  if (!isoString) return '—';
  try {
    return new Date(isoString).toLocaleDateString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return isoString;
  }
}

// ===== Existing-prices list =====

function ActualPriceHistory({ prices }: { prices: ActualPurchasePrice[] }) {
  if (prices.length === 0) {
    return (
      <div className="py-4 text-center text-sm text-stone-500">
        ยังไม่มีราคาซื้อจริงสำหรับวัตถุดิบนี้
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-2" aria-label="ราคาซื้อจริงที่บันทึกไว้">
      {prices.map((price) => (
        <li
          key={price.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
            <span className="font-semibold text-stone-800">
              {price.unit_price} / {price.base_uom}
            </span>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span>
              {price.scope === 'site' && price.site_code
                ? `สาขา ${price.site_code}`
                : 'ทั้งแบรนด์'}
            </span>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span>
              {formatDate(price.effective_date)} → {formatDate(price.effective_end)}
            </span>
          </div>
          {price.a11_source_ref && (
            <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 font-mono text-xs text-stone-500">
              A11: {price.a11_source_ref}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

// ===== Main component =====

interface ActualPriceEditorProps {
  /** Default Ingredient ref (A2 uuid) to pre-fill; remains editable. */
  ingredientRef?: string;
  /** Default Brand_Scope (A1 company_id) to pre-fill; remains editable. */
  brandScope?: string;
  /** Called with the new actual_purchase_price id after a successful set. */
  onSaved?: (priceId: string) => void;
}

export function ActualPriceEditor({
  ingredientRef = '',
  brandScope = '',
  onSaved,
}: ActualPriceEditorProps) {
  const setActualPrice = useSetActualPurchasePrice();
  const historyQuery = useActualPrices(ingredientRef, brandScope);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ActualPriceFormFields>({
    defaultValues: {
      ingredient_ref: ingredientRef,
      scope: 'site',
      site_code: '',
      brand_scope: brandScope,
      unit_price: '',
      base_uom: '',
      effective_date: '',
      effective_end: '',
      a11_source_ref: '',
    },
  });

  const selectedScope = watch('scope');

  const onSubmit = handleSubmit(async (values) => {
    clearErrors('root.serverError');

    const candidate = {
      ingredient_ref: values.ingredient_ref.trim(),
      scope: values.scope,
      site_code:
        values.scope === 'site' ? values.site_code.trim() || null : null,
      brand_scope: values.brand_scope.trim(),
      unit_price:
        values.unit_price.trim() === '' ? NaN : Number(values.unit_price),
      base_uom: values.base_uom.trim(),
      effective_date: values.effective_date,
      effective_end:
        values.effective_end.trim() === '' ? null : values.effective_end,
      a11_source_ref:
        values.a11_source_ref.trim() === '' ? undefined : values.a11_source_ref.trim(),
    };

    const result = actualPriceSchema.safeParse(candidate);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (
          field === 'ingredient_ref' ||
          field === 'scope' ||
          field === 'site_code' ||
          field === 'brand_scope' ||
          field === 'unit_price' ||
          field === 'base_uom' ||
          field === 'effective_date' ||
          field === 'effective_end' ||
          field === 'a11_source_ref'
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
      const priceId = await setActualPrice.mutateAsync(result.data);
      reset({
        ingredient_ref: result.data.ingredient_ref,
        scope: result.data.scope,
        site_code: result.data.site_code ?? '',
        brand_scope: result.data.brand_scope,
        unit_price: '',
        base_uom: result.data.base_uom,
        effective_date: '',
        effective_end: '',
        a11_source_ref: '',
      });
      onSaved?.(priceId);
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || setActualPrice.isPending;
  const historyReady = ingredientRef.length > 0 && brandScope.length > 0;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          บันทึกราคาซื้อจริง (Set Actual Purchase Price)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          ราคาซื้อจริงต่อหน่วยฐาน แบบกำหนดช่วงวันที่ ใช้เป็นข้อมูลนำเข้าสำหรับการคิดต้นทุนจริง (ActualCost)
        </p>
      </div>

      {/* A11 upgrade-point seam banner (Req 11.3 / design decision 9) */}
      <div
        role="note"
        className="mb-5 flex flex-col gap-1 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800"
      >
        <span className="font-semibold">จุดเชื่อมต่อสำหรับ A11 (A11 Upgrade Point)</span>
        <span className="text-xs text-sky-700">
          ตารางราคาซื้อจริงนี้เป็น input seam ที่ A14 เป็นเจ้าของชั่วคราว —
          บันทึกราคาที่เกิดขึ้นจริงเข้าสู่ตารางนำเข้าของ A14 จนกว่าโมดูล A11 Procurement
          จะพร้อมใช้งาน เมื่อ A11 ขึ้นระบบ ตารางนี้จะกลายเป็น read-through/projection
          ของใบสั่งซื้อ ใบรับของ และใบลดหนี้ที่ A11 เป็นเจ้าของ
          (This table is the A11-owned procurement seam; the write path here retires once A11 ships.)
        </span>
      </div>

      <form onSubmit={onSubmit} noValidate aria-label="บันทึกราคาซื้อจริง (Set actual purchase price)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* ingredient_ref */}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="price-ingredient-ref" className="text-xs font-medium text-stone-700">
              รหัสวัตถุดิบ A2 (Ingredient ref)
            </label>
            <input
              id="price-ingredient-ref"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.ingredient_ref ? 'true' : 'false'}
              aria-describedby={errors.ingredient_ref ? 'price-ingredient-ref-error' : undefined}
              {...register('ingredient_ref')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.ingredient_ref && (
              <p id="price-ingredient-ref-error" role="alert" className="text-xs text-red-600">
                {errors.ingredient_ref.message}
              </p>
            )}
          </div>

          {/* scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="price-scope"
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

          {/* site_code */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-site-code" className="text-xs font-medium text-stone-700">
              รหัสสาขา (Site_Code){selectedScope === 'brand' ? ' — ไม่ใช้กับขอบเขตแบรนด์' : ''}
            </label>
            <input
              id="price-site-code"
              type="text"
              placeholder="BKK-SILOM-01"
              disabled={selectedScope === 'brand'}
              aria-invalid={errors.site_code ? 'true' : 'false'}
              aria-describedby={errors.site_code ? 'price-site-code-error' : undefined}
              {...register('site_code')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20 disabled:cursor-not-allowed disabled:opacity-50"
            />
            {errors.site_code && (
              <p id="price-site-code-error" role="alert" className="text-xs text-red-600">
                {errors.site_code.message}
              </p>
            )}
          </div>

          {/* brand_scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-brand-scope" className="text-xs font-medium text-stone-700">
              ขอบเขตแบรนด์ (Brand_Scope / company_id)
            </label>
            <input
              id="price-brand-scope"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.brand_scope ? 'true' : 'false'}
              aria-describedby={errors.brand_scope ? 'price-brand-scope-error' : undefined}
              {...register('brand_scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.brand_scope && (
              <p id="price-brand-scope-error" role="alert" className="text-xs text-red-600">
                {errors.brand_scope.message}
              </p>
            )}
          </div>

          {/* base_uom */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-base-uom" className="text-xs font-medium text-stone-700">
              หน่วยฐาน (Base UOM)
            </label>
            <input
              id="price-base-uom"
              type="text"
              placeholder="g, ml, ea ..."
              aria-invalid={errors.base_uom ? 'true' : 'false'}
              aria-describedby={errors.base_uom ? 'price-base-uom-error' : undefined}
              {...register('base_uom')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.base_uom && (
              <p id="price-base-uom-error" role="alert" className="text-xs text-red-600">
                {errors.base_uom.message}
              </p>
            )}
          </div>

          {/* unit_price */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-unit-price" className="text-xs font-medium text-stone-700">
              ราคาต่อหน่วย (Unit Price / base UOM)
            </label>
            <input
              id="price-unit-price"
              type="number"
              step="any"
              min="0"
              placeholder="0.0000"
              aria-invalid={errors.unit_price ? 'true' : 'false'}
              aria-describedby={errors.unit_price ? 'price-unit-price-error' : undefined}
              {...register('unit_price')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.unit_price && (
              <p id="price-unit-price-error" role="alert" className="text-xs text-red-600">
                {errors.unit_price.message}
              </p>
            )}
          </div>

          {/* effective_date */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-effective-date" className="text-xs font-medium text-stone-700">
              วันที่เริ่มมีผล (Effective Date)
            </label>
            <input
              id="price-effective-date"
              type="date"
              aria-invalid={errors.effective_date ? 'true' : 'false'}
              aria-describedby={errors.effective_date ? 'price-effective-date-error' : undefined}
              {...register('effective_date')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.effective_date && (
              <p id="price-effective-date-error" role="alert" className="text-xs text-red-600">
                {errors.effective_date.message}
              </p>
            )}
          </div>

          {/* effective_end */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-effective-end" className="text-xs font-medium text-stone-700">
              วันที่สิ้นสุด (Effective End — เว้นว่างหากยังเปิดอยู่)
            </label>
            <input
              id="price-effective-end"
              type="date"
              aria-invalid={errors.effective_end ? 'true' : 'false'}
              aria-describedby={errors.effective_end ? 'price-effective-end-error' : undefined}
              {...register('effective_end')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.effective_end && (
              <p id="price-effective-end-error" role="alert" className="text-xs text-red-600">
                {errors.effective_end.message}
              </p>
            )}
          </div>

          {/* a11_source_ref */}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="price-a11-source-ref" className="text-xs font-medium text-stone-700">
              อ้างอิงแหล่งที่มา A11 (A11 Source Ref — ไม่บังคับ)
            </label>
            <input
              id="price-a11-source-ref"
              type="text"
              placeholder="PO / receipt / credit-note reference (เมื่อ A11 พร้อมใช้งาน)"
              aria-invalid={errors.a11_source_ref ? 'true' : 'false'}
              aria-describedby={errors.a11_source_ref ? 'price-a11-source-ref-error' : undefined}
              {...register('a11_source_ref')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.a11_source_ref && (
              <p id="price-a11-source-ref-error" role="alert" className="text-xs text-red-600">
                {errors.a11_source_ref.message}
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
            {busy ? 'กำลังบันทึก...' : 'บันทึกราคาซื้อจริง'}
          </button>
        </div>

        {rootError?.type === 'blocked' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <span className="font-semibold">ไม่สามารถบันทึกราคาซื้อจริงได้</span>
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

      {/* Existing realized prices (RLS-scoped) */}
      {historyReady && (
        <div className="mt-6 border-t border-stone-100 pt-5">
          <h3 className="mb-3 text-sm font-bold text-stone-800">
            ราคาซื้อจริงที่บันทึกไว้ (Recorded Actual Prices)
          </h3>

          {historyQuery.isLoading && (
            <div className="py-4 text-center text-sm text-stone-500" aria-live="polite">
              กำลังโหลดราคาซื้อจริง...
            </div>
          )}

          {historyQuery.isError && (
            <div className="py-4 text-center text-sm text-red-600" role="alert">
              เกิดข้อผิดพลาด: {historyQuery.error?.message ?? 'ไม่สามารถโหลดราคาซื้อจริงได้'}
            </div>
          )}

          {!historyQuery.isLoading && !historyQuery.isError && (
            <ActualPriceHistory prices={historyQuery.data ?? []} />
          )}
        </div>
      )}
    </div>
  );
}
