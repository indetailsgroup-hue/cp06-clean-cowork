import { describe, expect, it } from 'vitest';
import { ingredientsData } from './ingredientsData';

describe('ingredientsData', () => {
  it('preserves the seeded ingredient catalog ordering and representative sections after splitting', () => {
    expect(ingredientsData).toHaveLength(68);
    expect(ingredientsData[0]).toMatchObject({ id: 'RM-001', name: 'พริกขี้หนูสวน (C. frutescens) — 50K–100K SHU' });
    expect(ingredientsData[16]).toMatchObject({ id: 'RM-017', name: 'อกไก่ (SV 74°C / Yield 85%)' });
    expect(ingredientsData[30]).toMatchObject({ id: 'RM-031', name: 'กุ้งขาวสด 26-30ตัว/กก (L size)' });
    expect(ingredientsData[55]).toMatchObject({ id: 'RM-056', name: 'มะพร้าวคั้นสด (Fresh Coconut Milk) — Brix สูงสุด' });
    expect(ingredientsData.at(-1)).toMatchObject({ id: 'RM-068', name: 'น้ำมันรำข้าว (Rice Bran Oil) — Smoke Point 254°C' });
  });

  it('keeps ids unique and category coverage stable', () => {
    expect(new Set(ingredientsData.map((row) => row.id)).size).toBe(ingredientsData.length);
    expect(Array.from(new Set(ingredientsData.map((row) => row.category))).sort()).toEqual([
      'ของชำ',
      'ของดอง',
      'ของสด',
      'ของแห้ง',
      'ผักสด',
      'เครื่องปรุง',
    ]);
  });
});