// src/features/security-access-federation/components/GrantRequestList.tsx
// Read-only list of pending Grant_Requests (requester / role / site)
// Validates: Requirements 7.1

import { useGrantRequests } from '../hooks/useGrantRequests';
import { useAppRoles } from '../hooks/useAppRoles';
import type { RoleKey } from '../types/federation';

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function GrantRequestList() {
  const { data: requests, isLoading, isError, error } = useGrantRequests({
    status: 'pending',
  });
  const { data: roles } = useAppRoles();

  const roleLabels = new Map<RoleKey, string>(
    (roles ?? []).map((role) => [role.role_key, role.display_name]),
  );

  const pendingRequests = requests ?? [];

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">คำขอ Grant ที่รออนุมัติ</h2>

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

      {/* Content */}
      {!isLoading && !isError && (
        <>
          {pendingRequests.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              ไม่มีคำขอ Grant ที่รออนุมัติ
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="ตารางคำขอ Grant ที่รออนุมัติ">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">ผู้ร้องขอ</th>
                    <th className="pb-3 pr-4 font-medium">Principal</th>
                    <th className="pb-3 pr-4 font-medium">Role</th>
                    <th className="pb-3 pr-4 font-medium">Site</th>
                    <th className="pb-3 font-medium">วันที่ร้องขอ</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingRequests.map((request) => (
                    <tr
                      key={request.id}
                      className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
                    >
                      <td className="py-3 pr-4 text-stone-800 font-medium">
                        {request.requested_by}
                      </td>
                      <td className="py-3 pr-4 text-stone-600 font-mono text-xs">
                        {request.principal_id}
                      </td>
                      <td className="py-3 pr-4 text-stone-700">
                        {roleLabels.get(request.role_key) ?? request.role_key}
                        <span className="block text-xs text-stone-400 font-mono">
                          {request.role_key}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-stone-600 font-mono text-xs">
                        {request.site_code ?? '—'}
                      </td>
                      <td className="py-3 text-stone-500 text-xs">
                        {formatTimestamp(request.requested_at)}
                      </td>
                    </tr>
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
