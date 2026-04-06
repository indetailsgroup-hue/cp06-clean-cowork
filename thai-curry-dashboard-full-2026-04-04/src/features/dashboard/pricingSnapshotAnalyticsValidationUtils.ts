import type { PresetKind } from './pricingSnapshotAnalyticsTypes';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

export function isPresetKind(value: unknown): value is PresetKind {
  return value === 'selection' || value === 'view' || value === 'workspace';
}