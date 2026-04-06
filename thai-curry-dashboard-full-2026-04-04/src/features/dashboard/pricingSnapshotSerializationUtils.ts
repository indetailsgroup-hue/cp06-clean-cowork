function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

export function createTimestampToken(value: string): string {
  return value.replace(/[:]/g, '-').slice(0, 19);
}

export function parseAnalyticsArchivePayload(content: string): unknown[] {
  const parsed = JSON.parse(content) as unknown;

  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (isRecord(parsed) && Array.isArray(parsed.snapshots)) {
    return parsed.snapshots;
  }

  return [];
}

export function parsePresetCollectionPayload(content: string): unknown[] {
  const parsed = JSON.parse(content) as unknown;

  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (isRecord(parsed) && Array.isArray(parsed.presets)) {
    return parsed.presets;
  }

  return [];
}

export function parseWorkspacePresetPayload(content: string): unknown {
  const parsed = JSON.parse(content) as unknown;

  if (isRecord(parsed) && 'preset' in parsed) {
    return parsed.preset;
  }

  return parsed;
}