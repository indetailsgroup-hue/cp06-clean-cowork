import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppDataManager } from './useAppDataManager';

const mocks = vi.hoisted(() => {
  const ingredientRow = {
    id: 'RM-001',
    name: 'อกไก่',
    category: 'ของสด',
    buyUnit: 'kg',
    useUnit: 'g',
    ratio: 1000,
    costPerUse: 0.1,
    minAlert: 1,
  };

  const recipeRow = {
    id: 'RC-001',
    name: 'ข้าวไก่',
    ingredients: 'อกไก่ 100g',
    totalCost: 10,
  };

  return {
    ingredientRow,
    normalizedIngredientRow: {
      ...ingredientRow,
      storage: 'แช่เย็น (Chilled)',
      source: 'ภายในระบบ',
      linkedRecipes: 1,
    },
    configData: [{ category: 'หมวดหมู่เมนู', value: 'อาหารหลัก' }],
    expenseData: [{ id: 'EX-001', date: '2026-04-01', category: 'ค่าแรง', note: 'staff', amount: 500 }],
    inventoryData: [{ id: 'INV-001', name: 'อกไก่', qty: 5, unit: 'kg', min: 1, status: 'normal' }],
    masterSauceData: [{ id: 'CP-001', name: 'ซอสไก่', ingredients: 'อกไก่ 100g', yield: '1,000 g', totalCost: 10, costPerUnit: 0.01 }],
    purchaseData: [{ id: 'PO-001', date: '2026-04-01', supplier: 'Makro', item: 'อกไก่', qty: 1, unit: 'kg', total: 100 }],
    salesRecordData: [{ id: 'SALE-001', date: '2026-04-01 10:00', menu: 'ข้าวไก่', qty: 1, payment: 'เงินสด', total: 80 }],
    ingredientsData: [ingredientRow],
    menuData: [{ id: 'MN-001', name: 'ข้าวไก่', category: 'อาหารหลัก', price: 80, cost: 10, margin: '87.5%' }],
    recipeData: [recipeRow],
    deleteDataRecord: vi.fn(),
    upsertDataRecord: vi.fn(),
    normalizeLocalIngredient: vi.fn((row) => ({
      ...row,
      storage: 'แช่เย็น (Chilled)',
      source: 'ภายในระบบ',
      linkedRecipes: 1,
    })),
  };
});

vi.mock('../data/appConfig', () => ({
  configData: mocks.configData,
  expenseData: mocks.expenseData,
  inventoryData: mocks.inventoryData,
  masterSauceData: mocks.masterSauceData,
  purchaseData: mocks.purchaseData,
  salesRecordData: mocks.salesRecordData,
}));

vi.mock('../data/catalogData', () => ({
  ingredientsData: mocks.ingredientsData,
  menuData: mocks.menuData,
  recipeData: mocks.recipeData,
}));

vi.mock('../utils/ingredientCatalog', () => ({
  normalizeLocalIngredient: mocks.normalizeLocalIngredient,
}));

const loadAppDataCrudModuleMock = vi.fn();

vi.mock('../utils/lazyCrud', () => ({
  loadAppDataCrudModule: (...args: unknown[]) => loadAppDataCrudModuleMock(...args),
}));

describe('useAppDataManager', () => {
  beforeEach(() => {
    mocks.deleteDataRecord.mockReset();
    mocks.upsertDataRecord.mockReset();
    mocks.normalizeLocalIngredient.mockClear();
    loadAppDataCrudModuleMock.mockResolvedValue({
      deleteDataRecord: mocks.deleteDataRecord,
      upsertDataRecord: mocks.upsertDataRecord,
    });
  });

  it('initializes normalized ingredient rows and base data collections from the seed data modules', () => {
    const { result } = renderHook(() => useAppDataManager('menu'));

    expect(mocks.normalizeLocalIngredient).toHaveBeenCalledWith(
      mocks.ingredientRow,
      mocks.recipeData,
      { forceRuntimeTaxonomy: true },
    );
    expect(result.current.ingredientRows).toEqual([mocks.normalizedIngredientRow]);
    expect(result.current.inventoryRows).toEqual(mocks.inventoryData);
    expect(result.current.menuRows).toEqual(mocks.menuData);
    expect(result.current.recipeRows).toEqual(mocks.recipeData);
    expect(result.current.configRows).toEqual(mocks.configData);
  });

  it('manages modal, edit, and delete transient state through the exposed helpers', () => {
    const { result } = renderHook(() => useAppDataManager('menu'));
    const rawData = [
      { id: 'MN-001', name: 'ข้าวไก่' },
      { id: 'MN-002', name: 'ข้าวหมู' },
    ];

    act(() => {
      result.current.openCreateModal();
    });

    expect(result.current.isModalOpen).toBe(true);
    expect(result.current.editData).toBeNull();
    expect(result.current.editRowIdx).toBeNull();

    act(() => {
      result.current.openEditModal(1, rawData);
      result.current.setDeleteConfirmIdx(0);
    });

    expect(result.current.editRowIdx).toBe(1);
    expect(result.current.editData).toEqual(rawData[1]);
    expect(result.current.deleteConfirmIdx).toBe(0);

    act(() => {
      result.current.resetTransientState();
    });

    expect(result.current.deleteConfirmIdx).toBeNull();
    expect(result.current.editRowIdx).toBeNull();
    expect(result.current.editData).toBeNull();
    expect(result.current.isModalOpen).toBe(true);

    act(() => {
      result.current.closeModal();
    });

    expect(result.current.isModalOpen).toBe(false);
    expect(result.current.editData).toBeNull();
    expect(result.current.editRowIdx).toBeNull();
  });

  it('applies delete patches and clears transient delete/edit state after confirming a deletion', async () => {
    const deletePatch = {
      menuRows: [{ id: 'MN-009', name: 'เมนูหลังลบ', category: 'อาหารหลัก', price: 70, cost: 9, margin: '87.1%' }],
    };
    mocks.deleteDataRecord.mockReturnValue(deletePatch);

    const { result } = renderHook(() => useAppDataManager('menu'));
    const rawData = [{ id: 'MN-001', name: 'ข้าวไก่' }];

    act(() => {
      result.current.openEditModal(0, rawData);
      result.current.setDeleteConfirmIdx(0);
    });

    await act(async () => {
      await result.current.handleDeleteConfirm(rawData);
    });

    expect(mocks.deleteDataRecord).toHaveBeenCalledWith(
      'menu',
      rawData[0],
      expect.objectContaining({
        ingredientRows: [mocks.normalizedIngredientRow],
        menuRows: mocks.menuData,
        recipeRows: mocks.recipeData,
      }),
    );
    expect(result.current.menuRows).toEqual(deletePatch.menuRows);
    expect(result.current.deleteConfirmIdx).toBeNull();
    expect(result.current.editRowIdx).toBeNull();
    expect(result.current.editData).toBeNull();
  });

  it('applies upsert patches and closes the modal after submitting form data', async () => {
    const upsertPatch = {
      recipeRows: [{ id: 'RC-002', name: 'สูตรใหม่', ingredients: 'อกไก่ 120g', totalCost: 12 }],
      menuRows: [{ id: 'MN-002', name: 'ข้าวไก่ใหม่', category: 'อาหารหลัก', price: 90, cost: 12, margin: '86.7%' }],
    };
    mocks.upsertDataRecord.mockReturnValue(upsertPatch);

    const { result } = renderHook(() => useAppDataManager('recipe'));
    const editRows = [{ id: 'RC-001', name: 'ข้าวไก่', ingredients: 'อกไก่ 100g', totalCost: 10 }];
    const formData = { name: 'สูตรใหม่', ingredients: 'อกไก่ 120g' };

    act(() => {
      result.current.openEditModal(0, editRows);
      result.current.setDeleteConfirmIdx(1);
    });

    await act(async () => {
      await result.current.handleModalSubmit(formData);
    });

    expect(mocks.upsertDataRecord).toHaveBeenCalledWith({
      activeTab: 'recipe',
      formData,
      editData: editRows[0],
      collections: expect.objectContaining({
        ingredientRows: [mocks.normalizedIngredientRow],
        recipeRows: mocks.recipeData,
      }),
    });
    expect(result.current.recipeRows).toEqual(upsertPatch.recipeRows);
    expect(result.current.menuRows).toEqual(upsertPatch.menuRows);
    expect(result.current.isModalOpen).toBe(false);
    expect(result.current.deleteConfirmIdx).toBeNull();
    expect(result.current.editRowIdx).toBeNull();
    expect(result.current.editData).toBeNull();
  });
});