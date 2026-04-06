import type { FormRecord, IngredientOption } from '../../types';

export interface DynamicIngredientRow {
  ingredient: string;
  qty: string;
  unit: string;
}

export const createEmptyDynamicIngredientRow = (): DynamicIngredientRow => ({
  ingredient: '',
  qty: '',
  unit: 'g',
});

export const getIngredientMeta = (ingredientOptions: IngredientOption[], ingredientName: string) =>
  ingredientOptions.find((option) => option.name === ingredientName) || null;

export const getIngredientUnits = (ingredientOptions: IngredientOption[], ingredientName: string) => {
  const baseUnit = getIngredientMeta(ingredientOptions, ingredientName)?.useUnit || 'g';
  return Array.from(new Set([baseUnit, 'g', 'ml', 'ฟอง', 'ชิ้น']));
};

export const parseDynamicIngredients = (record: FormRecord | null, ingredientOptions: IngredientOption[]) => {
  const emptyRow = createEmptyDynamicIngredientRow();
  if (!record) return [emptyRow];

  const candidates = [
    record.ingredients,
    record.ingredient,
    record['ส่วนผสมหลัก'],
    record['ส่วนผสม'],
  ].filter(Boolean);
  const firstCandidate = candidates.length > 0 ? String(candidates[0]) : '';
  if (!firstCandidate.trim()) return [emptyRow];

  const chunks = firstCandidate
    .split(/,(?!\d)|\n|;/)
    .map((item) => item.trim())
    .filter(Boolean);

  const resolved = chunks.map((chunk) => {
    const matchQty = chunk.match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(kg|กก\.?|g|กรัม|ml|มล\.?|ฟอง|ชิ้น|pcs?)/i);
    const matchedUnit = matchQty?.[2] || '';
    const normalizedQty = matchQty
      ? (() => {
          const rawQty = Number(matchQty[1].replace(/,/g, ''));
          const unit = matchedUnit.toLowerCase();
          if (unit.startsWith('kg') || unit.startsWith('กก')) return String(rawQty * 1000);
          return String(rawQty);
        })()
      : '';

    const originalName = chunk
      .replace(/\d{1,3}(?:,\d{3})*(?:\.\d+)?\s*(kg|กก\.?|g|กรัม|ml|มล\.?|ฟอง|ชิ้น|pcs?)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const baseName = chunk
      .replace(/\(([^)]*)\)/g, ' ')
      .replace(/\d{1,3}(?:,\d{3})*(?:\.\d+)?\s*(kg|กก\.?|g|กรัม|ml|มล\.?|ฟอง|ชิ้น|pcs?)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const found = ingredientOptions.find(
      (option) =>
        option.name === baseName ||
        option.name.toLowerCase() === baseName.toLowerCase() ||
        option.name.toLowerCase().includes(baseName.toLowerCase()) ||
        baseName.toLowerCase().includes(option.name.toLowerCase()),
    );

    return {
      ingredient: found?.name ?? originalName,
      qty: normalizedQty,
      unit: matchedUnit || found?.useUnit || 'g',
    };
  });

  return resolved.length > 0 ? resolved : [emptyRow];
};

export const buildNormalizedIngredients = (dynIng: DynamicIngredientRow[]) =>
  dynIng
    .filter((row) => row.ingredient.trim())
    .map((row) => (row.qty.trim() ? `${row.ingredient} ${row.qty}${row.unit || 'g'}` : row.ingredient))
    .join(', ');