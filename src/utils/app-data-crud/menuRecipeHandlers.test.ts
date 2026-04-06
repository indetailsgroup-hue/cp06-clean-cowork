import { describe, expect, it } from 'vitest';
import { createCrudCollections } from '../../test/factories';
import {
  createMasterSauceRecord,
  createMenuRecord,
  createRecipeRecord,
  editMasterSauceRecord,
  editMenuRecord,
  editRecipeRecord,
} from './menuRecipeHandlers';

describe('app-data-crud menu and recipe handlers', () => {
  it('creates menu rows and reconciles cost from matching recipes', () => {
    const collections = createCrudCollections();
    const patch = createMenuRecord(
      { name: 'ข้าวไก่', category: 'อาหารหลัก', price: 95, cost: 0 },
      { ...collections, menuRows: [] },
    );

    expect(patch.menuRows?.[0]).toMatchObject({
      name: 'ข้าวไก่',
      cost: 12,
      margin: '87.4%',
    });
  });

  it('creates and edits recipe rows while reconciling menu costs', () => {
    const collections = createCrudCollections();
    const createPatch = createRecipeRecord(
      { menu: 'ข้าวไก่ทอด', ingredients: 'อกไก่ 100g' },
      {
        ...collections,
        menuRows: [
          ...collections.menuRows,
          { id: 'MN-002', name: 'ข้าวไก่ทอด', category: 'อาหารหลัก', price: 90, cost: 0, margin: '0%' },
        ],
      },
    );
    const editPatch = editRecipeRecord(
      { menu: 'ข้าวไก่', ingredients: 'อกไก่ 100g, น้ำปลา 10ml' },
      { id: 'RC-001' },
      collections,
    );

    expect(createPatch.recipeRows?.[1].totalCost).toBe(10);
    expect(createPatch.menuRows?.find((row) => row.id === 'MN-002')?.cost).toBe(10);
    expect(editPatch.recipeRows?.[0].totalCost).toBe(12);
    expect(editPatch.menuRows?.[0].cost).toBe(12);
  });

  it('creates and edits master sauce cost models', () => {
    const collections = createCrudCollections();
    const createPatch = createMasterSauceRecord(
      { name: 'ซอสปลา', ingredients: 'น้ำปลา 10ml', yield: '100 g' },
      collections,
    );
    const editPatch = editMasterSauceRecord(
      { name: 'ซอสไก่เข้มข้น', ingredients: 'อกไก่ 100g', yield: '500 g' },
      { id: 'CP-001' },
      collections,
    );

    expect(createPatch.masterSauceRows?.[1]).toMatchObject({
      id: 'CP-002',
      name: 'ซอสปลา',
      totalCost: 2,
      costPerUnit: 0.02,
    });
    expect(editPatch.masterSauceRows?.[0]).toMatchObject({
      name: 'ซอสไก่เข้มข้น',
      yield: '500 g',
      totalCost: 10,
      costPerUnit: 0.02,
    });
  });

  it('edits menu rows while preserving recipe-driven reconciliation', () => {
    const collections = createCrudCollections();
    const patch = editMenuRecord(
      { id: 'MN-009', name: 'ข้าวไก่สไปซี่', category: 'เมนูพิเศษ', price: 95, cost: 999, margin: '0%' },
      { id: 'MN-001' },
      collections,
    );

    expect(patch.menuRows?.[0]).toMatchObject({
      id: 'MN-009',
      name: 'ข้าวไก่สไปซี่',
      category: 'เมนูพิเศษ',
      price: 95,
      cost: 12,
      margin: '87.4%',
    });
  });
});