// src/features/enterprise-structure/components/KitchenNodeForm.tsx
// Form component for creating a new Kitchen Node entity
// Validates: Requirements 5.1, 5.4, 9.3

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { kitchenNodeSchema, type KitchenNodeFormInput } from '../schemas/kitchenNodeSchema';
import { useCreateKitchenNode } from '../hooks/useKitchenNodes';
import { useLocations } from '../hooks/useLocations';
import type { CreateKitchenNodeInput } from '../types/enterprise';

const NODE_TYPE_OPTIONS = [
  { value: 'prep_station', label: 'Prep Station (เตรียมวัตถุดิบ)' },
  { value: 'cook_station', label: 'Cook Station (ปรุงอาหาร)' },
  { value: 'assembly_station', label: 'Assembly Station (ประกอบจาน)' },
  { value: 'wash_station', label: 'Wash Station (ล้าง)' },
  { value: 'storage_zone', label: 'Storage Zone (จัดเก็บ)' },
] as const;

export function KitchenNodeForm() {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<KitchenNodeFormInput>({
    resolver: zodResolver(kitchenNodeSchema),
    defaultValues: {
      location_id: '',
      node_name: '',
      node_type: undefined,
      capacity_units: undefined as unknown as number,
      sort_order: 0,
    },
  });

  const createKitchenNodeMutation = useCreateKitchenNode();

  // Fetch only kitchen-type locations (central_kitchen, branch_kitchen)
  const { data: centralKitchens } = useLocations({
    location_type: 'central_kitchen',
    is_active: true,
    page_size: 100,
  });

  const { data: branchKitchens } = useLocations({
    location_type: 'branch_kitchen',
    is_active: true,
    page_size: 100,
  });

  // Combine kitchen-type locations
  const kitchenLocations = [
    ...(centralKitchens?.data ?? []),
    ...(branchKitchens?.data ?? []),
  ].sort((a, b) => a.location_name.localeCompare(b.location_name));

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function onSubmit(data: KitchenNodeFormInput) {
    try {
      const input: CreateKitchenNodeInput = {
        location_id: data.location_id,
        node_name: data.node_name,
        node_type: data.node_type,
        capacity_units: data.capacity_units,
        sort_order: data.sort_order,
      };
      await createKitchenNodeMutation.mutateAsync(input);
      showToast('สร้าง Kitchen Node สำเร็จ', 'success');
      reset();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้าง Kitchen Node';
      showToast(message, 'error');
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">สร้าง Kitchen Node ใหม่</h2>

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
        {/* Location Selector (kitchen-type only) */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="location_id" className="text-sm font-medium text-stone-700">
            สถานที่ (เฉพาะครัว) <span className="text-red-500">*</span>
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
            {kitchenLocations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.location_name} ({loc.location_type === 'central_kitchen' ? 'ครัวกลาง' : 'ครัวสาขา'} — {loc.site_code})
              </option>
            ))}
          </select>
          {errors.location_id && (
            <span id="location_id-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.location_id.message}
            </span>
          )}
        </div>

        {/* Node Name */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="node_name" className="text-sm font-medium text-stone-700">
            ชื่อ Node <span className="text-red-500">*</span>
          </label>
          <input
            id="node_name"
            type="text"
            placeholder="ระบุชื่อ Kitchen Node..."
            aria-required="true"
            aria-invalid={!!errors.node_name}
            aria-describedby={errors.node_name ? 'node_name-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('node_name')}
          />
          {errors.node_name && (
            <span id="node_name-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.node_name.message}
            </span>
          )}
        </div>

        {/* Node Type Dropdown */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="node_type" className="text-sm font-medium text-stone-700">
            ประเภท Node <span className="text-red-500">*</span>
          </label>
          <select
            id="node_type"
            aria-required="true"
            aria-invalid={!!errors.node_type}
            aria-describedby={errors.node_type ? 'node_type-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('node_type')}
          >
            <option value="">เลือกประเภท...</option>
            {NODE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {errors.node_type && (
            <span id="node_type-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.node_type.message}
            </span>
          )}
        </div>

        {/* Capacity Units */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="capacity_units" className="text-sm font-medium text-stone-700">
            หน่วยกำลังการผลิต (Capacity Units) <span className="text-red-500">*</span>
          </label>
          <input
            id="capacity_units"
            type="number"
            min={1}
            step={1}
            placeholder="จำนวนเต็มบวก เช่น 10"
            aria-required="true"
            aria-invalid={!!errors.capacity_units}
            aria-describedby={errors.capacity_units ? 'capacity_units-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('capacity_units', { valueAsNumber: true })}
          />
          {errors.capacity_units && (
            <span id="capacity_units-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.capacity_units.message}
            </span>
          )}
        </div>

        {/* Sort Order */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="sort_order" className="text-sm font-medium text-stone-700">
            ลำดับการแสดงผล (Sort Order) <span className="text-red-500">*</span>
          </label>
          <input
            id="sort_order"
            type="number"
            min={0}
            step={1}
            placeholder="0"
            aria-required="true"
            aria-invalid={!!errors.sort_order}
            aria-describedby={errors.sort_order ? 'sort_order-error' : undefined}
            className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            {...register('sort_order', { valueAsNumber: true })}
          />
          {errors.sort_order && (
            <span id="sort_order-error" className="text-xs text-red-500 ml-1" role="alert">
              {errors.sort_order.message}
            </span>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || createKitchenNodeMutation.isPending}
            className="w-full bg-[#2D5A27] text-white font-medium rounded-xl py-3.5 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {createKitchenNodeMutation.isPending ? 'กำลังสร้าง...' : 'สร้าง Kitchen Node'}
          </button>
        </div>
      </form>
    </div>
  );
}
