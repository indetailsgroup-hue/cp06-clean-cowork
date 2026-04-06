import { vi } from 'vitest';
import type { FormConfig, IngredientOption } from '../../types';
import type { AppRecordModalProps } from '../../components/ui/appRecordModalTypes';

export const testIngredientOptions: IngredientOption[] = [
  { name: 'อกไก่', useUnit: 'g' },
  { name: 'น้ำปลา', useUnit: 'ml' },
];

export const recipeFormConfig: FormConfig = {
  title: 'เพิ่มสูตรอาหาร',
  fields: [
    { name: 'menu', label: 'เมนู', type: 'text' },
    { name: 'ingredients', label: 'ส่วนผสม', type: 'dynamic-ingredients' },
  ],
};

export const salesFormConfig: FormConfig = {
  title: 'เพิ่มยอดขาย',
  fields: [
    { name: 'menu', label: 'เมนู', type: 'text' },
    { name: 'qty', label: 'จำนวน', type: 'number' },
  ],
};

export const masterSauceFormConfig: FormConfig = {
  title: 'เพิ่มซอส',
  fields: [
    { name: 'name', label: 'ชื่อ', type: 'text' },
    { name: 'yield', label: 'Yield', type: 'number' },
  ],
};

export const selectFormConfig: FormConfig = {
  title: 'เลือกหมวดหมู่',
  fields: [
    { name: 'category', label: 'หมวดหมู่', type: 'select', options: ['อาหารหลัก', 'ของหวาน'] },
  ],
};

export function createModalCallbacks() {
  return {
    onClose: vi.fn(),
    onSubmit: vi.fn(),
  } satisfies Pick<AppRecordModalProps, 'onClose' | 'onSubmit'>;
}