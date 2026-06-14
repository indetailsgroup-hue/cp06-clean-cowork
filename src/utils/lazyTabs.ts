import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { scheduleIdleWork } from './scheduleIdleWork';

const importDataTableTab = () => import('../components/tabs/DataTableTab');
const importDashboardTab = () => import('../components/tabs/DashboardTab');
const importAIAgentControlTab = () => import('../components/tabs/AIAgentControlTab');
const importDS01IntakeTab = () => import('../components/tabs/DS01IntakeTab');
const importAISopTab = () => import('../components/tabs/AISopTab');
const importSupplierComplianceTab = () => import('../components/tabs/SupplierComplianceTab');
const importDigitalLabelsTab = () => import('../components/tabs/DigitalLabelsTab');
const importEnvironmentalChecksTab = () => import('../components/tabs/EnvironmentalChecksTab');
const importCAPADashboardTab = () => import('../components/tabs/CAPADashboardTab');
const importLabAnalysisTab = () => import('../components/tabs/LabAnalysisTab');
const importMasterSauceTab = () => import('../components/tabs/MasterSauceTab');
const importReportsTab = () => import('../components/tabs/ReportsTab');
const importSensoryPanelCp06Tab = () => import('../components/tabs/SensoryPanelResultsTab');
const importArchitectureReviewTab = () => import('../features/architecture-review/components/ArchitectureReviewTab');

type DataTableTabComponent = typeof import('../components/tabs/DataTableTab').DataTableTab;
type DashboardTabComponent = typeof import('../components/tabs/DashboardTab').DashboardTab;
type AIAgentControlTabComponent = typeof import('../components/tabs/AIAgentControlTab').AIAgentControlTab;
type DS01IntakeTabComponent = typeof import('../components/tabs/DS01IntakeTab').DS01IntakeTab;
type AISopTabComponent = typeof import('../components/tabs/AISopTab').AISopTab;
type SupplierComplianceTabComponent = typeof import('../components/tabs/SupplierComplianceTab').SupplierComplianceTab;
type DigitalLabelsTabComponent = typeof import('../components/tabs/DigitalLabelsTab').DigitalLabelsTab;
type EnvironmentalChecksTabComponent = typeof import('../components/tabs/EnvironmentalChecksTab').EnvironmentalChecksTab;
type CAPADashboardTabComponent = typeof import('../components/tabs/CAPADashboardTab').CAPADashboardTab;
type LabAnalysisTabComponent = typeof import('../components/tabs/LabAnalysisTab').LabAnalysisTab;
type MasterSauceTabComponent = typeof import('../components/tabs/MasterSauceTab').MasterSauceTab;
type ReportsTabComponent = typeof import('../components/tabs/ReportsTab').ReportsTab;
type SensoryPanelCp06TabComponent = typeof import('../components/tabs/SensoryPanelResultsTab').SensoryPanelResultsTab;
type ArchitectureReviewTabComponent = typeof import('../features/architecture-review/components/ArchitectureReviewTab').ArchitectureReviewTab;

const preloadedModules = new Map<string, Promise<unknown>>();

function lazyComponent<TComponent extends ComponentType<any>>(loader: () => Promise<{ default: TComponent }>) {
  return lazy(async () => {
    const module = await loader();
    return { default: module.default };
  });
}

function preloadModule(key: string, loader: () => Promise<unknown>) {
  const cached = preloadedModules.get(key);
  if (cached) {
    return cached;
  }

  const pending = loader();
  preloadedModules.set(key, pending);
  return pending;
}

const specialTabLoaders: Record<string, () => Promise<unknown>> = {
  dashboard: importDashboardTab,
  ai_agents: importAIAgentControlTab,
  ds01_intake: importDS01IntakeTab,
  ai_sop: importAISopTab,
  supplier_compliance: importSupplierComplianceTab,
  digital_labels: importDigitalLabelsTab,
  environmental_checks: importEnvironmentalChecksTab,
  capa_dashboard: importCAPADashboardTab,
  lab_analysis: importLabAnalysisTab,
  master_sauce: importMasterSauceTab,
  reports: importReportsTab,
  sensory_panel_cp06: importSensoryPanelCp06Tab,
  architecture_review: importArchitectureReviewTab,
};

export const LazyDataTableTab = lazyComponent<DataTableTabComponent>(async () => {
  const module = await importDataTableTab();
  return { default: module.DataTableTab };
}) as LazyExoticComponent<DataTableTabComponent>;

export const LazyDashboardTab = lazyComponent<DashboardTabComponent>(async () => {
  const module = await importDashboardTab();
  return { default: module.DashboardTab };
}) as LazyExoticComponent<DashboardTabComponent>;

export const LazyAIAgentControlTab = lazyComponent<AIAgentControlTabComponent>(async () => {
  const module = await importAIAgentControlTab();
  return { default: module.AIAgentControlTab };
}) as LazyExoticComponent<AIAgentControlTabComponent>;

export const LazyDS01IntakeTab = lazyComponent<DS01IntakeTabComponent>(async () => {
  const module = await importDS01IntakeTab();
  return { default: module.DS01IntakeTab };
}) as LazyExoticComponent<DS01IntakeTabComponent>;

export const LazyAISopTab = lazyComponent<AISopTabComponent>(async () => {
  const module = await importAISopTab();
  return { default: module.AISopTab };
}) as LazyExoticComponent<AISopTabComponent>;

export const LazySupplierComplianceTab = lazyComponent<SupplierComplianceTabComponent>(async () => {
  const module = await importSupplierComplianceTab();
  return { default: module.SupplierComplianceTab };
}) as LazyExoticComponent<SupplierComplianceTabComponent>;

export const LazyDigitalLabelsTab = lazyComponent<DigitalLabelsTabComponent>(async () => {
  const module = await importDigitalLabelsTab();
  return { default: module.DigitalLabelsTab };
}) as LazyExoticComponent<DigitalLabelsTabComponent>;

export const LazyEnvironmentalChecksTab = lazyComponent<EnvironmentalChecksTabComponent>(async () => {
  const module = await importEnvironmentalChecksTab();
  return { default: module.EnvironmentalChecksTab };
}) as LazyExoticComponent<EnvironmentalChecksTabComponent>;

export const LazyCAPADashboardTab = lazyComponent<CAPADashboardTabComponent>(async () => {
  const module = await importCAPADashboardTab();
  return { default: module.CAPADashboardTab };
}) as LazyExoticComponent<CAPADashboardTabComponent>;

export const LazyLabAnalysisTab = lazyComponent<LabAnalysisTabComponent>(async () => {
  const module = await importLabAnalysisTab();
  return { default: module.LabAnalysisTab };
}) as LazyExoticComponent<LabAnalysisTabComponent>;

export const LazyMasterSauceTab = lazyComponent<MasterSauceTabComponent>(async () => {
  const module = await importMasterSauceTab();
  return { default: module.MasterSauceTab };
}) as LazyExoticComponent<MasterSauceTabComponent>;

export const LazyReportsTab = lazyComponent<ReportsTabComponent>(async () => {
  const module = await importReportsTab();
  return { default: module.ReportsTab };
}) as LazyExoticComponent<ReportsTabComponent>;

/**
 * CP-06 + trisodium citrate 0.3% Sensory Panel Results tab.
 * Experimental — only registered in navigation when
 * FEATURE_FLAGS.CP06_CITRATE_OVERLAY is true.
 */
export const LazySensoryPanelCp06Tab = lazyComponent<SensoryPanelCp06TabComponent>(async () => {
  const module = await importSensoryPanelCp06Tab();
  return { default: module.SensoryPanelResultsTab };
}) as LazyExoticComponent<SensoryPanelCp06TabComponent>;

/**
 * System Architecture Review Dashboard tab.
 * Only visible when FEATURE_FLAGS.ARCHITECTURE_REVIEW_DASHBOARD is true.
 */
export const LazyArchitectureReviewTab = lazyComponent<ArchitectureReviewTabComponent>(async () => {
  const module = await importArchitectureReviewTab();
  return { default: module.ArchitectureReviewTab };
}) as LazyExoticComponent<ArchitectureReviewTabComponent>;

export function preloadAppTab(tabId: string) {
  const specialLoader = specialTabLoaders[tabId];
  if (specialLoader) {
    return preloadModule(tabId, specialLoader);
  }

  return preloadModule('data_table', importDataTableTab);
}

export function preloadAppTabs(tabIds: string[]) {
  return Promise.all(tabIds.map((tabId) => preloadAppTab(tabId)));
}

export function scheduleAppTabPrefetch(tabIds: string[], delayMs = 500) {
  return scheduleIdleWork(() => {
    void preloadAppTabs(tabIds);
  }, delayMs, 1500);
}