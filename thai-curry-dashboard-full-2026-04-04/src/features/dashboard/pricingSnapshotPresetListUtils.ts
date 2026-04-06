import type {
  PresetMetadata,
} from './pricingSnapshotPresetTypes';

type NamedPreset = PresetMetadata & { name: string };

export function sortPresetList<T extends PresetMetadata>(presets: T[]): T[] {
  return [...presets].sort((left, right) => {
    if (left.pinned !== right.pinned) {
      return Number(right.pinned) - Number(left.pinned);
    }

    if (left.useCount !== right.useCount) {
      return right.useCount - left.useCount;
    }

    const lastUsedComparison = (right.lastUsedAt ?? '').localeCompare(left.lastUsedAt ?? '');
    if (lastUsedComparison !== 0) {
      return lastUsedComparison;
    }

    return right.createdAt.localeCompare(left.createdAt);
  });
}

export function clampPresetList<T extends PresetMetadata>(presets: T[]): T[] {
  return sortPresetList(presets).slice(0, 6);
}

export function upsertPreset<T extends NamedPreset>(presets: T[], nextPreset: T): T[] {
  return clampPresetList([nextPreset, ...presets.filter((preset) => preset.name !== nextPreset.name)]);
}

export function mergeImportedPresets<T extends NamedPreset>(current: T[], imported: T[]): T[] {
  const next = [...imported, ...current].reduce<T[]>((result, preset) => {
    if (result.some((item) => item.name === preset.name)) {
      return result;
    }

    result.push(preset);
    return result;
  }, []);

  return clampPresetList(next);
}

export function markPresetUsed<T extends NamedPreset>(presets: T[], name: string, usedAt: string): T[] {
  return clampPresetList(presets.map((preset) => (
    preset.name === name
      ? { ...preset, lastUsedAt: usedAt, useCount: preset.useCount + 1 }
      : preset
  )));
}

export function resetPresetUsageStats<T extends NamedPreset>(presets: T[]): T[] {
  return clampPresetList(presets.map((preset) => ({
    ...preset,
    useCount: 0,
    lastUsedAt: null,
  })));
}

export function togglePinnedPreset<T extends NamedPreset>(presets: T[], name: string): { presets: T[]; pinned: boolean } {
  let pinned = false;

  const nextPresets = clampPresetList(presets.map((preset) => {
    if (preset.name !== name) {
      return preset;
    }

    pinned = !preset.pinned;
    return { ...preset, pinned };
  }));

  return { presets: nextPresets, pinned };
}

export function renamePresetInList<T extends NamedPreset>(
  presets: T[],
  originalName: string,
  nextName: string,
): { presets: T[]; renamed: boolean; hasConflict: boolean } {
  if (presets.some((preset) => preset.name === nextName && preset.name !== originalName)) {
    return { presets, renamed: false, hasConflict: true };
  }

  return {
    presets: presets.map((preset) => (
      preset.name === originalName
        ? { ...preset, name: nextName }
        : preset
    )),
    renamed: true,
    hasConflict: false,
  };
}