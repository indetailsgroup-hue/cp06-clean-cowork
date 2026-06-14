// src/features/security-access-federation/components/MyAccessPanel.tsx
// Read-only panel showing the current principal's effective access (roles, sites, governance flag)
// Validates: Requirements 5.1, 11.3

import { useEffectiveAccess } from '../hooks/useEffectiveAccess';
import type { RoleKey } from '../types/federation';

// ===== Constants =====

const ROLE_LABELS: Record<RoleKey, string> = {
  admin: 'Admin',
  operations: 'Operations',
  finance: 'Finance',
  executive_owner: 'Executive Owner',
  branch_manager: 'Branch Manager',
  branch_operator: 'Branch Operator',
  security_admin: 'Security Admin',
};

function roleLabel(role: RoleKey): string {
  return ROLE_LABELS[role] ?? role;
}

// ===== Main Component =====

export function MyAccessPanel() {
  const { data, isLoading, isError, error } = useEffectiveAccess();

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-1">สิทธิ์การเข้าถึงของฉัน (My Access)</h2>
      <p className="text-sm text-stone-500 mb-4">
        สิทธิ์ที่มีผลจริง (effective access) ของบัญชีคุณ ณ ปัจจุบัน — แบบอ่านอย่างเดียว
      </p>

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
      {data && !isLoading && (
        <div className="space-y-5">
          {/* Governance flag */}
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-stone-600">ขอบเขตการกำกับดูแล (Governance):</span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                data.is_governance
                  ? 'bg-green-50 text-green-700 border-green-200'
                  : 'bg-stone-50 text-stone-600 border-stone-200'
              }`}
            >
              {data.is_governance ? 'มีสิทธิ์ระดับ Governance' : 'ไม่มีสิทธิ์ระดับ Governance'}
            </span>
          </div>

          {/* Roles */}
          <div>
            <h3 className="text-sm font-medium text-stone-600 mb-2">บทบาท (Roles)</h3>
            {data.roles.length === 0 ? (
              <p className="text-sm text-stone-500 italic">ยังไม่มีบทบาทที่ใช้งานอยู่</p>
            ) : (
              <ul className="flex flex-wrap gap-2" aria-label="รายการบทบาท">
                {data.roles.map((role) => (
                  <li
                    key={role}
                    className="inline-flex items-center rounded-full px-3 py-1 text-sm font-medium border bg-[#2D5A27]/5 text-[#2D5A27] border-[#2D5A27]/20"
                  >
                    {roleLabel(role)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Site codes */}
          <div>
            <h3 className="text-sm font-medium text-stone-600 mb-2">สาขาที่เข้าถึงได้ (Site Codes)</h3>
            {data.site_codes.length === 0 ? (
              <p className="text-sm text-stone-500 italic">ไม่มีสิทธิ์เข้าถึงเฉพาะสาขา</p>
            ) : (
              <ul className="flex flex-wrap gap-2" aria-label="รายการสาขา">
                {data.site_codes.map((site) => (
                  <li
                    key={site}
                    className="inline-flex items-center rounded-full px-3 py-1 text-sm font-mono font-medium border bg-blue-50 text-blue-700 border-blue-200"
                  >
                    {site}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
