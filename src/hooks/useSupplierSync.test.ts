import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigRow, IngredientRow, RecipeRow, SupplierSyncResponse } from '../types';
import * as ingredientTaxonomyRuntime from '../data/app-config/ingredientTaxonomyRuntime';
import { buildFallbackIngredientTaxonomyBundle } from '../data/app-config/ingredientTaxonomyReleases';
import { useSupplierSync } from './useSupplierSync';

const configRows: ConfigRow[] = [
  {
    category: 'supplier_sync_source:makro_search_api',
    value: JSON.stringify({
      label: 'Makro Search API',
      endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
    }),
  },
];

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
  source: 'Makro Search API',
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

function createReleasedTaxonomySource(projectionId: string, mainCategoryLabel: string) {
  const fallbackBundle = buildFallbackIngredientTaxonomyBundle();

  return {
    status: 'release-projection' as const,
    bundle: {
      ...fallbackBundle,
      taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
        definition.specificTypeCode === 'chilled_chicken_parts'
          ? {
            ...definition,
            mainCategoryLabel,
          }
          : definition
      )),
    },
    projectionId,
    releasedAt: '2026-04-09T00:00:00.000Z',
    detail: 'active-release-found',
  };
}

describe('useSupplierSync', () => {
  const fetchMock = vi.fn();
  const releasedTaxonomySource = createReleasedTaxonomySource('ingredient-taxonomy-r1', 'เนื้อไก่และสัตว์ปีก (Poultry)');

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    ingredientTaxonomyRuntime.resetIngredientTaxonomyRuntimeSource();
    vi.unstubAllGlobals();
  });

  it('syncs supplier items, updates ingredient rows, and clears the success notice after the timeout', async () => {
    vi.useFakeTimers();
    const ensureRuntimeSpy = vi.spyOn(ingredientTaxonomyRuntime, 'ensureIngredientTaxonomyRuntimeSource').mockResolvedValue(releasedTaxonomySource);
    const onTaxonomySourceResolved = vi.fn();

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
            source_key: 'makro_search_api',
            source_name: 'Makro Search API',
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
            source_key: 'makro_search_api',
            source_name: 'Makro Search API',
          },
        ],
      },
      audit: {
        sourceCount: 1,
        sourceLabels: ['Makro Search API'],
        totalFound: 20,
        pulledTotal: 2,
        pulledUniqueSku: 2,
        sources: [
          {
            key: 'makro_search_api',
            label: 'Makro Search API',
            found: 20,
            pulled: 2,
            pulledUnique: 2,
          },
        ],
      },
    }));

    const { result } = renderHook(() => useSupplierSync({
      configRows,
      recipeRows,
      setIngredientRows,
      onTaxonomySourceResolved,
    }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(ensureRuntimeSpy).toHaveBeenCalledTimes(1);
    expect(ensureRuntimeSpy.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/supplier-api/api/sync-all', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }));
    expect(onTaxonomySourceResolved).toHaveBeenCalledWith(releasedTaxonomySource);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      sources: [
        expect.objectContaining({
          key: 'makro_search_api',
          label: 'Makro Search API',
          endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
        }),
      ],
    });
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
        source: 'Makro Search API',
        lifecycleStage: 'วัตถุดิบและสินค้าพร้อมปรุง (Ingredients & Ready-to-Cook)',
        mainCategory: 'เนื้อไก่และสัตว์ปีก (Poultry)',
        subCategory: 'เนื้อไก่แช่เย็น',
        specificType: 'ชิ้นส่วนไก่แช่เย็น',
        refinementCount: 1,
        linkedRecipes: 1,
      }),
    ]);
    expect(result.current.supplierSyncAudit).toEqual({
      sourceCount: 1,
      sourceLabels: ['Makro Search API'],
      totalFound: 20,
      pulled: 2,
      pulledUnique: 2,
      sources: [
        {
          key: 'makro_search_api',
          label: 'Makro Search API',
          found: 20,
          pulled: 2,
          pulledUnique: 2,
        },
      ],
    });
    expect(result.current.supplierSyncStatus).toEqual({
      type: 'success',
      message: 'Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 1 รายการ',
      taxonomySource: {
        status: 'release-projection',
        projectionId: 'ingredient-taxonomy-r1',
      },
    });
    expect(result.current.isSupplierSyncing).toBe(false);

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(result.current.supplierSyncStatus).toEqual({ type: 'idle', message: '' });
  });

  it('keeps the latest sync notice alive when runs finish back to back', async () => {
    vi.useFakeTimers();
    vi.spyOn(ingredientTaxonomyRuntime, 'ensureIngredientTaxonomyRuntimeSource').mockResolvedValue(releasedTaxonomySource);

    let ingredientRows = [existingIngredientRow];
    const setIngredientRows = vi.fn((updater: IngredientRow[] | ((rows: IngredientRow[]) => IngredientRow[])) => {
      ingredientRows = typeof updater === 'function' ? updater(ingredientRows) : updater;
    });

    fetchMock
      .mockResolvedValueOnce(createFetchResponse({
        success: true,
        data: {
          poultry: [
            {
              ingredient_id: '2',
              supplier_sku: 'SKU-NEW-A',
              name: 'น่องไก่ใหม่',
              taxonomy: {
                l1: 'chilled',
                l2: 'fresh and frozen | chicken',
                l3: 'Poultry | Fresh Poultry',
              },
              unit: 'kg',
              ap_price: 110,
              yield_percentage: 0.88,
              source_key: 'makro_search_api',
              source_name: 'Makro Search API',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Makro Search API'],
          totalFound: 1,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'makro_search_api',
              label: 'Makro Search API',
              found: 1,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }))
      .mockResolvedValueOnce(createFetchResponse({
        success: true,
        data: {
          poultry: [
            {
              ingredient_id: '1',
              supplier_sku: 'SKU-EXIST',
              name: 'อกไก่เดิม',
              taxonomy: {
                l1: 'chilled',
                l2: 'fresh and frozen | chicken',
                l3: 'Poultry | Fresh Poultry',
              },
              unit: 'kg',
              ap_price: 125,
              yield_percentage: 0.91,
              source_key: 'makro_search_api',
              source_name: 'Makro Search API',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Makro Search API'],
          totalFound: 1,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'makro_search_api',
              label: 'Makro Search API',
              found: 1,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }));

    const { result } = renderHook(() => useSupplierSync({ configRows, recipeRows, setIngredientRows }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(result.current.supplierSyncStatus).toMatchObject({
      type: 'success',
      message: 'Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 0 รายการ',
    });

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(result.current.supplierSyncStatus).toMatchObject({
      type: 'success',
      message: 'Sync สำเร็จ: เพิ่ม 0 รายการ · อัปเดต 1 รายการ',
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.supplierSyncStatus).toMatchObject({
      type: 'success',
      message: 'Sync สำเร็จ: เพิ่ม 0 รายการ · อัปเดต 1 รายการ',
    });

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(result.current.supplierSyncStatus).toEqual({ type: 'idle', message: '' });
    expect(ingredientRows.find((row) => row.supplierSku === 'SKU-EXIST')).toBeTruthy();
  });

  it('surfaces supplier sync errors without mutating ingredient rows', async () => {
    vi.spyOn(ingredientTaxonomyRuntime, 'ensureIngredientTaxonomyRuntimeSource').mockResolvedValue(releasedTaxonomySource);
    const setIngredientRows = vi.fn();
    const onTaxonomySourceResolved = vi.fn();

    fetchMock.mockResolvedValue(createFetchResponse({
      success: false,
      error: 'sync failed',
    }, false));

    const { result } = renderHook(() => useSupplierSync({
      configRows,
      recipeRows,
      setIngredientRows,
      onTaxonomySourceResolved,
    }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(setIngredientRows).not.toHaveBeenCalled();
    expect(onTaxonomySourceResolved).not.toHaveBeenCalled();
    expect(result.current.supplierSyncAudit).toBeNull();
    expect(result.current.supplierSyncStatus).toEqual({
      type: 'error',
      message: 'sync failed',
      taxonomySource: {
        status: 'release-projection',
        projectionId: 'ingredient-taxonomy-r1',
      },
    });
    expect(result.current.isSupplierSyncing).toBe(false);
  });

  it('fails closed when saved supplier sources exist but none are active or valid', async () => {
    vi.spyOn(ingredientTaxonomyRuntime, 'ensureIngredientTaxonomyRuntimeSource').mockResolvedValue(releasedTaxonomySource);
    const setIngredientRows = vi.fn();
    const disabledConfigRows: ConfigRow[] = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          active: false,
        }),
      },
    ];

    const { result } = renderHook(() => useSupplierSync({ configRows: disabledConfigRows, recipeRows, setIngredientRows }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(setIngredientRows).not.toHaveBeenCalled();
    expect(result.current.supplierSyncStatus).toEqual({
      type: 'error',
      message: 'ยังไม่มี active supplier source ที่ใช้งานได้ กรุณาเปิดใช้งาน source หรือแก้ config ที่ parse ไม่ผ่านก่อน sync',
      taxonomySource: {
        status: 'release-projection',
        projectionId: 'ingredient-taxonomy-r1',
      },
    });
  });

  it('pins supplier sync classification to the taxonomy snapshot ensured at sync start', async () => {
    vi.spyOn(ingredientTaxonomyRuntime, 'ensureIngredientTaxonomyRuntimeSource').mockResolvedValue(
      createReleasedTaxonomySource('ingredient-taxonomy-r1', 'Pinned Poultry'),
    );

    let ingredientRows: IngredientRow[] = [];
    const setIngredientRows = vi.fn((updater: IngredientRow[] | ((rows: IngredientRow[]) => IngredientRow[])) => {
      ingredientRows = typeof updater === 'function' ? updater(ingredientRows) : updater;
    });

    fetchMock.mockImplementation(async () => {
      ingredientTaxonomyRuntime.applyIngredientTaxonomyReleaseSource(
        createReleasedTaxonomySource('ingredient-taxonomy-r2', 'Refreshed Poultry'),
      );

      return createFetchResponse({
        success: true,
        data: {
          poultry: [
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
              source_key: 'makro_search_api',
              source_name: 'Makro Search API',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Makro Search API'],
          totalFound: 1,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'makro_search_api',
              label: 'Makro Search API',
              found: 1,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      });
    });

    const { result } = renderHook(() => useSupplierSync({ configRows, recipeRows, setIngredientRows }));

    await act(async () => {
      await result.current.handleSupplierSync();
    });

    expect(ingredientRows[0]).toMatchObject({
      supplierSku: 'SKU-NEW',
      mainCategory: 'Pinned Poultry',
    });
    expect(ingredientTaxonomyRuntime.getIngredientTaxonomyRuntimeSource()).toMatchObject({
      status: 'release-projection',
      projectionId: 'ingredient-taxonomy-r2',
    });
  });
});