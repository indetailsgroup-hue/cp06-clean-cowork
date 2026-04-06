import type { FormConfigMap } from '../../types';
import { ingredientCategoryOptions, menuCategoryOptions } from './options';

export function createCatalogFormConfigs(menuNames: string[]): FormConfigMap {
  return {
    ingredients: { title: 'เพิ่มวัตถุดิบใหม่', fields: [
      { name: 'name', label: 'ชื่อวัตถุดิบ', type: 'text' },
      { name: 'category', label: 'หมวดหมู่', type: 'select', options: ingredientCategoryOptions },
      { name: 'buyUnit', label: 'หน่วยซื้อ', type: 'text' },
      { name: 'useUnit', label: 'หน่วยใช้', type: 'text' },
      { name: 'ratio', label: 'อัตราแปลง', type: 'number' },
      { name: 'minAlert', label: 'ขั้นต่ำแจ้งเตือน', type: 'number' },
    ] },
    menu: { title: 'เพิ่มเมนูใหม่', fields: [
      { name: 'id', label: 'รหัสเมนู', type: 'text' },
      { name: 'name', label: 'ชื่อเมนู', type: 'text' },
      { name: 'category', label: 'หมวดหมู่', type: 'select', options: menuCategoryOptions },
      { name: 'price', label: 'ราคาขาย', type: 'number' },
    ] },
    recipe: { title: 'จัดการสูตรอาหาร', fields: [
      { name: 'menu', label: 'ชื่อเมนู', type: 'select', options: menuNames },
      { name: 'ingredients', label: 'ส่วนผสม', type: 'dynamic-ingredients' },
    ] },
  };
}

export function createCatalogEditFormConfigs(ingredientNames: string[], menuNames: string[]): FormConfigMap {
  return {
    ingredients: { title: 'แก้ไขวัตถุดิบ', fields: [
      { name: 'name', label: 'ชื่อวัตถุดิบ', type: 'text' },
      { name: 'category', label: 'หมวดหมู่', type: 'select', options: ingredientCategoryOptions },
      { name: 'buyUnit', label: 'หน่วยซื้อ', type: 'text' },
      { name: 'useUnit', label: 'หน่วยใช้', type: 'text' },
      { name: 'ratio', label: 'อัตราแปลง (1:X)', type: 'number' },
      { name: 'costPerUse', label: 'ต้นทุน/หน่วยใช้ (฿)', type: 'number' },
      { name: 'minAlert', label: 'ขั้นต่ำแจ้งเตือน', type: 'number' },
    ] },
    menu: { title: 'แก้ไขเมนู', fields: [
      { name: 'id', label: 'รหัสเมนู', type: 'text' },
      { name: 'name', label: 'ชื่อเมนู', type: 'text' },
      { name: 'category', label: 'หมวดหมู่', type: 'select', options: menuCategoryOptions },
      { name: 'price', label: 'ราคาขาย (฿)', type: 'number' },
      { name: 'cost', label: 'ต้นทุนต่อจาน (฿)', type: 'number' },
      { name: 'margin', label: 'GP% เป้าหมาย', type: 'text' },
      { name: 'ingredients', label: 'ส่วนผสม & สูตรอาหาร', type: 'dynamic-ingredients' },
    ] },
    recipe: { title: 'แก้ไขสูตรอาหาร', fields: [
      { name: 'menu', label: 'เมนูที่ใช้สูตรนี้', type: 'select', options: menuNames },
      { name: 'totalCost', label: 'ต้นทุนรวม (฿)', type: 'number' },
      { name: 'ingredients', label: 'ส่วนผสมทั้งหมด', type: 'dynamic-ingredients' },
    ] },
    inventory: { title: 'แก้ไขสต๊อก', fields: [
      { name: 'ingredient', label: 'วัตถุดิบ', type: 'select', options: ingredientNames },
      { name: 'qty', label: 'จำนวนคงเหลือ', type: 'number' },
      { name: 'reason', label: 'หมายเหตุการแก้ไข', type: 'text' },
      { name: 'user', label: 'ผู้บันทึก', type: 'text' },
    ] },
  };
}