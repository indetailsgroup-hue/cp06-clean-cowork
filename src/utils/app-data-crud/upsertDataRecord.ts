import type { FormRecord } from '../../types';
import { createDataRecord } from './createHandlers';
import { upsertEditedDataRecord } from './editHandlers';
import { type AppDataCollections, type AppDataPatch } from './shared';

type UpsertArgs = {
  activeTab: string;
  formData: FormRecord;
  editData: FormRecord | null;
  collections: AppDataCollections;
};

export function upsertDataRecord({
  activeTab,
  formData,
  editData,
  collections,
}: UpsertArgs): AppDataPatch {
  if (editData) {
    return upsertEditedDataRecord({ activeTab, formData, editData, collections });
  }

  return createDataRecord({ activeTab, formData, collections });
}