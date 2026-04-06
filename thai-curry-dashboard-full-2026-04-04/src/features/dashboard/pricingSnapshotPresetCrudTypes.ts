import type {
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import type { AnyPreset } from './pricingSnapshotPresetActionTypes';

export type PresetCollection = SelectionPreset[] | ViewPreset[] | WorkspacePreset[];

export type PresetMetadata<TPreset extends AnyPreset> = Pick<
  TPreset,
  'createdAt' | 'lastUsedAt' | 'actorName' | 'pinned' | 'useCount'
>;