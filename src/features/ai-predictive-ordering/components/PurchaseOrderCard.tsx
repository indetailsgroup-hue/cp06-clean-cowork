// src/features/ai-predictive-ordering/components/PurchaseOrderCard.tsx
// One reviewable card per supplier Purchase_Order. The header shows the supplier
// identity, the lifecycle status, the autonomy tier (D2 seam), and whether the PO
// is auto-submit-eligible (always advisory — no code ever auto-sends). The body
// loads the PO's lines via usePoLines (get_po_lines) and renders one
// PurchaseOrderLineRow per line, then embeds the human-gated SubmitPanel.
// Validates: Requirements 4.1, 8.1, 10.1

import { usePoLines } from '../hooks/usePoLines';
import type { PurchaseOrder, PoStatus, AutonomyTier } from '../types/ordering';
import { PurchaseOrderLineRow } from './PurchaseOrderLineRow';
import { SubmitPanel } from './SubmitPanel';

interface PurchaseOrderCardProps {
  /** The per-supplier purchase order to review. */
  purchaseOrder: PurchaseOrder;
  /** The ordering_session id this PO belongs to (for per-line on-hand adjust). */
  sessionId: string;
}

const STATUS_LABELS: Record<PoStatus, string> = {
  draft: 'ฉบับร่าง (Draft)',
  under_review: 'กำลังตรวจสอบ (Under Review)',
  approved: 'อนุมัติแล้ว (Approved)',
  submitted: 'ส่งแล้ว (Submitted)',
  cancelled: 'ยกเลิก (Cancelled)',
};

const STATUS_BADGE_STYLES: Record<PoStatus, string> = {
  draft: 'bg-stone-50 text-stone-700 border-stone-200',
  under_review: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-green-50 text-green-700 border-green-200',
  submitted: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
};

const AUTONOMY_LABELS: Record<AutonomyTier, string> = {
  L1_propose_with_approval: 'L1 · เสนอเพื่ออนุมัติ',
  D2_auto_submit_low_risk: 'D2 · ส่งอัตโนมัติความเสี่ยงต่ำ',
};

export function PurchaseOrderCard({ purchaseOrder, sessionId }: PurchaseOrderCardProps) {
  const { data, isLoading, isError, error } = usePoLines({ po_id: purchaseOrder.id });
  const lines = data ?? [];

  return (
    <section
      aria-label={`ใบสั่งซื้อสำหรับ ${purchaseOrder.supplier_name}`}
      className="flex flex-col gap-5 rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm"
    >
      {/* Header: supplier identity + status + autonomy seam */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-bold text-stone-800">{purchaseOrder.supplier_name}</h2>
          <span className="font-mono text-xs text-stone-400">
            {purchaseOrder.supplier_code}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[purchaseOrder.status]}`}
          >
            {STATUS_LABELS[purchaseOrder.status]}
          </span>
          <span
            className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-600"
            title="Autonomy tier (D2 Autonomy Ladder seam) — advisory only."
          >
            {AUTONOMY_LABELS[purchaseOrder.autonomy_tier]}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              purchaseOrder.auto_submit_eligible
                ? 'border-green-200 bg-green-50 text-green-700'
                : 'border-stone-200 bg-stone-50 text-stone-500'
            }`}
            title="ความเข้าเกณฑ์ส่งอัตโนมัติ — เป็นข้อมูลประกอบเท่านั้น ระบบไม่ส่งอัตโนมัติ"
          >
            {purchaseOrder.auto_submit_eligible
              ? 'เข้าเกณฑ์ส่งอัตโนมัติ'
              : 'ต้องอนุมัติโดยคน'}
          </span>
        </div>
      </header>

      {/* Lines */}
      <div className="flex flex-col gap-3">
        {isError && (
          <p role="alert" className="text-sm text-red-600">
            โหลดรายการวัตถุดิบไม่สำเร็จ: {error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ'}
          </p>
        )}

        {isLoading && (
          <p className="text-sm text-stone-500">กำลังโหลดรายการวัตถุดิบ…</p>
        )}

        {!isLoading && !isError && lines.length === 0 && (
          <p className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-6 text-center text-sm text-stone-500">
            ไม่มีรายการวัตถุดิบสำหรับใบสั่งซื้อนี้
          </p>
        )}

        {!isLoading &&
          !isError &&
          lines.map((line) => (
            <PurchaseOrderLineRow
              key={line.line_id}
              line={line}
              sessionId={sessionId}
              ingredientId={line.ingredient_id}
            />
          ))}
      </div>

      {/* Human-gated submission */}
      <SubmitPanel purchaseOrder={purchaseOrder} />
    </section>
  );
}
