import type { AppContentProps } from '../appContentTypes';
import {
  LazyAIAgentControlTab,
  LazyAISopTab,
  LazyDashboardTab,
  LazyDS01IntakeTab,
  LazyLabAnalysisTab,
  LazyMasterSauceTab,
  LazyReportsTab,
} from '../../../utils/lazyTabs';

type SpecialTabContentArgs = Pick<AppContentProps, 'view' | 'data' | 'handlers'>;

export function renderSpecialTabContent({ view, data, handlers }: SpecialTabContentArgs) {
  switch (view.activeTab) {
    case 'dashboard':
      return (
        <LazyDashboardTab
          inventoryData={data.inventoryRows}
          mainMenuRows={data.mainMenuRows}
          recipeLinkedData={data.recipeLinkedData}
          setActiveTab={handlers.setActiveTab}
        />
      );
    case 'ai_agents':
      return <LazyAIAgentControlTab />;
    case 'ds01_intake':
      return <LazyDS01IntakeTab setActiveTab={handlers.setActiveTab} />;
    case 'ai_sop':
      return <LazyAISopTab />;
    case 'lab_analysis':
      return (
        <LazyLabAnalysisTab
          calcItem={view.calcItem}
          calcWeight={view.calcWeight}
          calcSellPrice={view.calcSellPrice}
          setCalcItem={handlers.setCalcItem}
          setCalcWeight={handlers.setCalcWeight}
          setCalcSellPrice={handlers.setCalcSellPrice}
        />
      );
    case 'master_sauce':
      return (
        <LazyMasterSauceTab
          workspaceAudience={view.workspaceAudience}
          ingredientRows={data.ingredientRows}
          masterSauceRows={data.masterSauceRows}
          editRowIdx={view.editRowIdx}
          deleteConfirmIdx={view.deleteConfirmIdx}
          onEditRow={handlers.onEditRow}
          onSaveRow={handlers.onSaveMasterSauceRow}
          onDeleteRequest={handlers.onDeleteRequest}
          onDeleteCancel={handlers.onDeleteCancel}
          onDeleteConfirm={handlers.onDeleteConfirm}
        />
      );
    case 'reports':
      return <LazyReportsTab />;
    default:
      return null;
  }
}