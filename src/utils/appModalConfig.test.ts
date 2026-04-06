import { describe, expect, it } from 'vitest';
import { createAppModalConfig } from './appModalConfig';

describe('createAppModalConfig', () => {
  it('derives ingredient options and form config maps from ingredient and menu rows', () => {
    const result = createAppModalConfig(
      [
        {
          id: 'RM-001',
          name: 'อกไก่',
          category: 'ของสด',
          buyUnit: 'kg',
          useUnit: 'g',
          ratio: 1000,
          costPerUse: 0.1,
          minAlert: 1,
        },
      ],
      [
        {
          id: 'MN-001',
          name: 'ข้าวไก่',
          category: 'อาหารหลัก',
          price: 89,
          cost: 30,
          margin: '66.3%',
        },
      ],
    );

    expect(result.ingredientOptions).toEqual([
      {
        name: 'อกไก่',
        useUnit: 'g',
      },
    ]);
    expect(result.formConfigs.recipe.title).toBeTruthy();
    expect(result.editFormConfigs.recipe.title).toBeTruthy();
    expect(result.formConfigs.menu.title).toBeTruthy();
    expect(result.formConfigs.master_sauce.fields).toEqual([
      expect.objectContaining({ name: 'name', type: 'text' }),
      expect.objectContaining({ name: 'yield', type: 'number' }),
      expect.objectContaining({ name: 'ingredients', type: 'dynamic-ingredients' }),
    ]);
    expect(result.editFormConfigs.master_sauce.fields).toEqual([
      expect.objectContaining({ name: 'name', type: 'text' }),
      expect.objectContaining({ name: 'totalCost', type: 'number' }),
      expect.objectContaining({ name: 'yield', type: 'number' }),
      expect.objectContaining({ name: 'ingredients', type: 'dynamic-ingredients' }),
    ]);
  });
});