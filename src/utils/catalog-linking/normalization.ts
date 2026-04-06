export const normalizeCatalogKey = (value: string) =>
  (value || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();