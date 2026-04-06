import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ReportsTab } from './ReportsTab';
import * as dashboardReleases from '../../data/app-config/dashboardReleases';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div data-testid="responsive-container">{children}</div>,
  AreaChart: ({ children, data }: { children: ReactNode; data: Array<{ name: string }> }) => (
    <svg data-testid="reports-area-chart" data-points={data.map((point) => point.name).join(',')}>
      {children}
    </svg>
  ),
  Area: ({ dataKey, name }: { dataKey: string; name: string }) => <g data-testid={`area-${dataKey}`}>{name}</g>,
  CartesianGrid: () => <g data-testid="cartesian-grid" />,
  Legend: () => <g data-testid="legend" />,
  Tooltip: () => <g data-testid="tooltip" />,
  XAxis: () => <g data-testid="x-axis" />,
  YAxis: () => <g data-testid="y-axis" />,
}));

describe('ReportsTab', () => {
  it('renders the weekly sales summary and chart shell', () => {
    render(
      <ReportsTab
        salesData={[
          { name: 'Mon', sales: 1200, cost: 600 },
          { name: 'Tue', sales: 1800, cost: 900 },
          { name: 'Wed', sales: 1000, cost: 500 },
        ]}
      />,
    );

    expect(screen.queryByText('ยอดขายสัปดาห์')).not.toBeNull();
    expect(screen.queryByText('฿4,000')).not.toBeNull();
    expect(screen.queryByText('ต้นทุนรวม')).not.toBeNull();
    expect(screen.queryByText('฿2,000')).not.toBeNull();
    expect(screen.queryByText('Gross Profit %')).not.toBeNull();
    expect(screen.queryByText('50.0%')).not.toBeNull();
    expect(screen.queryByText('ยอดขาย 7 วัน')).not.toBeNull();
    expect(screen.getByTestId('reports-area-chart').getAttribute('data-points')).toBe('Mon,Tue,Wed');
    expect(screen.getByTestId('area-sales').textContent).toContain('ยอดขาย');
    expect(screen.getByTestId('area-cost').textContent).toContain('ต้นทุน');
    expect(screen.queryByRole('button', { name: /ส่งออก PDF \/ Excel/i })).not.toBeNull();
  });

  it('falls back safely when total sales is zero', () => {
    render(
      <ReportsTab
        salesData={[
          { name: 'Mon', sales: 0, cost: 0 },
          { name: 'Tue', sales: 0, cost: 125 },
        ]}
      />,
    );

    expect(screen.queryByText('฿0')).not.toBeNull();
    expect(screen.queryByText('฿125')).not.toBeNull();
    expect(screen.queryByText('0.0%')).not.toBeNull();
    expect(screen.getByTestId('reports-area-chart').getAttribute('data-points')).toBe('Mon,Tue');
  });

  it('uses an active dashboard release bundle for reports when one is available', async () => {
    const releasedBundle = dashboardReleases.buildFallbackDashboardBundle([
      { name: 'Thu', sales: 5000, cost: 2000 },
      { name: 'Fri', sales: 7000, cost: 3000 },
    ]);

    vi.spyOn(dashboardReleases, 'loadDashboardReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'dashboard-projection-r1',
      releasedAt: '2026-04-05T00:00:00Z',
      detail: 'active-release-found',
    });

    render(<ReportsTab />);

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Projection dashboard-projection-r1')).toBeTruthy();
    expect(screen.getByText('฿12,000')).toBeTruthy();
    expect(screen.getByText(/58\.3/i)).toBeTruthy();
  });
});