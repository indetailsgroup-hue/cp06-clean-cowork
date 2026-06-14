// src/features/costing-engine/components/CostRateList.tsx
// RLS-scoped list of the effective-dated CostRates for an Ingredient + Brand_Scope.
// Reads useCostRates(ingredientRef, brandScope) (a direct, RLS-scoped read of the
// cost_rate table — the same Finance/Costing gate as the read RPCs) and renders one
// row per rate showing its effective window, per-base-UOM unit cost, and scope/site.
// An open-window rate (effective_end === null) carries a retire control wired to
// useRetireCostRate() (retire_cost_rate): retiring closes the window at a chosen end
// date (append-style; never deletes history). The server re-checks the Costing_Role
// (42501) and rejects an effective_end that is not strictly after the rate's start
// (check_violation); both surface as a NON-RETRYABLE inline warning. Handles the
// loading / empty / error states (mirrors MenuList).
// Validates: Requirements 1.1, 1.3

import { useState } from 'react';
import { useCostRates } from '../hooks/useCostRates';
import { useRetireCostRate } from '../hooks/useRetireCostRate';
import { isCostingRpcError } from '../hooks/costingErrors';
import type { CostRateRow, CostScope } from '../types/costing';

// ===== Display constants =====

const SCOPE_LABELS: Record<CostScope, string> = {
  site: 'เฉพาะสาขา (Site)',
  brand: 'ทั้งแบรนด์ (Brand)',
};

const SCOPE_BADGE_STYLES: Record<CostScope, string> = {
  site: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  brand: 'border-indigo-200 bg-indigo-50 text-indigo-700',
};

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
          'ไม่มีสิทธิ์ปลดอัตราต้นทุน — ต้องเป็น Costing_Role (finance / operations / admin)',
      };
    }
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ไม่สามารถปลดอัตราได้ — วันที่สิ้นสุดต้องอยู่หลังวันที่เริ่มมีผล',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการปลดอัตราต้นทุน';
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

// ===== Sub-component: a single cost-rate row =====

interface CostRateRowItemProps {
  rate: CostRateRow;
}

function CostRateRowItem({ rate }: CostRateRowItemProps) {
  const retire = useRetireCostRate();
  const isOpenWindow = rate.effective_end === null;
  const [endDate, setEndDate] = useState('');
  const [showRetire, setShowRetire] = useState(false);

  const retiringThis =
    retire.isPending && retire.variables?.cost_rate_id === rate.id;
  const feedback = retire.isError ? classifyError(retire.error) : null;

  const onRetire = () => {
    if (endDate.trim() === '') return;
    retire.mutate(
      { cost_rate_id: rate.id, effective_end: endDate },
      {
        onSuccess: () => {
          setShowRetire(false);
          setEndDate('');
        },
      },
    );
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${SCOPE_BADGE_STYLES[rate.scope]}`}
          >
            {SCOPE_LABELS[rate.scope]}
          </span>
          {rate.scope === 'site' && rate.site_code && (
            <span className="font-mono text-stone-500">{rate.site_code}</span>
          )}
          <span aria-hidden="true" className="text-stone-300">
            ·
          </span>
          <span className="font-semibold text-stone-800">
            {rate.unit_cost} / {rate.base_uom}
          </span>
          {isOpenWindow && (
            <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-green-700">
              ใช้งานอยู่ (Open)
            </span>
          )}
        </div>

        {isOpenWindow && !showRetire && (
          <button
            type="button"
            onClick={() => setShowRetire(true)}
            aria-label="ปลดอัตราต้นทุน (Retire cost rate)"
            className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
          >
            ปลด (Retire)
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span>
          เริ่ม {formatDate(rate.effective_date)} → สิ้นสุด {formatDate(rate.effective_end)}
        </span>
      </div>

      {isOpenWindow && showRetire && (
        <div className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-2">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`retire-end-${rate.id}`}
              className="text-xs font-medium text-stone-700"
            >
              วันที่สิ้นสุด (Effective End)
            </label>
            <input
              id={`retire-end-${rate.id}`}
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-stone-200 bg-white p-2 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
            />
          </div>
          <button
            type="button"
            onClick={onRetire}
            disabled={retiringThis || endDate.trim() === ''}
            aria-disabled={retiringThis || endDate.trim() === ''}
            className="rounded-lg bg-[#2D5A27] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {retiringThis ? 'กำลังปลด...' : 'ยืนยันปลด'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowRetire(false);
              setEndDate('');
            }}
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-50"
          >
            ยกเลิก
          </button>
        </div>
      )}

      {feedback?.kind === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          {feedback.message}
        </div>
      )}
      {feedback?.kind === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}
    </li>
  );
}

// ===== Main component =====

interface CostRateListProps {
  ingredientRef: string;
  brandScope: string;
}

export function CostRateList({ ingredientRef, brandScope }: CostRateListProps) {
  const { data, isLoading, isError, error } = useCostRates(ingredientRef, brandScope);
  const rates = data ?? [];
  const ready = ingredientRef.length > 0 && brandScope.length > 0;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        อัตราต้นทุน (Cost Rates)
      </h2>

      {!ready && (
        <div className="py-8 text-center text-sm text-stone-500">
          ระบุรหัสวัตถุดิบ (Ingredient ref) และ Brand_Scope เพื่อดูอัตราต้นทุน
        </div>
      )}

      {ready && (
        <>
          {isLoading && (
            <div className="py-8 text-center text-stone-500" aria-live="polite">
              กำลังโหลดข้อมูล...
            </div>
          )}

          {isError && (
            <div className="py-8 text-center text-red-600" role="alert">
              เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดอัตราต้นทุนได้'}
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {rates.length === 0 ? (
                <div className="py-8 text-center text-stone-500">
                  ยังไม่มีอัตราต้นทุนสำหรับวัตถุดิบนี้
                </div>
              ) : (
                <ul className="flex flex-col gap-3" aria-label="รายการอัตราต้นทุน">
                  {rates.map((rate) => (
                    <CostRateRowItem key={rate.id} rate={rate} />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
