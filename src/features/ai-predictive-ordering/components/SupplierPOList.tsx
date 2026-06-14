// src/features/ai-predictive-ordering/components/SupplierPOList.tsx
// The per-supplier PO review surface for a generated ordering_session. It reads the
// session header + its POs via useSessionPurchaseOrders (get_ordering_session +
// get_purchase_orders), renders the session summary header, an UnmappedItemsNotice
// for any generation gaps, and one PurchaseOrderCard per supplier PO.
// Validates: Requirements 1.6, 4.1, 4.5, 8.1, 10.1

import { useSessionPurchaseOrders } from '../hooks/usePurchaseOrders';
import { PurchaseOrderCard } from './PurchaseOrderCard';
import { UnmappedItemsNotice } from './UnmappedItemsNotice';

interface SupplierPOListProps {
  /** The ordering_session id whose per-supplier POs should be reviewed. */
  sessionId: string;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function SupplierPOList({ sessionId }: SupplierPOListProps) {
  const { session, purchaseOrders, isLoading, isError, error } =
    useSessionPurchaseOrders(sessionId);

  if (isError) {
    return (
      <p role="alert" className="text-sm text-red-600">
        โหลดข้อมูลรอบสั่งซื้อไม่สำเร็จ:{' '}
        {error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ'}
      </p>
    );
  }

  if (isLoading) {
    return <p className="text-sm text-stone-500">กำลังโหลดรอบสั่งซื้อ…</p>;
  }

  if (!session) {
    return (
      <p className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 px-4 py-8 text-center text-sm text-stone-500">
        ไม่พบรอบสั่งซื้อนี้ หรือคุณไม่มีสิทธิ์เข้าถึง
      </p>
    );
  }

  const coverageEndDay = session.coverage_start_day + session.coverage_days - 1;

  return (
    <div className="flex flex-col gap-5" aria-label="รายการใบสั่งซื้อต่อซัพพลายเออร์">
      {/* Session header */}
      <header className="flex flex-col gap-3 rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-lg font-bold text-stone-800">
              รอบสั่งซื้อ · <span className="font-mono">{session.site_code}</span>
            </h2>
            <span className="text-xs text-stone-400">
              สร้างโดย {session.generated_by} · {formatDateTime(session.generated_at)}
            </span>
          </div>
          <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-600">
            โมเดลพยากรณ์ {session.forecast_model_version}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-400">
              วันเริ่มต้น
            </dt>
            <dd className="font-mono text-sm text-stone-700">
              วันที่ {session.coverage_start_day}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-400">
              จำนวนวัน
            </dt>
            <dd className="font-mono text-sm text-stone-700">{session.coverage_days}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-400">
              ครอบคลุมถึง
            </dt>
            <dd className="font-mono text-sm text-stone-700">วันที่ {coverageEndDay}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-400">
              ใบสั่งซื้อ
            </dt>
            <dd className="font-mono text-sm text-stone-700">
              {purchaseOrders.length} ซัพพลายเออร์
            </dd>
          </div>
        </dl>
      </header>

      {/* Generation gaps (renders nothing when both empty) */}
      <UnmappedItemsNotice
        unmappedItems={session.unmapped_items}
        unsuppliableIngredients={session.unsuppliable_ingredients}
      />

      {/* One card per supplier PO */}
      {purchaseOrders.length === 0 ? (
        <p className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 px-4 py-8 text-center text-sm text-stone-500">
          รอบนี้ไม่มีใบสั่งซื้อ — ไม่มีวัตถุดิบที่มีความต้องการสุทธิเป็นบวก
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {purchaseOrders.map((po) => (
            <PurchaseOrderCard key={po.id} purchaseOrder={po} sessionId={sessionId} />
          ))}
        </div>
      )}
    </div>
  );
}
