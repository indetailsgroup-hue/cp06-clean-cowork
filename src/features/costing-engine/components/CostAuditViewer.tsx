// src/features/costing-engine/components/CostAuditViewer.tsx
// Filterable, RLS-scoped Cost_Audit_Log viewer (A14). Reads the append-only audit trail
// via useCostAudit (get_cost_audit — every cost calculation, posting, CostRate creation,
// and retroactive adjustment/approval is recorded with event_type, entity_ref, brand/site,
// provenance, performed_by, performed_at). Every filter (event_type, entity, brand_scope,
// site_code, performed_by, date range) is optional and applied on submit; an unset filter
// leaves that dimension unconstrained. The RPC is SECURITY INVOKER + RLS-scoped so the
// caller only ever sees entries for the brands/sites they may read (Req 9.1, 10.2).
// Validates: Requirements 9.1

import { useState } from 'react';
import { useCostAudit, type CostAuditFilters } from '../hooks/useCostAudit';
import type { CostAuditEntry } from '../types/costing';

// Human-readable labels for the known cost_event_type enum values (Req 9.1).
const EVENT_TYPE_LABELS: Record<string, string> = {
  cost_rate_created: 'สร้างอัตราต้นทุน',
  cost_rate_retired: 'ปลดอัตราต้นทุน',
  actual_price_set: 'บันทึกราคาซื้อจริง',
  standard_cost_computed: 'คำนวณต้นทุนมาตรฐาน',
  actual_cost_computed: 'คำนวณต้นทุนจริง',
  batch_cost_computed: 'คำนวณต้นทุนแบตช์',
  snapshot_posted: 'เผยแพร่สแนปช็อต',
  variance_computed: 'คำนวณส่วนต่าง',
  retro_adjustment_created: 'สร้างรายการปรับปรุงย้อนหลัง',
  retro_adjustment_approved: 'อนุมัติรายการปรับปรุงย้อนหลัง',
};

const EVENT_TYPE_OPTIONS = Object.keys(EVENT_TYPE_LABELS);

function eventLabel(eventType: string): string {
  return EVENT_TYPE_LABELS[eventType] ?? eventType;
}

// ===== Sub-component: a single audit entry =====

function AuditRow({ entry }: { entry: CostAuditEntry }) {
  const hasProvenance = Object.keys(entry.provenance).length > 0;
  const hasDetail = Object.keys(entry.detail).length > 0;

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-xs font-medium text-stone-700">
          {eventLabel(entry.event_type)}
        </span>
        <span className="font-mono text-xs text-stone-400">{entry.performed_at}</span>
      </div>

      <dl className="grid grid-cols-1 gap-1 text-xs text-stone-500 sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">Entity</dt>
          <dd className="truncate font-mono">{entry.entity_ref}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">ดำเนินการโดย</dt>
          <dd className="truncate font-mono">{entry.performed_by}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-stone-400">Brand_Scope</dt>
          <dd className="truncate font-mono">{entry.brand_scope}</dd>
        </div>
        {entry.site_code && (
          <div className="flex justify-between gap-2">
            <dt className="text-stone-400">Site_Code</dt>
            <dd className="font-mono">{entry.site_code}</dd>
          </div>
        )}
      </dl>

      {(hasProvenance || hasDetail) && (
        <div className="flex flex-col gap-1.5 border-t border-stone-100 pt-2">
          {hasProvenance && (
            <details className="text-xs text-stone-500">
              <summary className="cursor-pointer font-semibold text-stone-700">
                ที่มา (Provenance)
              </summary>
              <pre className="mt-1 overflow-x-auto rounded-lg border border-stone-100 bg-white p-2 font-mono text-[11px] text-stone-600">
                {JSON.stringify(entry.provenance, null, 2)}
              </pre>
            </details>
          )}
          {hasDetail && (
            <details className="text-xs text-stone-500">
              <summary className="cursor-pointer font-semibold text-stone-700">
                รายละเอียด (Detail)
              </summary>
              <pre className="mt-1 overflow-x-auto rounded-lg border border-stone-100 bg-white p-2 font-mono text-[11px] text-stone-600">
                {JSON.stringify(entry.detail, null, 2)}
              </pre>
            </details>
          )}
        </div>
      )}
    </li>
  );
}

// ===== Main component =====

interface CostAuditViewerProps {
  /** Optional initial Brand_Scope to pre-fill the brand filter. */
  initialBrandScope?: string;
}

export function CostAuditViewer({ initialBrandScope = '' }: CostAuditViewerProps) {
  // Filter inputs (all optional).
  const [eventType, setEventType] = useState('');
  const [entityRef, setEntityRef] = useState('');
  const [brandScope, setBrandScope] = useState(initialBrandScope);
  const [siteCode, setSiteCode] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // The filters actually driving the query (committed on submit).
  const [filters, setFilters] = useState<CostAuditFilters>({});

  const query = useCostAudit(filters);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    // Build a filter object containing only the dimensions the operator constrained;
    // an unset filter is omitted so the RPC leaves that dimension unconstrained.
    const next: CostAuditFilters = {};
    if (eventType.trim().length > 0) next.event_type = eventType.trim();
    if (entityRef.trim().length > 0) next.entity_ref = entityRef.trim();
    if (brandScope.trim().length > 0) next.brand_scope = brandScope.trim();
    if (siteCode.trim().length > 0) next.site_code = siteCode.trim();
    if (performedBy.trim().length > 0) next.performed_by = performedBy.trim();
    if (from.trim().length > 0) next.from = new Date(from).toISOString();
    if (to.trim().length > 0) next.to = new Date(to).toISOString();
    setFilters(next);
  };

  const onReset = () => {
    setEventType('');
    setEntityRef('');
    setBrandScope('');
    setSiteCode('');
    setPerformedBy('');
    setFrom('');
    setTo('');
    setFilters({});
  };

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  const entries = query.data ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        บันทึกตรวจสอบต้นทุน (Cost Audit Trail)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        บันทึกแบบผนวกอย่างเดียวของทุกการคำนวณ การเผยแพร่ และการปรับปรุงย้อนหลัง — กรองได้ตามประเภทเหตุการณ์
        เอนทิตี แบรนด์ สาขา ผู้ดำเนินการ และช่วงเวลา (ขอบเขตการมองเห็นถูกจำกัดด้วย RLS)
      </p>

      <form
        onSubmit={onSubmit}
        className="mb-5 flex flex-col gap-4"
        aria-label="ตัวกรองบันทึกตรวจสอบต้นทุน"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-event-type" className="text-xs font-medium text-stone-700">
              ประเภทเหตุการณ์ (Event type)
            </label>
            <select
              id="audit-event-type"
              value={eventType}
              onChange={(event) => setEventType(event.target.value)}
              className={inputClass}
            >
              <option value="">ทั้งหมด (All)</option>
              {EVENT_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {eventLabel(value)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-entity" className="text-xs font-medium text-stone-700">
              Entity ref
            </label>
            <input
              id="audit-entity"
              type="text"
              value={entityRef}
              onChange={(event) => setEntityRef(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-performed-by" className="text-xs font-medium text-stone-700">
              ผู้ดำเนินการ (Performed by)
            </label>
            <input
              id="audit-performed-by"
              type="text"
              value={performedBy}
              onChange={(event) => setPerformedBy(event.target.value)}
              placeholder="actor id"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-brand" className="text-xs font-medium text-stone-700">
              Brand_Scope
            </label>
            <input
              id="audit-brand"
              type="text"
              value={brandScope}
              onChange={(event) => setBrandScope(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-site" className="text-xs font-medium text-stone-700">
              Site_Code
            </label>
            <input
              id="audit-site"
              type="text"
              value={siteCode}
              onChange={(event) => setSiteCode(event.target.value)}
              placeholder="BKK-SILOM-01"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-from" className="text-xs font-medium text-stone-700">
              ตั้งแต่ (From)
            </label>
            <input
              id="audit-from"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-to" className="text-xs font-medium text-stone-700">
              ถึง (To)
            </label>
            <input
              id="audit-to"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl border border-stone-200 bg-white px-5 py-2 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-50"
          >
            ล้างตัวกรอง
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f]"
          >
            กรอง
          </button>
        </div>
      </form>

      {query.isLoading && (
        <div className="py-8 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดบันทึกตรวจสอบ...
        </div>
      )}

      {query.isError && (
        <div className="py-8 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {query.error?.message ?? 'ไม่สามารถโหลดบันทึกตรวจสอบได้'}
        </div>
      )}

      {!query.isLoading && !query.isError && entries.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">
          ไม่มีบันทึกตรวจสอบสำหรับเงื่อนไขนี้
        </div>
      )}

      {!query.isLoading && !query.isError && entries.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="รายการบันทึกตรวจสอบต้นทุน">
          {entries.map((entry) => (
            <AuditRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}
