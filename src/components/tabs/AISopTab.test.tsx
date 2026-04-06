import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurryPaste } from '../../types';
import * as aiSopData from './ai-sop/aiSopData';
import { AISopTab } from './AISopTab';

function createPaste(id: string, name: string, color: string, shuRange: string): CurryPaste {
  return {
    id,
    name_th: name,
    name_en: name,
    use_with: ['demo'],
    label_color: color,
    target_gp: 65,
    yield_index: 0.9,
    target_ph: { min: 5, max: 6, optimal: 5.5 },
    target_brix: { min: 20, max: 24, optimal: 22 },
    target_aw: 0.9,
    shelf_life_days_chilled: 7,
    shelf_life_months_frozen: 6,
    note_classification: {
      base: { ingredients: [], compounds: [] },
      middle: { ingredients: [], compounds: [] },
      top: { ingredients: [], compounds: [] },
    },
    ingredients: [
      { name: 'พริก', note: 'Base', weight_g: 100, yield_loss_pct: 0, active_compound: 'Capsaicin', function: 'heat', shu_range: shuRange },
    ],
    critical_steps: [],
  };
}

const cpDatabase = {
  'CP-01': createPaste('CP-01', 'เครื่องแกงส้มภาคกลาง', '#E74C3C', '70000–90000'),
  'CP-06': createPaste('CP-06', 'เครื่องแกงเขียวหวาน', '#2ECC71', '50000–70000'),
};

describe('AISopTab', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('renders the initial AI message, chili pairing data, and safety references', () => {
    render(<AISopTab cpDatabase={cpDatabase} />);

    expect(screen.getByText(/Claude AI สำหรับ โคตรไทย 2 Kitchen OS/)).toBeTruthy();
    expect(screen.getByText('CP-01')).toBeTruthy();
    expect(screen.getByText('70k SHU')).toBeTruthy();
    expect(screen.getByText('Aflatoxin B1')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Master SOP Card/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /คู่มือพนักงานครัว/i })).toBeTruthy();
  });

  it('appends a knowledge-base reply for recognized questions and clears the input', async () => {
    vi.useFakeTimers();

    render(<AISopTab cpDatabase={cpDatabase} />);

    const input = screen.getByPlaceholderText(/ถามเรื่อง GP, HACCP/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ขอข้อมูล cp-06' } });
    fireEvent.click(screen.getByRole('button', { name: 'ส่งข้อความ' }));
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(input.value).toBe('');
    expect(screen.getByText('ขอข้อมูล cp-06')).toBeTruthy();
    expect(screen.getByText(/CP-06 เครื่องแกงเขียวหวาน/)).toBeTruthy();
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('returns the fallback reply for unknown questions sent with Enter', async () => {
    vi.useFakeTimers();

    render(<AISopTab cpDatabase={cpDatabase} />);

    const input = screen.getByPlaceholderText(/ถามเรื่อง GP, HACCP/i);
    fireEvent.change(input, { target: { value: 'อยากรู้เรื่องกาแฟ' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(screen.getByText(/ขออภัยครับ ไม่พบในฐานความรู้/)).toBeTruthy();
  });

  it('opens PDI assets in a new tab when an asset button is clicked', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const user = userEvent.setup();

    render(<AISopTab cpDatabase={cpDatabase} />);

    await user.click(screen.getByRole('button', { name: /Lab Quality Report/i }));

    expect(openSpy).toHaveBeenCalledWith('../assets/lab-quality-report.html', '_blank');
  });

  it('opens the kitchen guide assets in a new tab from the reference sidebar', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const user = userEvent.setup();

    render(<AISopTab cpDatabase={cpDatabase} />);

    await user.click(screen.getByRole('button', { name: /SOP ผู้จัดการครัว/i }));

    expect(openSpy).toHaveBeenCalledWith('../assets/manager-shift-sop-th.html', '_blank');
  });

  it('uses an active AI SOP release bundle when one is available', async () => {
    const releasedBundle = aiSopData.buildFallbackAiSopBundle();
    releasedBundle.initialAiMessage = 'Released AI SOP opening';
    releasedBundle.responses = {
      'release-key': 'Released bundle reply',
    };
    releasedBundle.safetyLimits = [
      { label: 'Released Limit', value: '≤ 10' },
    ];
    releasedBundle.pdiAssets = [
      { label: 'Released Asset', file: 'master-sop-card.html', desc: 'Released desc' },
    ];

    vi.spyOn(aiSopData, 'loadAiSopReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'projection-ai-sop-1',
      releasedAt: '2026-04-05T00:00:00Z',
      detail: 'active-release-found',
    });

    render(<AISopTab cpDatabase={cpDatabase} />);

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Projection projection-ai-sop-1')).toBeTruthy();
    expect(screen.getByText('Released AI SOP opening')).toBeTruthy();
    expect(screen.getByText('Released Limit')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Released Asset/i })).toBeTruthy();

    const input = screen.getByPlaceholderText(/ถามเรื่อง GP, HACCP/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'release-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'ส่งข้อความ' }));

    expect(screen.getByText('Released bundle reply')).toBeTruthy();
  });
});