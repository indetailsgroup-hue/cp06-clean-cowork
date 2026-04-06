export function toCsvValue(value: string | number | boolean | null): string {
  if (value === null) {
    return '""';
  }

  return `"${String(value).replaceAll('"', '""')}"`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}