import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IngredientRow, RecipeRow, SupplierSyncResponse } from '../types';
import { useSupplierSync } from './useSupplierSync';

const recipeRows: RecipeRow[] = [
  { id: 'RC-001', name: 'ข้าวไก่', ingredients: 'อกไก่ 100g', totalCost: 10 },
  { id: 'RC-002', name: 'ต้มไก่', ingredients: 'น่องไก่ 120g', totalCost: 12 },
];

const existingIngredientRow: IngredientRow = {
  id: 'RM-005',
  name: 'อกไก่เดิม',
  category: 'ของสด',
  buyUnit: 'kg',
  useUnit: 'g',
  ratio: 1000,
  costPerUse: 0.1,
  minAlert: 2,
  supplierSku: 'SKU-EXIST',
  storage: 'แช่เย็น (Chilled)',
  mainCategory: 'เนื้อไก่ (Poultry)',
  subCategory: 'Poultry | Fresh Poultry',
  source: 'Makro Pro',
  gpcBrickCode: '10005818',
  defaultYieldPct: 0.85,
  refinedYieldPct: 0.8,
  refinementCount: 2,
  cogsPerUse: 0.125,
  ledgerCode: '5120-COGS-POULTRY',
  linkedRecipes: 7,
};

const createFetchResponse = (payload: SupplierSyncResponse, ok = true) => ({
  ok,
  json: vi.fn().mockResolvedValue(payload),
}) as unknown as Response;

describe('useSupplierSync', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('syncs supplier items, updates ingredient rows, and clears the success notice after the timeout', async () => {
    vi.useFakeTimers();

    let ingredientRows = [existingIngredientRow];
    const setIngredientRows = vi.fn((updater: IngredientRow[] | ((rows: IngredientRow[]) => IngredientRow[])) => {
      ingredientRows = typeof updater === 'function' ? updater(ingredientRows) : updater;
    });

    fetchMock.mockResolvedValue(createFetchResponse({
      success: true,
      data: {
        poultry: [
          {
            ingredient_id: '1',
            supplier_sku: 'SKU-EXIST',
            name: 'อกไก่',
            taxonomy: {
              l1: 'chilled',
              l2: 'fresh and frozen | chicken',
              l3: 'Poultry | Fresh Poultry',
            },
            unit: 'kg',
            ap_price: 120,
            yield_percentage: 0.9,
          },
          {
            ingredient_id: '2',
            supplier_sku: 'SKU-NEW',
            name: 'น่องไก่',
            taxonomy: {
              l1: 'chilled',
              l2: 'fresh and frozen | chicken',
              l3: 'Poultry | Fresh Poultry',
            },
            unit: 'kg',
            ap_price: 100,
            yield_percentage: 0.88,
          },
        ],
      },
      audit: {
        makroFoundTotal: 20,
        pulledTotal: 2,
        pulledUniqueSku: 2,
      },
    }));

    const { result } = renderHook(() => useSupplierSync({ recipeRows, setIngredientRows }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(fetchMock).toHaveBeenCalledWith('/supplier-api/api/sync-all', { method: 'POST' });
    expect(setIngredientRows).toHaveBeenCalledTimes(1);
    expect(ingredientRows).toEqual([
      expect.objectContaining({
        id: 'RM-005',
        supplierSku: 'SKU-EXIST',
        minAlert: 2,
        refinementCount: 3,
        refinedYieldPct: 0.8333,
        linkedRecipes: 7,
      }),
      expect.objectContaining({
        id: 'RM-007',
        supplierSku: 'SKU-NEW',
        name: 'น่องไก่',
        source: 'Makro Pro',
        refinementCount: 1,
        linkedRecipes: 1,
      }),
    ]);
    expect(result.current.supplierSyncAudit).toEqual({
      makroFound: 20,
      pulled: 2,
      pulledUnique: 2,
    });
    expect(result.current.supplierSyncStatus).toEqual({
      type: 'success',
      message: 'Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 1 รายการ',
    });
    expect(result.current.isSupplierSyncing).toBe(false);

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(result.current.supplierSyncStatus).toEqual({ type: 'idle', message: '' });
  });

  it('surfaces supplier sync errors without mutating ingredient rows', async () => {
    const setIngredientRows = vi.fn();

    fetchMock.mockResolvedValue(createFetchResponse({
      success: false,
      error: 'sync failed',
    }, false));

    const { result } = renderHook(() => useSupplierSync({ recipeRows, setIngredientRows }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(setIngredientRows).not.toHaveBeenCalled();
    expect(result.current.supplierSyncAudit).toBeNull();
    expect(result.current.supplierSyncStatus).toEqual({
      type: 'error',
      message: 'sync failed',
    });
    expect(result.current.isSupplierSyncing).toBe(false);
  });
});