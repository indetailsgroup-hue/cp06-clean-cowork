import { describe, expect, it } from 'vitest';
import type { MenuLinkedRow, RecipeLinkedRow } from '../../../types';
import { deriveDashboardPortfolioSnapshot } from './dashboardPortfolioSnapshot';

describe('deriveDashboardPortfolioSnapshot', () => {
  it('classifies passing, at-risk, missing-recipe, and orphan recipe states', () => {
    const mainMenuRows: MenuLinkedRow[] = [
      {
        id: 'MN-001',
        name: 'กะเพราเนื้อ',
        category: 'อาหารหลัก',
        price: 129,
        cost: 41.2,
        margin: '68.1%',
        linkedRecipeName: 'กะเพราเนื้อ',
        recipeCost: 41.2,
        costDelta: 0,
      },
      {
        id: 'MN-002',
        name: 'แกงเขียวหวาน',
        category: 'อาหารหลัก',
        price: 119,
        cost: 50,
        margin: '58.0%',
        linkedRecipeName: 'แกงเขียวหวาน',
        recipeCost: 50,
        costDelta: 0,
      },
      {
        id: 'MN-003',
        name: 'ข้าวหมูกรอบ',
        category: 'อาหารหลัก',
        price: 109,
        cost: 0,
        margin: '0%',
        linkedRecipeName: '-',
        recipeCost: null,
        costDelta: null,
      },
    ];

    const recipeLinkedData: RecipeLinkedRow[] = [
      {
        id: 'RC-001',
        name: 'กะเพราเนื้อ',
        linkedMenuName: 'กะเพราเนื้อ',
        ingredientCount: 8,
        ingredients: 'เนื้อ 120g',
        totalCost: '41.2',
      },
      {
        id: 'RC-002',
        name: 'แกงเขียวหวาน',
        linkedMenuName: 'แกงเขียวหวาน',
        ingredientCount: 11,
        ingredients: 'พริกแกงเขียวหวาน 80g',
        totalCost: '50',
      },
      {
        id: 'RC-003',
        name: 'สูตรทดลอง',
        linkedMenuName: '-',
        ingredientCount: 5,
        ingredients: 'ซอสหลักไทย 50ml',
        totalCost: '22',
      },
    ];

    const result = deriveDashboardPortfolioSnapshot(mainMenuRows, recipeLinkedData);

    expect(result.passingCount).toBe(1);
    expect(result.atRiskCount).toBe(1);
    expect(result.missingRecipeCount).toBe(1);
    expect(result.orphanRecipeCount).toBe(1);
    expect(result.rows[0]).toMatchObject({ menuName: 'กะเพราเนื้อ', status: 'passing', ingredientCount: 8 });
    expect(result.rows[1]).toMatchObject({ menuName: 'แกงเขียวหวาน', status: 'at-risk', ingredientCount: 11 });
    expect(result.rows[2]).toMatchObject({ menuName: 'ข้าวหมูกรอบ', status: 'missing-recipe', ingredientCount: 0 });
    expect(result.topRiskRows[0].menuName).toBe('แกงเขียวหวาน');
    expect(result.orphanRecipes[0].name).toBe('สูตรทดลอง');
  });
});