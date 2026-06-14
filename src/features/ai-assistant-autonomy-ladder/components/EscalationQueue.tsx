// src/features/ai-assistant-autonomy-ladder/components/EscalationQueue.tsx
// RLS-scoped escalation queue. Reads useEscalations(filters) (get_escalations,
// SECURITY INVOKER) — defaulting to open_only = true — and renders one card per
// escalation_record showing action_type, the failure reason, demoted_to_tier,
// escalated_to_role, site_code, created_at, and the resolved state. An open
// escalation (resolved_at = null) embeds the EscalationResolveControl for human
// resolution (no retroactive autonomous execution); a resolved escalation shows a
// resolved badge with its resolver / resolved_at instead. Handles the loading /
// empty / error states (mirrors AutonomousActionList / POAuditViewer).
// Validates: Requirements 5.4, 9.1, 11.2

import { useEscalations, type EscalationFilters } from '../hooks/useEscalations';
import type { AutonomyTier, EscalationRecord } from '../types/autonomy';
import { EscalationResolveControl } from './EscalationResolveControl';

interface EscalationQueueProps {
  /**
   * Optional filters forwarded to get_escalations. Any combination of site_code,
   * open_only, and a created_at range (from/to) may be set; when open_only is not
   * provided it defaults to true so the queue shows the actionable (unresolved)
   * escalations first. The RPC remains RLS-scoped regardless.
   */
  filters?: EscalationFilters;
}

// ===== Display constants =====

const TIER_LABELS: Record<AutonomyTier, string> = {
  L0_advisory: 'L0 · ให้คำแนะนำ',
  L1_propose: 'L1 · เสนอ',
  L2_auto_within_guardrail: 'L2 · อัตโนมัติในกรอบ',
  L3_auto_with_notify: 'L3 · อัตโนมัติพร้อมแจ้งเตือน',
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

function tierLabel(tier: AutonomyTier): string {
  return TIER_LABELS[tier] ?? tier;
}

// ===== Sub-component: a single escalation card =====

function EscalationCard({ record }: { record: EscalationRecord }) {
  const isOpen = record.resolved_at === null;

  return (
    <div
      className={`flex flex-col gap-3 rounded-[1.5rem] border bg-white p-5 shadow-sm ${
        isOpen ? 'border-amber-200' : 'border-stone-100'
      }`}
    >
      {/* Header: action identity + open/resolved badge */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold text-stone-800">{record.action_type}</span>
          <span className="font-mono text-xs text-stone-400">
            {record.escalated_to_role}
            {record.site_code ? ` · ${record.site_code}` : ''}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700"
            title="ลดระดับลงเป็น (demoted to)"
          >
            ลดระดับเป็น {tierLabel(record.demoted_to_tier)}
          </span>
          {isOpen ? (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              เปิดอยู่ (Open)
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">
              แก้ไขแล้ว (Resolved)
            </span>
          )}
        </div>
      </div>

      {/* Reason */}
      <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
        <p className="mb-1 text-xs font-medium text-stone-500">เหตุผล (Reason)</p>
        <p className="text-sm text-stone-700">{record.reason}</p>
      </div>

      {/* Timestamps / resolution metadata */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-stone-500">
        <span>
          ยกระดับเมื่อ:{' '}
          <span className="font-mono text-stone-700">
            {formatDateTime(record.created_at)}
          </span>
        </span>
        {!isOpen && record.resolved_at && (
          <span>
            แก้ไขเมื่อ:{' '}
            <span className="font-mono text-stone-700">
              {formatDateTime(record.resolved_at)}
            </span>
            {record.resolved_by ? ` (${record.resolved_by})` : ''}
          </span>
        )}
      </div>

      {/* Resolve control for open escalations only (Req 5.4). */}
      {isOpen && (
        <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
          <EscalationResolveControl escalationId={record.id} />
        </div>
      )}
    </div>
  );
}

// ===== Main component =====

export function EscalationQueue({ filters }: EscalationQueueProps) {
  // Default to the actionable (unresolved) escalations unless the caller overrides.
  const effectiveFilters: EscalationFilters = {
    open_only: true,
    ...filters,
  };

  const { data, isLoading, isError, error } = useEscalations(effectiveFilters);
  const records = data ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        คิวการยกระดับ (Escalation Queue)
      </h2>

      {/* Loading State */}
      {isLoading && (
        <div className="py-8 text-center text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {/* Error State */}
      {isError && (
        <div className="py-8 text-center text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {/* Empty / List */}
      {!isLoading && !isError && (
        <>
          {records.length === 0 ? (
            <div className="py-8 text-center text-stone-500">
              ไม่พบรายการยกระดับที่ตรงกับตัวกรอง
            </div>
          ) : (
            <div className="flex flex-col gap-4" aria-label="รายการการยกระดับ">
              {records.map((record) => (
                <EscalationCard key={record.id} record={record} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
