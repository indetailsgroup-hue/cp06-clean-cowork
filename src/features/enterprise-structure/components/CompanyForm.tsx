// src/features/enterprise-structure/components/CompanyForm.tsx
// Form component for creating a new Company entity
// Validates: Requirements 1.1, 9.4

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { companySchema, type CompanyFormInput } from '../schemas/companySchema';
import { useCreateCompany } from '../hooks/useCompanies';
import type { CreateCompanyInput } from '../types/enterprise';

export function CompanyForm() {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompanyFormInput>({
    resolver: zodResolver(companySchema),
    defaultValues: {
      company_name: '',
      tax_id: '',
      contact_email: '',
    },
  });

  const createCompanyMutation = useCreateCompany();

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function onSubmit(data: CompanyFormInput) {
    try {
      const input: CreateCompanyInput = {
        company_name: data.company_name,
        tax_id: data.tax_id,
        contact_email: data.contact_email,
      };
      await createCompanyMutation.mutateAsync(input);
      showToast('สร้างบริษัทสำเร็จ', 'success');
      reset();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้างบริษัท';
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">สร้างบริษัทใหม่</h2>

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
        {/* Company Name */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="company_name" className="text-sm font-medium text-stone-700">
            ชื่อบริษัท <span className="text-red-500">*</span>
          </label>
          <input
            id="company_name"
            type="text"
            placeholder="ระบุชื่อบริษัท..."
            aria-required="true"
            aria-invalid={!!errors.company_name}
            aria-describedby={errors.company_name ? 'company_name-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('company_name')}
          />
          {errors.company_name && (
            <span id="company_name-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.company_name.message}
            </span>
          )}
        </div>

        {/* Tax ID */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="tax_id" className="text-sm font-medium text-stone-700">
            เลขประจำตัวผู้เสียภาษี (Tax ID) <span className="text-red-500">*</span>
          </label>
          <input
            id="tax_id"
            type="text"
            placeholder="เลข 13 หลัก เช่น 0105548012345"
            aria-required="true"
            aria-invalid={!!errors.tax_id}
            aria-describedby={errors.tax_id ? 'tax_id-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('tax_id')}
          />
          {errors.tax_id && (
            <span id="tax_id-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.tax_id.message}
            </span>
          )}
        </div>

        {/* Contact Email */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="contact_email" className="text-sm font-medium text-stone-700">
            อีเมลติดต่อ <span className="text-red-500">*</span>
          </label>
          <input
            id="contact_email"
            type="email"
            placeholder="example@company.co.th"
            aria-required="true"
            aria-invalid={!!errors.contact_email}
            aria-describedby={errors.contact_email ? 'contact_email-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('contact_email')}
          />
          {errors.contact_email && (
            <span id="contact_email-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.contact_email.message}
            </span>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || createCompanyMutation.isPending}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {createCompanyMutation.isPending ? 'กำลังสร้าง...' : 'สร้างบริษัท'}
          </button>
        </div>
      </form>
    </div>
  );
}
