import type { PresetKind } from './pricingSnapshotAnalyticsTypes';

export const PRESET_KIND_LABELS: Record<PresetKind, string> = {
  selection: 'Selection',
  view: 'View',
  workspace: 'Workspace',
};

export function parsePresetAnalyticsKey(key: string): { kind: PresetKind; name: string } {
  const [rawKind, ...nameParts] = key.split(':');
  const kind = rawKind === 'view' || rawKind === 'workspace' ? rawKind : 'selection';
  return { kind, name: nameParts.join(':') };
}