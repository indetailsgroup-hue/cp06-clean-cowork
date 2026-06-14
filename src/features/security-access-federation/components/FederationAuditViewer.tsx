// src/features/security-access-federation/components/FederationAuditViewer.tsx
// Paginated, filterable federation audit log with before/after JSON diff display
// Validates: Requirements 9.3, 11.3

import { useState } from 'react';
import { useFederationAudit } from '../hooks/useFederationAudit';
import type {
  FederationAuditEntry,
  FederationEventType,
  RoleKey,
} from '../types/federation';

// ===== Constants =====

const EVENT_TYPE_OPTIONS: { value: '' | FederationEventType; label: string }[] = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'grant_requested', label: 'Grant Requested' },
  { value: 'grant_approved', label: 'Grant Approved' },
  { value: 'grant_rejected', label: 'Grant Rejected' },
  { value: 'grant_created', label: 'Grant Created' },
  { value: 'grant_revoked', label: 'Grant Revoked' },
  { value: 'grant_reactivated', label: 'Grant Reactivated' },
  { value: 'capability_changed', label: 'Capability Changed' },
  { value: 'review_opened', label: 'Review Opened' },
  { value: 'review_decision_recorded', label: 'Review Decision Recorded' },
  { value: 'review_completed', label: 'Review Completed' },
  { value: 'projection_recomputed', label: 'Projection Recomputed' },
  { value: 'projection_failed', label: 'Projection Failed' },
  { value: 'site_flagged_for_review', label: 'Site Flagged For Review' },
];

const ROLE_OPTIONS: { value: '' | RoleKey; label: string }[] = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'admin', label: 'Admin' },
  { value: 'operations', label: 'Operations' },
  { value: 'finance', label: 'Finance' },
  { value: 'executive_owner', label: 'Executive Owner' },
  { value: 'branch_manager', label: 'Branch Manager' },
  { value: 'branch_operator', label: 'Branch Operator' },
  { value: 'security_admin', label: 'Security Admin' },
];

const EVENT_BADGE_STYLES: Record<FederationEventType, string> = {
  grant_requested: 'bg-amber-50 text-amber-700 border-amber-200',
  grant_approved: 'bg-green-50 text-green-700 border-green-200',
  grant_rejected: 'bg-red-50 text-red-700 border-red-200',
  grant_created: 'bg-green-50 text-green-700 border-green-200',
  grant_revoked: 'bg-red-50 text-red-700 border-red-200',
  grant_reactivated: 'bg-blue-50 text-blue-700 border-blue-200',
  capability_changed: 'bg-blue-50 text-blue-700 border-blue-200',
  review_opened: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  review_decision_recorded: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  review_completed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  projection_recomputed: 'bg-stone-50 text-stone-700 border-stone-200',
  projection_failed: 'bg-red-50 text-red-700 border-red-200',
  site_flagged_for_review: 'bg-amber-50 text-amber-700 border-amber-200',
};

const EVENT_LABELS: Record<FederationEventType, string> = {
  grant_requested: 'ขอสิทธิ์',
  grant_approved: 'อนุมัติสิทธิ์',
  grant_rejected: 'ปฏิเสธคำขอ',
  grant_created: 'สร้างสิทธิ์',
  grant_revoked: 'เพิกถอนสิทธิ์',
  grant_reactivated: 'เปิดใช้สิทธิ์อีกครั้ง',
  capability_changed: 'แก้ไข Capability',
  review_opened: 'เปิดรอบทบทวน',
  review_decision_recorded: 'บันทึกผลทบทวน',
  review_completed: 'ปิดรอบทบทวน',
  projection_recomputed: 'คำนวณ Projection',
  projection_failed: 'Projection ล้มเหลว',
  site_flagged_for_review: 'ติดธงสาขาเพื่อทบทวน',
};

// ===== Helper Functions =====

function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleString('th-TH', {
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

function eventLabel(eventType: FederationEventType): string {
  return EVENT_LABELS[eventType] ?? eventType;
}

function eventBadgeStyle(eventType: FederationEventType): string {
  return EVENT_BADGE_STYLES[eventType] ?? 'bg-stone-50 text-stone-700 border-stone-200';
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

// Collect the union of keys present in before/after states so we can show a
// field-by-field diff even when one side is null.
function diffKeys(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): string[] {
  const keys = new Set<string>();
  if (before) Object.keys(before).forEach((k) => keys.add(k));
  if (after) Object.keys(after).forEach((k) => keys.add(k));
  return Array.from(keys).sort();
}

function summarizeEntry(entry: FederationAuditEntry): string {
  const before = entry.before_state;
  const after = entry.after_state;
  if (!before && !after) return '—';
  const keys = diffKeys(before, after);
  if (keys.length === 0) return '—';
  if (keys.length <= 2) return keys.join(', ');
  return `${keys.slice(0, 2).join(', ')} (+${keys.length - 2})`;
}

// ===== Sub-Components =====

interface BeforeAfterDiffProps {
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  detail: Record<string, unknown>;
}

function BeforeAfterDiff({ before, after, detail }: BeforeAfterDiffProps) {
  const keys = diffKeys(before, after);

  return (
    <div className="space-y-3">
      {keys.length === 0 ? (
        <p className="text-sm text-stone-500 italic">ไม่มีข้อมูลสถานะก่อน/หลัง</p>
      ) : (
        <div className="space-y-1.5">
          {keys.map((field) => {
            const oldVal = before ? before[field] : undefined;
            const newVal = after ? after[field] : undefined;
            const changed = formatValue(oldVal) !== formatValue(newVal);
            return (
              <div key={field} className="flex items-start gap-2 text-sm">
                <span className="font-mono text-stone-700 font-medium min-w-[140px] shrink-0">
                  {field}:
                </span>
                {before ? (
                  <span className={changed ? 'text-red-600 line-through' : 'text-stone-500'}>
                    {formatValue(oldVal)}
                  </span>
                ) : (
                  <span className="text-stone-400 italic">—</span>
                )}
                <span className="text-stone-400" aria-hidden="true">
                  →
                </span>
                {after ? (
                  <span className={changed ? 'text-green-700' : 'text-stone-500'}>
                    {formatValue(newVal)}
                  </span>
                ) : (
                  <span className="text-stone-400 italic">—</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {detail && Object.keys(detail).length > 0 && (
        <div>
          <p className="text-xs font-medium text-stone-500 mb-1">รายละเอียดเพิ่มเติม (detail)</p>
          <pre className="text-xs bg-white border border-stone-200 rounded-lg p-2 overflow-x-auto text-stone-700">
            {JSON.stringify(detail, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

interface AuditRowProps {
  entry: FederationAuditEntry;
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
        <td className="py-3 pr-4 text-stone-700 text-xs font-mono">
          {entry.principal_id ?? '—'}
        </td>
        <td className="py-3 pr-4 text-stone-700 text-xs">{entry.role_key ?? '—'}</td>
        <td className="py-3 pr-4 text-stone-700 text-xs font-mono">{entry.site_code ?? '—'}</td>
        <td className="py-3 pr-4 text-stone-600 text-xs">{entry.performed_by}</td>
        <td className="py-3 pr-4">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'ซ่อน' : 'ดู'}รายละเอียดการเปลี่ยนแปลง`}
            className="text-xs text-[#2D5A27] hover:text-[#1e3d1a] font-medium transition-colors flex items-center gap-1"
          >
            <span
              className={`inline-block transition-transform ${isExpanded ? 'rotate-90' : ''}`}
              aria-hidden="true"
            >
              ▶
            </span>
            {summarizeEntry(entry)}
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr className="border-b border-stone-100 bg-stone-50/50">
          <td colSpan={7} className="px-4 py-3">
            <BeforeAfterDiff
              before={entry.before_state}
              after={entry.after_state}
              detail={entry.detail}
            />
          </td>
        </tr>
      )}
    </>
  );
}

// ===== Main Component =====

export function FederationAuditViewer() {
  const [page, setPage] = useState(1);
  const [eventType, setEventType] = useState<'' | FederationEventType>('');
  const [principalId, setPrincipalId] = useState('');
  const [roleKey, setRoleKey] = useState<'' | RoleKey>('');
  const [siteCode, setSiteCode] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const pageSize = 20;

  const { data, isLoading, isError, error } = useFederationAudit({
    page,
    page_size: pageSize,
    event_type: eventType || undefined,
    principal_id: principalId || undefined,
    role_key: roleKey || undefined,
    site_code: siteCode || undefined,
    performed_by: performedBy || undefined,
    performed_at_start: dateStart || undefined,
    performed_at_end: dateEnd || undefined,
  });

  function handleFilterChange() {
    setPage(1);
  }

  function toggleRow(id: string) {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const totalPages = data ? Math.ceil(data.total_count / pageSize) : 0;

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">
        ประวัติการเปลี่ยนแปลงสิทธิ์ (Federation Audit Trail)
      </h2>

      {/* Filters */}
      <fieldset className="mb-4">
        <legend className="sr-only">ตัวกรองประวัติการเปลี่ยนแปลงสิทธิ์</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Event Type Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-event-type"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ประเภทเหตุการณ์
            </label>
            <select
              id="fed-audit-filter-event-type"
              value={eventType}
              onChange={(e) => {
                setEventType(e.target.value as '' | FederationEventType);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            >
              {EVENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Role Key Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-role-key"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              บทบาท
            </label>
            <select
              id="fed-audit-filter-role-key"
              value={roleKey}
              onChange={(e) => {
                setRoleKey(e.target.value as '' | RoleKey);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Principal ID Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-principal-id"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              Principal ID
            </label>
            <input
              id="fed-audit-filter-principal-id"
              type="text"
              placeholder="UUID..."
              value={principalId}
              onChange={(e) => {
                setPrincipalId(e.target.value);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Site Code Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-site-code"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              รหัสสาขา (Site Code)
            </label>
            <input
              id="fed-audit-filter-site-code"
              type="text"
              placeholder="Site code..."
              value={siteCode}
              onChange={(e) => {
                setSiteCode(e.target.value);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Performed By Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-performed-by"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ผู้ดำเนินการ
            </label>
            <input
              id="fed-audit-filter-performed-by"
              type="text"
              placeholder="User ID..."
              value={performedBy}
              onChange={(e) => {
                setPerformedBy(e.target.value);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Date Start Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-date-start"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ตั้งแต่วันที่
            </label>
            <input
              id="fed-audit-filter-date-start"
              type="date"
              value={dateStart}
              onChange={(e) => {
                setDateStart(e.target.value);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>

          {/* Date End Filter */}
          <div>
            <label
              htmlFor="fed-audit-filter-date-end"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ถึงวันที่
            </label>
            <input
              id="fed-audit-filter-date-end"
              type="date"
              value={dateEnd}
              onChange={(e) => {
                setDateEnd(e.target.value);
                handleFilterChange();
              }}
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
      {data && !isLoading && (
        <>
          {data.data.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              ไม่พบประวัติการเปลี่ยนแปลงที่ตรงกับตัวกรอง
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-sm"
                aria-label="ตารางประวัติการเปลี่ยนแปลงสิทธิ์"
              >
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">วันเวลา</th>
                    <th className="pb-3 pr-4 font-medium">เหตุการณ์</th>
                    <th className="pb-3 pr-4 font-medium">Principal</th>
                    <th className="pb-3 pr-4 font-medium">บทบาท</th>
                    <th className="pb-3 pr-4 font-medium">สาขา</th>
                    <th className="pb-3 pr-4 font-medium">ผู้ดำเนินการ</th>
                    <th className="pb-3 font-medium">การเปลี่ยนแปลง</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((entry) => (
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

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <nav
              className="flex items-center justify-between mt-4 pt-4 border-t border-stone-100"
              aria-label="การแบ่งหน้า"
            >
              <p className="text-sm text-stone-500">
                แสดง {(page - 1) * pageSize + 1}–
                {Math.min(page * pageSize, data.total_count)} จาก {data.total_count} รายการ
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  aria-label="หน้าก่อนหน้า"
                  className="px-3 py-1.5 text-sm border border-stone-200 rounded-lg hover:bg-stone-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  ก่อนหน้า
                </button>
                <span className="px-3 py-1.5 text-sm text-stone-600">
                  หน้า {page} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  aria-label="หน้าถัดไป"
                  className="px-3 py-1.5 text-sm border border-stone-200 rounded-lg hover:bg-stone-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  ถัดไป
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
