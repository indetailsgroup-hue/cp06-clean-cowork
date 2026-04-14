import { describe, expect, it } from 'vitest';
import { deleteDataRecord, upsertDataRecord } from './appDataCrud';
import { createCrudCollections } from '../test/factories';

describe('appDataCrud', () => {
  it('creates ingredient rows with default units, ratio, and zero starting cost', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'ingredients',
      formData: { name: 'กะเพรา' },
      editData: null,
      collections,
    });

    expect(patch.ingredientRows).toHaveLength(3);
    expect(patch.ingredientRows?.[2]).toMatchObject({
      id: 'RM-003',
      name: 'กะเพรา',
      category: 'ของสด',
      buyUnit: 'kg',
      useUnit: 'g',
      ratio: 1000,
      costPerUse: 0,
      minAlert: 1,
    });
    expect(patch.recipeRows?.[0].totalCost).toBe(12);
    expect(patch.menuRows?.[0].cost).toBe(12);
  });

  it('creates a recipe and reconciles linked menu cost', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'recipe',
      formData: { menu: 'ข้าวไก่ทอด', ingredients: 'อกไก่ 100g' },
      editData: null,
      collections: {
        ...collections,
        menuRows: [
          ...collections.menuRows,
          { id: 'MN-002', name: 'ข้าวไก่ทอด', category: 'อาหารหลัก', price: 90, cost: 0, margin: '0%' },
        ],
      },
    });

    expect(patch.recipeRows).toHaveLength(2);
    expect(patch.recipeRows?.[1].totalCost).toBe(10);
    expect(patch.menuRows?.find((row) => row.id === 'MN-002')?.cost).toBe(10);
  });

  it('edits an ingredient and cascades recalculation to recipes, menus, and master sauce', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'ingredients',
      formData: { name: 'อกไก่', costPerUse: 0.2 },
      editData: { id: 'RM-001' },
      collections,
    });

    expect(patch.ingredientRows?.find((row) => row.id === 'RM-001')?.costPerUse).toBe(0.2);
    expect(patch.recipeRows?.[0].totalCost).toBe(22);
    expect(patch.menuRows?.[0].cost).toBe(22);
    expect(patch.masterSauceRows?.[0].totalCost).toBe(22);
  });

  it('deletes a recipe and reconciles menu rows back to their stored cost', () => {
    const collections = createCrudCollections();
    const patch = deleteDataRecord('recipe', { menu: 'ข้าวไก่' }, collections);

    expect(patch.recipeRows).toEqual([]);
    expect(patch.menuRows?.[0].cost).toBe(12);
  });

  it('creates inventory rows using ingredient unit and computed status', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'inventory',
      formData: { ingredient: 'อกไก่', qty: 2 },
      editData: null,
      collections,
    });

    const createdRow = patch.inventoryRows?.[1];
    expect(createdRow?.name).toBe('อกไก่');
    expect(createdRow?.unit).toBe('g');
    expect(createdRow?.min).toBe(1);
    expect(createdRow?.status).toBe('normal');
  });

  it('creates a menu and immediately reconciles its cost from an existing recipe', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'menu',
      formData: { name: 'ข้าวไก่', category: 'อาหารหลัก', price: 95, cost: 0 },
      editData: null,
      collections: {
        ...collections,
        menuRows: [],
      },
    });

    expect(patch.menuRows).toHaveLength(1);
    expect(patch.menuRows?.[0].name).toBe('ข้าวไก่');
    expect(patch.menuRows?.[0].cost).toBe(12);
    expect(patch.menuRows?.[0].margin).toBe('87.4%');
  });

  it('updates inventory quantities and recomputes status thresholds', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'inventory',
      formData: { ingredient: 'อกไก่', qty: 2 },
      editData: { id: 'RM-INV-001' },
      collections,
    });

    expect(patch.inventoryRows?.[0].qty).toBe(2);
    expect(patch.inventoryRows?.[0].status).toBe('critical');
  });

  it('creates, edits, and deletes purchase rows with ingredient field mapping', () => {
    const collections = createCrudCollections();
    const createPatch = upsertDataRecord({
      activeTab: 'purchase',
      formData: { date: '2026-04-02', supplier: 'Lotus', ingredient: 'น้ำปลา', qty: 2, unit: 'ขวด', total: 240 },
      editData: null,
      collections,
    });

    expect(createPatch.purchaseRows?.[1]).toMatchObject({
      id: 'PO-002',
      date: '2026-04-02',
      supplier: 'Lotus',
      item: 'น้ำปลา',
      qty: 2,
      unit: 'ขวด',
      total: 240,
    });

    const editPatch = upsertDataRecord({
      activeTab: 'purchase',
      formData: { supplier: 'Makro Fresh', ingredient: 'น้ำปลา', qty: 3, unit: 'ลัง', total: 360 },
      editData: { id: 'PO-001' },
      collections,
    });

    expect(editPatch.purchaseRows?.[0]).toMatchObject({
      supplier: 'Makro Fresh',
      item: 'น้ำปลา',
      qty: 3,
      unit: 'ลัง',
      total: 360,
    });

    const deletePatch = deleteDataRecord('purchase', { id: 'PO-001' }, collections);
    expect(deletePatch.purchaseRows).toEqual([]);
  });

  it('updates and deletes menu rows while preserving recipe-driven reconciliation', () => {
    const collections = createCrudCollections();
    const editPatch = upsertDataRecord({
      activeTab: 'menu',
      formData: { id: 'MN-009', name: 'ข้าวไก่สไปซี่', category: 'เมนูพิเศษ', price: 95, cost: 999, margin: '0%' },
      editData: { id: 'MN-001' },
      collections,
    });

    expect(editPatch.menuRows?.[0]).toMatchObject({
      id: 'MN-009',
      name: 'ข้าวไก่สไปซี่',
      category: 'เมนูพิเศษ',
      price: 95,
      cost: 12,
      margin: '87.4%',
    });

    const deletePatch = deleteDataRecord('menu', { id: 'MN-001' }, collections);
    expect(deletePatch.menuRows).toEqual([]);
  });

  it('updates master sauce cost model from ingredients and yield', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'master_sauce',
      formData: { name: 'ซอสไก่เข้มข้น', ingredients: 'อกไก่ 100g', yield: '500 g' },
      editData: { id: 'CP-001' },
      collections,
    });

    expect(patch.masterSauceRows?.[0].name).toBe('ซอสไก่เข้มข้น');
    expect(patch.masterSauceRows?.[0].yield).toBe('500 g');
    expect(patch.masterSauceRows?.[0].totalCost).toBe(10);
    expect(patch.masterSauceRows?.[0].costPerUnit).toBe(0.02);
  });

  it('creates and deletes master sauce rows', () => {
    const collections = createCrudCollections();
    const createPatch = upsertDataRecord({
      activeTab: 'master_sauce',
      formData: { name: 'ซอสปลา', ingredients: 'น้ำปลา 10ml', yield: '100 g' },
      editData: null,
      collections,
    });

    expect(createPatch.masterSauceRows?.[1]).toMatchObject({
      id: 'CP-002',
      name: 'ซอสปลา',
      ingredients: 'น้ำปลา 10ml',
      yield: '100 g',
      totalCost: 2,
      costPerUnit: 0.02,
    });

    const deletePatch = deleteDataRecord('master_sauce', { id: 'CP-001' }, collections);
    expect(deletePatch.masterSauceRows).toEqual([]);
  });

  it('falls back to manually entered total cost for master sauce rows when ingredient costs are unavailable', () => {
    const collections = createCrudCollections();
    const patch = upsertDataRecord({
      activeTab: 'master_sauce',
      formData: { name: 'ซอสลับ', ingredients: 'วัตถุดิบลับ 10g', yield: '500 g', totalCost: 18 },
      editData: { id: 'CP-001' },
      collections,
    });

    expect(patch.masterSauceRows?.[0]).toMatchObject({
      name: 'ซอสลับ',
      yield: '500 g',
      totalCost: 18,
      costPerUnit: 0.036,
    });
  });

  it('creates and edits sales records using the expected field mapping', () => {
    const collections = createCrudCollections();
    const createPatch = upsertDataRecord({
      activeTab: 'sales',
      formData: { datetime: '2026-04-02 12:30', menu: 'ข้าวไก่', qty: 2, payment: 'โอน', total: 160 },
      editData: null,
      collections,
    });

    expect(createPatch.salesRows).toHaveLength(2);
    expect(createPatch.salesRows?.[1]).toMatchObject({
      id: 'INV-002',
      date: '2026-04-02 12:30',
      menu: 'ข้าวไก่',
      qty: 2,
      payment: 'โอน',
      total: 160,
    });

    const editPatch = upsertDataRecord({
      activeTab: 'sales',
      formData: { datetime: '2026-04-03 08:00', qty: 3, payment: 'บัตร', total: 240 },
      editData: { id: 'INV-001' },
      collections,
    });

    expect(editPatch.salesRows?.[0]).toMatchObject({
      date: '2026-04-03 08:00',
      menu: 'ข้าวไก่',
      qty: 3,
      payment: 'บัตร',
      total: 240,
    });
  });

  it('creates, edits, and deletes expenses and config rows', () => {
    const collections = createCrudCollections();
    const createdExpensePatch = upsertDataRecord({
      activeTab: 'expenses',
      formData: { date: '2026-04-02', category: 'ค่าน้ำ', note: 'bill', amount: 300 },
      editData: null,
      collections,
    });
    expect(createdExpensePatch.expenseRows?.[1]).toMatchObject({
      id: 'EX-002',
      category: 'ค่าน้ำ',
      note: 'bill',
      amount: 300,
    });

    const editedExpensePatch = upsertDataRecord({
      activeTab: 'expenses',
      formData: { note: 'staff meal', amount: 650 },
      editData: { id: 'EX-001' },
      collections,
    });
    expect(editedExpensePatch.expenseRows?.[0]).toMatchObject({
      category: 'ค่าแรง',
      note: 'staff meal',
      amount: 650,
    });

    const createdConfigPatch = upsertDataRecord({
      activeTab: 'config',
      formData: { category: 'ช่องทางชำระเงิน', values: 'QR พร้อมเพย์' },
      editData: null,
      collections,
    });
    expect(createdConfigPatch.configRows?.[1]).toEqual({
      category: 'ช่องทางชำระเงิน',
      value: 'QR พร้อมเพย์',
    });

    const editedConfigPatch = upsertDataRecord({
      activeTab: 'config',
      formData: { category: 'หมวดหมู่เมนู', value: 'เมนูพิเศษ' },
      editData: { category: 'หมวดหมู่เมนู' },
      collections,
    });
    expect(editedConfigPatch.configRows?.[0]).toEqual({
      category: 'หมวดหมู่เมนู',
      value: 'เมนูพิเศษ',
    });

    const deletedExpensePatch = deleteDataRecord('expenses', { id: 'EX-001' }, collections);
    expect(deletedExpensePatch.expenseRows).toEqual([]);

    const deletedConfigPatch = deleteDataRecord('config', { category: 'หมวดหมู่เมนู' }, collections);
    expect(deletedConfigPatch.configRows).toEqual([]);
  });

  it('blocks supplier sync source rows from the generic config CRUD path', () => {
    const baseCollections = createCrudCollections();
    const collections = {
      ...baseCollections,
      configRows: [
        ...baseCollections.configRows,
        {
          category: 'supplier_sync_source:vendor_a',
          value: '{"label":"Vendor A"}',
        },
      ],
    };

    const createdConfigPatch = upsertDataRecord({
      activeTab: 'config',
      formData: { category: 'supplier_sync_source:vendor_b', values: '{"label":"Vendor B"}' },
      editData: null,
      collections,
    });
    expect(createdConfigPatch).toEqual({});

    const editedConfigPatch = upsertDataRecord({
      activeTab: 'config',
      formData: { category: 'supplier_sync_source:vendor_a', value: '{"label":"Edited"}' },
      editData: { category: 'supplier_sync_source:vendor_a' },
      collections,
    });
    expect(editedConfigPatch).toEqual({});

    const renamedIntoSupplierPatch = upsertDataRecord({
      activeTab: 'config',
      formData: { category: 'supplier_sync_source:vendor_c', value: '{"label":"Vendor C"}' },
      editData: { category: 'หมวดหมู่เมนู' },
      collections,
    });
    expect(renamedIntoSupplierPatch).toEqual({});

    const deletedConfigPatch = deleteDataRecord('config', { category: 'supplier_sync_source:vendor_a' }, collections);
    expect(deletedConfigPatch).toEqual({});
  });

  it('deletes inventory and sales rows by id', () => {
    const collections = createCrudCollections();

    const deletedInventoryPatch = deleteDataRecord('inventory', { id: 'RM-INV-001' }, collections);
    expect(deletedInventoryPatch.inventoryRows).toEqual([]);

    const deletedSalesPatch = deleteDataRecord('sales', { id: 'INV-001' }, collections);
    expect(deletedSalesPatch.salesRows).toEqual([]);
  });

  it('returns empty patches for unknown tabs', () => {
    const collections = createCrudCollections();

    expect(
      upsertDataRecord({
        activeTab: 'unknown_tab',
        formData: { anything: 'value' },
        editData: null,
        collections,
      }),
    ).toEqual({});

    expect(
      upsertDataRecord({
        activeTab: 'unknown_tab',
        formData: { anything: 'value' },
        editData: { id: 'X-001' },
        collections,
      }),
    ).toEqual({});

    expect(deleteDataRecord('unknown_tab', { id: 'X-001' }, collections)).toEqual({});
  });

  it('deletes an ingredient and cascades recalculation for dependent data', () => {
    const collections = createCrudCollections();
    const patch = deleteDataRecord('ingredients', { id: 'RM-002' }, collections);

    expect(patch.ingredientRows).toHaveLength(1);
    expect(patch.recipeRows?.[0].totalCost).toBe(10);
    expect(patch.masterSauceRows?.[0].totalCost).toBe(10);
    expect(patch.menuRows?.[0].cost).toBe(10);
  });
});