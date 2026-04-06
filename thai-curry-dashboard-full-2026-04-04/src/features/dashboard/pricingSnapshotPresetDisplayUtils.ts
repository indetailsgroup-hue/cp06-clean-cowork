import type {
  PresetMetadata,
  SnapshotFilter,
} from './pricingSnapshotPresetTypes';

export function formatPresetMeta(preset: PresetMetadata): string {
  const segments = [
    preset.pinned ? 'ปักหมุด' : null,
    preset.useCount > 0 ? `ใช้ ${preset.useCount} ครั้ง` : null,
    preset.actorName ? `โดย ${preset.actorName}` : null,
    preset.lastUsedAt
      ? `ใช้ล่าสุด ${new Date(preset.lastUsedAt).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}`
      : `สร้าง ${new Date(preset.createdAt).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}`,
  ].filter((segment): segment is string => segment !== null);

  return segments.join(' • ');
}

export function getFilterLabel(filter: SnapshotFilter): string {
  if (filter === 'ready') {
    return 'ข้อมูลครบ';
  }

  if (filter === 'missing') {
    return 'ข้อมูลไม่ครบ';
  }

  if (filter === 'risk') {
    return 'ต่ำกว่า 62%';
  }

  return 'ทั้งหมด';
}