import { describe, expect, it } from 'vitest';
import { menuData } from './menuData';

describe('menuData', () => {
  it('preserves the seeded menu catalog ordering and coverage after splitting', () => {
    expect(menuData).toHaveLength(455);
    expect(menuData[0]).toMatchObject({ id: 'MN-001', name: 'ซอสเปรียวหวาน', category: 'อาหารหลัก' });
    expect(menuData[45]).toMatchObject({ id: 'MN-046', name: 'กะเพรากุ้งแม่น้ำ' });
    expect(menuData[124]).toMatchObject({ id: 'MN-125', name: 'ผักบุ้งไฟแดง ปลากุเลาเค็มหอม' });
    expect(menuData[242]).toMatchObject({ id: 'MN-243', name: 'ผัดบล๊อกโคลี ผัดน้ำปลา' });
    expect(menuData[322]).toMatchObject({ id: 'MN-323', name: 'ผัดยอดแม้ว ผัดน้ำปลา' });
    expect(menuData[408]).toMatchObject({ id: 'MN-409', name: 'ซอสผัดไข่เค็ม' });
    expect(menuData.at(-1)).toMatchObject({ id: 'MN-455', name: 'พริกน้ำปลา' });
  });

  it('keeps ids unique and category values stable', () => {
    expect(new Set(menuData.map((row) => row.id)).size).toBe(menuData.length);
    expect(Array.from(new Set(menuData.map((row) => row.category)))).toEqual(['อาหารหลัก']);
  });
});