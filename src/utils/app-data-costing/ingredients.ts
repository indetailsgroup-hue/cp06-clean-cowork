import type { IngredientRow } from '../../types';
import { normalizeCatalogKey } from '../catalog-linking/normalization';
import { round3 } from './numbers';

export type ParsedIngredient = {
  name: string;
  qty: number;
};

export function parseIngredientText(ingredientsText: string): ParsedIngredient[] {
  return String(ingredientsText || '')
    .split(/,|\n|;/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((chunk) => {
      const matchQty = chunk.match(/(\d+(?:\.\d+)?)\s*(kg|กก\.?|g|กรัม|ml|มล\.?|ฟอง|ชิ้น|pcs?)?/i);
      const qty = matchQty ? Number(matchQty[1]) : 0;
      const unit = (matchQty?.[2] || 'g').toLowerCase();
      const normalizedQty = unit.startsWith('kg') || unit.startsWith('กก') ? qty * 1000 : qty;
      const name = chunk
        .replace(/\(([^)]*)\)/g, ' ')
        .replace(/\d+(?:\.\d+)?\s*(kg|กก\.?|g|กรัม|ml|มล\.?|ฟอง|ชิ้น|pcs?)?/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      return { name, qty: Number.isFinite(normalizedQty) ? normalizedQty : 0 };
    })
    .filter((item) => item.name);
}

export function findIngredientMatch(name: string, ingredientRows: IngredientRow[]) {
  const target = normalizeCatalogKey(name);
  if (!target) return null;

  return ingredientRows.find((row) => normalizeCatalogKey(row.name) === target)
    || ingredientRows.find((row) => normalizeCatalogKey(row.name).includes(target) || target.includes(normalizeCatalogKey(row.name)))
    || null;
}

export function calculateIngredientsCost(ingredientsText: string, ingredientRows: IngredientRow[]) {
  return round3(
    parseIngredientText(ingredientsText).reduce((total, item) => {
      const matched = findIngredientMatch(item.name, ingredientRows);
      if (!matched || item.qty <= 0) return total;
      return total + item.qty * Number(matched.costPerUse || 0);
    }, 0),
  );
}