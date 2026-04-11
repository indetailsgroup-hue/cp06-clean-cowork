import type { IngredientRow } from '../../types';

export const mapUnits = (unit: string) => {
  const normalized = unit.toLowerCase();
  if (normalized.includes('kg') || normalized.includes('กก')) return { buyUnit: 'kg', useUnit: 'g', ratio: 1000 };
  if (normalized.includes('l') && !normalized.includes('ml')) return { buyUnit: 'L', useUnit: 'ml', ratio: 1000 };
  if (normalized.includes('ml')) return { buyUnit: 'ml', useUnit: 'ml', ratio: 1 };
  if (normalized.includes('pack') || normalized.includes('แพ็ค')) return { buyUnit: 'แพ็ค', useUnit: 'ชิ้น', ratio: 1 };
  return { buyUnit: 'kg', useUnit: 'g', ratio: 1000 };
};

export const nextIngredientId = (rows: IngredientRow[]) => {
  const maxNum = rows.reduce((max, row) => {
    const num = Number((row.id || '').replace('RM-', ''));
    return Number.isFinite(num) ? Math.max(max, num) : max;
  }, 0);
  return `RM-${String(maxNum + 1).padStart(3, '0')}`;
};

export const filterIngredientRows = (
  rows: IngredientRow[],
  filters: { storage: string; main: string; sub: string; specific: string },
) => rows.filter((row) => {
  const okStorage = filters.storage === 'ทั้งหมด' || (row.storage || '-') === filters.storage;
  const okMain = filters.main === 'ทั้งหมด' || (row.mainCategory || '-') === filters.main;
  const okSub = filters.sub === 'ทั้งหมด' || (row.subCategory || '-') === filters.sub;
  const okSpecific = filters.specific === 'ทั้งหมด' || (row.specificType || '-') === filters.specific;
  return okStorage && okMain && okSub && okSpecific;
});