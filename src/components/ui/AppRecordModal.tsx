import { useMemo } from 'react';
import { FormModal } from './FormModal';
import { createAppModalConfig } from '../../utils/appModalConfig';
import type { FormConfigMap, FormRecord } from '../../types';
import type { AppRecordModalProps } from './appRecordModalTypes';

export type { AppRecordModalProps } from './appRecordModalTypes';

function resolveModalConfig({
  activeTab,
  formConfigs,
  editFormConfigs,
  editData,
}: {
  activeTab: string;
  formConfigs: FormConfigMap;
  editFormConfigs: FormConfigMap;
  editData: FormRecord | null;
}) {
  if (!editData) return formConfigs[activeTab];
  return editFormConfigs[activeTab] ?? formConfigs[activeTab];
}

export function AppRecordModal({
  isOpen,
  onClose,
  onSubmit,
  activeTab,
  ingredientRows,
  menuRows,
  editData,
}: AppRecordModalProps) {
  const { formConfigs, editFormConfigs, ingredientOptions } = useMemo(
    () => createAppModalConfig(ingredientRows, menuRows),
    [ingredientRows, menuRows],
  );

  const config = resolveModalConfig({
    activeTab,
    formConfigs,
    editFormConfigs,
    editData,
  });

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={onSubmit}
      activeTab={activeTab}
      config={config}
      editData={editData}
      ingredientOptions={ingredientOptions}
    />
  );
}