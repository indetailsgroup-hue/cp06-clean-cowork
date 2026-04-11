import { vi } from 'vitest';
import { getIngredientTaxonomyRuntimeSource } from '../../data/app-config/ingredientTaxonomyRuntime';
import type {
  DataTableHandlers,
  DataTableIngredientFiltersProps,
  DataTableRecordsCardProps,
  DataTableTabProps,
  DataTableToolbarProps,
} from '../../components/tabs/dataTableTypes';

export function createDataTableHandlers() {
  return {
    onIngredientStorageFilterChange: vi.fn(),
    onIngredientMainFilterChange: vi.fn(),
    onIngredientSubFilterChange: vi.fn(),
    onIngredientSpecificFilterChange: vi.fn(),
    onToggleUnlinkedMenu: vi.fn(),
    onToggleUnlinkedRecipe: vi.fn(),
    onEditRow: vi.fn(),
    onDeleteRequest: vi.fn(),
    onDeleteCancel: vi.fn(),
    onDeleteConfirm: vi.fn(),
  } satisfies DataTableHandlers;
}

export function createDataTableToolbarProps(overrides: Partial<DataTableToolbarProps> = {}) {
  const handlers = createDataTableHandlers();

  return {
    activeTab: 'menu',
    showOnlyUnlinkedMenu: false,
    showOnlyUnlinkedRecipe: false,
    menuUnlinkedCount: 2,
    recipeUnlinkedCount: 1,
    onToggleUnlinkedMenu: handlers.onToggleUnlinkedMenu,
    onToggleUnlinkedRecipe: handlers.onToggleUnlinkedRecipe,
    ...overrides,
  } satisfies DataTableToolbarProps;
}

export function createDataTableIngredientFilterProps(overrides: Partial<DataTableIngredientFiltersProps> = {}) {
  const handlers = createDataTableHandlers();

  return {
    ingredientStorageFilter: 'ทั้งหมด',
    ingredientMainFilter: 'ทั้งหมด',
    ingredientSubFilter: 'ทั้งหมด',
    ingredientSpecificFilter: 'ทั้งหมด',
    ingredientStorageOptions: ['แช่เย็น'],
    ingredientMainOptions: ['เนื้อสัตว์'],
    ingredientSubOptions: ['ไก่'],
    ingredientSpecificOptions: ['อกไก่'],
    onIngredientStorageFilterChange: handlers.onIngredientStorageFilterChange,
    onIngredientMainFilterChange: handlers.onIngredientMainFilterChange,
    onIngredientSubFilterChange: handlers.onIngredientSubFilterChange,
    onIngredientSpecificFilterChange: handlers.onIngredientSpecificFilterChange,
    ...overrides,
  } satisfies DataTableIngredientFiltersProps;
}

export function createRowActionHandlers() {
  return {
    onEditRow: vi.fn(),
    onDeleteRequest: vi.fn(),
    onDeleteCancel: vi.fn(),
    onDeleteConfirm: vi.fn(),
  };
}

export function createDataTableTabTestProps() {
  return {
    activeTab: 'ingredients',
    tbl: {
      columns: ['ชื่อ'],
      rawData: [{ name: 'อกไก่' }],
      data: [['อกไก่']],
    },
    overview: {
      ingredientRowsCount: 10,
      filteredIngredientCount: 6,
      ingredientMainCount: 3,
      ingredientTaxonomySource: getIngredientTaxonomyRuntimeSource(),
      onRefreshIngredientTaxonomyRuntime: vi.fn(async () => getIngredientTaxonomyRuntimeSource()),
      supplierSyncAudit: {
        sourceCount: 1,
        sourceLabels: ['Makro Search API'],
        totalFound: 100,
        pulled: 90,
        pulledUnique: 80,
        sources: [
          {
            key: 'makro_search_api',
            label: 'Makro Search API',
            found: 100,
            pulled: 90,
            pulledUnique: 80,
          },
        ],
      },
      phase2Coverage: 8,
      phase3Coverage: 5,
      phase4Coverage: 2,
      ingredientStorageFilter: 'ทั้งหมด',
      ingredientMainFilter: 'ทั้งหมด',
      ingredientSubFilter: 'ทั้งหมด',
      ingredientSpecificFilter: 'ทั้งหมด',
      ingredientStorageOptions: ['แช่เย็น'],
      ingredientMainOptions: ['เนื้อสัตว์'],
      ingredientSubOptions: ['ไก่'],
      ingredientSpecificOptions: ['อกไก่'],
    },
    records: {
      showOnlyUnlinkedMenu: false,
      showOnlyUnlinkedRecipe: false,
      menuUnlinkedCount: 2,
      recipeUnlinkedCount: 1,
      editRowIdx: null,
      deleteConfirmIdx: null,
      ingredientStorageFilter: 'ทั้งหมด',
      ingredientMainFilter: 'ทั้งหมด',
      ingredientSubFilter: 'ทั้งหมด',
      ingredientSpecificFilter: 'ทั้งหมด',
      ingredientStorageOptions: ['แช่เย็น'],
      ingredientMainOptions: ['เนื้อสัตว์'],
      ingredientSubOptions: ['ไก่'],
      ingredientSpecificOptions: ['อกไก่'],
    },
    config: {
      configRows: [],
      onUpsertSupplierSyncSource: vi.fn(),
      onDeleteSupplierSyncSource: vi.fn(),
    },
    handlers: createDataTableHandlers(),
  } satisfies DataTableTabProps;
}

export function createDataTableRecordsCardProps(overrides: Partial<DataTableRecordsCardProps> = {}) {
  const props = createDataTableTabTestProps();

  return {
    activeTab: props.activeTab,
    tbl: props.tbl,
    ...props.records,
    onIngredientStorageFilterChange: props.handlers.onIngredientStorageFilterChange,
    onIngredientMainFilterChange: props.handlers.onIngredientMainFilterChange,
    onIngredientSubFilterChange: props.handlers.onIngredientSubFilterChange,
    onIngredientSpecificFilterChange: props.handlers.onIngredientSpecificFilterChange,
    onToggleUnlinkedMenu: props.handlers.onToggleUnlinkedMenu,
    onToggleUnlinkedRecipe: props.handlers.onToggleUnlinkedRecipe,
    onEditRow: props.handlers.onEditRow,
    onDeleteRequest: props.handlers.onDeleteRequest,
    onDeleteCancel: props.handlers.onDeleteCancel,
    onDeleteConfirm: props.handlers.onDeleteConfirm,
    ...overrides,
  } satisfies DataTableRecordsCardProps;
}