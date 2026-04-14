import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { MenuLinkedRow, RecipeLinkedRow } from '../types';
import { createCrudCollections } from '../test/factories';
import { buildTableData } from './tableData';

function createBuildTableDataArgs(overrides: Partial<Parameters<typeof buildTableData>[0]> = {}) {
  const collections = createCrudCollections();

  const ingredientRows = collections.ingredientRows.map((row, index) => (
    index === 0
      ? {
          ...row,
          storage: 'แช่เย็น',
          mainCategory: 'เนื้อสัตว์',
          subCategory: 'ไก่',
          gpcBrickCode: '10005818',
          defaultYieldPct: 0.85,
          refinedYieldPct: 0.8,
          refinementCount: 2,
          cogsPerUse: 0.125,
          ledgerCode: '5120-COGS-POULTRY',
          source: 'sync',
        }
      : row
  ));

  const mainMenuRows: MenuLinkedRow[] = [
    {
      ...collections.menuRows[0],
      linkedRecipeName: 'ข้าวไก่',
      recipeCost: 12,
      costDelta: 0,
    },
    {
      id: 'MN-002',
      name: 'ข้าวหมู',
      category: 'อาหารหลัก',
      price: 90,
      cost: 20,
      margin: '77.8%',
      linkedRecipeName: '-',
      recipeCost: null,
      costDelta: null,
    },
  ];

  const recipeLinkedData: RecipeLinkedRow[] = [
    {
      id: 'RC-001',
      name: 'ข้าวไก่',
      linkedMenuName: 'ข้าวไก่',
      ingredientCount: 2,
      ingredients: 'อกไก่ 100g, น้ำปลา 10ml',
      totalCost: '12',
    },
    {
      id: 'RC-002',
      name: 'ข้าวหมู',
      linkedMenuName: '-',
      ingredientCount: 1,
      ingredients: 'หมู 100g',
      totalCost: '10',
    },
  ];

  return {
    activeTab: 'ingredients',
    ingredientRows,
    inventoryData: collections.inventoryRows,
    purchaseData: collections.purchaseRows,
    mainMenuRows,
    recipeLinkedData,
    masterSauceData: collections.masterSauceRows,
    salesRecordData: collections.salesRows,
    expenseData: collections.expenseRows,
    configData: collections.configRows,
    showOnlyUnlinkedMenu: false,
    showOnlyUnlinkedRecipe: false,
    ...overrides,
  };
}

function renderCells(cells: ReactNode[]) {
  return render(
    <div>
      {cells.map((cell, index) => <div key={index}>{cell as ReactNode}</div>)}
    </div>,
  );
}

describe('buildTableData', () => {
  it('builds the ingredients table with enriched raw data and formatted cells', () => {
    const result = buildTableData(createBuildTableDataArgs());

    expect(result.columns).toContain('Storage');
    expect(result.rawData[0]).toMatchObject({
      id: 'RM-001',
      storage: 'แช่เย็น',
      mainCategory: 'เนื้อสัตว์',
      gpcBrickCode: '10005818',
      cogsPerUse: 0.125,
      ledgerCode: '5120-COGS-POULTRY',
      source: 'sync',
    });

    renderCells(result.data[0]);

    expect(screen.getByText('แช่เย็น')).toBeTruthy();
    expect(screen.getByText('1:1000')).toBeTruthy();
    expect(screen.getByText('฿0.125')).toBeTruthy();
    expect(screen.getByText('sync')).toBeTruthy();
  });

  it('filters menu rows to only the unlinked entries when requested', () => {
    const result = buildTableData(createBuildTableDataArgs({
      activeTab: 'menu',
      showOnlyUnlinkedMenu: true,
    }));

    expect(result.rawData).toHaveLength(1);
    expect(result.rawData[0]).toMatchObject({
      id: 'MN-002',
      linkedRecipe: '-',
      recipeCost: 0,
      costDelta: 0,
    });

    renderCells(result.data[0]);

    expect(screen.getByText('ข้าวหมู')).toBeTruthy();
    expect(screen.getByText('77.8%')).toBeTruthy();
  });

  it('filters recipe rows to only the unlinked entries when requested', () => {
    const result = buildTableData(createBuildTableDataArgs({
      activeTab: 'recipe',
      showOnlyUnlinkedRecipe: true,
    }));

    expect(result.rawData).toHaveLength(1);
    expect(result.rawData[0]).toMatchObject({
      id: 'RC-002',
      linkedMenu: '-',
      ingredientCount: 1,
    });

    renderCells(result.data[0]);

    expect(screen.getByText('ข้าวหมู')).toBeTruthy();
    expect(screen.getByText('หมู 100g')).toBeTruthy();
    expect(screen.getByText('฿10')).toBeTruthy();
  });

  it('returns the fallback table when the tab is unknown', () => {
    const result = buildTableData(createBuildTableDataArgs({ activeTab: 'unknown' }));

    expect(result.columns).toEqual(['ข้อมูล']);
    expect(result.rawData).toEqual([]);
    expect(result.data).toEqual([['กรุณาเพิ่มข้อมูล']]);
  });

  it('filters supplier sync source rows out of the generic config table', () => {
    const result = buildTableData(createBuildTableDataArgs({
      activeTab: 'config',
      configData: [
        { category: 'หมวดหมู่เมนู', value: 'อาหารหลัก' },
        { category: 'supplier_sync_source:vendor_a', value: '{"label":"Vendor A"}' },
      ],
    }));

    expect(result.rawData).toEqual([
      { category: 'หมวดหมู่เมนู', value: 'อาหารหลัก' },
    ]);
  });
});