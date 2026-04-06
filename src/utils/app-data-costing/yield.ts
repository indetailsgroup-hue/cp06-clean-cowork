export function parseYieldToGrams(value: string | number | undefined, fallback = 1000) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value * 1000;
  }

  const text = String(value || '').trim().toLowerCase();
  if (!text) return fallback;

  const numeric = Number(text.replace(/,/g, ''));
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric * 1000;
  }

  const match = text.match(/(\d+(?:\.\d+)?)\s*(kg|g|กรัม|กก\.?)/i);
  if (!match) return fallback;

  const qty = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(qty) || qty <= 0) return fallback;
  return unit.startsWith('kg') || unit.startsWith('กก') ? qty * 1000 : qty;
}

export function formatYieldFromGrams(grams: number) {
  return `${Math.round(grams).toLocaleString()} g`;
}