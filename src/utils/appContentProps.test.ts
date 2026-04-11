import { describe, expect, it, vi } from 'vitest';
import { createAppContentProps } from './appContentProps';
import type { AppContentHandlers } from '../components/layout/appContentTypes';
import { getIngredientTaxonomyRuntimeSource } from '../data/app-config/ingredientTaxonomyRuntime';

describe('createAppContentProps', () => {
  it('groups view, static data, live data, catalog, and handlers into AppContent props', () => {
    const handlers = {
      setActiveTab: vi.fn(),
      setCalcItem: vi.fn(),
      setCalcWeight: vi.fn(),
      setCalcSellPrice: vi.fn(),
      onIngredientStorageFilterChange: vi.fn(),
      onIngredientMainFilterChange: vi.fn(),
      onIngredientSubFilterChange: vi.fn(),
      onIngredientSpecificFilterChange: vi.fn(),
      onToggleUnlinkedMenu: vi.fn(),
      onToggleUnlinkedRecipe: vi.fn(),
      onEditRow: vi.fn(),
      onSaveMasterSauceRow: vi.fn(async () => 'saved'),
      onDeleteRequest: vi.fn(),
      onDeleteCancel: vi.fn(),
      onDeleteConfirm: vi.fn(),
      onUpsertSupplierSyncSource: vi.fn(),
      onDeleteSupplierSyncSource: vi.fn(),
      onRefreshIngredientTaxonomyRuntime: vi.fn(async () => getIngredientTaxonomyRuntimeSource()),
    } satisfies AppContentHandlers;

    const result = createAppContentProps({
      view: {
        activeTab: 'ingredients',
        calcItem: 'chili',
        calcWeight: 100,
        calcSellPrice: 0,
        workspaceAudience: 'central',
        showOnlyUnlinkedMenu: false,
        showOnlyUnlinkedRecipe: false,
        ingredientStorageFilter: 'ทั้งหมด',
        ingredientMainFilter: 'ทั้งหมด',
        ingredientSubFilter: 'ทั้งหมด',
        ingredientSpecificFilter: 'ทั้งหมด',
        menuUnlinkedCount: 2,
        recipeUnlinkedCount: 1,
        editRowIdx: null,
        deleteConfirmIdx: null,
      },
      handlers,
      liveData: {
        ingredientRows: [],
        inventoryRows: [],
        purchaseRows: [],
        mainMenuRows: [],
        recipeLinkedData: [],
        masterSauceRows: [],
        salesRows: [],
        expenseRows: [],
        configRows: [],
      },
      catalog: {
        filteredIngredientRows: [],
        ingredientMainOptions: ['เนื้อสัตว์'],
        ingredientTaxonomySource: getIngredientTaxonomyRuntimeSource(),
        supplierSyncAudit: null,
        phase2Coverage: 0,
        phase3Coverage: 0,
        phase4Coverage: 0,
        ingredientStorageOptions: ['แช่เย็น'],
        ingredientSubOptions: ['ไก่'],
        ingredientSpecificOptions: ['อกไก่'],
      },
    });

    expect(result.view.activeTab).toBe('ingredients');
    expect(result.catalog.ingredientMainOptions).toEqual(['เนื้อสัตว์']);
    expect(result.data.ingredientRows).toEqual([]);
    expect(result.handlers).toBe(handlers);
  });
});