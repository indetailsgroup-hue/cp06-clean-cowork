// src/features/costing-engine/components/SnapshotList.tsx
// Snapshot list (A14). Renders a provided set of cost snapshots split into DRAFT vs
// POSTED groups and exposes the post action via usePostSnapshot (post_snapshot — a
// SECURITY DEFINER RPC that transitions a draft to posted, recording actor + posted_at).
// A POSTED snapshot is an immutable, permanent historical record: it shows no post
// control and is clearly labeled immutable; only a DRAFT can be posted. The post action
// is NON-RETRYABLE on 42501 (not a Costing_Role) or check_violation (already posted /
// immutable), surfaced inline. The snapshot set is supplied by the parent (composed from
// the standard/actual reads) since posting only ever acts on a single snapshot id.
// Validates: Requirements 7.1

import { usePostSnapshot } from '../hooks/usePostSnapshot';
import { isCostingRpcError } from '../hooks/costingErrors';
import type { CostSnapshot, SnapshotKind } from '../types/costing';

interface SnapshotListProps {
  /** The snapshots to display (draft + posted), supplied by the composing screen. */
  snapshots: readonly CostSnapshot[];
  /** Optional heading override. */
  title?: string;
}

// ===== Display constants =====

const KIND_LABELS: Record<SnapshotKind, string> = {
  standard: 'มาตรฐาน (Standard)',
  actual: 'จริง (Actual)',
  batch: 'แบตช์ (Batch)',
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

function classifyPostError(error: unknown): string {
  if (isCostingRpcError(error)) {
    if (error.code === '42501') {
      return 'ไม่มีสิทธิ์ — ต้องเป็น Costing_Role จึงจะเผยแพร่สแนปช็อตได้';
    }
    if (error.code === '23514') {
      return `เผยแพร่ไม่ได้ — สแนปช็อตที่เผยแพร่แล้วแก้ไขไม่ได้ (immutable): ${error.message}`;
    }
  }
  return error instanceof Error ? error.message : 'เผยแพร่สแนปช็อตไม่สำเร็จ';
}

// ===== Sub-component: a single snapshot row =====

function SnapshotRow({ snapshot }: { snapshot: CostSnapshot }) {
  const postSnapshot = usePostSnapshot();
  const isPosted = snapshot.status === 'posted';
  const errorMessage = postSnapshot.isError
    ? classifyPostError(postSnapshot.error)
    : null;

  return (
    <li
      className={`flex flex-col gap-2 rounded-xl border px-4 py-3 ${
        isPosted
          ? 'border-green-100 bg-green-50/40'
          : 'border-stone-100 bg-stone-50/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-xs font-medium text-stone-600">
            {KIND_LABELS[snapshot.kind]}
          </span>
          {isPosted ? (
            <span
              className="inline-flex items-center rounded-full border border-green-300 bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800"
              aria-label="เผยแพร่แล้ว — แก้ไขไม่ได้ (immutable)"
            >
              🔒 เผยแพร่แล้ว (Posted)
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              ฉบับร่าง (Draft)
            </span>
          )}
        </div>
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
        {snapshot.unit_cost !== null && (
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">ต้นทุนต่อหน่วย</dt>
            <dd className="font-semibold">{formatMoney(snapshot.unit_cost)}</dd>
          </div>
        )}
      </dl>

      {isPosted ? (
        <p className="text-xs text-green-700">
          บันทึกถาวร — เผยแพร่โดย {snapshot.posted_by ?? '—'}
          {snapshot.posted_at ? ` เมื่อ ${snapshot.posted_at}` : ''}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => postSnapshot.mutate({ snapshot_id: snapshot.id })}
            disabled={postSnapshot.isPending}
            aria-disabled={postSnapshot.isPending}
            aria-label={`เผยแพร่สแนปช็อต ${snapshot.id}`}
            className="self-start rounded-lg bg-[#2D5A27] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {postSnapshot.isPending ? 'กำลังเผยแพร่...' : 'เผยแพร่ (Post) — แก้ไขไม่ได้หลังเผยแพร่'}
          </button>
          {errorMessage && (
            <p
              role="alert"
              aria-live="assertive"
              className="text-xs font-medium text-red-600"
            >
              {errorMessage}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

// ===== Main component =====

export function SnapshotList({ snapshots, title }: SnapshotListProps) {
  const drafts = snapshots.filter((snapshot) => snapshot.status === 'draft');
  const posted = snapshots.filter((snapshot) => snapshot.status === 'posted');

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        {title ?? 'สแนปช็อตต้นทุน (Cost Snapshots)'}
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        ฉบับร่างเผยแพร่ได้และแก้ไขซ้ำได้ — เมื่อเผยแพร่ (Posted) แล้วจะเป็นบันทึกถาวรที่แก้ไขหรือลบไม่ได้
      </p>

      {snapshots.length === 0 ? (
        <div className="py-8 text-center text-sm text-stone-500">
          ยังไม่มีสแนปช็อตให้แสดง
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <section aria-label="สแนปช็อตฉบับร่าง">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-stone-700">
              ฉบับร่าง (Draft)
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs text-amber-700">
                {drafts.length}
              </span>
            </h3>
            {drafts.length === 0 ? (
              <p className="text-xs text-stone-400">ไม่มีฉบับร่าง</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {drafts.map((snapshot) => (
                  <SnapshotRow key={snapshot.id} snapshot={snapshot} />
                ))}
              </ul>
            )}
          </section>

          <section aria-label="สแนปช็อตที่เผยแพร่แล้ว">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-stone-700">
              เผยแพร่แล้ว (Posted) — บันทึกถาวร
              <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-xs text-green-700">
                {posted.length}
              </span>
            </h3>
            {posted.length === 0 ? (
              <p className="text-xs text-stone-400">ยังไม่มีสแนปช็อตที่เผยแพร่</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {posted.map((snapshot) => (
                  <SnapshotRow key={snapshot.id} snapshot={snapshot} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
