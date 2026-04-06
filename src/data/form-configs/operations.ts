import type { FormConfigMap } from '../../types';

export function createOperationsFormConfigs(ingredientNames: string[]): FormConfigMap {
  return {
    inventory: { title: 'ปรับปรุงสต๊อก (Manual)', fields: [
      { name: 'ingredient', label: 'เลือกวัตถุดิบ', type: 'select', options: ingredientNames },
      { name: 'qty', label: 'จำนวนที่ปรับ (+/-)', type: 'number' },
      { name: 'reason', label: 'สาเหตุ', type: 'text' },
      { name: 'user', label: 'ผู้บันทึก', type: 'text' },
    ] },
    purchase: { title: 'บันทึกซื้อวัตถุดิบ', fields: [
      { name: 'date', label: 'วันที่', type: 'date' },
      { name: 'supplier', label: 'ผู้ขาย', type: 'text' },
      { name: 'ingredient', label: 'วัตถุดิบ', type: 'select', options: ingredientNames },
      { name: 'qty', label: 'จำนวน', type: 'number' },
      { name: 'unit', label: 'หน่วย', type: 'text' },
      { name: 'total', label: 'ราคารวม (บาท)', type: 'number' },
    ] },
    master_sauce: { title: 'จัดการสูตรเครื่องแกง/ซอส', fields: [
      { name: 'name', label: 'ชื่อสูตรเครื่องแกง/ซอส', type: 'text' },
      { name: 'yield', label: 'ผลผลิตรวม (kg)', type: 'number' },
      { name: 'ingredients', label: 'ส่วนผสมทั้งหมด', type: 'dynamic-ingredients' },
    ] },
  };
}

export function createOperationsEditFormConfigs(ingredientNames: string[]): FormConfigMap {
  return {
    purchase: { title: 'แก้ไขรายการซื้อ', fields: [
      { name: 'date', label: 'วันที่', type: 'date' },
      { name: 'supplier', label: 'ผู้ขาย', type: 'text' },
      { name: 'ingredient', label: 'วัตถุดิบ', type: 'select', options: ingredientNames },
      { name: 'qty', label: 'จำนวน', type: 'number' },
      { name: 'unit', label: 'หน่วย', type: 'text' },
      { name: 'total', label: 'ราคารวม (฿)', type: 'number' },
    ] },
    master_sauce: { title: 'แก้ไขสูตรเครื่องแกง/ซอส', fields: [
      { name: 'name', label: 'สูตรที่ใช้ซอสนี้', type: 'text' },
      { name: 'totalCost', label: 'ต้นทุนรวม (฿)', type: 'number' },
      { name: 'yield', label: 'ผลผลิตรวม (kg)', type: 'number' },
      { name: 'ingredients', label: 'ส่วนผสมทั้งหมด', type: 'dynamic-ingredients' },
    ] },
  };
}