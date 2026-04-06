export const round3 = (value: number) => Number(value.toFixed(3));

export const toNumber = (value: string | number | undefined, fallback = 0) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

export function formatMargin(price: number, cost: number) {
  if (price <= 0) return '0%';
  const margin = ((price - cost) / price) * 100;
  const clamped = Number.isFinite(margin) ? margin : 0;
  return `${Number(clamped.toFixed(1)).toString()}%`;
}