// src/features/costing-engine/components/RetroAdjustmentPanel.tsx
// Retroactive COGS adjustment panel (A14). Three responsibilities, in operator order:
//   1. TRIGGER a recalculation (useRecalcRetroactiveCogs + recalcRetroactiveCogsSchema —
//      recalc_retroactive_cogs identifies the affected Posted_Snapshots, re-explodes FAIL
//      CLOSED, and APPENDS a provenance-carrying retroactive_adjustment, never overwriting
//      the original — Req 8.3).
//   2. VIEW the original Posted_Snapshot + the appended adjustment chain in chronological
//      order (useRetroAdjustments — get_retroactive_adjustments, Req 8.4), showing each
//      adjustment's provenance and delta.
//   3. APPROVE a `pending` adjustment behind the A16 gate (useApproveRetroAdjustment —
//      approve_retroactive_adjustment), surfacing 42501 for non-approvers (Req 8.6, 10.5).
// The A16 approval gate (pending vs approved) is rendered distinctly per adjustment.
// Validates: Requirements 8.6, 10.5

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRecalcRetroactiveCogs } from '../hooks/useRecalcRetroactiveCogs';
import { useRetroAdjustments } from '../hooks/useRetroAdjustments';
import { useApproveRetroAdjustment } from '../hooks/useApproveRetroAdjustment';
import { isCostingRpcError } from '../hooks/costingErrors';
import {
  recalcRetroactiveCogsSchema,
  type RecalcRetroactiveCogsInput,
} from '../schemas/retroAdjustmentSchema';
import type {
  CostSnapshot,
  RetroactiveAdjustment,
  RetroStatus,
  RetroTrigger,
  SalesType,
} from '../types/costing';

// ===== Display constants =====

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

const TRIGGER_LABELS: Record<RetroTrigger, string> = {
  backdated_recipe: 'สูตรย้อนหลัง (Backdated recipe)',
  credit_note: 'ใบลดหนี้ (Credit note)',
  corrected_price: 'แก้ไขราคาซื้อ (Corrected price)',
};

const STATUS_BADGE: Record<RetroStatus, string> = {
  pending: 'border-amber-300 bg-amber-100 text-amber-800',
  approved: 'border-green-300 bg-green-100 text-green-800',
};

const STATUS_LABELS: Record<RetroStatus, string> = {
  pending: 'รออนุมัติ (Pending)',
  approved: 'อนุมัติแล้ว (Approved)',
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

function classifyRecalcError(error: unknown): string {
  if (isCostingRpcError(error)) {
    if (error.code === '42501') {
      return 'ไม่มีสิทธิ์ — ต้องเป็น Costing_Role จึงจะคำนวณ COGS ย้อนหลังได้';
    }
    if (error.code === '23514') {
      return `คำนวณย้อนหลังไม่ได้ — การกระจายสูตรล้มเหลว (fail closed): ${error.message}`;
    }
  }
  return error instanceof Error ? error.message : 'คำนวณ COGS ย้อนหลังไม่สำเร็จ';
}

function classifyApproveError(error: unknown): string {
  if (isCostingRpcError(error)) {
    if (error.code === '42501') {
      return 'ไม่มีสิทธิ์อนุมัติ — ต้องเป็น Approval_Role (governance) ตามด่าน A16';
    }
    if (error.code === '23514') {
      return `อนุมัติไม่ได้ — รายการนี้ไม่อยู่ในสถานะรออนุมัติ: ${error.message}`;
    }
  }
  return error instanceof Error ? error.message : 'อนุมัติรายการปรับปรุงย้อนหลังไม่สำเร็จ';
}

// ===== Sub-component: a single adjustment (A16 gate + provenance/delta) =====

function AdjustmentRow({
  adjustment,
  originalSnapshotId,
}: {
  adjustment: RetroactiveAdjustment;
  originalSnapshotId: string;
}) {
  const approve = useApproveRetroAdjustment();
  const isPending = adjustment.status === 'pending';
  const approveError = approve.isError ? classifyApproveError(approve.error) : null;

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[adjustment.status]}`}
          >
            {STATUS_LABELS[adjustment.status]}
          </span>
          <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-xs text-stone-600">
            {TRIGGER_LABELS[adjustment.trigger]}
          </span>
        </div>
        <span
          className={`text-sm font-bold ${
            adjustment.delta >= 0 ? 'text-red-700' : 'text-green-700'
          }`}
        >
          Δ {formatMoney(adjustment.delta)}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-1 text-xs text-stone-500 sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">มูลค่าที่คำนวณใหม่</dt>
          <dd className="font-semibold text-stone-700">
            {formatMoney(adjustment.recomputed_value)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">สร้างเมื่อ</dt>
          <dd className="font-mono">{adjustment.created_at}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">สร้างโดย</dt>
          <dd className="truncate font-mono">{adjustment.created_by}</dd>
        </div>
        {adjustment.approved_by && (
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">อนุมัติโดย</dt>
            <dd className="truncate font-mono">{adjustment.approved_by}</dd>
          </div>
        )}
      </dl>

      {/* Provenance (Req 8.3). */}
      {Object.keys(adjustment.provenance).length > 0 && (
        <details className="text-xs text-stone-500">
          <summary className="cursor-pointer font-semibold text-stone-700">
            ที่มา (Provenance)
          </summary>
          <pre className="mt-1 overflow-x-auto rounded-lg border border-stone-100 bg-white p-2 font-mono text-[11px] text-stone-600">
            {JSON.stringify(adjustment.provenance, null, 2)}
          </pre>
        </details>
      )}

      {/* A16 approval gate — only a `pending` adjustment shows the approve control. */}
      {isPending ? (
        <div className="flex flex-col gap-1.5 border-t border-stone-100 pt-2">
          <button
            type="button"
            onClick={() =>
              approve.mutate({
                adjustment_id: adjustment.id,
                original_snapshot_id: originalSnapshotId,
              })
            }
            disabled={approve.isPending}
            aria-disabled={approve.isPending}
            aria-label={`อนุมัติรายการปรับปรุง ${adjustment.id}`}
            className="self-start rounded-lg bg-[#2D5A27] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {approve.isPending ? 'กำลังอนุมัติ...' : 'อนุมัติ (A16 Approval Gate)'}
          </button>
          {approveError && (
            <p role="alert" aria-live="assertive" className="text-xs font-medium text-red-600">
              {approveError}
            </p>
          )}
        </div>
      ) : (
        <p className="border-t border-stone-100 pt-2 text-xs text-green-700">
          อนุมัติแล้ว{adjustment.approved_at ? ` เมื่อ ${adjustment.approved_at}` : ''} — ผ่านด่าน A16
        </p>
      )}
    </li>
  );
}

// ===== Sub-component: the chain (original snapshot + appended adjustments) =====

function OriginalSnapshotCard({ snapshot }: { snapshot: CostSnapshot }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full border border-green-300 bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
          🔒 สแนปช็อตต้นฉบับ (Original Posted_Snapshot)
        </span>
        <span className="text-sm font-bold text-stone-800">
          {formatMoney(snapshot.total_cost)}
        </span>
      </div>
      <dl className="grid grid-cols-1 gap-1 text-xs text-stone-500 sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">รหัส</dt>
          <dd className="truncate font-mono">{snapshot.id}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">วันคิดต้นทุน</dt>
          <dd className="font-mono">{snapshot.costing_date}</dd>
        </div>
        {snapshot.period && (
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">รอบ (Period)</dt>
            <dd className="font-mono">{snapshot.period}</dd>
          </div>
        )}
      </dl>
      <p className="text-xs text-stone-400">
        ต้นฉบับไม่ถูกแก้ไข — การแก้ไขทุกครั้งถูกผนวกเป็นรายการปรับปรุงใหม่ตามลำดับเวลา
      </p>
    </div>
  );
}

function RetroChainView({ originalSnapshotId }: { originalSnapshotId: string }) {
  const query = useRetroAdjustments(originalSnapshotId);

  return (
    <div className="mt-5 border-t border-stone-100 pt-5">
      <h3 className="mb-3 text-sm font-bold text-stone-800">
        สายโซ่การปรับปรุงย้อนหลัง (Adjustment chain)
      </h3>

      {query.isLoading && (
        <div className="py-6 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดสายโซ่การปรับปรุง...
        </div>
      )}

      {query.isError && (
        <div className="py-6 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {query.error?.message ?? 'ไม่สามารถอ่านสายโซ่การปรับปรุงได้'}
        </div>
      )}

      {!query.isLoading && !query.isError && query.data && (
        <div className="flex flex-col gap-4">
          {query.data.original ? (
            <OriginalSnapshotCard snapshot={query.data.original} />
          ) : (
            <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3 text-sm text-stone-500">
              ไม่พบสแนปช็อตต้นฉบับ (อาจอยู่นอกขอบเขตที่เข้าถึงได้)
            </div>
          )}

          {query.data.adjustments.length === 0 ? (
            <p className="text-xs text-stone-400">ยังไม่มีรายการปรับปรุงย้อนหลังสำหรับสแนปช็อตนี้</p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="รายการปรับปรุงย้อนหลังตามลำดับเวลา">
              {query.data.adjustments.map((adjustment) => (
                <AdjustmentRow
                  key={adjustment.id}
                  adjustment={adjustment}
                  originalSnapshotId={originalSnapshotId}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ===== Main component =====

export function RetroAdjustmentPanel() {
  const recalc = useRecalcRetroactiveCogs();
  const [lastAdjustmentId, setLastAdjustmentId] = useState<string | null>(null);

  // View-chain control (independent of the recalc trigger form).
  const [chainSnapshotId, setChainSnapshotId] = useState('');
  const [committedSnapshotId, setCommittedSnapshotId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RecalcRetroactiveCogsInput>({
    resolver: zodResolver(recalcRetroactiveCogsSchema),
    defaultValues: {
      trigger: 'backdated_recipe',
      recipe_version_id: '',
      sales_type: 'dine_in',
      period: '',
    },
  });

  const onRecalc = handleSubmit(async (values) => {
    setLastAdjustmentId(null);
    try {
      const adjustmentId = await recalc.mutateAsync(values);
      setLastAdjustmentId(adjustmentId);
    } catch (error) {
      setError('root.serverError', {
        type: 'server',
        message: classifyRecalcError(error),
      });
    }
  });

  const onViewChain = (event: React.FormEvent) => {
    event.preventDefault();
    if (chainSnapshotId.trim().length > 0) {
      setCommittedSnapshotId(chainSnapshotId.trim());
    }
  };

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || recalc.isPending;
  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        ปรับปรุง COGS ย้อนหลัง (Retroactive Adjustments)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        คำนวณ COGS ย้อนหลังเมื่อสูตรถูกย้อนหลังหรือมีการแก้ไขต้นทุนล่าช้า — ระบบจะผนวกรายการปรับปรุง
        (ไม่ทับต้นฉบับ) พร้อมที่มาและส่วนต่าง และถือเป็น "รออนุมัติ" จนกว่า Approval_Role จะอนุมัติตามด่าน A16
      </p>

      {/* 1. Trigger a recalculation. */}
      <form
        onSubmit={onRecalc}
        noValidate
        aria-label="คำนวณ COGS ย้อนหลัง"
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="retro-trigger" className="text-xs font-medium text-stone-700">
              สาเหตุ (Trigger)
            </label>
            <select id="retro-trigger" {...register('trigger')} className={inputClass}>
              {(Object.keys(TRIGGER_LABELS) as RetroTrigger[]).map((value) => (
                <option key={value} value={value}>
                  {TRIGGER_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="retro-sales-type" className="text-xs font-medium text-stone-700">
              Sales_Type
            </label>
            <select id="retro-sales-type" {...register('sales_type')} className={inputClass}>
              {(Object.keys(SALES_TYPE_LABELS) as SalesType[]).map((value) => (
                <option key={value} value={value}>
                  {SALES_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="retro-recipe-version" className="text-xs font-medium text-stone-700">
              Recipe Version ID
            </label>
            <input
              id="retro-recipe-version"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.recipe_version_id ? 'true' : 'false'}
              {...register('recipe_version_id')}
              className={`${inputClass} font-mono`}
            />
            {errors.recipe_version_id && (
              <p role="alert" className="text-xs text-red-600">
                {errors.recipe_version_id.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="retro-period" className="text-xs font-medium text-stone-700">
              รอบที่ปิดแล้ว (Closed Period)
            </label>
            <input
              id="retro-period"
              type="text"
              placeholder="2026-05"
              aria-invalid={errors.period ? 'true' : 'false'}
              {...register('period')}
              className={inputClass}
            />
            {errors.period && (
              <p role="alert" className="text-xs text-red-600">
                {errors.period.message}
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
            {busy ? 'กำลังคำนวณ...' : 'คำนวณ COGS ย้อนหลัง'}
          </button>
        </div>

        {lastAdjustmentId && !rootError && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800"
          >
            ผนวกรายการปรับปรุงย้อนหลังสำเร็จ — รหัส{' '}
            <span className="font-mono">{lastAdjustmentId}</span> (รออนุมัติตามด่าน A16)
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

      {/* 2 + 3. View the chain by original snapshot id, approve pending adjustments. */}
      <form
        onSubmit={onViewChain}
        className="mt-5 flex flex-col gap-3 border-t border-stone-100 pt-5"
        aria-label="ดูสายโซ่การปรับปรุงย้อนหลัง"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="retro-chain-snapshot" className="text-xs font-medium text-stone-700">
            Original Snapshot ID (สแนปช็อตต้นฉบับ)
          </label>
          <input
            id="retro-chain-snapshot"
            type="text"
            value={chainSnapshotId}
            onChange={(event) => setChainSnapshotId(event.target.value)}
            placeholder="00000000-0000-0000-0000-000000000000"
            className={`${inputClass} font-mono`}
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={chainSnapshotId.trim().length === 0}
            aria-disabled={chainSnapshotId.trim().length === 0}
            className="rounded-xl border border-stone-200 bg-white px-5 py-2 text-sm font-medium text-stone-700 transition-colors hover:border-[#2D5A27] hover:text-[#2D5A27] disabled:cursor-not-allowed disabled:opacity-50"
          >
            ดูสายโซ่การปรับปรุง
          </button>
        </div>
      </form>

      {committedSnapshotId && <RetroChainView originalSnapshotId={committedSnapshotId} />}
    </div>
  );
}
