// src/features/enterprise-structure/components/BrandLocationAssignmentForm.tsx
// Form component for creating a Brand-Location Assignment
// Validates: Requirements 4.1, 4.3

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { assignmentSchema, type AssignmentFormInput } from '../schemas/assignmentSchema';
import { useAssignBrandToLocation } from '../hooks/useBrandLocationAssignments';
import { useBrands } from '../hooks/useBrands';
import { useLocations } from '../hooks/useLocations';
import type { CreateBrandLocationAssignmentInput } from '../types/enterprise';

export function BrandLocationAssignmentForm() {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AssignmentFormInput>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: {
      brand_id: '',
      location_id: '',
      effective_from: '',
      effective_until: undefined,
    },
  });

  const assignMutation = useAssignBrandToLocation();

  // Fetch active brands
  const { data: brandsData } = useBrands({ is_active: true, page_size: 100 });
  const activeBrands = brandsData?.data ?? [];

  // Fetch active locations
  const { data: locationsData } = useLocations({ is_active: true, page_size: 100 });
  const activeLocations = locationsData?.data ?? [];

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function onSubmit(data: AssignmentFormInput) {
    try {
      const input: CreateBrandLocationAssignmentInput = {
        brand_id: data.brand_id,
        location_id: data.location_id,
        effective_from: data.effective_from,
        effective_until: data.effective_until ?? undefined,
      };
      await assignMutation.mutateAsync(input);
      showToast('สร้าง Brand-Location Assignment สำเร็จ', 'success');
      reset();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้าง Assignment';
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">สร้าง Brand-Location Assignment</h2>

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
        {/* Brand Selector */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="brand_id" className="text-sm font-medium text-stone-700">
            แบรนด์ (Brand) <span className="text-red-500">*</span>
          </label>
          <select
            id="brand_id"
            aria-required="true"
            aria-invalid={!!errors.brand_id}
            aria-describedby={errors.brand_id ? 'brand_id-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('brand_id')}
          >
            <option value="">เลือกแบรนด์...</option>
            {activeBrands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.brand_name} ({brand.brand_code})
              </option>
            ))}
          </select>
          {errors.brand_id && (
            <span id="brand_id-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.brand_id.message}
            </span>
          )}
        </div>

        {/* Location Selector */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="location_id" className="text-sm font-medium text-stone-700">
            สถานที่ (Location) <span className="text-red-500">*</span>
          </label>
          <select
            id="location_id"
            aria-required="true"
            aria-invalid={!!errors.location_id}
            aria-describedby={errors.location_id ? 'location_id-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('location_id')}
          >
            <option value="">เลือกสถานที่...</option>
            {activeLocations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.location_name} ({location.site_code})
              </option>
            ))}
          </select>
          {errors.location_id && (
            <span id="location_id-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.location_id.message}
            </span>
          )}
        </div>

        {/* Effective From */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="effective_from" className="text-sm font-medium text-stone-700">
            วันที่เริ่มต้น (Effective From) <span className="text-red-500">*</span>
          </label>
          <input
            id="effective_from"
            type="date"
            aria-required="true"
            aria-invalid={!!errors.effective_from}
            aria-describedby={errors.effective_from ? 'effective_from-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('effective_from')}
          />
          {errors.effective_from && (
            <span id="effective_from-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.effective_from.message}
            </span>
          )}
        </div>

        {/* Effective Until (Optional) */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="effective_until" className="text-sm font-medium text-stone-700">
            วันที่สิ้นสุด (Effective Until)
          </label>
          <input
            id="effective_until"
            type="date"
            aria-invalid={!!errors.effective_until}
            aria-describedby={errors.effective_until ? 'effective_until-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('effective_until')}
          />
          {errors.effective_until && (
            <span id="effective_until-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.effective_until.message}
            </span>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || assignMutation.isPending}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {assignMutation.isPending ? 'กำลังสร้าง...' : 'สร้าง Assignment'}
          </button>
        </div>
      </form>
    </div>
  );
}
