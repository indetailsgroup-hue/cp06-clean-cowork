import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LabAnalysisTab } from './LabAnalysisTab';
import type { YieldStandard } from '../../types';
import * as labAnalysisReleases from '../../data/app-config/labAnalysisReleases';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div data-testid="responsive-container">{children}</div>,
  PieChart: ({ children }: { children: ReactNode }) => <svg data-testid="pie-chart">{children}</svg>,
  Pie: () => <div data-testid="pie-series" />,
  Cell: () => null,
  Tooltip: () => null,
}));

const yieldStandards: YieldStandard[] = [
  { id: 'Y-01', ingredient: 'อกไก่', process: 'Trim + Portion', rawCost: 100, yieldPercent: 80 },
  { id: 'Y-02', ingredient: 'หมูสันนอก', process: 'Trim + Grill', rawCost: 120, yieldPercent: 75 },
];

describe('LabAnalysisTab', () => {
  it('renders calculated yield, shrinkage, and true cost metrics from the selected standard', () => {
    render(
      <LabAnalysisTab
        calcItem="Y-01"
        calcWeight={10}
        setCalcItem={vi.fn()}
        setCalcWeight={vi.fn()}
        yieldStandards={yieldStandards}
      />,
    );

    expect(screen.queryByText('Lab Analysis Engine')).not.toBeNull();
    expect(screen.queryByText('Yield (สุทธิ)')).not.toBeNull();
    expect(screen.queryByText('8.00 kg')).not.toBeNull();
    expect(screen.queryByText('2.00 kg')).not.toBeNull();
    expect(screen.queryByText('฿125.00')).not.toBeNull();
    expect(screen.queryByText('+฿25.00 จากราคาดิบ')).not.toBeNull();
    expect(screen.getByTestId('responsive-container')).toBeTruthy();
  });

  it('falls back to the first yield standard and wires select/input change handlers', async () => {
    const user = userEvent.setup();
    const setCalcItem = vi.fn();
    const setCalcWeight = vi.fn();

    render(
      <LabAnalysisTab
        calcItem="UNKNOWN"
        calcWeight={5}
        setCalcItem={setCalcItem}
        setCalcWeight={setCalcWeight}
        yieldStandards={yieldStandards}
      />,
    );

    expect(screen.queryByText('ต้นทุนดิบ:')).not.toBeNull();
    expect(screen.queryByText('Standard Yield:')).not.toBeNull();
    expect(screen.queryByText('Trim + Portion')).not.toBeNull();

    await user.selectOptions(screen.getByRole('combobox'), 'Y-02');
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });

    expect(setCalcItem).toHaveBeenCalledWith('Y-02');
    expect(setCalcWeight).toHaveBeenLastCalledWith(12);
  });

  it('uses an active lab-analysis release bundle when one is available', async () => {
    vi.spyOn(labAnalysisReleases, 'loadLabAnalysisReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: {
        yieldStandards: [
          { id: 'Y-REL', ingredient: 'กุ้ง', process: 'Sous Vide (63°C, 30m)', rawCost: 220, yieldPercent: 92 },
        ],
      },
      projectionId: 'lab-projection-1',
      releasedAt: '2026-04-05T00:00:00Z',
      detail: 'active-release-found',
    });

    render(
      <LabAnalysisTab
        calcItem="Y-REL"
        calcWeight={10}
        setCalcItem={vi.fn()}
        setCalcWeight={vi.fn()}
        yieldStandards={yieldStandards}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Projection lab-projection-1')).toBeTruthy();
    expect(screen.getByText('กุ้ง — Sous Vide (63°C, 30m)')).toBeTruthy();
    expect(screen.getByText('9.20 kg')).toBeTruthy();
    expect(screen.getByText('0.80 kg')).toBeTruthy();
    expect(screen.getByText('฿239.13')).toBeTruthy();
  });
});