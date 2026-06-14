import type { AppContentProps } from '../appContentTypes';
import {
  LazyAIAgentControlTab,
  LazyAISopTab,
  LazyArchitectureReviewTab,
  LazyCAPADashboardTab,
  LazyDashboardTab,
  LazyDigitalLabelsTab,
  LazyDS01IntakeTab,
  LazyEnvironmentalChecksTab,
  LazyLabAnalysisTab,
  LazyMasterSauceTab,
  LazyReportsTab,
  LazySensoryPanelCp06Tab,
  LazySupplierComplianceTab,
} from '../../../utils/lazyTabs';
import { FEATURE_FLAGS } from '../../../lib/featureFlags';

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
    case 'supplier_compliance':
      return <LazySupplierComplianceTab />;
    case 'digital_labels':
      return <LazyDigitalLabelsTab />;
    case 'environmental_checks':
      return <LazyEnvironmentalChecksTab />;
    case 'capa_dashboard':
      return <LazyCAPADashboardTab />;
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
    case 'sensory_panel_cp06':
      // Defense-in-depth: even if a stale deep-link targets this tab while the
      // flag is OFF, refuse to render. Navigation already hides the sidebar
      // entry; this guards against direct state manipulation.
      if (!FEATURE_FLAGS.CP06_CITRATE_OVERLAY) {
        return null;
      }
      // `result={null}` surfaces the PendingValidationCard — the component is
      // already coded to handle a null result pending the triangle-test JSON.
      return <LazySensoryPanelCp06Tab result={null} />;
    case 'architecture_review':
      // Defense-in-depth: refuse to render when flag is OFF.
      if (!FEATURE_FLAGS.ARCHITECTURE_REVIEW_DASHBOARD) {
        return null;
      }
      return <LazyArchitectureReviewTab />;
    default:
      return null;
  }
}