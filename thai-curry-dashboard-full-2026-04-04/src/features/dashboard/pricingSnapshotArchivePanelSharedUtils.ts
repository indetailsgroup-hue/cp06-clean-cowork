export function formatArchiveTimestamp(value: string): string {
  return new Date(value).toLocaleString('th-TH');
}