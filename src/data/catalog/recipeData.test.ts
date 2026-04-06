import { describe, expect, it } from 'vitest';
import { recipeData } from './recipeData';

describe('recipeData', () => {
  it('preserves the seeded recipe catalog ordering and representative sections after splitting', () => {
    expect(recipeData).toHaveLength(89);
    expect(recipeData[0]).toMatchObject({ id: 'RC-001', name: 'น้ำสต๊อกไก่', ingredients: 'โครงไก่ 5ชิ้น' });
    expect(recipeData[5]).toMatchObject({ id: 'RC-006', name: 'กะเพราเนื้อโคตรไทย' });
    expect(recipeData[5]?.ingredients).toContain('ซอสหลักไทย 100ml');
    expect(recipeData[42]).toMatchObject({ id: 'RC-043', name: 'ซอสหลักไทย' });
    expect(recipeData[42]?.ingredients).toContain('ซอสหอยนางรม 1000ml');
    expect(recipeData[72]).toMatchObject({ id: 'RC-073', name: 'เครื่องพริกแกง ใต้' });
    expect(recipeData[72]?.ingredients).toContain('กระเทียมไทย 30g');
    expect(recipeData[82]).toMatchObject({ id: 'RC-083', name: 'เครื่องแกงส้มภาคกลาง' });
    expect(recipeData[82]?.ingredients).toContain('กระชาย (ยูดผิว) 1500g');
    expect(recipeData[85]).toMatchObject({ id: 'RC-086', name: 'เครื่องแกงส้มภาคใต้' });
    expect(recipeData[85]?.ingredients).toContain('พริกขี้หนูแห้ง (ยอดสน) 4000g');
    expect(recipeData.at(-1)).toMatchObject({ id: 'RC-089', name: 'พริกน้ำปลา' });
  });

  it('keeps ids unique and recipe payloads populated', () => {
    expect(new Set(recipeData.map((row) => row.id)).size).toBe(recipeData.length);
    expect(recipeData.every((row) => row.name.length > 0 && row.ingredients.length > 0)).toBe(true);
    expect(recipeData.filter((row) => /\d/.test(row.ingredients)).length).toBe(recipeData.length);
  });
});