import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MenuLinkedRow, RecipeLinkedRow } from '../../types';
import { createCrudCollections } from '../../test/factories';
import {
  buildMasterSauceTable,
  buildMenuTable,
  buildRecipeTable,
} from './catalogTables';

function renderRows(rows: ReactNode[][]) {
  return render(
    <div>
      {rows.map((row, rowIndex) => (
        <div key={rowIndex}>
          {row.map((cell, cellIndex) => <div key={`${rowIndex}-${cellIndex}`}>{cell}</div>)}
        </div>
      ))}
    </div>,
  );
}

describe('catalog table builders', () => {
  it('buildMenuTable filters to unlinked menu rows and normalizes nullable recipe costs', () => {
    const menuRows: MenuLinkedRow[] = [
      {
        id: 'MN-001',
        name: 'ข้าวไก่',
        category: 'อาหารหลัก',
        price: 80,
        cost: 12,
        margin: '85%',
        linkedRecipeName: 'สูตรข้าวไก่',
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

    const result = buildMenuTable(menuRows, true);

    expect(result.columns).toContain('สูตรที่เชื่อม');
    expect(result.rawData).toEqual([
      {
        id: 'MN-002',
        name: 'ข้าวหมู',
        category: 'อาหารหลัก',
        price: 90,
        cost: 20,
        margin: '77.8%',
        linkedRecipe: '-',
        recipeCost: 0,
        costDelta: 0,
      },
    ]);

    renderRows(result.data);

    expect(screen.getByText('ข้าวหมู')).toBeTruthy();
    expect(screen.getByText('77.8%')).toBeTruthy();
    expect(screen.getByText('฿20.00')).toBeTruthy();
    expect(screen.getAllByText('-')).toHaveLength(3);
  });

  it('buildRecipeTable filters to unlinked recipes and keeps linked-menu metadata in rawData', () => {
    const recipeRows: RecipeLinkedRow[] = [
      {
        id: 'RC-001',
        name: 'สูตรข้าวไก่',
        linkedMenuName: 'ข้าวไก่',
        ingredientCount: 2,
        ingredients: 'อกไก่ 100g, น้ำปลา 10ml',
        totalCost: '12',
      },
      {
        id: 'RC-002',
        name: 'สูตรข้าวหมู',
        linkedMenuName: '-',
        ingredientCount: 1,
        ingredients: 'หมู 100g',
        totalCost: '10',
      },
    ];

    const result = buildRecipeTable(recipeRows, true);

    expect(result.columns).toContain('เมนูที่เชื่อม');
    expect(result.rawData).toEqual([
      {
        id: 'RC-002',
        menu: 'สูตรข้าวหมู',
        totalCost: '10',
        ingredients: 'หมู 100g',
        linkedMenu: '-',
        ingredientCount: 1,
      },
    ]);

    renderRows(result.data);

    expect(screen.getByText('สูตรข้าวหมู')).toBeTruthy();
    expect(screen.getByText('หมู 100g')).toBeTruthy();
    expect(screen.getByText('฿10')).toBeTruthy();
  });

  it('buildMasterSauceTable maps raw sauce data and renders cost summary cells', () => {
    const collections = createCrudCollections();

    const result = buildMasterSauceTable(collections.masterSauceRows);

    expect(result.columns).toEqual(['รหัส', 'ชื่อเครื่องแกง/ซอส', 'จำนวนวัตถุดิบ', 'ส่วนผสมหลัก', 'Yield', 'ต้นทุนรวม', 'ต้นทุน/g']);
    expect(result.rawData).toEqual([
      {
        id: 'CP-001',
        name: 'ซอสไก่',
        totalCost: 12,
        yield: '1,000 g',
        ingredientCount: 2,
        targetCost: 0.012,
        ingredients: 'อกไก่ 100g, น้ำปลา 10ml',
      },
    ]);

    renderRows(result.data);

    expect(screen.getByText('ซอสไก่')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('อกไก่ 100g, น้ำปลา 10ml')).toBeTruthy();
    expect(screen.getByText('฿12')).toBeTruthy();
    expect(screen.getByText('฿0.012')).toBeTruthy();
  });
});