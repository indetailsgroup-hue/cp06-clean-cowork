// src/features/security-access-federation/components/CapabilityMatrixEditor.tsx
// Role selector + editable capability grid. Edits permission_level per
// Resource_Class via useUpsertCapabilityEntry(), validating each change with
// capabilityEntrySchema and pre-checking branch-role constraints with the
// capabilityRules util before submission.
// Validates: Requirements 1.4, 1.5

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAppRoles } from '../hooks/useAppRoles';
import {
  useCapabilityMatrix,
  useUpsertCapabilityEntry,
} from '../hooks/useCapabilityMatrix';
import { capabilityEntrySchema } from '../schemas/capabilityEntrySchema';
import { validateBranchCapability } from '../utils/capabilityRules';
import type {
  AppRole,
  PermissionLevel,
  ResourceClass,
  RoleKey,
} from '../types/federation';
import {
  RESOURCE_CLASS_LABELS,
  RESOURCE_CLASS_ORDER,
} from './CapabilityMatrixGrid';

const PERMISSION_LEVELS: readonly PermissionLevel[] = ['none', 'read', 'write'];

const PERMISSION_LABEL: Record<PermissionLevel, string> = {
  none: 'ไม่มีสิทธิ์',
  read: 'อ่าน',
  write: 'เขียน',
};

// Minimal form schema for the role selector.
const roleSelectSchema = z.object({
  role_key: capabilityEntrySchema.shape.role_key,
});

type RoleSelectInput = z.infer<typeof roleSelectSchema>;

type Toast = { message: string; tone: 'success' | 'error' };

export function CapabilityMatrixEditor() {
  const rolesQuery = useAppRoles();
  const [toast, setToast] = useState<Toast | null>(null);
  // Inline per-resource-class validation/server error messages.
  const [rowErrors, setRowErrors] = useState<
    Partial<Record<ResourceClass, string>>
  >({});

  const {
    register,
    watch,
    formState: { errors },
  } = useForm<RoleSelectInput>({
    resolver: zodResolver(roleSelectSchema),
    defaultValues: { role_key: undefined },
  });

  const selectedRoleKey = watch('role_key') as RoleKey | undefined;

  const selectedRole: AppRole | undefined = useMemo(
    () => rolesQuery.data?.find((r) => r.role_key === selectedRoleKey),
    [rolesQuery.data, selectedRoleKey]
  );

  const matrixQuery = useCapabilityMatrix(selectedRoleKey as RoleKey, {
    enabled: Boolean(selectedRoleKey),
  });

  const upsertMutation = useUpsertCapabilityEntry();

  function showToast(message: string, tone: Toast['tone']) {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  const levelByClass = useMemo(() => {
    const map = new Map<ResourceClass, PermissionLevel>();
    for (const entry of matrixQuery.data ?? []) {
      map.set(entry.resource_class, entry.permission_level);
    }
    return map;
  }, [matrixQuery.data]);

  async function handleChangeLevel(
    resourceClass: ResourceClass,
    permissionLevel: PermissionLevel
  ) {
    if (!selectedRoleKey) return;

    // Clear any prior error for this row.
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[resourceClass];
      return next;
    });

    const payload = {
      role_key: selectedRoleKey,
      resource_class: resourceClass,
      permission_level: permissionLevel,
    };

    // 1) Schema validation (shape/enum correctness).
    const parsed = capabilityEntrySchema.safeParse(payload);
    if (!parsed.success) {
      const message =
        parsed.error.issues[0]?.message ?? 'ข้อมูลไม่ถูกต้อง';
      setRowErrors((prev) => ({ ...prev, [resourceClass]: message }));
      showToast(message, 'error');
      return;
    }

    // 2) Branch-role constraint pre-validation (Req 1.5).
    if (selectedRole?.role_category === 'branch') {
      const check = validateBranchCapability(resourceClass, permissionLevel);
      if (!check.ok) {
        const message = check.reason ?? 'ละเมิดข้อจำกัดของบทบาทสาขา';
        setRowErrors((prev) => ({ ...prev, [resourceClass]: message }));
        showToast(message, 'error');
        return;
      }
    }

    // 3) Submit to server (which mirrors the same checks). Submit the
    // concretely-typed `payload` (already narrowed to RoleKey/ResourceClass/
    // PermissionLevel) rather than the parsed output, whose inferred shape
    // widens the enum fields to optional.
    try {
      await upsertMutation.mutateAsync(payload);
      showToast(
        `บันทึกสิทธิ์ ${RESOURCE_CLASS_LABELS[resourceClass]} สำเร็จ`,
        'success'
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึก';
      setRowErrors((prev) => ({ ...prev, [resourceClass]: message }));
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">
        แก้ไขเมทริกซ์สิทธิ์ (Capability Matrix)
      </h2>

      {toast && (
        <div
          role="alert"
          aria-live="assertive"
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.tone === 'success'
              ? 'border-green-200 bg-green-50 text-green-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Role selector */}
      <div className="mb-6 max-w-sm">
        <label
          htmlFor="capability-role-select"
          className="block text-sm font-medium text-stone-700 mb-1.5"
        >
          เลือกบทบาท
        </label>
        <select
          id="capability-role-select"
          {...register('role_key')}
          disabled={rolesQuery.isLoading}
          aria-invalid={errors.role_key ? 'true' : 'false'}
          className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white disabled:opacity-50"
        >
          <option value="">-- เลือกบทบาท --</option>
          {(rolesQuery.data ?? []).map((role) => (
            <option key={role.role_key} value={role.role_key}>
              {role.display_name} ({role.role_key})
            </option>
          ))}
        </select>
        {errors.role_key && (
          <p className="mt-1.5 text-xs text-red-600" role="alert">
            {errors.role_key.message}
          </p>
        )}
        {rolesQuery.isError && (
          <p className="mt-1.5 text-xs text-red-600" role="alert">
            ไม่สามารถโหลดรายการบทบาท: {rolesQuery.error?.message}
          </p>
        )}
      </div>

      {/* Editable grid */}
      {!selectedRoleKey && (
        <p className="text-sm text-stone-500">
          เลือกบทบาทเพื่อดูและแก้ไขระดับสิทธิ์ของแต่ละ Resource Class
        </p>
      )}

      {selectedRoleKey && matrixQuery.isLoading && (
        <div className="text-center py-8 text-stone-500" aria-live="polite">
          กำลังโหลดเมทริกซ์สิทธิ์...
        </div>
      )}

      {selectedRoleKey && matrixQuery.isError && (
        <div className="text-center py-8 text-red-600" role="alert">
          เกิดข้อผิดพลาด: {matrixQuery.error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {selectedRoleKey && matrixQuery.data && !matrixQuery.isLoading && (
        <div className="overflow-x-auto">
          <table
            className="w-full text-sm"
            aria-label={`แก้ไขเมทริกซ์สิทธิ์ของบทบาท ${selectedRoleKey}`}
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
                const selectId = `capability-level-${rc}`;
                const rowError = rowErrors[rc];
                return (
                  <tr
                    key={rc}
                    className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
                  >
                    <td className="py-3 pr-4 text-stone-800 font-medium">
                      {RESOURCE_CLASS_LABELS[rc]}
                    </td>
                    <td className="py-3">
                      <label htmlFor={selectId} className="sr-only">
                        ระดับสิทธิ์สำหรับ {RESOURCE_CLASS_LABELS[rc]}
                      </label>
                      <select
                        id={selectId}
                        value={level}
                        disabled={upsertMutation.isPending}
                        aria-invalid={rowError ? 'true' : 'false'}
                        onChange={(e) =>
                          handleChangeLevel(
                            rc,
                            e.target.value as PermissionLevel
                          )
                        }
                        className="border border-stone-200 rounded-lg p-2 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white disabled:opacity-50"
                      >
                        {PERMISSION_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {PERMISSION_LABEL[lvl]}
                          </option>
                        ))}
                      </select>
                      {rowError && (
                        <p className="mt-1.5 text-xs text-red-600" role="alert">
                          {rowError}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
