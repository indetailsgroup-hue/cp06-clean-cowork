// src/features/channel-profitability/components/ProfitabilityAuditViewer.tsx
// Filterable, RLS-scoped Profitability_Audit_Log viewer (A15). Reads the append-only audit
// trail via useChannelProfitabilityAudit (get_channel_profitability_audit — every
// channel-revenue input creation/retirement, profitability computation, and snapshot posting
// is recorded with event_type, entity_ref, brand/site, channel, provenance, the A14
// basis source, performed_by, and performed_at). Every filter (event_type, entity,
// brand_scope, site_code, channel, performed_by, date range) is optional and applied on
// submit; an unset filter leaves that dimension unconstrained. The RPC is SECURITY INVOKER +
// RLS-scoped so the caller only ever sees entries for the brands/sites they may read.
//
// Each row surfaces the A14_Cost_Basis source (`a14_basis_source`) so every posted margin
// figure is traceable to the exact A14 RPC / snapshot + basis that produced it (Req 6.1, 6.3).
// Validates: Requirements 6.1

import { useState } from 'react';
import {
  useChannelProfitabilityAudit,
  type ChannelProfitabilityAuditFilters,
} from '../hooks/useChannelProfitabilityAudit';
import type {
  A14BasisSource,
  ChannelEventType,
  ChannelProfitabilityAuditEntry,
} from '../types/channelProfitability';

// Human-readable labels for the channel_event_type enum values (Req 6.1).
const EVENT_TYPE_LABELS: Record<ChannelEventType, string> = {
  channel_input_created: 'สร้างอินพุตช่องทาง',
  channel_input_retired: 'ปลดอินพุตช่องทาง',
  profitability_computed: 'คำนวณกำไรต่อช่องทาง',
  snapshot_posted: 'เผยแพร่สแนปช็อต',
};

const EVENT_TYPE_OPTIONS = Object.keys(EVENT_TYPE_LABELS) as ChannelEventType[];

function eventLabel(eventType: string): string {
  return EVENT_TYPE_LABELS[eventType as ChannelEventType] ?? eventType;
}

// Whether the a14_basis_source jsonb carries the structured A14BasisSource shape.
function hasA14BasisSource(
  source: A14BasisSource | Record<string, unknown>,
): source is A14BasisSource {
  return (
    typeof source === 'object' &&
    source !== null &&
    typeof (source as A14BasisSource).rpc === 'string'
  );
}

// ===== Sub-component: a single audit entry =====

function AuditRow({ entry }: { entry: ChannelProfitabilityAuditEntry }) {
  const provenance = entry.provenance ?? {};
  const hasProvenance = Object.keys(provenance).length > 0;
  const basisSource = entry.a14_basis_source ?? {};
  const hasBasisSource = Object.keys(basisSource).length > 0;
  const structuredBasis = hasA14BasisSource(basisSource) ? basisSource : null;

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
          <dt className="text-stone-400">ช่องทาง (Channel)</dt>
          <dd className="truncate font-mono">{entry.channel}</dd>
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

      {/* A14 cost-basis traceability (Req 6.3) — the exact A14 RPC / snapshot + basis. */}
      {structuredBasis && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs text-indigo-800">
          <span className="font-semibold">A14 Cost Basis:</span>
          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[0.65rem]">
            {structuredBasis.rpc}
          </span>
          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[0.65rem]">
            {structuredBasis.basis}
          </span>
          <span className="text-indigo-500">{structuredBasis.sales_type}</span>
          <span className="font-mono text-indigo-500">{structuredBasis.costing_date}</span>
        </div>
      )}

      {(hasProvenance || hasBasisSource) && (
        <div className="flex flex-col gap-1.5 border-t border-stone-100 pt-2">
          {hasProvenance && (
            <details className="text-xs text-stone-500">
              <summary className="cursor-pointer font-semibold text-stone-700">
                ที่มา (Provenance)
              </summary>
              <pre className="mt-1 overflow-x-auto rounded-lg border border-stone-100 bg-white p-2 font-mono text-[11px] text-stone-600">
                {JSON.stringify(provenance, null, 2)}
              </pre>
            </details>
          )}
          {hasBasisSource && (
            <details className="text-xs text-stone-500">
              <summary className="cursor-pointer font-semibold text-stone-700">
                แหล่งฐานต้นทุน A14 (A14 basis source)
              </summary>
              <pre className="mt-1 overflow-x-auto rounded-lg border border-stone-100 bg-white p-2 font-mono text-[11px] text-stone-600">
                {JSON.stringify(basisSource, null, 2)}
              </pre>
            </details>
          )}
        </div>
      )}
    </li>
  );
}

// ===== Main component =====

interface ProfitabilityAuditViewerProps {
  /** Optional initial Brand_Scope to pre-fill the brand filter. */
  initialBrandScope?: string;
}

export function ProfitabilityAuditViewer({
  initialBrandScope = '',
}: ProfitabilityAuditViewerProps) {
  // Filter inputs (all optional).
  const [eventType, setEventType] = useState('');
  const [entityRef, setEntityRef] = useState('');
  const [brandScope, setBrandScope] = useState(initialBrandScope);
  const [siteCode, setSiteCode] = useState('');
  const [channel, setChannel] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // The filters actually driving the query (committed on submit).
  const [filters, setFilters] = useState<ChannelProfitabilityAuditFilters>({});

  const query = useChannelProfitabilityAudit(filters);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    // Build a filter object containing only the dimensions the operator constrained; an
    // unset filter is omitted so the RPC leaves that dimension unconstrained.
    const next: ChannelProfitabilityAuditFilters = {};
    if (eventType.trim().length > 0) next.event_type = eventType.trim() as ChannelEventType;
    if (entityRef.trim().length > 0) next.entity_ref = entityRef.trim();
    if (brandScope.trim().length > 0) next.brand_scope = brandScope.trim();
    if (siteCode.trim().length > 0) next.site_code = siteCode.trim();
    if (channel.trim().length > 0) next.channel = channel.trim();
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
    setChannel('');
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
        บันทึกตรวจสอบกำไรต่อช่องทาง (Profitability Audit Trail)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        บันทึกแบบผนวกอย่างเดียวของทุกการสร้าง/ปลดอินพุตช่องทาง การคำนวณกำไร และการเผยแพร่สแนปช็อต —
        กรองได้ตามประเภทเหตุการณ์ เอนทิตี แบรนด์ สาขา ช่องทาง ผู้ดำเนินการ และช่วงเวลา
        (ขอบเขตการมองเห็นถูกจำกัดด้วย RLS) ทุกแถวแสดงแหล่งฐานต้นทุน A14 เพื่อการตรวจสอบย้อนกลับ
      </p>

      <form
        onSubmit={onSubmit}
        className="mb-5 flex flex-col gap-4"
        aria-label="ตัวกรองบันทึกตรวจสอบกำไรต่อช่องทาง"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-event-type" className="text-xs font-medium text-stone-700">
              ประเภทเหตุการณ์ (Event type)
            </label>
            <select
              id="cp-audit-event-type"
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
            <label htmlFor="cp-audit-entity" className="text-xs font-medium text-stone-700">
              Entity ref
            </label>
            <input
              id="cp-audit-entity"
              type="text"
              value={entityRef}
              onChange={(event) => setEntityRef(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-channel" className="text-xs font-medium text-stone-700">
              ช่องทาง (Channel id)
            </label>
            <input
              id="cp-audit-channel"
              type="text"
              value={channel}
              onChange={(event) => setChannel(event.target.value)}
              placeholder="delivery:grabfood"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-performed-by" className="text-xs font-medium text-stone-700">
              ผู้ดำเนินการ (Performed by)
            </label>
            <input
              id="cp-audit-performed-by"
              type="text"
              value={performedBy}
              onChange={(event) => setPerformedBy(event.target.value)}
              placeholder="actor id"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-brand" className="text-xs font-medium text-stone-700">
              Brand_Scope
            </label>
            <input
              id="cp-audit-brand"
              type="text"
              value={brandScope}
              onChange={(event) => setBrandScope(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-site" className="text-xs font-medium text-stone-700">
              Site_Code
            </label>
            <input
              id="cp-audit-site"
              type="text"
              value={siteCode}
              onChange={(event) => setSiteCode(event.target.value)}
              placeholder="BKK-SILOM-01"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-from" className="text-xs font-medium text-stone-700">
              ตั้งแต่ (From)
            </label>
            <input
              id="cp-audit-from"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cp-audit-to" className="text-xs font-medium text-stone-700">
              ถึง (To)
            </label>
            <input
              id="cp-audit-to"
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
        <ul className="flex flex-col gap-3" aria-label="รายการบันทึกตรวจสอบกำไรต่อช่องทาง">
          {entries.map((entry) => (
            <AuditRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}
