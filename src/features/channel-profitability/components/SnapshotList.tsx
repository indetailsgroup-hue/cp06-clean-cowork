// src/features/channel-profitability/components/SnapshotList.tsx
// Profitability snapshot list (A15). Renders a provided set of profitability_snapshot rows
// split into DRAFT vs POSTED groups and exposes the post action via
// usePostProfitabilitySnapshot (post_profitability_snapshot — a SECURITY DEFINER RPC that
// transitions a draft to posted, recording actor + posted_at). A POSTED snapshot is an
// immutable, permanent historical record: it shows no post control and is clearly labeled
// immutable; only a DRAFT can be posted (Req 5.1, 5.2, 5.3).
//
// CORRECTION-APPEND FLOW (Req 5.5): a posted snapshot is never edited in place — a
// correction APPENDS a new `draft` snapshot that references the original via
// `corrects_snapshot_id`. This list surfaces that flow: a posted row offers a
// "create correction" affordance (wired to the optional onCreateCorrection callback, which
// the composing screen routes to a fresh compute), and any draft that already references an
// original via `corrects_snapshot_id` is badged as a correction-of so the lineage is visible.
//
// The post action is NON-RETRYABLE on 42501 (not a Costing_Role) or check_violation (already
// posted / immutable), surfaced inline. The snapshot set is supplied by the parent (composed
// from the RLS-scoped reads) since posting only ever acts on a single snapshot id.
// Validates: Requirements 5.1, 5.5

import { usePostProfitabilitySnapshot } from '../hooks/usePostProfitabilitySnapshot';
import { isChannelProfitabilityRpcError } from '../hooks/channelProfitabilityErrors';
import type {
  ProfitabilitySnapshot,
  SalesType,
  SubChannel,
} from '../types/channelProfitability';

interface SnapshotListProps {
  /** The snapshots to display (draft + posted), supplied by the composing screen. */
  snapshots: readonly ProfitabilitySnapshot[];
  /**
   * Optional handler invoked when an operator chooses to correct a posted snapshot. A
   * correction appends a NEW draft referencing the original via `corrects_snapshot_id`
   * (Req 5.5); the composing screen routes this to a fresh compute pre-filled from the
   * original snapshot's channel context. When omitted, the correction flow is explained
   * inline without an action button.
   */
  onCreateCorrection?: (snapshot: ProfitabilitySnapshot) => void;
  /** Optional heading override. */
  title?: string;
}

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

// ===== Helpers =====

const currency = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return currency.format(value);
}

function channelLabel(snapshot: ProfitabilitySnapshot): string {
  const base = SALES_TYPE_LABELS[snapshot.base_sales_type] ?? snapshot.base_sales_type;
  if (!snapshot.sub_channel) return base;
  const sub = SUB_CHANNEL_LABELS[snapshot.sub_channel] ?? snapshot.sub_channel;
  return `${base} · ${sub}`;
}

function classifyPostError(error: unknown): string {
  if (isChannelProfitabilityRpcError(error)) {
    if (error.code === '42501') {
      return 'ไม่มีสิทธิ์ — ต้องเป็น Costing_Role (finance / operations / admin) จึงจะเผยแพร่สแนปช็อตได้';
    }
    if (error.code === '23514') {
      return `เผยแพร่ไม่ได้ — สแนปช็อตที่เผยแพร่แล้วแก้ไขไม่ได้ (immutable): ${error.message}`;
    }
  }
  return error instanceof Error ? error.message : 'เผยแพร่สแนปช็อตไม่สำเร็จ';
}

// ===== Sub-component: a single snapshot row =====

interface SnapshotRowProps {
  snapshot: ProfitabilitySnapshot;
  onCreateCorrection?: (snapshot: ProfitabilitySnapshot) => void;
}

function SnapshotRow({ snapshot, onCreateCorrection }: SnapshotRowProps) {
  const postSnapshot = usePostProfitabilitySnapshot();
  const isPosted = snapshot.status === 'posted';
  const isCorrection = snapshot.corrects_snapshot_id !== null;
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
            {channelLabel(snapshot)}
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
          {isCorrection && (
            <span
              className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700"
              aria-label={`เป็นการแก้ไขของสแนปช็อต ${snapshot.corrects_snapshot_id}`}
            >
              แก้ไขจาก (Correction of) #{snapshot.corrects_snapshot_id?.slice(0, 8)}
            </span>
          )}
          {snapshot.viability && (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              ไม่คุ้ม (Unviable)
            </span>
          )}
        </div>
        <span
          className={`text-sm font-bold ${
            snapshot.channel_margin < 0 ? 'text-red-700' : 'text-stone-800'
          }`}
        >
          {formatMoney(snapshot.channel_margin)}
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
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">รายได้สุทธิ (Net)</dt>
          <dd className="font-semibold">{formatMoney(snapshot.net_revenue)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">ContributionMargin</dt>
          <dd className="font-semibold">{formatMoney(snapshot.contribution_margin)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">A14 Cost Basis</dt>
          <dd className="font-semibold">{formatMoney(snapshot.a14_cost_basis)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">ค่าธรรมเนียม (Fees)</dt>
          <dd className="font-semibold">{formatMoney(snapshot.channel_fees)}</dd>
        </div>
      </dl>

      {isPosted ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-green-700">
            บันทึกถาวร — เผยแพร่โดย {snapshot.posted_by ?? '—'}
            {snapshot.posted_at ? ` เมื่อ ${snapshot.posted_at}` : ''}
          </p>
          {onCreateCorrection ? (
            <button
              type="button"
              onClick={() => onCreateCorrection(snapshot)}
              aria-label={`สร้างการแก้ไข (correction) จากสแนปช็อต ${snapshot.id}`}
              className="self-start rounded-lg border border-sky-200 bg-white px-4 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
            >
              สร้างการแก้ไข (Create correction) — บันทึกฉบับร่างใหม่ที่อ้างอิงต้นฉบับ
            </button>
          ) : (
            <p className="text-xs text-stone-400">
              ต้องการแก้ไข? สแนปช็อตที่เผยแพร่แล้วแก้ไขในที่ไม่ได้ — ให้คำนวณใหม่เพื่อบันทึกฉบับร่างใหม่
              ที่อ้างอิงต้นฉบับ (correction appends a new draft).
            </p>
          )}
        </div>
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

export function SnapshotList({
  snapshots,
  onCreateCorrection,
  title,
}: SnapshotListProps) {
  const drafts = snapshots.filter((snapshot) => snapshot.status === 'draft');
  const posted = snapshots.filter((snapshot) => snapshot.status === 'posted');

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        {title ?? 'สแนปช็อตกำไรต่อช่องทาง (Profitability Snapshots)'}
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        ฉบับร่างเผยแพร่ได้และแก้ไขซ้ำได้ — เมื่อเผยแพร่ (Posted) แล้วจะเป็นบันทึกถาวรที่แก้ไขหรือลบไม่ได้
        การแก้ไขจะบันทึกฉบับร่างใหม่ที่อ้างอิงต้นฉบับ (correction appends a new draft)
      </p>

      {snapshots.length === 0 ? (
        <div className="py-8 text-center text-sm text-stone-500">
          ยังไม่มีสแนปช็อตกำไรต่อช่องทางให้แสดง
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
                  <SnapshotRow
                    key={snapshot.id}
                    snapshot={snapshot}
                    onCreateCorrection={onCreateCorrection}
                  />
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
                  <SnapshotRow
                    key={snapshot.id}
                    snapshot={snapshot}
                    onCreateCorrection={onCreateCorrection}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
