// src/features/channel-profitability/components/ProfitabilityPanel.tsx
// Channel profitability compute/view panel (A15). Collects a MenuItem + Channel + scope +
// costing date, the Cost_Basis_Selector (standard | actual), the food-cost denominator basis,
// and the VAT / promo / viability-threshold parameters, then COMPUTES a draft
// profitability_snapshot via useComputeChannelProfitability (compute_channel_profitability)
// and VIEWS the resulting margins + KPIs + provenance via useChannelProfitability
// (get_channel_profitability).
//
// The compute RPC obtains the A14_Cost_Basis VERBATIM and FAILS CLOSED when it is missing /
// unposted / unavailable: it raises the `channel_cost_unavailable` outcome which surfaces as a
// non-retryable typed error. This panel detects it with `isChannelCostUnavailableError` and
// renders the dedicated <ChannelCostUnavailableNotice> rather than a generic error or a silent
// zero (Req 2.7). KPIs that are undefined (their own denominator zero/absent) render via
// <ChannelKpiCards> as a distinct "undefined", never 0 (Req 3.1, 3.3, 3.4).
// Validates: Requirements 2.7, 3.1, 3.3, 3.4

import { useState } from 'react';
import {
  useComputeChannelProfitability,
} from '../hooks/useComputeChannelProfitability';
import {
  useChannelProfitability,
  type ChannelProfitabilityArgs,
} from '../hooks/useChannelProfitability';
import { isChannelCostUnavailableError } from '../hooks/channelProfitabilityErrors';
import {
  computeProfitabilitySchema,
  type ComputeProfitabilityInput,
} from '../schemas/computeProfitabilitySchema';
import type {
  CostBasis,
  SalesType,
  SubChannel,
  CostScope,
} from '../types/channelProfitability';
import { ChannelKpiCards } from './ChannelKpiCards';
import { ChannelCostUnavailableNotice } from './ChannelCostUnavailableNotice';

// ===== Display constants =====

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

const SUB_CHANNEL_LABELS: Record<SubChannel, string> = {
  grabfood: 'GrabFood',
  lineman: 'LINEMAN',
  robinhood: 'Robinhood',
  line_oa: 'LINE OA',
  first_party: 'ช่องทางตรง (First-party)',
};

const BASIS_LABELS: Record<CostBasis, string> = {
  standard: 'มาตรฐาน (Standard)',
  actual: 'จริง (Actual)',
};

const SCOPE_LABELS: Record<CostScope, string> = {
  site: 'เฉพาะสาขา (Site)',
  brand: 'ทั้งแบรนด์ (Brand)',
};

const FOOD_COST_DENOMINATOR_LABELS: Record<'net_revenue' | 'channel_price', string> = {
  net_revenue: 'รายได้สุทธิ (NetRevenue)',
  channel_price: 'ราคาขาย (ChannelPrice)',
};

const currency = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return currency.format(value);
}

// ===== Sub-component: the computed/posted result view =====

function ProfitabilityResultView({ args }: { args: ChannelProfitabilityArgs }) {
  const query = useChannelProfitability(args);

  if (query.isLoading) {
    return (
      <div className="py-6 text-center text-sm text-stone-500" aria-live="polite">
        กำลังโหลดผลกำไรต่อช่องทาง...
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="py-6 text-center text-sm text-red-600" role="alert">
        เกิดข้อผิดพลาด: {query.error?.message ?? 'ไม่สามารถอ่านผลกำไรต่อช่องทางได้'}
      </div>
    );
  }

  const snapshot = query.data;
  if (!snapshot) {
    return (
      <div className="py-6 text-center text-sm text-stone-500" role="status" aria-live="polite">
        ยังไม่มีผลกำไรที่บันทึกไว้สำหรับช่องทางและวันที่นี้
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            snapshot.status === 'posted'
              ? 'border-green-200 bg-green-50 text-green-700'
              : 'border-amber-200 bg-amber-50 text-amber-700'
          }`}
        >
          {snapshot.status === 'posted' ? 'เผยแพร่แล้ว (Posted)' : 'ฉบับร่าง (Draft)'}
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            snapshot.viability
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-green-200 bg-green-50 text-green-700'
          }`}
        >
          {snapshot.viability ? 'ไม่คุ้ม (Unviable)' : 'คุ้ม (Viable)'}
        </span>
      </div>

      {/* Money figures */}
      <dl className="grid grid-cols-2 gap-2 text-xs text-stone-600 sm:grid-cols-3">
        <div className="flex flex-col gap-0.5 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
          <dt className="text-stone-400">รายได้รวม (Gross)</dt>
          <dd className="text-sm font-semibold text-stone-800">
            {formatMoney(snapshot.gross_revenue)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
          <dt className="text-stone-400">รายได้สุทธิ (Net)</dt>
          <dd className="text-sm font-semibold text-stone-800">
            {formatMoney(snapshot.net_revenue)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
          <dt className="text-stone-400">ค่าธรรมเนียม (Fees)</dt>
          <dd className="text-sm font-semibold text-stone-800">
            {formatMoney(snapshot.channel_fees)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
          <dt className="text-stone-400">A14 Cost Basis</dt>
          <dd className="text-sm font-semibold text-stone-800">
            {formatMoney(snapshot.a14_cost_basis)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
          <dt className="text-stone-400">ChannelMargin</dt>
          <dd
            className={`text-sm font-semibold ${
              snapshot.channel_margin < 0 ? 'text-red-700' : 'text-stone-800'
            }`}
          >
            {formatMoney(snapshot.channel_margin)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
          <dt className="text-stone-400">ContributionMargin</dt>
          <dd className="text-sm font-semibold text-stone-800">
            {formatMoney(snapshot.contribution_margin)}
          </dd>
        </div>
      </dl>

      {/* KPIs — undefined renders as a distinct "undefined", never 0 (Req 3.x). */}
      <ChannelKpiCards
        channelFoodCostPercent={snapshot.channel_food_cost_percent}
        profitPercent={snapshot.profit_percent}
        contributionPercent={snapshot.contribution_percent}
      />
    </div>
  );
}

// ===== Main component =====

// The committed channel context after a successful compute (drives the view + notice).
interface CommittedContext {
  menuItemId: string;
  baseSalesType: SalesType;
  subChannel: SubChannel | null;
  costingDate: string;
}

export function ProfitabilityPanel() {
  // Form state.
  const [menuItemId, setMenuItemId] = useState('');
  const [recipeVersionId, setRecipeVersionId] = useState('');
  const [baseSalesType, setBaseSalesType] = useState<SalesType>('dine_in');
  const [subChannel, setSubChannel] = useState<SubChannel | ''>('');
  const [scope, setScope] = useState<CostScope>('brand');
  const [siteCode, setSiteCode] = useState('');
  const [brandScope, setBrandScope] = useState('');
  const [costingDate, setCostingDate] = useState('');
  const [costBasis, setCostBasis] = useState<CostBasis>('standard');
  const [foodCostDenominator, setFoodCostDenominator] = useState<
    'net_revenue' | 'channel_price'
  >('net_revenue');
  const [vatRate, setVatRate] = useState('0.07');
  const [promoDiscount, setPromoDiscount] = useState('0');
  const [promoDiscountIsFixed, setPromoDiscountIsFixed] = useState(false);
  const [viabilityThreshold, setViabilityThreshold] = useState('0');

  const [formError, setFormError] = useState<string | null>(null);
  const [committed, setCommitted] = useState<CommittedContext | null>(null);

  const compute = useComputeChannelProfitability();

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const candidate: ComputeProfitabilityInput = {
      menu_item_id: menuItemId.trim(),
      recipe_version_id: recipeVersionId.trim() === '' ? null : recipeVersionId.trim(),
      base_sales_type: baseSalesType,
      sub_channel: subChannel === '' ? null : subChannel,
      scope,
      site_code: scope === 'site' ? (siteCode.trim() === '' ? null : siteCode.trim()) : null,
      brand_scope: brandScope.trim(),
      costing_date: costingDate.trim(),
      cost_basis: costBasis,
      food_cost_denominator: foodCostDenominator,
      vat_rate: Number(vatRate),
      promo_discount: Number(promoDiscount),
      promo_discount_is_fixed: promoDiscountIsFixed,
      viability_threshold: Number(viabilityThreshold),
    };

    // Validate locally so we surface field errors rather than throwing a ZodError into the
    // mutation. The server still enforces every rule authoritatively.
    const parsed = computeProfitabilitySchema.safeParse(candidate);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'ข้อมูลไม่ถูกต้อง');
      return;
    }

    compute.mutate(parsed.data, {
      onSuccess: () => {
        setCommitted({
          menuItemId: parsed.data.menu_item_id,
          baseSalesType: parsed.data.base_sales_type,
          subChannel: parsed.data.sub_channel,
          costingDate: parsed.data.costing_date,
        });
      },
    });
  };

  const canSubmit =
    menuItemId.trim().length > 0 &&
    brandScope.trim().length > 0 &&
    costingDate.trim().length > 0;

  // The fail-closed channel_cost_unavailable outcome (Req 2.7).
  const failedClosed = compute.isError && isChannelCostUnavailableError(compute.error);
  // Any other compute error (permission denied, validation, ...).
  const genericError = compute.isError && !failedClosed ? compute.error : null;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        กำไรต่อช่องทางการขาย (Channel Profitability)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        คำนวณกำไรต่อช่องทางโดยใช้ฐานต้นทุนจาก A14 (verbatim) บวกรายได้/คอมมิชชัน/ค่าธรรมเนียม —
        จะหยุดทันที (fail closed) เมื่อฐานต้นทุน A14 ไม่พร้อมใช้งาน และจะไม่แสดงต้นทุนเป็นศูนย์
      </p>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-label="คำนวณกำไรต่อช่องทาง">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="pp-menu-item" className="text-xs font-medium text-stone-700">
              Menu Item ID
            </label>
            <input
              id="pp-menu-item"
              type="text"
              value={menuItemId}
              onChange={(event) => setMenuItemId(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="pp-recipe-version" className="text-xs font-medium text-stone-700">
              Recipe Version ID (ไม่บังคับ)
            </label>
            <input
              id="pp-recipe-version"
              type="text"
              value={recipeVersionId}
              onChange={(event) => setRecipeVersionId(event.target.value)}
              placeholder="ปล่อยว่างเมื่อคิดจาก Menu Item"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-sales-type" className="text-xs font-medium text-stone-700">
              Sales_Type
            </label>
            <select
              id="pp-sales-type"
              value={baseSalesType}
              onChange={(event) => setBaseSalesType(event.target.value as SalesType)}
              className={inputClass}
            >
              {(Object.keys(SALES_TYPE_LABELS) as SalesType[]).map((value) => (
                <option key={value} value={value}>
                  {SALES_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-sub-channel" className="text-xs font-medium text-stone-700">
              Sub_Channel
            </label>
            <select
              id="pp-sub-channel"
              value={subChannel}
              onChange={(event) => setSubChannel(event.target.value as SubChannel | '')}
              className={inputClass}
            >
              <option value="">— (ไม่มี / base Sales_Type)</option>
              {(Object.keys(SUB_CHANNEL_LABELS) as SubChannel[]).map((value) => (
                <option key={value} value={value}>
                  {SUB_CHANNEL_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="pp-scope"
              value={scope}
              onChange={(event) => setScope(event.target.value as CostScope)}
              className={inputClass}
            >
              {(Object.keys(SCOPE_LABELS) as CostScope[]).map((value) => (
                <option key={value} value={value}>
                  {SCOPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-site-code" className="text-xs font-medium text-stone-700">
              Site_Code {scope === 'site' ? '(จำเป็น)' : '(เฉพาะ scope = site)'}
            </label>
            <input
              id="pp-site-code"
              type="text"
              value={siteCode}
              onChange={(event) => setSiteCode(event.target.value)}
              disabled={scope !== 'site'}
              placeholder="BKK-SILOM-01"
              className={`${inputClass} font-mono disabled:cursor-not-allowed disabled:opacity-50`}
            />
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="pp-brand-scope" className="text-xs font-medium text-stone-700">
              Brand_Scope (company_id)
            </label>
            <input
              id="pp-brand-scope"
              type="text"
              value={brandScope}
              onChange={(event) => setBrandScope(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-costing-date" className="text-xs font-medium text-stone-700">
              วันคิดต้นทุน (Costing Date)
            </label>
            <input
              id="pp-costing-date"
              type="date"
              value={costingDate}
              onChange={(event) => setCostingDate(event.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-cost-basis" className="text-xs font-medium text-stone-700">
              ฐานต้นทุน A14 (Cost Basis)
            </label>
            <select
              id="pp-cost-basis"
              value={costBasis}
              onChange={(event) => setCostBasis(event.target.value as CostBasis)}
              className={inputClass}
            >
              {(Object.keys(BASIS_LABELS) as CostBasis[]).map((value) => (
                <option key={value} value={value}>
                  {BASIS_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="pp-food-cost-denominator"
              className="text-xs font-medium text-stone-700"
            >
              ตัวหาร Food Cost %
            </label>
            <select
              id="pp-food-cost-denominator"
              value={foodCostDenominator}
              onChange={(event) =>
                setFoodCostDenominator(event.target.value as 'net_revenue' | 'channel_price')
              }
              className={inputClass}
            >
              {(
                Object.keys(FOOD_COST_DENOMINATOR_LABELS) as Array<
                  'net_revenue' | 'channel_price'
                >
              ).map((value) => (
                <option key={value} value={value}>
                  {FOOD_COST_DENOMINATOR_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-vat-rate" className="text-xs font-medium text-stone-700">
              อัตรา VAT (เช่น 0.07)
            </label>
            <input
              id="pp-vat-rate"
              type="number"
              step="0.01"
              min="0"
              value={vatRate}
              onChange={(event) => setVatRate(event.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-promo-discount-kind" className="text-xs font-medium text-stone-700">
              ชนิดส่วนลดโปรโม (Discount Type)
            </label>
            <select
              id="pp-promo-discount-kind"
              value={promoDiscountIsFixed ? 'fixed' : 'percentage'}
              onChange={(event) => setPromoDiscountIsFixed(event.target.value === 'fixed')}
              className={inputClass}
            >
              <option value="percentage">เปอร์เซ็นต์ (% — 0..100)</option>
              <option value="fixed">จำนวนเงินคงที่ (บาท)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pp-promo-discount" className="text-xs font-medium text-stone-700">
              ส่วนลดโปรโม (Promo Discount){promoDiscountIsFixed ? ' — บาท' : ' — %'}
            </label>
            <input
              id="pp-promo-discount"
              type="number"
              step="0.01"
              min="0"
              max={promoDiscountIsFixed ? undefined : '100'}
              value={promoDiscount}
              onChange={(event) => setPromoDiscount(event.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="pp-viability-threshold"
              className="text-xs font-medium text-stone-700"
            >
              เกณฑ์ความคุ้ม Profit % (Viability)
            </label>
            <input
              id="pp-viability-threshold"
              type="number"
              step="0.01"
              value={viabilityThreshold}
              onChange={(event) => setViabilityThreshold(event.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          >
            {formError}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!canSubmit || compute.isPending}
            aria-disabled={!canSubmit || compute.isPending}
            className="rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {compute.isPending ? 'กำลังคำนวณ...' : 'คำนวณกำไรต่อช่องทาง'}
          </button>
        </div>
      </form>

      {/* FAIL CLOSED: the A14 cost basis was unavailable — no result, no snapshot (Req 2.7). */}
      {failedClosed && (
        <div className="mt-5">
          <ChannelCostUnavailableNotice
            context="Channel Profitability"
            menuItemId={menuItemId.trim() || undefined}
            baseSalesType={baseSalesType}
            subChannel={subChannel === '' ? null : subChannel}
            message={compute.error?.message ?? null}
          />
        </div>
      )}

      {/* Any other compute failure (permission denied / validation / overlap). */}
      {genericError && (
        <div
          className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
          role="alert"
          aria-live="assertive"
        >
          {genericError.code === '42501'
            ? 'ไม่มีสิทธิ์คำนวณกำไรต่อช่องทาง — ต้องเป็น Costing_Role (finance / operations / admin)'
            : genericError.message || 'ไม่สามารถคำนวณกำไรต่อช่องทางได้'}
        </div>
      )}

      {/* The computed/posted result + KPIs for the committed channel context. */}
      {committed && !failedClosed && (
        <div className="mt-5 border-t border-stone-100 pt-5">
          <h3 className="mb-3 text-sm font-bold text-stone-800">
            ผลลัพธ์กำไรต่อช่องทาง — {SALES_TYPE_LABELS[committed.baseSalesType]}
            {committed.subChannel ? ` · ${SUB_CHANNEL_LABELS[committed.subChannel]}` : ''}
          </h3>
          <ProfitabilityResultView
            args={{
              menuItemId: committed.menuItemId,
              baseSalesType: committed.baseSalesType,
              subChannel: committed.subChannel,
              costingDate: committed.costingDate,
            }}
          />
        </div>
      )}
    </div>
  );
}
