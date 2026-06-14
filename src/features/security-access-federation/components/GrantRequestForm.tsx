// src/features/security-access-federation/components/GrantRequestForm.tsx
// Form component for submitting a Grant_Request (no grant is activated until approved)
// Validates: Requirements 7.1

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import {
  grantRequestSchema,
  type GrantRequestFormInput,
} from '../schemas/grantRequestSchema';
import { useCreateGrantRequest } from '../hooks/useGrantRequests';
import { useAppRoles } from '../hooks/useAppRoles';
import type { CreateGrantRequestInput } from '../hooks/useGrantRequests';

export function GrantRequestForm() {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<GrantRequestFormInput>({
    resolver: zodResolver(grantRequestSchema),
    defaultValues: {
      principal_id: '',
      role_key: undefined,
      site_code: null,
    },
  });

  const { data: roles, isLoading: rolesLoading } = useAppRoles();
  const createGrantRequestMutation = useCreateGrantRequest();

  const activeRoles = (roles ?? []).filter((role) => role.is_active);

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function onSubmit(data: GrantRequestFormInput) {
    try {
      const input: CreateGrantRequestInput = {
        principal_id: data.principal_id,
        role_key: data.role_key,
        site_code: data.site_code ?? null,
      };
      await createGrantRequestMutation.mutateAsync(input);
      showToast('ส่งคำขอ Grant สำเร็จ — รออนุมัติจากผู้อื่น', 'success');
      reset();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการส่งคำขอ Grant';
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">ส่งคำขอ Grant ใหม่</h2>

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

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {/* Principal ID */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="principal_id" className="text-sm font-medium text-stone-700">
            Principal ID (auth.users.id) <span className="text-red-500">*</span>
          </label>
          <input
            id="principal_id"
            type="text"
            placeholder="UUID เช่น 123e4567-e89b-12d3-a456-426614174000"
            aria-required="true"
            aria-invalid={!!errors.principal_id}
            aria-describedby={errors.principal_id ? 'principal_id-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 font-mono text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('principal_id')}
          />
          {errors.principal_id && (
            <span id="principal_id-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.principal_id.message}
            </span>
          )}
        </div>

        {/* Role Key */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="role_key" className="text-sm font-medium text-stone-700">
            Role <span className="text-red-500">*</span>
          </label>
          <select
            id="role_key"
            defaultValue=""
            disabled={rolesLoading}
            aria-required="true"
            aria-invalid={!!errors.role_key}
            aria-describedby={errors.role_key ? 'role_key-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white disabled:opacity-50"
            {...register('role_key')}
          >
            <option value="" disabled>
              {rolesLoading ? 'กำลังโหลด Role...' : 'เลือก Role...'}
            </option>
            {activeRoles.map((role) => (
              <option key={role.role_key} value={role.role_key}>
                {role.display_name} ({role.role_key}) · {role.role_category}
              </option>
            ))}
          </select>
          {errors.role_key && (
            <span id="role_key-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.role_key.message}
            </span>
          )}
        </div>

        {/* Site Code (optional) */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="site_code" className="text-sm font-medium text-stone-700">
            Site Code <span className="text-stone-400 font-normal">(เฉพาะ Branch Role)</span>
          </label>
          <input
            id="site_code"
            type="text"
            placeholder="เช่น BKK-SILOM-01"
            aria-invalid={!!errors.site_code}
            aria-describedby={errors.site_code ? 'site_code-error' : 'site_code-hint'}
            className="border border-stone-200 rounded-xl p-3.5 font-mono text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('site_code', {
              setValueAs: (value) => (value === '' || value == null ? null : value),
            })}
          />
          {errors.site_code ? (
            <span id="site_code-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.site_code.message}
            </span>
          ) : (
            <span id="site_code-hint" className="text-xs text-stone-400 ml-1">
              เว้นว่างไว้สำหรับ Governance / Security Role
            </span>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || createGrantRequestMutation.isPending}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {createGrantRequestMutation.isPending ? 'กำลังส่งคำขอ...' : 'ส่งคำขอ Grant'}
          </button>
        </div>
      </form>
    </div>
  );
}
