// src/features/costing-engine/components/MenuCostPanel.tsx
// Per-menu-item Menu_Cost panel (A14). Reads Menu_Cost for a MenuItem + Sales_Type +
// costing date on a chosen basis (standard | actual) via useMenuCost (get_menu_cost). The
// RPC returns a discriminated result: { available:true, menu_cost, provenance } when a
// snapshot is found, { available:false, reason } when absent/invalid, or
// { available:false, error:'explosion_failed' } when a fresh A3 explosion FAILS CLOSED
// (Req 6.4). This panel uses the hook's isMenuCostAvailable / isExplosionFailed guards to
// render the available cost + provenance, the fail-closed banner (ExplosionFailedNotice),
// and the unavailable reasons DISTINCTLY — never a silent zero (Req 6.1, 6.4).
// Validates: Requirements 6.1, 6.4

import { useState } from 'react';
import {
  useMenuCost,
  isMenuCostAvailable,
  isExplosionFailed,
  type CostBasis,
  type MenuCostResult,
} from '../hooks/useMenuCost';
import type { SalesType } from '../types/costing';
import { ExplosionFailedNotice } from './ExplosionFailedNotice';

// ===== Display constants =====

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

const BASIS_LABELS: Record<CostBasis, string> = {
  standard: 'มาตรฐาน (Standard)',
  actual: 'จริง (Actual)',
};

// Human-readable copy for each unavailable reason the RPC can report.
const REASON_LABELS: Record<string, string> = {
  invalid_basis: 'ฐานต้นทุนไม่ถูกต้อง (ต้องเป็น standard หรือ actual)',
  menu_item_not_found: 'ไม่พบเมนูนี้ (menu_item_not_found)',
  no_active_recipe_version: 'ไม่มีเวอร์ชันสูตรที่ใช้งานอยู่ (no_active_recipe_version)',
  no_snapshot: 'ยังไม่มีสแนปช็อตต้นทุนสำหรับเงื่อนไขนี้ (no_snapshot)',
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

// ===== Sub-component: the discriminated Menu_Cost outcome =====

function MenuCostOutcome({ result }: { result: MenuCostResult }) {
  // Narrow to the unavailable branch first so the discriminated fields are accessible.
  if (!isMenuCostAvailable(result)) {
    // FAIL CLOSED: a fresh A3 explosion failed — no cost, distinct banner (Req 6.4).
    if (isExplosionFailed(result)) {
      return (
        <ExplosionFailedNotice
          context="Menu_Cost"
          recipeVersionId={result.recipe_version_id}
          salesType={result.sales_type}
          errors={result.errors}
        />
      );
    }

    // Other unavailable reasons (absent snapshot, invalid basis, ...) — distinct from
    // the fail-closed banner, and never a zero cost.
    const reasonLabel =
      (result.reason && REASON_LABELS[result.reason]) ??
      result.reason ??
      'ไม่มีต้นทุนเมนูสำหรับเงื่อนไขนี้';
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
      >
        <span className="font-semibold">ไม่มีต้นทุนเมนู (Menu_Cost unavailable)</span>
        <span className="text-xs">{reasonLabel}</span>
      </div>
    );
  }

  // Available: render the Menu_Cost + provenance.
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-stone-100 bg-stone-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            result.status === 'posted'
              ? 'border-green-200 bg-green-50 text-green-700'
              : 'border-amber-200 bg-amber-50 text-amber-700'
          }`}
        >
          {result.status === 'posted' ? 'เผยแพร่แล้ว (Posted)' : 'ฉบับร่าง (Draft)'}
        </span>
        <span className="text-base font-bold text-stone-800">
          {formatMoney(result.menu_cost)}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-xs text-stone-600 sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">ฐานต้นทุน (Basis)</dt>
          <dd>{BASIS_LABELS[result.provenance.basis]}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">Sales_Type</dt>
          <dd>{SALES_TYPE_LABELS[result.provenance.sales_type]}</dd>
        </div>
        {result.unit_cost !== null && (
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">ต้นทุนต่อหน่วย</dt>
            <dd className="font-semibold">{formatMoney(result.unit_cost)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">วันคิดต้นทุน</dt>
          <dd className="font-mono">{result.provenance.costing_date}</dd>
        </div>
      </dl>

      {/* Provenance — RecipeVersion + Sales_Type + basis (Req 6.5). */}
      <div className="border-t border-stone-100 pt-2 text-xs text-stone-500">
        <h4 className="mb-1 font-semibold text-stone-700">ที่มา (Provenance)</h4>
        <dl className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">Recipe Version</dt>
            <dd className="truncate font-mono">{result.provenance.recipe_version_id}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">Snapshot</dt>
            <dd className="truncate font-mono">{result.provenance.snapshot_id}</dd>
          </div>
          {result.provenance.period && (
            <div className="flex justify-between gap-2">
              <dt className="text-stone-400">รอบ (Period)</dt>
              <dd className="font-mono">{result.provenance.period}</dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}

// ===== Sub-component: the read (driven by committed args) =====

interface ViewArgs {
  menuItemId: string;
  salesType: SalesType;
  costingDate: string;
  basis: CostBasis;
}

function MenuCostView({ args }: { args: ViewArgs }) {
  const query = useMenuCost(args);

  return (
    <div className="mt-5 border-t border-stone-100 pt-5">
      <h3 className="mb-3 text-sm font-bold text-stone-800">
        ต้นทุนเมนู ({BASIS_LABELS[args.basis]}) — {SALES_TYPE_LABELS[args.salesType]}
      </h3>

      {query.isLoading && (
        <div className="py-6 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดต้นทุนเมนู...
        </div>
      )}

      {query.isError && (
        <div className="py-6 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {query.error?.message ?? 'ไม่สามารถอ่านต้นทุนเมนูได้'}
        </div>
      )}

      {!query.isLoading && !query.isError && query.data && (
        <MenuCostOutcome result={query.data} />
      )}
    </div>
  );
}

// ===== Main component =====

interface MenuCostPanelProps {
  /** Optional initial Sales_Type for the controls. */
  initialSalesType?: SalesType;
}

export function MenuCostPanel({ initialSalesType = 'dine_in' }: MenuCostPanelProps) {
  const [menuItemId, setMenuItemId] = useState('');
  const [salesType, setSalesType] = useState<SalesType>(initialSalesType);
  const [costingDate, setCostingDate] = useState('');
  const [basis, setBasis] = useState<CostBasis>('standard');
  const [args, setArgs] = useState<ViewArgs | null>(null);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (menuItemId.trim().length === 0 || costingDate.trim().length === 0) return;
    setArgs({
      menuItemId: menuItemId.trim(),
      salesType,
      costingDate: costingDate.trim(),
      basis,
    });
  };

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  const canSubmit = menuItemId.trim().length > 0 && costingDate.trim().length > 0;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        ต้นทุนเมนูต่อช่องทางการขาย (Menu Cost)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        ต้นทุนเมนูต่อ Sales_Type (รวมบรรจุภัณฑ์ที่อยู่ในการกระจายของช่องทางนั้นแล้ว) —
        จะหยุดทันที (fail closed) เมื่อการกระจายสูตรของ A3 ล้มเหลว และจะไม่แสดงต้นทุนเป็นศูนย์
      </p>

      <form
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
        aria-label="ค้นหาต้นทุนเมนู"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="mc-menu-item" className="text-xs font-medium text-stone-700">
              Menu Item ID
            </label>
            <input
              id="mc-menu-item"
              type="text"
              value={menuItemId}
              onChange={(event) => setMenuItemId(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="mc-sales-type" className="text-xs font-medium text-stone-700">
              Sales_Type
            </label>
            <select
              id="mc-sales-type"
              value={salesType}
              onChange={(event) => setSalesType(event.target.value as SalesType)}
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
            <label htmlFor="mc-basis" className="text-xs font-medium text-stone-700">
              ฐานต้นทุน (Basis)
            </label>
            <select
              id="mc-basis"
              value={basis}
              onChange={(event) => setBasis(event.target.value as CostBasis)}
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
            <label htmlFor="mc-costing-date" className="text-xs font-medium text-stone-700">
              วันคิดต้นทุน (Costing Date)
            </label>
            <input
              id="mc-costing-date"
              type="date"
              value={costingDate}
              onChange={(event) => setCostingDate(event.target.value)}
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
            ดูต้นทุนเมนู
          </button>
        </div>
      </form>

      {args && <MenuCostView args={args} />}
    </div>
  );
}
