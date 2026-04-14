import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildFallbackIngredientTaxonomyBundle } from '../data/app-config/ingredientTaxonomyReleases';
import {
  applyIngredientTaxonomyReleaseSource,
  resetIngredientTaxonomyRuntimeSource,
} from '../data/app-config/ingredientTaxonomyRuntime';
import type { IngredientRow, SupplierSyncItem } from '../types';
import {
  alignIngredientRowsToRuntimeTaxonomy,
  classifyByMakroTaxonomy,
  computeCogsPerUse,
  filterIngredientRows,
  getLinkedRecipeCount,
  mapStorageLabel,
  mapUnits,
  nextIngredientId,
  normalizeLocalIngredient,
} from './ingredientCatalog';

describe('ingredientCatalog', () => {
  beforeEach(() => {
    resetIngredientTaxonomyRuntimeSource();
  });

  afterEach(() => {
    resetIngredientTaxonomyRuntimeSource();
  });

  it('maps storage labels from supplier taxonomy text', () => {
    expect(mapStorageLabel('Frozen & Seafood')).toBe('แช่แข็ง (Frozen)');
    expect(mapStorageLabel('Chilled Dairy')).toBe('แช่เย็น (Chilled)');
    expect(mapStorageLabel('Dry room shelf')).toBe('ห้อง (Room Temp)');
    expect(mapStorageLabel('Fresh produce')).toBe('สด (Fresh)');
  });

  it('classifies Makro poultry items with chilled storage when the storage lane is chilled', () => {
    const item: SupplierSyncItem = {
      ingredient_id: '1',
      supplier_sku: 'SKU-001',
      name: 'อกไก่สด',
      taxonomy: {
        l1: 'chilled',
        l2: 'fresh and frozen | chicken',
        l3: 'Poultry | Fresh Poultry',
      },
      unit: 'kg',
      ap_price: 120,
    };

    expect(classifyByMakroTaxonomy(item)).toEqual({
      lifecycleCode: 'ingredients_ready_to_cook',
      lifecycleLabel: 'วัตถุดิบและสินค้าพร้อมปรุง (Ingredients & Ready-to-Cook)',
      mainCategoryCode: 'poultry',
      storage: 'แช่เย็น (Chilled)',
      storageConditionCode: 'chilled',
      mainCategory: 'เนื้อไก่และสัตว์ปีก (Poultry)',
      subCategoryCode: 'poultry_chilled',
      subCategory: 'เนื้อไก่แช่เย็น',
      specificTypeCode: 'chilled_chicken_parts',
      specificType: 'ชิ้นส่วนไก่แช่เย็น',
      categoryHierarchyIds: [
        'lifecycle:ingredients_ready_to_cook',
        'l1:poultry',
        'l2:poultry_chilled',
        'l3:chilled_chicken_parts',
      ],
      gpcBrickCode: '10005818',
      ledgerCode: '5120-COGS-POULTRY',
      defaultYieldPct: 0.85,
      shelfLifeDays: 5,
      allergenTags: [],
    });
  });

  it('routes office and household items into the non-food MRO lifecycle instead of forcing them into produce', () => {
    const item: SupplierSyncItem = {
      ingredient_id: '2',
      supplier_sku: 'SKU-MRO',
      name: 'สก๊อตช์-ไบรต์ ฟองน้ำ 3x4 นิ้ว',
      taxonomy: {
        l1: 'room temp',
        l2: 'household supplies',
        l3: 'cleaning supplies',
      },
      unit: 'unit',
      ap_price: 65,
    };

    expect(classifyByMakroTaxonomy(item)).toMatchObject({
      lifecycleCode: 'non_food_mro',
      mainCategory: 'วัสดุสิ้นเปลืองและอุปกรณ์ (Non-Food / MRO)',
      subCategory: 'อุปกรณ์ทำความสะอาดและของใช้',
      specificType: 'ทำความสะอาด / ของใช้',
      storage: 'ห้อง (Room Temp)',
      ledgerCode: '6110-MRO-CLEANING',
      gpcBrickCode: undefined,
    });
  });

  it('normalizes local ingredients with derived catalog metadata and linked recipe counts', () => {
    const ingredientRow: IngredientRow = {
      id: 'RM-001',
      name: 'อกไก่',
      category: 'ของสด',
      buyUnit: 'kg',
      useUnit: 'g',
      ratio: 1000,
      costPerUse: 0.12,
      minAlert: 1,
    };

    const result = normalizeLocalIngredient(ingredientRow, [
      { ingredients: 'อกไก่ 100g, น้ำปลา 10ml' },
      { ingredients: 'ข้าวสวย 150g' },
    ]);

    expect(result).toMatchObject({
      storage: 'แช่เย็น (Chilled)',
      storageConditionCode: 'chilled',
      lifecycleStage: 'วัตถุดิบและสินค้าพร้อมปรุง (Ingredients & Ready-to-Cook)',
      mainCategory: 'เนื้อไก่และสัตว์ปีก (Poultry)',
      subCategory: 'เนื้อไก่แช่เย็น',
      specificType: 'ชิ้นส่วนไก่แช่เย็น',
      source: 'ภายในระบบ',
      gpcBrickCode: '10005818',
      ledgerCode: '5120-COGS-POULTRY',
      defaultYieldPct: 0.85,
      refinedYieldPct: 0.85,
      refinementCount: 1,
      shelfLifeDays: 5,
      categoryHierarchyIds: [
        'lifecycle:ingredients_ready_to_cook',
        'l1:poultry',
        'l2:poultry_chilled',
        'l3:chilled_chicken_parts',
      ],
      linkedRecipes: 1,
    });
    expect(result.cogsPerUse).toBe(computeCogsPerUse(0.12, 0.85));
  });

  it('prefers the active runtime taxonomy bundle for classification and ingredient realignment', () => {
    const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
    const releasedBundle = {
      ...fallbackBundle,
      taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
        definition.specificTypeCode === 'chilled_chicken_parts'
          ? {
            ...definition,
            lifecycleLabel: 'Released Ingredients Lane',
            mainCategoryLabel: 'Released Poultry',
            subCategoryLabel: 'Released Chilled Poultry',
            specificTypeLabel: 'Released Chicken Cuts',
            allergenTags: ['soy'],
            matchKeywords: [...definition.matchKeywords, 'release chicken cue'],
          }
          : definition
      )),
    };

    applyIngredientTaxonomyReleaseSource({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'ingredient-runtime-r1',
      releasedAt: '2026-04-09T00:00:00Z',
      detail: 'active-release-found',
    });

    expect(classifyByMakroTaxonomy({
      ingredient_id: 'runtime-1',
      supplier_sku: 'SKU-RUNTIME-1',
      name: 'release chicken cue',
      taxonomy: {
        l1: 'chilled',
        l2: 'fresh and frozen | chicken',
        l3: 'Poultry | Fresh Poultry',
      },
      unit: 'kg',
      ap_price: 120,
    })).toMatchObject({
      lifecycleLabel: 'Released Ingredients Lane',
      mainCategory: 'Released Poultry',
      subCategory: 'Released Chilled Poultry',
      specificType: 'Released Chicken Cuts',
      allergenTags: ['soy'],
    });

    const alignedRows = alignIngredientRowsToRuntimeTaxonomy([
      {
        id: 'RM-001',
        name: 'อกไก่',
        category: 'ของสด',
        buyUnit: 'kg',
        useUnit: 'g',
        ratio: 1000,
        costPerUse: 0.12,
        minAlert: 1,
        lifecycleStage: 'Legacy Lane',
        mainCategory: 'Legacy Poultry',
        subCategory: 'Legacy Subcategory',
        specificType: 'Legacy Specific',
        categoryHierarchyIds: ['legacy'],
        allergenTags: ['legacy'],
      },
    ], []);

    expect(alignedRows[0]).toMatchObject({
      lifecycleStage: 'Released Ingredients Lane',
      mainCategory: 'Released Poultry',
      subCategory: 'Released Chilled Poultry',
      specificType: 'Released Chicken Cuts',
      categoryHierarchyIds: [
        'lifecycle:ingredients_ready_to_cook',
        'l1:poultry',
        'l2:poultry_chilled',
        'l3:chilled_chicken_parts',
      ],
      allergenTags: ['soy'],
    });
  });

  it('keeps code-backed room-temperature produce stable across repeated runtime realignment', () => {
    const roomTempRow: IngredientRow = {
      id: 'RM-002',
      name: 'พริกจินดาแห้ง — 30K–75K SHU',
      category: 'ของแห้ง',
      buyUnit: 'kg',
      useUnit: 'g',
      ratio: 1000,
      costPerUse: 0.12,
      minAlert: 0.5,
      storage: 'ห้อง (Room Temp)',
      storageConditionCode: 'room_temp',
      lifecycleStage: 'วัตถุดิบและสินค้าพร้อมปรุง (Ingredients & Ready-to-Cook)',
      lifecycleCode: 'ingredients_ready_to_cook',
      mainCategory: 'ผัก และผลไม้ (Vegetables & Fruits)',
      mainCategoryCode: 'vegetables_fruits',
      subCategory: 'ผัก',
      subCategoryCode: 'vegetables_room_temp',
      specificType: 'ผักสด (ประเภททนทาน)',
      specificTypeCode: 'hardy_room_temp_vegetables',
      categoryHierarchyIds: [
        'lifecycle:ingredients_ready_to_cook',
        'l1:vegetables_fruits',
        'l2:vegetables_room_temp',
        'l3:hardy_room_temp_vegetables',
      ],
      source: 'ภายในระบบ',
      gpcBrickCode: '10000263',
      defaultYieldPct: 0.78,
      refinedYieldPct: 0.78,
      refinementCount: 1,
      cogsPerUse: 0.1538,
      ledgerCode: '5170-COGS-PRODUCE',
      shelfLifeDays: 14,
      allergenTags: [],
      linkedRecipes: 0,
    };
    const rows = [roomTempRow];
    const alignedRows = alignIngredientRowsToRuntimeTaxonomy(rows, []);

    expect(alignedRows).toBe(rows);
    expect(alignedRows[0]).toMatchObject({
      storage: 'ห้อง (Room Temp)',
      storageConditionCode: 'room_temp',
      subCategoryCode: 'vegetables_room_temp',
      specificTypeCode: 'hardy_room_temp_vegetables',
      shelfLifeDays: 14,
    });
  });

  it('recovers taxonomy codes from stored labels when a legacy row is missing hierarchy ids', () => {
    const alignedRows = alignIngredientRowsToRuntimeTaxonomy([
      {
        id: 'RM-002',
        name: 'พริกจินดาแห้ง — 30K–75K SHU',
        category: 'ของแห้ง',
        buyUnit: 'kg',
        useUnit: 'g',
        ratio: 1000,
        costPerUse: 0.12,
        minAlert: 0.5,
        storage: 'ห้อง (Room Temp)',
        storageConditionCode: 'room_temp',
        lifecycleStage: 'วัตถุดิบและสินค้าพร้อมปรุง (Ingredients & Ready-to-Cook)',
        mainCategory: 'ผัก และผลไม้ (Vegetables & Fruits)',
        subCategory: 'ผัก',
        specificType: 'ผักสด (ประเภททนทาน)',
        source: 'ภายในระบบ',
        gpcBrickCode: '10000263',
        defaultYieldPct: 0.78,
        refinedYieldPct: 0.78,
        refinementCount: 1,
        cogsPerUse: 0.1538,
        ledgerCode: '5170-COGS-PRODUCE',
        shelfLifeDays: 14,
        allergenTags: [],
        linkedRecipes: 0,
      },
    ], []);

    expect(alignedRows[0]).toMatchObject({
      lifecycleCode: 'ingredients_ready_to_cook',
      mainCategoryCode: 'vegetables_fruits',
      subCategoryCode: 'vegetables_room_temp',
      specificTypeCode: 'hardy_room_temp_vegetables',
      categoryHierarchyIds: [
        'lifecycle:ingredients_ready_to_cook',
        'l1:vegetables_fruits',
        'l2:vegetables_room_temp',
        'l3:hardy_room_temp_vegetables',
      ],
      storage: 'ห้อง (Room Temp)',
      shelfLifeDays: 14,
    });
  });

  it('computes linked recipe counts by partial ingredient-name matching', () => {
    expect(getLinkedRecipeCount('น้ำปลา', [
      { ingredients: 'น้ำปลา 10ml, มะนาว 1 ลูก' },
      { ingredients: 'พริกแห้ง 5g' },
      { ingredients: 'ซอสน้ำปลา 15ml' },
    ])).toBe(2);
  });

  it('maps supplier units, generates the next ingredient id, and filters ingredient rows by catalog facets', () => {
    expect(mapUnits('L')).toEqual({ buyUnit: 'L', useUnit: 'ml', ratio: 1000 });
    expect(mapUnits('แพ็ค')).toEqual({ buyUnit: 'แพ็ค', useUnit: 'ชิ้น', ratio: 1 });
    expect(nextIngredientId([
      { id: 'RM-001' } as IngredientRow,
      { id: 'RM-099' } as IngredientRow,
      { id: 'LEGACY' } as IngredientRow,
    ])).toBe('RM-100');

    const filtered = filterIngredientRows([
      {
        id: 'RM-001',
        name: 'อกไก่',
        category: 'ของสด',
        buyUnit: 'kg',
        useUnit: 'g',
        ratio: 1000,
        costPerUse: 0.12,
        minAlert: 1,
        storage: 'แช่เย็น (Chilled)',
        mainCategory: 'เนื้อไก่ (Poultry)',
        subCategory: 'Poultry | Fresh Poultry',
      },
      {
        id: 'RM-002',
        name: 'น้ำปลา',
        category: 'เครื่องปรุง',
        buyUnit: 'ขวด',
        useUnit: 'ml',
        ratio: 300,
        costPerUse: 0.2,
        minAlert: 1,
        storage: 'ห้อง (Room Temp)',
        mainCategory: 'เครื่องปรุงและเครื่องเทศ',
        subCategory: 'เครื่องเทศบด / เครื่องปรุง (Spices / Condiment)',
      },
    ], {
      storage: 'แช่เย็น (Chilled)',
      main: 'เนื้อไก่ (Poultry)',
      sub: 'ทั้งหมด',
      specific: 'ทั้งหมด',
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('RM-001');
  });
});