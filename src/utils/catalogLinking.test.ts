import { describe, expect, it } from 'vitest';
import type { MenuRow, RecipeRow } from '../types';
import {
  buildMenuLinkedData,
  buildRecipeLinkedData,
  findBestMenuByRecipeName,
  findBestRecipeByMenuName,
  inferMenuCategory,
} from './catalogLinking';

const menuRows = [
  {
    id: 'M-001',
    name: 'กะเพราไก่ (ไข่ดาว)',
    category: '',
    price: 89,
    cost: 25,
    margin: '0%',
  },
  {
    id: 'M-002',
    name: 'ซอสแกงเขียวหวาน',
    category: '',
    price: 120,
    cost: 45,
    margin: '0%',
  },
  {
    id: 'M-003',
    name: 'ชาไทยเย็น',
    category: '',
    price: 55,
    cost: 8.5,
    margin: '0%',
  },
] satisfies MenuRow[];

const recipeRows = [
  {
    id: 'R-001',
    name: 'กะเพราไก่',
    ingredients: 'ไก่ 120g, ใบกะเพรา 15g, ซอส 20g',
    totalCost: 23.457,
  },
  {
    id: 'R-002',
    name: 'ชาไทย',
    ingredients: 'ชา 15g, นมข้น 30ml; น้ำตาล 20g',
    totalCost: 8.2,
  },
] satisfies RecipeRow[];

describe('catalogLinking', () => {
  it('matches menu and recipe names using normalized exact and partial comparisons', () => {
    expect(findBestRecipeByMenuName('กะเพราไก่ (ไข่ดาว)', recipeRows)?.id).toBe('R-001');
    expect(findBestMenuByRecipeName('ชาไทย', menuRows)?.id).toBe('M-003');
    expect(findBestRecipeByMenuName('', recipeRows)).toBeNull();
  });

  it('infers menu categories from menu-name keywords and preserves explicit fallback categories', () => {
    expect(inferMenuCategory('ซอสแกงเขียวหวาน')).toBe('เครื่องแกง & Master Sauce');
    expect(inferMenuCategory('ชาไทยเย็น')).toBe('เครื่องดื่ม');
    expect(inferMenuCategory('เมนูลับประจำวัน', 'เมนูพิเศษ')).toBe('เมนูพิเศษ');
    expect(inferMenuCategory('เมนูลับประจำวัน')).toBe('อาหารหลัก');
  });

  it('builds linked menu rows with inferred categories and rounded cost deltas', () => {
    const result = buildMenuLinkedData(menuRows, recipeRows);

    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({
      id: 'M-001',
      category: 'อาหารหลัก',
      linkedRecipeName: 'กะเพราไก่',
      recipeCost: 23.457,
      costDelta: 1.543,
      mergedCost: 23.457,
    });
    expect(result[1]).toMatchObject({
      id: 'M-002',
      category: 'เครื่องแกง & Master Sauce',
      linkedRecipeName: '-',
      recipeCost: null,
      costDelta: null,
      mergedCost: 45,
    });
    expect(result[2]).toMatchObject({
      id: 'M-003',
      category: 'เครื่องดื่ม',
      linkedRecipeName: 'ชาไทย',
      recipeCost: 8.2,
      costDelta: 0.3,
      mergedCost: 8.2,
    });
  });

  it('builds linked recipe rows with linked menu prices and normalized ingredient counts', () => {
    const result = buildRecipeLinkedData(recipeRows, menuRows);

    expect(result).toEqual([
      expect.objectContaining({
        id: 'R-001',
        linkedMenuName: 'กะเพราไก่ (ไข่ดาว)',
        linkedMenuPrice: 89,
        ingredientCount: 3,
      }),
      expect.objectContaining({
        id: 'R-002',
        linkedMenuName: 'ชาไทยเย็น',
        linkedMenuPrice: 55,
        ingredientCount: 2,
      }),
    ]);
  });
});