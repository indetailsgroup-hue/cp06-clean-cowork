import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppContent } from './AppContent';
import { createAppContentTestProps } from '../../test/factories';

const buildTableDataMock = vi.fn();

type AppContentTestProps = ReturnType<typeof createAppContentTestProps>;
type AppContentOverrides = {
  view?: Partial<AppContentTestProps['view']>;
  data?: Partial<AppContentTestProps['data']>;
  catalog?: Partial<AppContentTestProps['catalog']>;
  handlers?: Partial<AppContentTestProps['handlers']>;
};

function renderAppContent(activeTab: string, overrides: AppContentOverrides = {}) {
  const baseProps = createAppContentTestProps();
  const props = {
    ...baseProps,
    ...overrides,
    view: {
      ...baseProps.view,
      ...overrides.view,
      activeTab,
    },
    data: {
      ...baseProps.data,
      ...overrides.data,
    },
    catalog: {
      ...baseProps.catalog,
      ...overrides.catalog,
    },
    handlers: {
      ...baseProps.handlers,
      ...overrides.handlers,
    },
  };

  return {
    props,
    ...render(<AppContent {...props} />),
  };
}

vi.mock('../tabs/DashboardTab', () => ({
  DashboardTab: ({ setActiveTab }: { setActiveTab: (tab: string) => void }) => (
    <button type="button" onClick={() => setActiveTab('reports')}>dashboard-tab</button>
  ),
}));

vi.mock('../tabs/AIAgentControlTab', () => ({
  AIAgentControlTab: () => <div>ai-agent-control-tab</div>,
}));

vi.mock('../tabs/DS01IntakeTab', () => ({
  DS01IntakeTab: ({ setActiveTab }: { setActiveTab?: (tab: string) => void }) => (
    <button type="button" onClick={() => setActiveTab?.('ai_agents')}>ds01-intake-tab</button>
  ),
}));

vi.mock('../tabs/AISopTab', () => ({
  AISopTab: () => <div>ai-sop-tab</div>,
}));

vi.mock('../tabs/SupplierComplianceTab', () => ({
  SupplierComplianceTab: () => <div>supplier-compliance-tab</div>,
}));

vi.mock('../tabs/DigitalLabelsTab', () => ({
  DigitalLabelsTab: () => <div>digital-labels-tab</div>,
}));

vi.mock('../tabs/EnvironmentalChecksTab', () => ({
  EnvironmentalChecksTab: () => <div>environmental-checks-tab</div>,
}));

vi.mock('../tabs/CAPADashboardTab', () => ({
  CAPADashboardTab: () => <div>capa-dashboard-tab</div>,
}));

vi.mock('../tabs/LabAnalysisTab', () => ({
  LabAnalysisTab: ({ calcItem }: { calcItem: string }) => <div>lab-analysis-{calcItem}</div>,
}));

vi.mock('../tabs/MasterSauceTab', () => ({
  MasterSauceTab: ({ workspaceAudience }: { workspaceAudience: string }) => <div>master-sauce-tab-{workspaceAudience}</div>,
}));

vi.mock('../tabs/ReportsTab', () => ({
  ReportsTab: () => <div>reports-tab</div>,
}));

vi.mock('../tabs/DataTableTab', () => ({
  DataTableTab: ({
    activeTab,
    handlers,
    records,
    tbl,
  }: {
    activeTab: string;
    handlers: {
      onEditRow: (index: number) => void;
      onDeleteRequest: (index: number) => void;
      onDeleteCancel: () => void;
      onDeleteConfirm: () => void;
      onToggleUnlinkedMenu: () => void;
      onToggleUnlinkedRecipe: () => void;
    };
    records: { menuUnlinkedCount: number; recipeUnlinkedCount: number };
    tbl: { columns: string[] };
  }) => (
    <div>
      <div>active-tab-{activeTab}</div>
      <div>data-table-{tbl.columns.join(',')}</div>
      <button type="button" onClick={() => handlers.onEditRow(1)}>edit-row</button>
      <button type="button" onClick={() => handlers.onDeleteRequest(1)}>delete-request</button>
      <button type="button" onClick={handlers.onDeleteCancel}>delete-cancel</button>
      <button type="button" onClick={handlers.onDeleteConfirm}>delete-row</button>
      <button type="button" onClick={handlers.onToggleUnlinkedMenu}>toggle-menu-{records.menuUnlinkedCount}</button>
      <button type="button" onClick={handlers.onToggleUnlinkedRecipe}>toggle-recipe-{records.recipeUnlinkedCount}</button>
    </div>
  ),
}));

vi.mock('../../utils/tableData', () => ({
  buildTableData: (...args: unknown[]) => buildTableDataMock(...args),
}));

afterEach(() => {
  buildTableDataMock.mockReset();
});

describe('AppContent', () => {
  it('renders the dashboard tab without building table data and keeps setActiveTab wiring', async () => {
    const user = userEvent.setup();
    const { props } = renderAppContent('dashboard');

    expect(await screen.findByText('dashboard-tab')).not.toBeNull();
    expect(buildTableDataMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'dashboard-tab' }));
    expect(props.handlers.setActiveTab).toHaveBeenCalledWith('reports');
  });

  it('renders specialized tabs for ai_agents, ds01_intake, ai_sop, supplier_compliance, digital_labels, environmental_checks, capa_dashboard, lab_analysis, master_sauce, and reports', async () => {
    const user = userEvent.setup();
    const { props, rerender } = renderAppContent('ai_agents');
    expect(await screen.findByText('ai-agent-control-tab')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'ds01_intake' }} />);
    expect(await screen.findByText('ds01-intake-tab')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'ds01-intake-tab' }));
    expect(props.handlers.setActiveTab).toHaveBeenCalledWith('ai_agents');

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'ai_sop' }} />);
    expect(await screen.findByText('ai-sop-tab')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'supplier_compliance' }} />);
    expect(await screen.findByText('supplier-compliance-tab')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'digital_labels' }} />);
    expect(await screen.findByText('digital-labels-tab')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'environmental_checks' }} />);
    expect(await screen.findByText('environmental-checks-tab')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'capa_dashboard' }} />);
    expect(await screen.findByText('capa-dashboard-tab')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'lab_analysis' }} />);
    expect(await screen.findByText('lab-analysis-chili')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'master_sauce', workspaceAudience: 'branch' }} />);
    expect(await screen.findByText('master-sauce-tab-branch')).not.toBeNull();

    rerender(<AppContent {...props} view={{ ...props.view, activeTab: 'reports' }} />);
    expect(await screen.findByText('reports-tab')).not.toBeNull();
  });

  it('builds table data for catalog tabs and wires rawData into edit and delete callbacks', async () => {
    const user = userEvent.setup();
    const rawData = [{ id: 'RM-001', name: 'อกไก่' }];

    buildTableDataMock.mockReturnValue({
      columns: ['id'],
      rawData,
      data: [],
    });

    const { props } = renderAppContent('ingredients');

    expect(await screen.findByText('data-table-id')).not.toBeNull();
    expect(buildTableDataMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'edit-row' }));
    await user.click(screen.getByRole('button', { name: 'delete-row' }));

    expect(props.handlers.onEditRow).toHaveBeenCalledWith(1, rawData);
    expect(props.handlers.onDeleteConfirm).toHaveBeenCalledWith(rawData);
  });

  it('passes table action handlers through and builds table data from filtered ingredient rows', async () => {
    const user = userEvent.setup();
    const filteredIngredientRows = [
      { id: 'RM-002', name: 'น้ำปลา', category: 'เครื่องปรุง', buyUnit: 'ขวด', useUnit: 'ml', ratio: 300, costPerUse: 0.2, minAlert: 1 },
    ];

    buildTableDataMock.mockReturnValue({
      columns: ['name'],
      rawData: filteredIngredientRows,
      data: [['น้ำปลา']],
    });

    const { props } = renderAppContent('menu', {
      view: {
        showOnlyUnlinkedMenu: true,
        showOnlyUnlinkedRecipe: true,
        menuUnlinkedCount: 3,
        recipeUnlinkedCount: 2,
      },
      catalog: {
        filteredIngredientRows,
      },
    });

    await screen.findByText('data-table-name');

    await user.click(screen.getByRole('button', { name: 'delete-request' }));
    await user.click(screen.getByRole('button', { name: 'delete-cancel' }));
    await user.click(screen.getByRole('button', { name: 'toggle-menu-3' }));
    await user.click(screen.getByRole('button', { name: 'toggle-recipe-2' }));

    expect(buildTableDataMock).toHaveBeenCalledWith(expect.objectContaining({
      activeTab: 'menu',
      ingredientRows: filteredIngredientRows,
      showOnlyUnlinkedMenu: true,
      showOnlyUnlinkedRecipe: true,
    }));
    expect(props.handlers.onDeleteRequest).toHaveBeenCalledWith(1);
    expect(props.handlers.onDeleteCancel).toHaveBeenCalledTimes(1);
    expect(props.handlers.onToggleUnlinkedMenu).toHaveBeenCalledTimes(1);
    expect(props.handlers.onToggleUnlinkedRecipe).toHaveBeenCalledTimes(1);
  });
});