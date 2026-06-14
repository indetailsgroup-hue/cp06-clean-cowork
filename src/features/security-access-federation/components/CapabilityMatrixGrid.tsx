// src/features/security-access-federation/components/CapabilityMatrixGrid.tsx
// Read-only grid of the 6 Resource_Classes × permission_level for a given role.
// Validates: Requirements 1.4

import { useCapabilityMatrix } from '../hooks/useCapabilityMatrix';
import type {
  PermissionLevel,
  ResourceClass,
  RoleKey,
} from '../types/federation';

/**
 * Canonical ordering of the 6 Resource_Classes so the grid always renders a
 * full row per class even when the matrix returns fewer entries (default none).
 */
export const RESOURCE_CLASS_ORDER: readonly ResourceClass[] = [
  'enterprise_structure',
  'knowledge_package',
  'production_batch',
  'release_projection',
  'audit_event',
  'access_grant',
];

export const RESOURCE_CLASS_LABELS: Record<ResourceClass, string> = {
  enterprise_structure: 'Enterprise Structure',
  knowledge_package: 'Knowledge Package',
  production_batch: 'Production Batch',
  release_projection: 'Release Projection',
  audit_event: 'Audit Event',
  access_grant: 'Access Grant',
};

const PERMISSION_BADGE: Record<PermissionLevel, string> = {
  none: 'bg-stone-100 text-stone-500 border border-stone-200',
  read: 'bg-sky-50 text-sky-700 border border-sky-200',
  write: 'bg-green-50 text-green-700 border border-green-200',
};

const PERMISSION_LABEL: Record<PermissionLevel, string> = {
  none: 'ไม่มีสิทธิ์',
  read: 'อ่าน',
  write: 'เขียน',
};

export interface CapabilityMatrixGridProps {
  roleKey: RoleKey;
}

export function CapabilityMatrixGrid({ roleKey }: CapabilityMatrixGridProps) {
  const { data, isLoading, isError, error } = useCapabilityMatrix(roleKey);

  if (isLoading) {
    return (
      <div className="text-center py-8 text-stone-500" aria-live="polite">
        กำลังโหลดเมทริกซ์สิทธิ์...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="text-center py-8 text-red-600" role="alert">
        เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
      </div>
    );
  }

  // Build a lookup so missing classes default to `none`.
  const levelByClass = new Map<ResourceClass, PermissionLevel>();
  for (const entry of data ?? []) {
    levelByClass.set(entry.resource_class, entry.permission_level);
  }

  return (
    <div className="overflow-x-auto">
      <table
        className="w-full text-sm"
        aria-label={`เมทริกซ์สิทธิ์ของบทบาท ${roleKey}`}
      >
        <thead>
          <tr className="border-b border-stone-200 text-left text-stone-600">
            <th className="pb-3 pr-4 font-medium">Resource Class</th>
            <th className="pb-3 font-medium">ระดับสิทธิ์</th>
          </tr>
        </thead>
        <tbody>
          {RESOURCE_CLASS_ORDER.map((rc) => {
            const level = levelByClass.get(rc) ?? 'none';
            return (
              <tr
                key={rc}
                className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
              >
                <td className="py-3 pr-4 text-stone-800 font-medium">
                  {RESOURCE_CLASS_LABELS[rc]}
                </td>
                <td className="py-3">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${PERMISSION_BADGE[level]}`}
                  >
                    {PERMISSION_LABEL[level]}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
