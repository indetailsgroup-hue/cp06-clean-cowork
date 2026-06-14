// src/features/enterprise-structure/components/CostCenterForm.tsx
// Form component for creating a Cost Center entity
// Validates: Requirements 7.1, 7.4

import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { z } from 'zod';
import { useCreateCostCenter } from '../hooks/useCostCenters';
import { useLocations } from '../hooks/useLocations';
import { useKitchenNodes } from '../hooks/useKitchenNodes';
import type { CostCenterEntityType, CreateCostCenterInput } from '../types/enterprise';

// Zod schema for Cost Center creation
const costCenterSchema = z.object({
  entity_type: z.enum(['location', 'kitchen_node'], {
    required_error: 'กรุณาเลือกประเภท Entity',
  }),
  entity_id: z
    .string()
    .uuid('Entity ID must be a valid UUID'),
  cost_center_code: z
    .string()
    .regex(
      /^[A-Za-z0-9\-]{4,20}$/,
      'รหัส Cost Center ต้องเป็นตัวอักษร ตัวเลข หรือ - ความยาว 4-20 ตัว',
    ),
  cost_center_name: z
    .string()
    .min(1, 'กรุณาระบุชื่อ Cost Center')
    .max(100, 'ชื่อ Cost Center ต้องไม่เกิน 100 ตัวอักษร'),
});

type CostCenterFormInput = z.infer<typeof costCenterSchema>;

const ENTITY_TYPE_OPTIONS: { value: CostCenterEntityType; label: string }[] = [
  { value: 'location', label: 'Location (สถานที่)' },
  { value: 'kitchen_node', label: 'Kitchen Node (โหนดครัว)' },
];

export function CostCenterForm() {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CostCenterFormInput>({
    resolver: zodResolver(costCenterSchema),
    defaultValues: {
      entity_type: undefined,
      entity_id: '',
      cost_center_code: '',
      cost_center_name: '',
    },
  });

  // Watch entity_type to dynamically show the correct entity_id options
  const entityType = useWatch({ control, name: 'entity_type' });

  const createCostCenterMutation = useCreateCostCenter();

  // Fetch active locations (for entity_type = 'location')
  const { data: locationsData } = useLocations(
    { is_active: true, page_size: 100 },
    { enabled: entityType === 'location' },
  );
  const activeLocations = locationsData?.data ?? [];

  // Fetch active kitchen nodes (for entity_type = 'kitchen_node')
  const { data: kitchenNodesData } = useKitchenNodes(
    { is_active: true, page_size: 100 },
    { enabled: entityType === 'kitchen_node' },
  );
  const activeKitchenNodes = kitchenNodesData?.data ?? [];

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function onSubmit(data: CostCenterFormInput) {
    try {
      const input: CreateCostCenterInput = {
        entity_type: data.entity_type,
        entity_id: data.entity_id,
        cost_center_code: data.cost_center_code,
        cost_center_name: data.cost_center_name,
      };
      await createCostCenterMutation.mutateAsync(input);
      showToast('สร้าง Cost Center สำเร็จ', 'success');
      reset();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้าง Cost Center';
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">สร้าง Cost Center ใหม่</h2>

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
        {/* Entity Type Selector */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="entity_type" className="text-sm font-medium text-stone-700">
            ประเภท Entity <span className="text-red-500">*</span>
          </label>
          <select
            id="entity_type"
            aria-required="true"
            aria-invalid={!!errors.entity_type}
            aria-describedby={errors.entity_type ? 'entity_type-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('entity_type')}
          >
            <option value="">เลือกประเภท...</option>
            {ENTITY_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {errors.entity_type && (
            <span id="entity_type-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.entity_type.message}
            </span>
          )}
        </div>

        {/* Entity ID Selector (dynamic based on entity_type) */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="entity_id" className="text-sm font-medium text-stone-700">
            {entityType === 'kitchen_node' ? 'Kitchen Node' : 'สถานที่ (Location)'}{' '}
            <span className="text-red-500">*</span>
          </label>
          <select
            id="entity_id"
            aria-required="true"
            aria-invalid={!!errors.entity_id}
            aria-describedby={errors.entity_id ? 'entity_id-error' : undefined}
            disabled={!entityType}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
            {...register('entity_id')}
          >
            <option value="">
              {!entityType ? 'กรุณาเลือกประเภท Entity ก่อน...' : 'เลือก...'}
            </option>
            {entityType === 'location' &&
              activeLocations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.location_name} ({location.site_code})
                </option>
              ))}
            {entityType === 'kitchen_node' &&
              activeKitchenNodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.node_name} ({node.node_type})
                </option>
              ))}
          </select>
          {errors.entity_id && (
            <span id="entity_id-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.entity_id.message}
            </span>
          )}
        </div>

        {/* Cost Center Code */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cost_center_code" className="text-sm font-medium text-stone-700">
            รหัส Cost Center <span className="text-red-500">*</span>
          </label>
          <input
            id="cost_center_code"
            type="text"
            placeholder="เช่น CC-BKK-01"
            aria-required="true"
            aria-invalid={!!errors.cost_center_code}
            aria-describedby={errors.cost_center_code ? 'cost_center_code-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('cost_center_code')}
          />
          {errors.cost_center_code && (
            <span id="cost_center_code-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.cost_center_code.message}
            </span>
          )}
        </div>

        {/* Cost Center Name */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cost_center_name" className="text-sm font-medium text-stone-700">
            ชื่อ Cost Center <span className="text-red-500">*</span>
          </label>
          <input
            id="cost_center_name"
            type="text"
            placeholder="ระบุชื่อ Cost Center..."
            aria-required="true"
            aria-invalid={!!errors.cost_center_name}
            aria-describedby={errors.cost_center_name ? 'cost_center_name-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('cost_center_name')}
          />
          {errors.cost_center_name && (
            <span id="cost_center_name-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.cost_center_name.message}
            </span>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || createCostCenterMutation.isPending}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {createCostCenterMutation.isPending ? 'กำลังสร้าง...' : 'สร้าง Cost Center'}
          </button>
        </div>
      </form>
    </div>
  );
}
