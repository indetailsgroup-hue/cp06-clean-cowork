import type { PresetMetadata } from './pricingSnapshotPresetTypes';
import { clampPresetList } from './pricingSnapshotPresetListUtils';

type NamedPreset = PresetMetadata & { name: string };

export function loadStoredPresetList<T extends NamedPreset>(
  storageKey: string,
  normalizePreset: (value: unknown) => T | null,
): T[] {
  if (typeof window === 'undefined') {
    return [];
  }

  const storedValue = window.localStorage.getItem(storageKey);
  if (!storedValue) {
    return [];
  }

  try {
    const parsed = JSON.parse(storedValue) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return clampPresetList(
      parsed
        .map((preset) => normalizePreset(preset))
        .filter((preset): preset is T => preset !== null && preset.name.length > 0),
    );
  } catch {
    return [];
  }
}

export function persistStoredPresetList<T extends PresetMetadata>(storageKey: string, presets: T[]): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(storageKey, JSON.stringify(presets));
  }
}