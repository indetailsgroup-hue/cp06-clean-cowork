import { describe, expect, it } from 'vitest';
import {
  CHILI_SPECIES,
  FISH_SAUCE_DATABASE,
  KAPI_DATABASE,
  SALT_DATABASE,
  SUGAR_DATABASE,
  SWEETENERS,
} from './ingredientReferenceData';

describe('ingredientReferenceData', () => {
  it('preserves the reference datasets after splitting', () => {
    expect(CHILI_SPECIES).toHaveLength(12);
    expect(CHILI_SPECIES[0]).toMatchObject({ name: 'พริกขี้หนูสวน', species: 'C. frutescens' });
    expect(SWEETENERS).toHaveLength(3);
    expect(SWEETENERS[1]).toMatchObject({ name: 'น้ำตาลโตนดเมืองเพชร', gi: 40 });
    expect(KAPI_DATABASE.brands).toHaveLength(7);
    expect(KAPI_DATABASE.raw_materials[0]).toMatchObject({ id: 'เคยตาดำ' });
    expect(FISH_SAUCE_DATABASE.brands).toHaveLength(12);
    expect(FISH_SAUCE_DATABASE.standards.authentic.total_N_g_L).toBe(9);
    expect(SALT_DATABASE).toHaveLength(7);
    expect(SALT_DATABASE[0]).toMatchObject({ name: 'เกลือสมุทร (Thai Sea Salt)' });
    expect(SUGAR_DATABASE).toHaveLength(12);
    expect(SUGAR_DATABASE.at(-1)).toMatchObject({ name: 'แบะแซ (Maltose Syrup)' });
  });

  it('keeps core identifiers unique within each reference list', () => {
    expect(new Set(CHILI_SPECIES.map((item) => item.name)).size).toBe(CHILI_SPECIES.length);
    expect(new Set(SWEETENERS.map((item) => item.name)).size).toBe(SWEETENERS.length);
    expect(new Set(KAPI_DATABASE.brands.map((item) => item.name)).size).toBe(KAPI_DATABASE.brands.length);
    expect(new Set(FISH_SAUCE_DATABASE.brands.map((item) => item.name)).size).toBe(FISH_SAUCE_DATABASE.brands.length);
    expect(new Set(SALT_DATABASE.map((item) => item.name)).size).toBe(SALT_DATABASE.length);
    expect(new Set(SUGAR_DATABASE.map((item) => item.name)).size).toBe(SUGAR_DATABASE.length);
  });
});