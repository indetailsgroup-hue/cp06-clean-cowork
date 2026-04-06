import { describe, expect, it } from 'vitest';
import type { CurryPaste, MenuLinkedRow, SalesPoint } from '../../../types';
import { deriveDashboardMetrics } from './dashboardMetrics';

describe('deriveDashboardMetrics', () => {
  it('calculates sales, food cost, and guardrail counts from live dashboard data', () => {
    const salesData: SalesPoint[] = [
      { name: 'Mon', sales: 10000, cost: 2800 },
      { name: 'Tue', sales: 5000, cost: 1200 },
    ];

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
        name: 'ผัดพริกแกง',
        category: 'อาหารหลัก',
        price: 109,
        cost: 45,
        margin: '58.7%',
        linkedRecipeName: 'ผัดพริกแกง',
        recipeCost: 45,
        costDelta: 0,
      },
    ];

    const cpDatabase: Record<string, Pick<CurryPaste, 'id' | 'target_gp'>> = {
      'CP-01': { id: 'CP-01', target_gp: 65 },
      'CP-02': { id: 'CP-02', target_gp: 60 },
      'CP-03': { id: 'CP-03', target_gp: 66 },
    };

    const result = deriveDashboardMetrics({ salesData, mainMenuRows, cpDatabase });

    expect(result).toEqual({
      totalSales: 15000,
      totalCost: 4000,
      grossProfit: 11000,
      grossMarginPct: 73.3,
      foodCostPct: 26.7,
      passingMenuCount: 1,
      atRiskMenuCount: 1,
      totalMenuCount: 2,
      averageMenuMargin: 63.4,
      passingCpCount: 2,
      flaggedCpCount: 1,
    });
  });
});