// src/features/enterprise-structure/components/ProfitCenterForm.tsx
// Form component for creating a Profit Center entity
// Validates: Requirements 7.3, 7.4

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { z } from 'zod';
import { useCreateProfitCenter } from '../hooks/useProfitCenters';
import { useBrandLocationAssignments } from '../hooks/useBrandLocationAssignments';
import type { CreateProfitCenterInput } from '../types/enterprise';

// Zod schema for Profit Center creation
const profitCenterSchema = z.object({
  brand_location_assignment_id: z
    .string()
    .uuid('Brand-Location Assignment ID must be a valid UUID'),
  profit_center_code: z
    .string()
    .regex(
      /^[A-Za-z0-9\-]{4,20}$/,
      'รหัส Profit Center ต้องเป็นตัวอักษร ตัวเลข หรือ - ความยาว 4-20 ตัว',
    ),
  profit_center_name: z
    .string()
    .min(1, 'กรุณาระบุชื่อ Profit Center')
    .max(100, 'ชื่อ Profit Center ต้องไม่เกิน 100 ตัวอักษร'),
});

type ProfitCenterFormInput = z.infer<typeof profitCenterSchema>;

export function ProfitCenterForm() {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfitCenterFormInput>({
    resolver: zodResolver(profitCenterSchema),
    defaultValues: {
      brand_location_assignment_id: '',
      profit_center_code: '',
      profit_center_name: '',
    },
  });

  const createProfitCenterMutation = useCreateProfitCenter();

  // Fetch only active brand-location assignments
  const { data: assignmentsData } = useBrandLocationAssignments({
    is_active: true,
    page_size: 100,
  });
  const activeAssignments = assignmentsData?.data ?? [];

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function onSubmit(data: ProfitCenterFormInput) {
    try {
      const input: CreateProfitCenterInput = {
        brand_location_assignment_id: data.brand_location_assignment_id,
        profit_center_code: data.profit_center_code,
        profit_center_name: data.profit_center_name,
      };
      await createProfitCenterMutation.mutateAsync(input);
      showToast('สร้าง Profit Center สำเร็จ', 'success');
      reset();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้าง Profit Center';
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">สร้าง Profit Center ใหม่</h2>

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
        {/* Brand-Location Assignment Selector */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="brand_location_assignment_id" className="text-sm font-medium text-stone-700">
            Brand-Location Assignment <span className="text-red-500">*</span>
          </label>
          <select
            id="brand_location_assignment_id"
            aria-required="true"
            aria-invalid={!!errors.brand_location_assignment_id}
            aria-describedby={
              errors.brand_location_assignment_id ? 'brand_location_assignment_id-error' : undefined
            }
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('brand_location_assignment_id')}
          >
            <option value="">เลือก Assignment...</option>
            {activeAssignments.map((assignment) => (
              <option key={assignment.id} value={assignment.id}>
                {assignment.brand_id.slice(0, 8)}… ↔ {assignment.location_id.slice(0, 8)}… (ตั้งแต่ {assignment.effective_from})
              </option>
            ))}
          </select>
          {errors.brand_location_assignment_id && (
            <span
              id="brand_location_assignment_id-error"
              className="text-xs text-red-500 ml-1"
              role="alert"
            >
              {errors.brand_location_assignment_id.message}
            </span>
          )}
        </div>

        {/* Profit Center Code */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profit_center_code" className="text-sm font-medium text-stone-700">
            รหัส Profit Center <span className="text-red-500">*</span>
          </label>
          <input
            id="profit_center_code"
            type="text"
            placeholder="เช่น PC-BKK-01"
            aria-required="true"
            aria-invalid={!!errors.profit_center_code}
            aria-describedby={errors.profit_center_code ? 'profit_center_code-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('profit_center_code')}
          />
          {errors.profit_center_code && (
            <span id="profit_center_code-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.profit_center_code.message}
            </span>
          )}
        </div>

        {/* Profit Center Name */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profit_center_name" className="text-sm font-medium text-stone-700">
            ชื่อ Profit Center <span className="text-red-500">*</span>
          </label>
          <input
            id="profit_center_name"
            type="text"
            placeholder="ระบุชื่อ Profit Center..."
            aria-required="true"
            aria-invalid={!!errors.profit_center_name}
            aria-describedby={errors.profit_center_name ? 'profit_center_name-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('profit_center_name')}
          />
          {errors.profit_center_name && (
            <span id="profit_center_name-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.profit_center_name.message}
            </span>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || createProfitCenterMutation.isPending}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {createProfitCenterMutation.isPending ? 'กำลังสร้าง...' : 'สร้าง Profit Center'}
          </button>
        </div>
      </form>
    </div>
  );
}
