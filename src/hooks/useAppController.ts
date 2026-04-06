import { useEffect } from 'react';
import { canTabCreateRecord } from '../data/createRecordTabs';
import { getMenuItemsForAudience, getTabTitle } from '../data/navigation';
import { useIngredientCatalogView } from './useIngredientCatalogView';
import { useAppDataManager } from './useAppDataManager';
import { useAppViewState } from './useAppViewState';
import { useSupplierSync } from './useSupplierSync';
import { createAppContentProps } from '../utils/appContentProps';
import { buildCatalogView } from '../utils/catalogView';
import { preloadAppTab, scheduleAppTabPrefetch } from '../utils/lazyTabs';
import { preloadAppDataCrud } from '../utils/lazyCrud';
import { preloadAppRecordModal, scheduleAppRecordModalPrefetch } from '../utils/lazyUi';
import { getWorkspaceAudienceLabel } from '../data/workspaceAudience';

export function useAppController() {
  const {
    activeTab,
    calcWeight,
    calcItem,
    workspaceAudience,
    showOnlyUnlinkedMenu,
    showOnlyUnlinkedRecipe,
    setCalcWeight,
    setCalcItem,
    setWorkspaceAudience,
    setActiveTab,
    handleSelectTab,
    toggleUnlinkedMenu,
    toggleUnlinkedRecipe,
  } = useAppViewState();

  const {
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
    openCreateModal,
    openEditModal,
    closeModal,
    setDeleteConfirmIdx,
    cancelDelete,
    resetTransientState,
    handleDeleteConfirm,
    handleModalSubmit,
    handleMasterSauceWorkflowSave,
  } = useAppDataManager(activeTab);

  const visibleActiveTab = workspaceAudience === 'branch' ? 'master_sauce' : activeTab;
  const visibleMenuItems = getMenuItemsForAudience(workspaceAudience);
  const canCreateRecord = workspaceAudience === 'branch' ? false : canTabCreateRecord(visibleActiveTab);

  const {
    isSupplierSyncing,
    supplierSyncStatus,
    supplierSyncAudit,
    handleSupplierSync,
  } = useSupplierSync({
    recipeRows,
    setIngredientRows,
  });

  const {
    ingredientStorageFilter,
    ingredientMainFilter,
    ingredientSubFilter,
    filteredIngredientRows,
    ingredientStorageOptions,
    ingredientMainOptions,
    ingredientSubOptions,
    phase2Coverage,
    phase3Coverage,
    phase4Coverage,
    setIngredientSubFilter,
    handleIngredientStorageFilterChange,
    handleIngredientMainFilterChange,
  } = useIngredientCatalogView(ingredientRows);

  const {
    mainMenuRows,
    recipeLinkedData,
    menuUnlinkedCount,
    recipeUnlinkedCount,
  } = buildCatalogView(menuRows, recipeRows);

  const appContentProps = createAppContentProps({
    view: {
      activeTab: visibleActiveTab,
      calcItem,
      calcWeight,
      workspaceAudience,
      showOnlyUnlinkedMenu,
      showOnlyUnlinkedRecipe,
      ingredientStorageFilter,
      ingredientMainFilter,
      ingredientSubFilter,
      menuUnlinkedCount,
      recipeUnlinkedCount,
      editRowIdx,
      deleteConfirmIdx,
    },
    handlers: {
      setActiveTab,
      setCalcItem,
      setCalcWeight,
      onIngredientStorageFilterChange: handleIngredientStorageFilterChange,
      onIngredientMainFilterChange: handleIngredientMainFilterChange,
      onIngredientSubFilterChange: setIngredientSubFilter,
      onToggleUnlinkedMenu: toggleUnlinkedMenu,
      onToggleUnlinkedRecipe: toggleUnlinkedRecipe,
      onEditRow: (index, rawData) => {
        void preloadAppRecordModal();
        void preloadAppDataCrud();
        openEditModal(index, rawData);
      },
      onSaveMasterSauceRow: handleMasterSauceWorkflowSave,
      onDeleteRequest: (index) => {
        void preloadAppDataCrud();
        setDeleteConfirmIdx(index);
      },
      onDeleteCancel: cancelDelete,
      onDeleteConfirm: handleDeleteConfirm,
    },
    liveData: {
      ingredientRows,
      inventoryRows,
      purchaseRows,
      mainMenuRows,
      recipeLinkedData,
      masterSauceRows,
      salesRows,
      expenseRows,
      configRows,
    },
    catalog: {
      filteredIngredientRows,
      ingredientMainOptions,
      supplierSyncAudit,
      phase2Coverage,
      phase3Coverage,
      phase4Coverage,
      ingredientStorageOptions,
      ingredientSubOptions,
    },
  });

  const handleSidebarSelect = (tabId: string) => {
    const nextTabId = workspaceAudience === 'branch' ? 'master_sauce' : tabId;
    handleSelectTab(nextTabId);
    resetTransientState();
  };

  useEffect(() => {
    if (workspaceAudience === 'branch') {
      resetTransientState();

      if (activeTab !== 'master_sauce') {
        setActiveTab('master_sauce');
      }
    }
  }, [activeTab, resetTransientState, setActiveTab, workspaceAudience]);

  useEffect(() => {
    const tabIds = workspaceAudience === 'branch'
      ? ['master_sauce']
      : ['menu', 'master_sauce', 'ai_sop', 'lab_analysis', 'reports'];

    return scheduleAppTabPrefetch(tabIds);
  }, [workspaceAudience]);

  useEffect(() => {
    if (!canCreateRecord) {
      return;
    }

    return scheduleAppRecordModalPrefetch();
  }, [canCreateRecord]);

  const handleOpenCreateModal = () => {
    void preloadAppRecordModal();
    void preloadAppDataCrud();
    openCreateModal();
  };

  return {
    activeTab: visibleActiveTab,
    sidebarProps: {
      menuItems: visibleMenuItems,
      activeTab: visibleActiveTab,
      onSelectTab: handleSidebarSelect,
      onPrefetchTab: (tabId: string) => {
        if (workspaceAudience === 'branch' && tabId !== 'master_sauce') {
          return;
        }

        void preloadAppTab(tabId);
      },
    },
    headerProps: {
      title: getTabTitle(visibleActiveTab),
      workspaceAudience,
      workspaceAudienceLabel: getWorkspaceAudienceLabel(workspaceAudience),
      activeTab: visibleActiveTab,
      isSupplierSyncing,
      canCreateRecord,
      onWorkspaceAudienceChange: (audience) => {
        setWorkspaceAudience(audience);

        if (audience === 'branch') {
          resetTransientState();
          setActiveTab('master_sauce');
        }
      },
      onSupplierSync: handleSupplierSync,
      onOpenCreateModal: handleOpenCreateModal,
      onPrefetchCreateModal: () => {
        void preloadAppRecordModal();
        void preloadAppDataCrud();
      },
    },
    supplierSyncNoticeProps: {
      activeTab: visibleActiveTab,
      status: supplierSyncStatus,
    },
    appContentProps,
    modalProps: {
      isOpen: workspaceAudience === 'branch' ? false : isModalOpen,
      onClose: closeModal,
      onSubmit: handleModalSubmit,
      activeTab: visibleActiveTab,
      ingredientRows,
      menuRows,
      editData,
    },
  };
}