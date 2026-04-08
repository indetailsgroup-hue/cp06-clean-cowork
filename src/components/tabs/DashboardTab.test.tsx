import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DashboardTab } from './DashboardTab';
import * as dashboardReleases from '../../data/app-config/dashboardReleases';
import type { CurryPaste, InventoryRow, MenuLinkedRow, RecipeLinkedRow, SalesPoint } from '../../types';

vi.mock('./dashboard/DashboardSalesChartCard', () => ({
  DashboardSalesChartCard: () => <div>dashboard-sales-chart-card</div>,
}));

const salesData: SalesPoint[] = [
  { name: 'Mon', sales: 10000, cost: 2500 },
  { name: 'Tue', sales: 12000, cost: 3000 },
];

const inventoryData: InventoryRow[] = [
  { id: 'INV-001', name: 'กะทิ', qty: 1, unit: 'L', min: 4, status: 'critical' },
  { id: 'INV-002', name: 'พริกแกงเขียวหวาน', qty: 2, unit: 'kg', min: 5, status: 'critical' },
  { id: 'INV-003', name: 'น้ำปลา', qty: 10, unit: 'ขวด', min: 2, status: 'ok' },
];

const cpDatabase: Record<string, Pick<CurryPaste, 'id' | 'label_color' | 'name_th' | 'target_gp'>> = {
  'CP-01': { id: 'CP-01', label_color: '#E74C3C', name_th: 'เครื่องแกงส้มภาคกลาง', target_gp: 65 },
  'CP-06': { id: 'CP-06', label_color: '#27AE60', name_th: 'เครื่องแกงเขียวหวาน', target_gp: 66 },
};

const mainMenuRows: MenuLinkedRow[] = [
  {
    id: 'MN-001',
    name: 'กะเพราเนื้อ',
    category: 'อาหารหลัก',
    price: 129,
    cost: 41.2,
    margin: '68.1%',
    linkedRecipeName: 'กะเพราเนื้อ',
    recipeCost: 41.2,
    costDelta: 0,
  },
  {
    id: 'MN-002',
    name: 'แกงเขียวหวาน',
    category: 'อาหารหลัก',
    price: 119,
    cost: 50,
    margin: '58.0%',
    linkedRecipeName: 'แกงเขียวหวาน',
    recipeCost: 50,
    costDelta: 0,
  },
  {
    id: 'MN-003',
    name: 'คั่วกลิ้งหมู',
    category: 'อาหารหลัก',
    price: 109,
    cost: 41,
    margin: '62.4%',
    linkedRecipeName: 'คั่วกลิ้งหมู',
    recipeCost: 41,
    costDelta: 0,
  },
];

const recipeLinkedData: RecipeLinkedRow[] = [
  {
    id: 'RC-001',
    name: 'กะเพราเนื้อ',
    linkedMenuName: 'กะเพราเนื้อ',
    ingredientCount: 8,
    ingredients: 'เนื้อ 120g',
    totalCost: '41.2',
  },
  {
    id: 'RC-002',
    name: 'แกงเขียวหวาน',
    linkedMenuName: 'แกงเขียวหวาน',
    ingredientCount: 11,
    ingredients: 'พริกแกงเขียวหวาน 80g',
    totalCost: '50',
  },
  {
    id: 'RC-003',
    name: 'สูตรทดลอง',
    linkedMenuName: '-',
    ingredientCount: 5,
    ingredients: 'ซอสหลักไทย 50ml',
    totalCost: '22',
  },
];

describe('DashboardTab', () => {
  it('renders summary cards, chart shell, and only critical stock alerts', () => {
    render(
      <DashboardTab
        salesData={salesData}
        inventoryData={inventoryData}
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        cpDatabase={cpDatabase}
        setActiveTab={vi.fn()}
      />,
    );

    expect(screen.queryByText('Food Cost Guardrail')).not.toBeNull();
    expect(screen.queryByText('เมนูผ่าน GP Guardrail')).not.toBeNull();
    expect(screen.queryByText('฿22,000')).not.toBeNull();
    expect(screen.queryByText('25.0%')).not.toBeNull();
    expect(screen.queryByText('2/3')).not.toBeNull();
    expect(screen.queryByText(/เสี่ยง 1 เมนู/i)).not.toBeNull();
    expect(screen.queryByText('สถิติยอดขาย vs ต้นทุน (7 วัน)')).not.toBeNull();
    expect(screen.queryByText('กะทิ')).not.toBeNull();
    expect(screen.queryByText('พริกแกงเขียวหวาน')).not.toBeNull();
    expect(screen.queryByText('น้ำปลา')).toBeNull();
    expect(screen.queryByText('Curry Paste Production Status')).not.toBeNull();
    expect(screen.queryByText('Target GP ผ่านเกณฑ์ 2 รายการ · ต่ำกว่าเกณฑ์ 0 รายการ')).not.toBeNull();
    expect(screen.queryByText('Portfolio Snapshot')).not.toBeNull();
    expect(screen.queryByText('สูตรทดลอง')).not.toBeNull();
    expect(screen.queryByText('Workspace Presets')).not.toBeNull();
    expect(screen.queryByText('Quick Actions from live data')).not.toBeNull();
    expect(screen.queryByText('ซื้อด่วนจากสต๊อกวิกฤต')).not.toBeNull();
    expect(screen.queryByText('ไล่เก็บเมนู GP เสี่ยง')).not.toBeNull();
    expect(screen.queryByText('ปิดช่องว่างสูตรอาหาร')).not.toBeNull();
    expect(screen.queryByText('ทบทวน Master Sauce / CP')).not.toBeNull();
    expect(screen.queryByText('Operational Guides')).not.toBeNull();
    expect(screen.queryByText('คู่มือพนักงานครัว')).not.toBeNull();
    expect(screen.queryByText('SOP ผู้จัดการครัว')).not.toBeNull();
  });

  it('loads the deferred sales chart after the dashboard shell renders', async () => {
    render(
      <DashboardTab
        salesData={salesData}
        inventoryData={inventoryData}
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        cpDatabase={cpDatabase}
        setActiveTab={vi.fn()}
      />,
    );

    expect(screen.queryByText('สถิติยอดขาย vs ต้นทุน (7 วัน)')).not.toBeNull();
    expect(await screen.findByText('dashboard-sales-chart-card')).not.toBeNull();
  });

  it('opens the in-app guide assets from dashboard shortcuts', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <DashboardTab
        salesData={salesData}
        inventoryData={inventoryData}
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        cpDatabase={cpDatabase}
        setActiveTab={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /คู่มือพนักงานครัว/i }));
    await user.click(screen.getByRole('button', { name: /SOP ผู้จัดการครัว/i }));

    expect(openSpy).toHaveBeenNthCalledWith(1, '../assets/kitchen-user-guide-th.html', '_blank');
    expect(openSpy).toHaveBeenNthCalledWith(2, '../assets/manager-shift-sop-th.html', '_blank');
  });

  it('routes dashboard actions to purchase and master sauce tabs', async () => {
    const user = userEvent.setup();
    const setActiveTab = vi.fn();

    render(
      <DashboardTab
        salesData={salesData}
        inventoryData={inventoryData}
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        cpDatabase={cpDatabase}
        setActiveTab={setActiveTab}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ซื้อด่วนจากสต๊อกวิกฤต/i }));
    await user.click(screen.getByRole('button', { name: /สร้างใบสั่งซื้อด่วน/i }));
    await user.click(screen.getByRole('button', { name: /ทบทวน Master Sauce/i }));
    await user.click(screen.getByRole('button', { name: /ดู PDI Hub ทั้งหมด/i }));
    await user.click(screen.getByRole('button', { name: /CP-06/i }));
    await user.click(screen.getByRole('button', { name: /ไล่เก็บเมนู GP เสี่ยง/i }));
    await user.click(screen.getByRole('button', { name: /ปิดช่องว่างสูตรอาหาร/i }));

    expect(setActiveTab).toHaveBeenNthCalledWith(1, 'purchase');
    expect(setActiveTab).toHaveBeenNthCalledWith(2, 'purchase');
    expect(setActiveTab).toHaveBeenNthCalledWith(3, 'master_sauce');
    expect(setActiveTab).toHaveBeenNthCalledWith(4, 'master_sauce');
    expect(setActiveTab).toHaveBeenNthCalledWith(5, 'master_sauce');
    expect(setActiveTab).toHaveBeenNthCalledWith(6, 'menu');
    expect(setActiveTab).toHaveBeenNthCalledWith(7, 'recipe');
  });

  it('uses an active dashboard release bundle when one is available', async () => {
    const releasedBundle = dashboardReleases.buildFallbackDashboardBundle([
      { name: 'Thu', sales: 30000, cost: 9000 },
      { name: 'Fri', sales: 10000, cost: 4000 },
    ]);

    vi.spyOn(dashboardReleases, 'loadDashboardReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'dashboard-projection-1',
      releasedAt: '2026-04-05T00:00:00Z',
      detail: 'active-release-found',
    });

    render(
      <DashboardTab
        inventoryData={inventoryData}
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        cpDatabase={cpDatabase}
        setActiveTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Projection dashboard-projection-1')).toBeTruthy();
    expect(screen.getByText('฿40,000')).toBeTruthy();
    expect(screen.getByText('32.5%')).toBeTruthy();
  });
});