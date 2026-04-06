import type { FormConfigMap } from '../../types';
import { expenseCategoryOptions, paymentOptions } from './options';

export function createFinanceFormConfigs(menuNames: string[]): FormConfigMap {
  return {
    sales: { title: 'บันทึกการขายรายวัน', fields: [
      { name: 'datetime', label: 'วันที่/เวลา', type: 'datetime-local' },
      { name: 'menu', label: 'เมนู', type: 'select', options: menuNames },
      { name: 'qty', label: 'จำนวนจาน', type: 'number' },
      { name: 'payment', label: 'ช่องทางชำระ', type: 'select', options: paymentOptions },
      { name: 'total', label: 'ยอดรวม', type: 'number' },
    ] },
    expenses: { title: 'บันทึกค่าใช้จ่าย', fields: [
      { name: 'date', label: 'วันที่', type: 'date' },
      { name: 'category', label: 'หมวดหมู่', type: 'select', options: expenseCategoryOptions },
      { name: 'note', label: 'รายการ', type: 'text' },
      { name: 'amount', label: 'จำนวนเงิน', type: 'number' },
    ] },
    config: { title: 'เพิ่มการตั้งค่า', fields: [
      { name: 'category', label: 'หมวดหมู่หลัก', type: 'text' },
      { name: 'values', label: 'ค่าที่ต้องการเพิ่ม', type: 'text' },
    ] },
  };
}

export function createFinanceEditFormConfigs(menuNames: string[]): FormConfigMap {
  return {
    sales: { title: 'แก้ไขรายการขาย', fields: [
      { name: 'datetime', label: 'วันที่/เวลา', type: 'datetime-local' },
      { name: 'menu', label: 'เมนู', type: 'select', options: menuNames },
      { name: 'qty', label: 'จำนวนจาน', type: 'number' },
      { name: 'payment', label: 'ช่องทางชำระ', type: 'select', options: paymentOptions },
      { name: 'total', label: 'ยอดรวม (฿)', type: 'number' },
    ] },
    expenses: { title: 'แก้ไขค่าใช้จ่าย', fields: [
      { name: 'date', label: 'วันที่', type: 'date' },
      { name: 'category', label: 'หมวดหมู่', type: 'select', options: expenseCategoryOptions },
      { name: 'note', label: 'รายการ', type: 'text' },
      { name: 'amount', label: 'จำนวนเงิน (฿)', type: 'number' },
    ] },
    config: { title: 'แก้ไขการตั้งค่า', fields: [
      { name: 'category', label: 'หมวดหมู่หลัก', type: 'text' },
      { name: 'value', label: 'ค่าที่กำหนด', type: 'text' },
    ] },
  };
}