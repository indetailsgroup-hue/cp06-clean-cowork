// src/features/enterprise-structure/components/BrandForm.tsx
// Brand creation form with Zod validation and react-hook-form
// Validates: Requirements 2.1, 2.5

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { brandSchema, type BrandFormInput } from '../schemas/brandSchema';
import { useCreateBrand } from '../hooks/useBrands';
import { useCompanies } from '../hooks/useCompanies';

export interface BrandFormProps {
  /** Callback fired after successful brand creation */
  onSuccess?: () => void;
  /** Callback fired when user cancels the form */
  onCancel?: () => void;
}

export function BrandForm({ onSuccess, onCancel }: BrandFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BrandFormInput>({
    resolver: zodResolver(brandSchema),
    defaultValues: {
      brand_name: '',
      brand_code: '',
      company_id: '',
      description: '',
    },
  });

  const createBrand = useCreateBrand();
  const { data: companiesData, isLoading: companiesLoading } = useCompanies(
    { is_active: true, page_size: 100 }
  );

  const companies = companiesData?.data ?? [];

  const onSubmit = async (data: BrandFormInput) => {
    try {
      await createBrand.mutateAsync({
        company_id: data.company_id,
        brand_name: data.brand_name,
        brand_code: data.brand_code,
        description: data.description || undefined,
      });
      reset();
      onSuccess?.();
    } catch {
      // Error is available via createBrand.error
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-5"
      aria-label="สร้างแบรนด์ใหม่"
      noValidate
    >
      {/* Company Selector */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="brand-company-id"
          className="text-sm font-medium text-stone-700"
        >
          บริษัท <span className="text-red-500">*</span>
        </label>
        <select
          id="brand-company-id"
          {...register('company_id')}
          aria-invalid={errors.company_id ? 'true' : undefined}
          aria-describedby={errors.company_id ? 'brand-company-id-error' : undefined}
          disabled={companiesLoading}
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 appearance-none cursor-pointer disabled:opacity-50"
        >
          <option value="">-- เลือกบริษัท --</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.company_name}
            </option>
          ))}
        </select>
        {errors.company_id && (
          <span id="brand-company-id-error" className="text-xs text-red-500 ml-1" role="alert">
            {errors.company_id.message}
          </span>
        )}
      </div>

      {/* Brand Name */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="brand-name"
          className="text-sm font-medium text-stone-700"
        >
          ชื่อแบรนด์ <span className="text-red-500">*</span>
        </label>
        <input
          id="brand-name"
          type="text"
          {...register('brand_name')}
          placeholder="ระบุชื่อแบรนด์..."
          aria-invalid={errors.brand_name ? 'true' : undefined}
          aria-describedby={errors.brand_name ? 'brand-name-error' : undefined}
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
        />
        {errors.brand_name && (
          <span id="brand-name-error" className="text-xs text-red-500 ml-1" role="alert">
            {errors.brand_name.message}
          </span>
        )}
      </div>

      {/* Brand Code */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="brand-code"
          className="text-sm font-medium text-stone-700"
        >
          รหัสแบรนด์ <span className="text-red-500">*</span>
        </label>
        <input
          id="brand-code"
          type="text"
          {...register('brand_code')}
          placeholder="เช่น TCCK, SPICY01"
          aria-invalid={errors.brand_code ? 'true' : undefined}
          aria-describedby={errors.brand_code ? 'brand-code-error' : 'brand-code-hint'}
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white uppercase"
        />
        <span id="brand-code-hint" className="text-xs text-stone-400 ml-1">
          3–10 ตัวอักษร A-Z หรือตัวเลข (ตัวพิมพ์ใหญ่เท่านั้น)
        </span>
        {errors.brand_code && (
          <span id="brand-code-error" className="text-xs text-red-500 ml-1" role="alert">
            {errors.brand_code.message}
          </span>
        )}
      </div>

      {/* Description (Optional) */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="brand-description"
          className="text-sm font-medium text-stone-700"
        >
          คำอธิบาย <span className="text-stone-400 text-xs">(ไม่บังคับ)</span>
        </label>
        <textarea
          id="brand-description"
          {...register('description')}
          placeholder="คำอธิบายเพิ่มเติมเกี่ยวกับแบรนด์..."
          rows={3}
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white resize-none"
        />
      </div>

      {/* Mutation Error */}
      {createBrand.isError && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3" role="alert">
          {createBrand.error.message}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={isSubmitting || createBrand.isPending}
          className="px-6 py-3 bg-[#2D5A27] text-white rounded-xl font-medium hover:bg-[#234A1F] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {createBrand.isPending ? 'กำลังสร้าง...' : 'สร้างแบรนด์'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-3 bg-stone-100 text-stone-700 rounded-xl font-medium hover:bg-stone-200 transition-colors"
          >
            ยกเลิก
          </button>
        )}
      </div>
    </form>
  );
}
