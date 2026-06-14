// src/features/ai-assistant-autonomy-ladder/components/AutonomousActionList.tsx
// RLS-scoped, append-only autonomous action log view. Reads the log via
// useAutonomousActions(filters) (get_autonomous_actions, SECURITY INVOKER) which
// returns only entries for sites the caller may see. Renders one
// AutonomousActionRow per entry and handles the loading / empty / error states
// (mirrors POAuditViewer). The reversible-window state and the L3 reverse control
// are owned by AutonomousActionRow.
// Validates: Requirements 6.1, 7.1, 11.1

import {
  useAutonomousActions,
  type AutonomousActionFilters,
} from '../hooks/useAutonomousActions';
import { AutonomousActionRow } from './AutonomousActionRow';

interface AutonomousActionListProps {
  /**
   * Optional filters forwarded to get_autonomous_actions. Any combination of
   * action_type, site_code, and an executed_at range (from/to) may be set; the RPC
   * leaves an unset dimension unconstrained and remains RLS-scoped regardless.
   */
  filters?: AutonomousActionFilters;
}

export function AutonomousActionList({ filters = {} }: AutonomousActionListProps) {
  const { data, isLoading, isError, error } = useAutonomousActions(filters);

  const entries = data ?? [];

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">
        ประวัติการกระทำอัตโนมัติ (Autonomous Action Log)
      </h2>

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

      {/* Empty / List */}
      {!isLoading && !isError && (
        <>
          {entries.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              ไม่พบประวัติการกระทำอัตโนมัติที่ตรงกับตัวกรอง
            </div>
          ) : (
            <div className="flex flex-col gap-4" aria-label="รายการการกระทำอัตโนมัติ">
              {entries.map((entry) => (
                <AutonomousActionRow key={entry.id} entry={entry} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
