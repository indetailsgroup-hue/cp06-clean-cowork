import { useAppCollectionsState } from './app-data-manager/useAppCollectionsState';
import { useAppRecordState } from './app-data-manager/useAppRecordState';
import { loadAppDataCrudModule } from '../utils/lazyCrud';
import type { FormRecord } from '../types';

export function useAppDataManager(activeTab: string) {
  const {
    collections,
    ingredientRows,
    menuRows,
    setIngredientRows,
    inventoryRows,
    purchaseRows,
    recipeRows,
    masterSauceRows,
    salesRows,
    expenseRows,
    configRows,
    persistenceState,
    restoreSeedCollections,
    adoptSeedIngredientRows,
    applyPatch,
  } = useAppCollectionsState();

  const {
    isModalOpen,
    deleteConfirmIdx,
    editRowIdx,
    editData,
    setDeleteConfirmIdx,
    resetTransientState,
    closeModal,
    openCreateModal,
    openEditModal,
    cancelDelete,
  } = useAppRecordState();

  const handleDeleteConfirm = async (rawData: FormRecord[]) => {
    if (deleteConfirmIdx === null) return;

    const selectedRow = rawData[deleteConfirmIdx];
    if (!selectedRow) return;

    const { deleteDataRecord } = await loadAppDataCrudModule();
    applyPatch(deleteDataRecord(activeTab, selectedRow, collections));
    resetTransientState();
  };

  const handleModalSubmit = async (formData: FormRecord) => {
    const { upsertDataRecord } = await loadAppDataCrudModule();
    applyPatch(upsertDataRecord({ activeTab, formData, editData, collections }));
    closeModal();
    cancelDelete();
  };

  const handleMasterSauceWorkflowSave = async (editId: string, formData: FormRecord) => {
    const { upsertDataRecord } = await loadAppDataCrudModule();
    applyPatch(upsertDataRecord({
      activeTab: 'master_sauce',
      formData,
      editData: { id: editId },
      collections,
    }));
    cancelDelete();
    return String(formData.id || editId);
  };

  return {
    collections,
    isModalOpen,
    deleteConfirmIdx,
    editRowIdx,
    editData,
    ingredientRows,
    setIngredientRows,
    inventoryRows,
    purchaseRows,
    menuRows,
    recipeRows,
    masterSauceRows,
    salesRows,
    expenseRows,
    configRows,
    persistenceState,
    restoreSeedCollections,
    adoptSeedIngredientRows,
    applyPatch,
    openCreateModal,
    openEditModal,
    closeModal,
    setDeleteConfirmIdx,
    cancelDelete,
    resetTransientState,
    handleDeleteConfirm,
    handleModalSubmit,
    handleMasterSauceWorkflowSave,
  };
}