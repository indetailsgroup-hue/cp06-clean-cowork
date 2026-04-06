import type { FormRecord } from '../../types';

export const normalizeYieldValueForInput = (value: string | number | undefined) => {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'number') return String(value);

  const text = String(value).trim().toLowerCase();
  const normalizedText = text.replace(/,/g, '');
  const plainNumber = Number(normalizedText);
  if (Number.isFinite(plainNumber) && !text.includes('g') && !text.includes('kg') && !text.includes('กก')) {
    return String(plainNumber);
  }

  const match = normalizedText.match(/(\d+(?:\.\d+)?)\s*(kg|g|กรัม|กก\.?)/i);
  if (!match) return String(value);

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(amount)) return String(value);

  if (unit.startsWith('g') || unit.startsWith('กรัม')) {
    return String(amount / 1000);
  }

  return String(amount);
};

export const getModalFieldValue = (formData: FormRecord, fieldName: string) => {
  const value = formData[fieldName] ?? formData[fieldName.toLowerCase()] ?? '';
  if (fieldName === 'yield') {
    return normalizeYieldValueForInput(value as string | number | undefined);
  }
  return value;
};