import { describe, expect, it } from 'vitest';
import {
  buildNormalizedIngredients,
  createEmptyDynamicIngredientRow,
  getFormValidationState,
  getIngredientMeta,
  getIngredientUnits,
  getModalFieldValue,
  normalizeYieldValueForInput,
  parseDynamicIngredients,
} from './formModal';
import type { FormConfig, IngredientOption } from '../types';

const ingredientOptions: IngredientOption[] = [
  { name: 'อกไก่', useUnit: 'g' },
  { name: 'น้ำปลา', useUnit: 'ml' },
  { name: 'ไข่ไก่', useUnit: 'ฟอง' },
];

describe('formModal utilities', () => {
  it('creates an empty dynamic ingredient row with the default gram unit', () => {
    expect(createEmptyDynamicIngredientRow()).toEqual({
      ingredient: '',
      qty: '',
      unit: 'g',
    });
  });

  it('normalizes gram yield strings into kg input values', () => {
    expect(normalizeYieldValueForInput('1,000 g')).toBe('1');
    expect(normalizeYieldValueForInput('2 kg')).toBe('2');
  });

  it('resolves ingredient metadata and unit options from ingredient choices', () => {
    expect(getIngredientMeta(ingredientOptions, 'น้ำปลา')).toEqual({ name: 'น้ำปลา', useUnit: 'ml' });
    expect(getIngredientMeta(ingredientOptions, 'ไม่พบวัตถุดิบ')).toBeNull();
    expect(getIngredientUnits(ingredientOptions, 'น้ำปลา')).toEqual(['ml', 'g', 'ฟอง', 'ชิ้น']);
  });

  it('parses dynamic ingredients while preserving units', () => {
    const result = parseDynamicIngredients(
      { ingredients: 'อกไก่ 100g, น้ำปลา 10ml, ไข่ไก่ 2ฟอง' },
      ingredientOptions,
    );

    expect(result).toEqual([
      { ingredient: 'อกไก่', qty: '100', unit: 'g' },
      { ingredient: 'น้ำปลา', qty: '10', unit: 'ml' },
      { ingredient: 'ไข่ไก่', qty: '2', unit: 'ฟอง' },
    ]);
  });

  it('preserves ingredient names with parentheses and supports comma-separated large quantities', () => {
    const result = parseDynamicIngredients(
      { ingredients: 'พริกขี้หนูแห้ง (ยอดสน) 4,000g, ขมิ้นชันสด 2,000g' },
      ingredientOptions,
    );

    expect(result).toEqual([
      { ingredient: 'พริกขี้หนูแห้ง (ยอดสน)', qty: '4000', unit: 'g' },
      { ingredient: 'ขมิ้นชันสด', qty: '2000', unit: 'g' },
    ]);
  });

  it('parses alternate ingredient fields and falls back to an empty row when no source data exists', () => {
    expect(parseDynamicIngredients(
      { 'ส่วนผสมหลัก': 'น้ำปลา 10ml' },
      ingredientOptions,
    )).toEqual([
      { ingredient: 'น้ำปลา', qty: '10', unit: 'ml' },
    ]);

    expect(parseDynamicIngredients(null, ingredientOptions)).toEqual([
      { ingredient: '', qty: '', unit: 'g' },
    ]);
  });

  it('serializes dynamic ingredients back to a normalized string', () => {
    expect(buildNormalizedIngredients([
      { ingredient: 'อกไก่', qty: '100', unit: 'g' },
      { ingredient: 'น้ำปลา', qty: '10', unit: 'ml' },
    ])).toBe('อกไก่ 100g, น้ำปลา 10ml');
  });

  it('normalizes yield field values while leaving other modal field values untouched', () => {
    expect(getModalFieldValue({ yield: '1,000 g' }, 'yield')).toBe('1');
    expect(getModalFieldValue({ name: 'ซอสเขียวหวาน' }, 'name')).toBe('ซอสเขียวหวาน');
    expect(getModalFieldValue({ qty: 3 }, 'QTY')).toBe(3);
  });

  it('blocks submit when sales quantity is less than one', () => {
    const config: FormConfig = {
      title: 'ขาย',
      fields: [
        { name: 'menu', label: 'เมนู', type: 'select', options: ['A'] },
        { name: 'qty', label: 'จำนวน', type: 'number' },
      ],
    };

    const result = getFormValidationState({
      activeTab: 'sales',
      config,
      formData: { menu: 'A', qty: 0 },
      dynIng: [{ ingredient: '', qty: '', unit: 'g' }],
    });

    expect(result.hasInvalidSalesQty).toBe(true);
    expect(result.isSubmitDisabled).toBe(true);
  });

  it('blocks submit when dynamic ingredient rows are incomplete', () => {
    const config: FormConfig = {
      title: 'สูตร',
      fields: [{ name: 'ingredients', label: 'ส่วนผสม', type: 'dynamic-ingredients' }],
    };

    const result = getFormValidationState({
      activeTab: 'recipe',
      config,
      formData: {},
      dynIng: [{ ingredient: 'อกไก่', qty: '', unit: 'g' }],
    });

    expect(result.invalidDynamicRows).toBe(1);
    expect(result.isSubmitDisabled).toBe(true);
  });

  it('blocks submit for empty selects, negative numbers, and invalid menu pricing', () => {
    const config: FormConfig = {
      title: 'เมนู',
      fields: [
        { name: 'category', label: 'หมวดหมู่', type: 'select', options: ['อาหารหลัก'] },
        { name: 'price', label: 'ราคา', type: 'number' },
      ],
    };

    const result = getFormValidationState({
      activeTab: 'menu',
      config,
      formData: { category: '', price: -1 },
      dynIng: [{ ingredient: '', qty: '', unit: 'g' }],
    });

    expect(result.emptyRequiredSelects).toBe(1);
    expect(result.hasNegativeNumberField).toBe(true);
    expect(result.hasInvalidMenuPrice).toBe(true);
    expect(result.isSubmitDisabled).toBe(true);
  });

  it('blocks generic config submits for supplier sync source categories', () => {
    const config: FormConfig = {
      title: 'ตั้งค่า',
      fields: [
        { name: 'category', label: 'หมวดหมู่', type: 'text' },
        { name: 'values', label: 'ค่า', type: 'text' },
      ],
    };

    const result = getFormValidationState({
      activeTab: 'config',
      config,
      formData: { category: 'supplier_sync_source:vendor_a', values: '{"label":"Vendor A"}' },
      dynIng: [{ ingredient: '', qty: '', unit: 'g' }],
    });

    expect(result.configCrudConstraint).toBe('supplier sync source rows ต้องจัดการผ่าน Supplier Sync Sources manager เท่านั้น');
    expect(result.isSubmitDisabled).toBe(true);
  });
});