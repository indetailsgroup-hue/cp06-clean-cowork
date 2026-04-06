import type { Dispatch, SetStateAction } from 'react';
import type { AnyPreset } from './pricingSnapshotPresetActionUtils';

export type NormalizePreset<TPreset extends AnyPreset> = (value: unknown, fallbackActorName?: string) => TPreset | null;
export type StringSetter = Dispatch<SetStateAction<string>>;