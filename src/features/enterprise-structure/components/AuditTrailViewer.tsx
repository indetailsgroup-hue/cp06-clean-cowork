// src/features/enterprise-structure/components/AuditTrailViewer.tsx
// Paginated audit trail viewer with filters and JSON diff display
// Validates: Requirements 11.1, 11.3, 11.5

import { useState } from 'react';
import { useEnterpriseAuditTrail } from '../hooks/useEnterpriseAuditTrail';
import type { AuditActionType, EnterpriseAuditEntry } from '../types/enterprise';

// ===== Constants =====

const ENTITY_TYPE_OPTIONS = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'company', label: 'Company' },
  { value: 'brand', label: 'Brand' },
  { value: 'location', label: 'Location' },
  { value: 'kitchen_node', label: 'Kitchen Node' },
  { value: 'brand_location_assignment', label: 'Brand-Location Assignment' },
  { value: 'cost_center', label: 'Cost Center' },
  { value: 'profit_center', label: 'Profit Center' },
] as const;

const ACTION_TYPE_OPTIONS = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'created', label: 'Created' },
  { value: 'updated', label: 'Updated' },
  { value: 'deactivated', label: 'Deactivated' },
] as const;

const ACTION_BADGE_STYLES: Record<AuditActionType, string> = {
  created: 'bg-green-50 text-green-700 border-green-200',
  updated: 'bg-blue-50 text-blue-700 border-blue-200',
  deactivated: 'bg-red-50 text-red-700 border-red-200',
};

const ACTION_LABELS: Record<AuditActionType, string> = {
  created: 'สร้าง',
  updated: 'แก้ไข',
  deactivated: 'ปิดใช้งาน',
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

function formatChangedFieldsSummary(
  changedFields: Record<string, { old: unknown; new: unknown }>,
): string {
  const keys = Object.keys(changedFields);
  if (keys.length === 0) return '—';
  if (keys.length <= 2) return keys.join(', ');
  return `${keys.slice(0, 2).join(', ')} (+${keys.length - 2})`;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

// ===== Sub-Components =====

interface ChangedFieldsDiffProps {
  changedFields: Record<string, { old: unknown; new: unknown }>;
}

function ChangedFieldsDiff({ changedFields }: ChangedFieldsDiffProps) {
  const entries = Object.entries(changedFields);

  if (entries.length === 0) {
    return <p className="text-sm text-stone-500 italic">ไม่มีข้อมูลการเปลี่ยนแปลง</p>;
  }

  return (
    <div className="space-y-1.5">
      {entries.map(([field, diff]) => (
        <div key={field} className="flex items-start gap-2 text-sm">
          <span className="font-mono text-stone-700 font-medium min-w-[120px] shrink-0">
            {field}:
          </span>
          <span className="text-red-600 line-through">{formatValue(diff.old)}</span>
          <span className="text-stone-400">→</span>
          <span className="text-green-700">{formatValue(diff.new)}</span>
        </div>
      ))}
    </div>
  );
}

// ===== Expandable Row =====

interface AuditRowProps {
  entry: EnterpriseAuditEntry;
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
        <td className="py-3 pr-4 text-stone-700 text-xs font-medium">
          {entry.entity_type}
        </td>
        <td className="py-3 pr-4">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${ACTION_BADGE_STYLES[entry.action_type]}`}
          >
            {ACTION_LABELS[entry.action_type]}
          </span>
        </td>
        <td className="py-3 pr-4 text-stone-600 text-xs">
          {entry.performed_by}
        </td>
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
            {formatChangedFieldsSummary(entry.changed_fields)}
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr className="border-b border-stone-100 bg-stone-50/50">
          <td colSpan={5} className="px-4 py-3">
            <ChangedFieldsDiff changedFields={entry.changed_fields} />
          </td>
        </tr>
      )}
    </>
  );
}

// ===== Main Component =====

export function AuditTrailViewer() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [actionType, setActionType] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const pageSize = 20;

  const { data, isLoading, isError, error } = useEnterpriseAuditTrail({
    page,
    page_size: pageSize,
    entity_type: entityType || undefined,
    action_type: (actionType as AuditActionType) || undefined,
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
      <h2 className="text-lg font-bold text-stone-800 mb-4">ประวัติการเปลี่ยนแปลง (Audit Trail)</h2>

      {/* Filters */}
      <fieldset className="mb-4">
        <legend className="sr-only">ตัวกรองประวัติการเปลี่ยนแปลง</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Entity Type Filter */}
          <div>
            <label
              htmlFor="audit-filter-entity-type"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ประเภท Entity
            </label>
            <select
              id="audit-filter-entity-type"
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            >
              {ENTITY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Action Type Filter */}
          <div>
            <label
              htmlFor="audit-filter-action-type"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ประเภทการกระทำ
            </label>
            <select
              id="audit-filter-action-type"
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                handleFilterChange();
              }}
              className="w-full border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            >
              {ACTION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Performed By Filter */}
          <div>
            <label
              htmlFor="audit-filter-performed-by"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ผู้ดำเนินการ
            </label>
            <input
              id="audit-filter-performed-by"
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
              htmlFor="audit-filter-date-start"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ตั้งแต่วันที่
            </label>
            <input
              id="audit-filter-date-start"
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
              htmlFor="audit-filter-date-end"
              className="block text-xs font-medium text-stone-600 mb-1"
            >
              ถึงวันที่
            </label>
            <input
              id="audit-filter-date-end"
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
              <table className="w-full text-sm" aria-label="ตารางประวัติการเปลี่ยนแปลง">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">วันเวลา</th>
                    <th className="pb-3 pr-4 font-medium">ประเภท Entity</th>
                    <th className="pb-3 pr-4 font-medium">การกระทำ</th>
                    <th className="pb-3 pr-4 font-medium">ผู้ดำเนินการ</th>
                    <th className="pb-3 font-medium">ข้อมูลที่เปลี่ยนแปลง</th>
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
