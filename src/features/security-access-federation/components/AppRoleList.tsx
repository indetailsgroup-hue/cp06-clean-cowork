// src/features/security-access-federation/components/AppRoleList.tsx
// Table of the App_Role registry from useAppRoles().
// Validates: Requirements 1.1

import { useAppRoles } from '../hooks/useAppRoles';
import type { RoleCategory } from '../types/federation';

const CATEGORY_LABELS: Record<RoleCategory, string> = {
  governance: 'Governance',
  branch: 'Branch',
  security: 'Security',
};

export function AppRoleList() {
  const { data, isLoading, isError, error } = useAppRoles();

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">ทะเบียนบทบาท (App Roles)</h2>

      {isLoading && (
        <div className="text-center py-8 text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {isError && (
        <div className="text-center py-8 text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {data && !isLoading && (
        <>
          {data.length === 0 ? (
            <div className="text-center py-8 text-stone-500">ยังไม่มีข้อมูลบทบาท</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="ตารางทะเบียนบทบาท">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">Role Key</th>
                    <th className="pb-3 pr-4 font-medium">หมวดหมู่</th>
                    <th className="pb-3 pr-4 font-medium">ชื่อที่แสดง</th>
                    <th className="pb-3 font-medium">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((role) => (
                    <tr
                      key={role.role_key}
                      className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
                    >
                      <td className="py-3 pr-4 text-stone-800 font-mono text-xs">
                        {role.role_key}
                      </td>
                      <td className="py-3 pr-4 text-stone-600">
                        {CATEGORY_LABELS[role.role_category] ?? role.role_category}
                      </td>
                      <td className="py-3 pr-4 text-stone-800 font-medium">
                        {role.display_name}
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            role.is_active
                              ? 'bg-green-50 text-green-700 border border-green-200'
                              : 'bg-stone-100 text-stone-500 border border-stone-200'
                          }`}
                        >
                          {role.is_active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                        </span>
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
