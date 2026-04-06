import type { AnyPreset } from './pricingSnapshotPresetActionTypes';
import type { PresetMetadata } from './pricingSnapshotPresetCrudTypes';

export function resolvePresetActorName(actorName: string, fallbackActorName?: string | null): string | null {
  const normalizedActorName = actorName.trim();
  return normalizedActorName.length > 0 ? normalizedActorName : fallbackActorName ?? null;
}

export function createPresetMetadata<TPreset extends AnyPreset>(
  actorName: string,
  existingPreset?: TPreset,
): PresetMetadata<TPreset> {
  const now = new Date().toISOString();

  return {
    createdAt: existingPreset?.createdAt ?? now,
    lastUsedAt: existingPreset?.lastUsedAt ?? null,
    actorName: resolvePresetActorName(actorName, existingPreset?.actorName),
    pinned: existingPreset?.pinned ?? false,
    useCount: existingPreset?.useCount ?? 0,
  };
}