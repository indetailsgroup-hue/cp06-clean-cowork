// src/features/ai-predictive-ordering/components/POAuditViewer.tsx
// Filterable, RLS-scoped purchase-order audit trail. Reads the append-only
// po_audit_log via usePoAudit(filters) (get_po_audit, SECURITY INVOKER) which
// returns only entries for sites the caller may see. Filters by event_type,
// site_code, performed_by, and a performed_at date range (from/to). Each entry
// shows event_type, performed_by, performed_at, site_code, and the
// before_state / after_state JSON (formatted in <pre>).
// Validates: Requirements 14.1, 14.3, 14.5

import { useMemo, useState } from 'react';
import { usePoAudit, type PoAuditFilters } from '../hooks/usePoAudit';
import type { PoAuditEntry, PoEventType } from '../types/ordering';

// ===== Constants =====

const EVENT_TYPE_OPTIONS: { value: '' | PoEventType; label: string }[] = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'session_generated', label: 'สร้างรอบสั่งซื้อ (Session Generated)' },
  { value: 'on_hand_adjusted', label: 'ปรับยอดคงเหลือ (On-Hand Adjusted)' },
  { value: 'override_set', label: 'ตั้งค่าปรับจำนวน (Override Set)' },
  { value: 'override_removed', label: 'ยกเลิกค่าปรับจำนวน (Override Removed)' },
  { value: 'status_transitioned', label: 'เปลี่ยนสถานะ (Status Transitioned)' },
  { value: 'po_submitted', label: 'ส่งใบสั่งซื้อ (PO Submitted)' },
];

const EVENT_BADGE_STYLES: Record<PoEventType, string> = {
  session_generated: 'bg-green-50 text-green-700 border-green-200',
  on_hand_adjusted: 'bg-amber-50 text-amber-700 border-amber-200',
  override_set: 'bg-blue-50 text-blue-700 border-blue-200',
  override_removed: 'bg-stone-50 text-stone-700 border-stone-200',
  status_transitioned: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  po_submitted: 'bg-purple-50 text-purple-700 border-purple-200',
};

const EVENT_LABELS: Record<PoEventType, string> = {
  session_generated: 'สร้างรอบสั่งซื้อ',
  on_hand_adjusted: 'ปรับยอดคงเหลือ',
  override_set: 'ตั้งค่าปรับจำนวน',
  override_removed: 'ยกเลิกค่าปรับจำนวน',
  status_transitioned: 'เปลี่ยนสถานะ',
  po_submitted: 'ส่งใบสั่งซื้อ',
};

// ===== Helpers =====

function formatDateTime(isoString: string): string {
  try {
    return new Date(isoString).toLocaleString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function eventLabel(eventType: PoEventType): string {
  return EVENT_LABELS[eventType] ?? eventType;
}

function eventBadgeStyle(eventType: PoEventType): string {
  return EVENT_BADGE_STYLES[eventType] ?? 'bg-stone-50 text-stone-700 border-stone-200';
}

function formatState(state: unknown): string {
  if (state === null || state === undefined) return '—';
  try {
    return JSON.stringify(state, null, 2);
  } catch {
    return String(state);
  }
}

// `date` inputs give YYYY-MM-DD; normalise the upper bound to end-of-day so a
// single-day range is inclusive of that whole day.
function toRangeIso(value: string, endOfDay: boolean): string | undefined {
  if (!value) return undefined;
  return endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`;
}

// ===== Sub-Components =====

interface AuditRowProps {
  entry: PoAuditEntry;
  isExpanded: boolean;
  onToggle: () => void;
}

function AuditRow({ entry, isExpanded, onToggle }: AuditRowProps) {
  return (
    <>
      <tr className="border-b border-stone-100 hover:bg-stone-50 transition-colors">
        <td className="py-3 pr-4 text-stone-600 text-xs whitespace-nowrap">
          {formatDateTime(entry.performed_at)}
        </td>
        <td className="py-3 pr-4">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${eventBadgeStyle(entry.event_type)}`}
          >
            {eventLabel(entry.event_type)}
          </span>
        </td>
        <td className="py-3 pr-4 text-stone-700 text-xs font-mono">{entry.site_code}</td>
        <td className="py-3 pr-4 text-stone-600 text-xs font-mono">{entry.performed_by}</td>
        <td className="py-3 pr-4">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'ซ่อน' : 'ดู'}สถานะก่อน/หลังของรายการนี้`}
            className="text-xs text-[#2D5A27] hover:text-[#1e3d1a] font-medium transition-colors flex items-center gap-1"
          >
            <span
              className={`inline-block transition-transform ${isExpanded ? 'rotate-90' : ''}`}
              aria-hidden="true"
            >
              ▶
            </span>
            {isExpanded ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียด'}
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr className="border-b border-stone-100 bg-stone-50/50">
          <td colSpan={5} className="px-4 py-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-stone-500 mb-1">สถานะก่อน (before_state)</p>
                <pre className="text-xs bg-white border border-stone-200 rounded-lg p-2 overflow-x-auto text-stone-700">
                  {formatState(entry.before_state)}
                </pre>
              </div>
              <div>
                <p className="text-xs font-medium text-stone-500 mb-1">สถานะหลัง (after_state)</p>
                <pre className="text-xs bg-white border border-stone-200 rounded-lg p-2 overflow-x-auto text-stone-700">
                  {formatState(entry.after_state)}
                </pre>
              </div>
            </div>
            {entry.detail !== null && entry.detail !== undefined && (
              <div className="mt-3">
                <p className="text-xs font-medium text-stone-500 mb-1">
                  รายละเอียดเพิ่มเติม (detail)
                </p>
                <pre className="text-xs bg-white border border-stone-200 rounded-lg p-2 overflow-x-auto text-stone-700">
                  {formatState(entry.detail)}
                </pre>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

// ===== Main Component =====

export function POAuditViewer() {
  const [eventType, setEventType] = useState<'' | PoEventType>('');
  const [siteCode, setSiteCode] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const filters: PoAuditFilters = useMemo(
    () => ({
      event_type: eventType || undefined,
      site_code: siteCode.trim() || undefined,
      performed_by: performedBy.trim() || undefined,
      from: toRangeIso(dateStart, false),
      to: toRangeIso(dateEnd, true),
    }),
    [eventType, siteCode, performedBy, dateStart, dateEnd],
  );

  const { data, isLoading, isError, error } = usePoAudit(filters);

  function toggleRow(id: string) {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const entries = data ?? [];

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">
        ประวัติการสั่งซื้อ (Purchase Order Audit Trail)
      </h2>

      {/* Filters */}
      <fieldset className="mb-4">
        <legend className="sr-only">ตัวกรองประวัติการสั่งซื้อ</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Event Type */}
          <div>
            <label
              htmlFor="po-audit-filter-event-type"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ประเภทเหตุการณ์
            </label>
            <select
              id="po-audit-filter-event-type"
              value={eventType}
              onChange={(e) => setEventType(e.target.value as '' | PoEventType)}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            >
              {EVENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Site Code */}
          <div>
            <label
              htmlFor="po-audit-filter-site-code"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              รหัสสาขา (Site Code)
            </label>
            <input
              id="po-audit-filter-site-code"
              type="text"
              placeholder="เช่น BKK-SILOM-01"
              value={siteCode}
              onChange={(e) => setSiteCode(e.target.value)}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Performed By */}
          <div>
            <label
              htmlFor="po-audit-filter-performed-by"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ผู้ดำเนินการ
            </label>
            <input
              id="po-audit-filter-performed-by"
              type="text"
              placeholder="User ID..."
              value={performedBy}
              onChange={(e) => setPerformedBy(e.target.value)}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Date Start */}
          <div>
            <label
              htmlFor="po-audit-filter-date-start"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ตั้งแต่วันที่
            </label>
            <input
              id="po-audit-filter-date-start"
              type="date"
              value={dateStart}
              onChange={(e) => setDateStart(e.target.value)}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Date End */}
          <div>
            <label
              htmlFor="po-audit-filter-date-end"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ถึงวันที่
            </label>
            <input
              id="po-audit-filter-date-end"
              type="date"
              value={dateEnd}
              onChange={(e) => setDateEnd(e.target.value)}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>
        </div>
      </fieldset>

      {/* Loading State */}
      {isLoading && (
        <div className="text-center py-8 text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {/* Error State */}
      {isError && (
        <div className="text-center py-8 text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {/* Table */}
      {!isLoading && !isError && (
        <>
          {entries.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              ไม่พบประวัติที่ตรงกับตัวกรอง
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="ตารางประวัติการสั่งซื้อ">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">วันเวลา</th>
                    <th className="pb-3 pr-4 font-medium">เหตุการณ์</th>
                    <th className="pb-3 pr-4 font-medium">สาขา</th>
                    <th className="pb-3 pr-4 font-medium">ผู้ดำเนินการ</th>
                    <th className="pb-3 font-medium">รายละเอียด</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <AuditRow
                      key={entry.id}
                      entry={entry}
                      isExpanded={expandedRows.has(entry.id)}
                      onToggle={() => toggleRow(entry.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
