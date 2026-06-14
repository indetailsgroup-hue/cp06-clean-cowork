// src/features/costing-engine/components/TopDriftItems.tsx
// Top Drift_Items KPI panel (A14). Reads the ranked drift set via useTopDriftItems
// (get_top_drift_items — ranks cost_variance rows for a brand/site/period by
// abs(total_variance) desc, classifies a Drift_Item where abs(variance_percent) exceeds
// the threshold, RLS-scoped to the caller's accessible sites — Req 5.5). Each row renders
// the total / price / usage_yield variance decomposition, the Variance_Percent and
// Food_Cost_Percent (rendered "undefined" / "—" when null — never divide by zero, Req 5.4),
// and the is_drift_item flag. Brand/site/period/threshold/limit controls drive the read.
// Validates: Requirements 5.1, 5.3

import { useState } from 'react';
import { useTopDriftItems, type DriftItem } from '../hooks/useTopDriftItems';
import type { SalesType } from '../types/costing';

// ===== Display constants =====

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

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

// A null KPI denominator (zero/absent StandardCost or selling price) is reported as the
// literal "undefined" — never 0%, ∞, or a divide-by-zero (Req 5.4).
function formatPercentOrUndefined(value: number | null): string {
  if (value === null) return 'undefined';
  return percent.format(value);
}

function subjectLabel(item: DriftItem): string {
  if (item.menu_item_id) return item.menu_item_id;
  if (item.recipe_version_id) return item.recipe_version_id;
  return item.id;
}

// ===== Sub-component: a single ranked drift row =====

function DriftRow({ item, rank }: { item: DriftItem; rank: number }) {
  return (
    <li
      className={`flex flex-col gap-3 rounded-xl border p-4 ${
        item.is_drift_item
          ? 'border-red-200 bg-red-50/50'
          : 'border-stone-100 bg-stone-50/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-stone-200 bg-white text-xs font-bold text-stone-600">
            {rank}
          </span>
          <span className="truncate font-mono text-xs text-stone-500">
            {subjectLabel(item)}
          </span>
          {item.sales_type && (
            <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 text-xs text-stone-500">
              {SALES_TYPE_LABELS[item.sales_type]}
            </span>
          )}
          {item.is_drift_item && (
            <span
              className="inline-flex items-center rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800"
              aria-label="เกินเกณฑ์ดริฟต์ (Drift_Item)"
            >
              ⚠ Drift_Item
            </span>
          )}
        </div>
        <span className="text-base font-bold text-stone-800">
          {formatMoney(item.total_variance)}
        </span>
      </div>

      {/* Price + usage/yield decomposition (Req 5.3). */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-100 bg-white px-3 py-2">
          <span className="text-xs text-stone-500">ส่วนต่างราคา (Price)</span>
          <span className="text-sm font-semibold text-stone-700">
            {formatMoney(item.price_variance)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-100 bg-white px-3 py-2">
          <span className="text-xs text-stone-500">การใช้/ผลผลิต (Usage/Yield)</span>
          <span className="text-sm font-semibold text-stone-700">
            {formatMoney(item.usage_yield_variance)}
          </span>
        </div>
      </div>

      {/* KPIs: Variance_Percent + Food_Cost_Percent, "undefined" when null. */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-2 text-xs text-stone-500">
        <span>
          Variance_Percent:{' '}
          <span
            className={`font-semibold ${
              item.variance_percent === null
                ? 'italic text-stone-400'
                : 'text-stone-700'
            }`}
          >
            {formatPercentOrUndefined(item.variance_percent)}
          </span>
        </span>
        <span>
          Food_Cost_Percent:{' '}
          <span
            className={`font-semibold ${
              item.food_cost_percent === null
                ? 'italic text-stone-400'
                : 'text-stone-700'
            }`}
          >
            {formatPercentOrUndefined(item.food_cost_percent)}
          </span>
        </span>
        <span className="font-mono">รอบ {item.period}</span>
      </div>
    </li>
  );
}

// ===== Main component =====

interface TopDriftItemsProps {
  /** Optional initial Brand_Scope (A1 company_id) to pre-fill. */
  initialBrandScope?: string;
}

export function TopDriftItems({ initialBrandScope = '' }: TopDriftItemsProps) {
  // Controls (brand/site/period/threshold/limit) — applied to the read on submit.
  const [brandScope, setBrandScope] = useState(initialBrandScope);
  const [siteCode, setSiteCode] = useState('');
  const [period, setPeriod] = useState('');
  const [threshold, setThreshold] = useState('0.1');
  const [limit, setLimit] = useState('10');

  // The args actually driving the query (committed on submit).
  const [args, setArgs] = useState<{
    brandScope: string;
    siteCode: string | null;
    period: string;
    threshold: number;
    limit: number;
  } | null>(null);

  const query = useTopDriftItems(
    args ?? { brandScope: '', siteCode: null, period: '', threshold: 0, limit: 0 },
    { enabled: args !== null && args.brandScope.length > 0 && args.period.length > 0 },
  );

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (brandScope.trim().length === 0 || period.trim().length === 0) return;
    const parsedThreshold = Number(threshold);
    const parsedLimit = Number(limit);
    setArgs({
      brandScope: brandScope.trim(),
      siteCode: siteCode.trim().length > 0 ? siteCode.trim() : null,
      period: period.trim(),
      threshold: Number.isFinite(parsedThreshold) ? parsedThreshold : 0,
      limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 10,
    });
  };

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  const canSubmit = brandScope.trim().length > 0 && period.trim().length > 0;
  const items = query.data ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        รายการที่ต้นทุนเบี่ยงเบนสูงสุด (Top Drift Items)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        จัดอันดับวัตถุดิบ/เมนูตามขนาดส่วนต่างต้นทุน แสดงการแยกส่วนต่างราคา/การใช้-ผลผลิต
        Variance_Percent และ Food_Cost_Percent — แสดง "undefined" เมื่อตัวหารเป็นศูนย์หรือไม่มี
      </p>

      <form
        onSubmit={onSubmit}
        className="mb-5 flex flex-col gap-4"
        aria-label="ตัวกรองรายการต้นทุนเบี่ยงเบน"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drift-brand" className="text-xs font-medium text-stone-700">
              Brand_Scope (company_id)
            </label>
            <input
              id="drift-brand"
              type="text"
              value={brandScope}
              onChange={(event) => setBrandScope(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drift-site" className="text-xs font-medium text-stone-700">
              Site_Code (เว้นว่าง = ทั้งแบรนด์)
            </label>
            <input
              id="drift-site"
              type="text"
              value={siteCode}
              onChange={(event) => setSiteCode(event.target.value)}
              placeholder="BKK-SILOM-01"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drift-period" className="text-xs font-medium text-stone-700">
              รอบ (Period)
            </label>
            <input
              id="drift-period"
              type="text"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              placeholder="2026-05"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drift-threshold" className="text-xs font-medium text-stone-700">
              เกณฑ์ดริฟต์ (Threshold เช่น 0.1 = 10%)
            </label>
            <input
              id="drift-threshold"
              type="number"
              step="any"
              min="0"
              value={threshold}
              onChange={(event) => setThreshold(event.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drift-limit" className="text-xs font-medium text-stone-700">
              จำนวนสูงสุด (Limit)
            </label>
            <input
              id="drift-limit"
              type="number"
              step="1"
              min="1"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!canSubmit}
            aria-disabled={!canSubmit}
            className="rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            จัดอันดับ
          </button>
        </div>
      </form>

      {args === null && (
        <div className="py-8 text-center text-sm text-stone-500">
          ระบุ Brand_Scope และรอบ (Period) แล้วกด "จัดอันดับ" เพื่อดูรายการต้นทุนเบี่ยงเบน
        </div>
      )}

      {args !== null && query.isLoading && (
        <div className="py-8 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลด...
        </div>
      )}

      {args !== null && query.isError && (
        <div className="py-8 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {query.error?.message ?? 'ไม่สามารถโหลดรายการต้นทุนเบี่ยงเบนได้'}
        </div>
      )}

      {args !== null && !query.isLoading && !query.isError && items.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">
          ไม่มีรายการต้นทุนเบี่ยงเบนสำหรับเงื่อนไขนี้
        </div>
      )}

      {args !== null && !query.isLoading && !query.isError && items.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="รายการต้นทุนเบี่ยงเบนจัดอันดับ">
          {items.map((item, index) => (
            <DriftRow key={item.id} item={item} rank={index + 1} />
          ))}
        </ul>
      )}
    </div>
  );
}
