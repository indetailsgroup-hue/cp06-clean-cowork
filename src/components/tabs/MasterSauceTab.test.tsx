import type { ComponentProps } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MasterSauceTab } from './MasterSauceTab';
import * as masterSauceReferenceReleases from '../../data/master-sauce-science/referenceReleases';
import {
  ASSEMBLY_PHASES,
  CHILI_SPECIES,
  CP_DATABASE,
  SWEETENERS,
} from '../../data/masterSauceScience';
import { masterSauceData } from '../../data/app-config/seed-data/masterSauceData';

function renderMasterSauceTab(overrides: Partial<ComponentProps<typeof MasterSauceTab>> = {}) {
  const props: ComponentProps<typeof MasterSauceTab> = {
    cpDatabase: CP_DATABASE,
    masterSauceRows: masterSauceData,
    assemblyPhases: ASSEMBLY_PHASES,
    sweeteners: SWEETENERS,
    chiliSpecies: CHILI_SPECIES,
    editRowIdx: null,
    deleteConfirmIdx: null,
    onEditRow: vi.fn(),
    onSaveRow: vi.fn(async (editId: string) => editId),
    onDeleteRequest: vi.fn(),
    onDeleteCancel: vi.fn(),
    onDeleteConfirm: vi.fn(),
    ...overrides,
  };

  return {
    props,
    ...render(<MasterSauceTab {...props} />),
  };
}

describe('MasterSauceTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('switches the selected curry paste and updates the visible details', async () => {
    const user = userEvent.setup();

    renderMasterSauceTab();

    expect(screen.getByRole('heading', { name: 'เครื่องแกงส้มภาคกลาง', level: 2 })).toBeTruthy();
    expect(screen.queryByText('8,930 g สุทธิ')).not.toBeNull();

    await user.click(screen.getAllByRole('button', { name: /CP-02/i })[0]);

    expect(screen.getByRole('heading', { name: 'เครื่องแกงส้มภาคใต้ (แกงเหลือง)', level: 2 })).toBeTruthy();
    expect(screen.queryByText('8,800 g สุทธิ')).not.toBeNull();
  });

  it('opens the SOP and lab report links for the selected curry paste', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    renderMasterSauceTab();

    await user.click(screen.getAllByRole('button', { name: /CP-04/i })[0]);
    await user.click(screen.getByRole('button', { name: /SOP Card/i }));
    await user.click(screen.getByRole('button', { name: /Lab Report/i }));

    expect(openSpy).toHaveBeenNthCalledWith(1, '../assets/master-sop-card.html?recipe=CP-04', '_blank');
    expect(openSpy).toHaveBeenNthCalledWith(2, '../assets/lab-quality-report.html?recipe=CP-04', '_blank');
  });

  it('starts the timer and resets it back to the initial state', async () => {
    vi.useFakeTimers();

    renderMasterSauceTab();

    expect(screen.queryByText('5:00')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /เริ่ม/i }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.queryByText('4:58')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));

    expect(screen.queryByText('5:00')).not.toBeNull();
  });

  it('uses an active Master Sauce reference bundle when one is available', async () => {
    const releasedBundle = masterSauceReferenceReleases.buildFallbackMasterSauceReferenceBundle({
      cpDatabase: {
        'CP-06': {
          ...CP_DATABASE['CP-06'],
          name_th: 'เครื่องแกงเขียวหวาน รุ่น Release',
        },
      },
      assemblyPhases: ASSEMBLY_PHASES,
      sweeteners: [SWEETENERS[2]],
      chiliSpecies: [CHILI_SPECIES[0]],
    });

    vi.spyOn(masterSauceReferenceReleases, 'loadMasterSauceReferenceReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'master-sauce-reference-r1',
      releasedAt: '2026-04-05T00:00:00Z',
      detail: 'active-release-found',
    });

    renderMasterSauceTab();

    await waitFor(() => {
      expect(screen.getByText(/Reference source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Projection master-sauce-reference-r1')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'เครื่องแกงเขียวหวาน รุ่น Release', level: 2 })).toBeTruthy();
  });

  it('shows the master sauce catalog entries and filters them by search text', async () => {
    const user = userEvent.setup();

    renderMasterSauceTab();

    expect(screen.queryByText('สูตรเครื่องแกง & Master Sauce')).not.toBeNull();
    expect(screen.queryByText('ซอสหลักไทย')).not.toBeNull();
    expect(screen.queryByText(/ซอสหอยนางรม 1000ml/i)).not.toBeNull();
    expect(screen.queryByText('BOM แบบครัว')).not.toBeNull();

    await user.type(screen.getByPlaceholderText('ค้นหาชื่อซอส เครื่องแกง หรือส่วนผสม'), 'พะแนง');

    expect(screen.getByRole('heading', { name: 'เครื่องแกงพะแนง', level: 4 })).toBeTruthy();
    expect(screen.queryByText('ซอสหลักไทย')).toBeNull();
  });

  it('keeps only the delete action in the master sauce table because editing moved into the popup workflow', async () => {
    const user = userEvent.setup();
    const onDeleteRequest = vi.fn();

    renderMasterSauceTab({ onDeleteRequest });

    await user.click(screen.getAllByRole('button', { name: 'ลบ' })[0]);

    expect(screen.queryByRole('button', { name: 'แก้ไข' })).toBeNull();
    expect(onDeleteRequest).toHaveBeenCalledWith(0);
  });

  it('opens the workflow popup when clicking a master sauce row in the table', async () => {
    const user = userEvent.setup();

    renderMasterSauceTab();

    await user.click(screen.getByRole('button', { name: /เครื่องแกงส้มภาคใต้/i }));

    expect(screen.getByRole('dialog', { name: /workflow-เครื่องแกงส้มภาคใต้/i })).toBeTruthy();
    expect(screen.getByText(/สูตร\/BOM\/Ultimate Master Manual/i)).toBeTruthy();
    expect(screen.getByText('ผลผลิตรวม (kg)')).toBeTruthy();
    expect(screen.getByText('ส่วนผสมทั้งหมด')).toBeTruthy();
  });

  it('shows only the branch playbook and timer when the workspace is set to branch mode', async () => {
    const user = userEvent.setup();

    renderMasterSauceTab({ workspaceAudience: 'branch' });

    expect(screen.queryByRole('heading', { level: 2, name: /เครื่องแกง/i })).toBeNull();
    expect(screen.queryByText('สูตรเครื่องแกง & Master Sauce')).toBeNull();
    expect(screen.queryByRole('button', { name: /SOP Card/i })).toBeNull();
    expect(screen.queryByText(/Assembly ภายใน 5 นาที/i)).not.toBeNull();
    expect(screen.getAllByText('แกงส้มปลากะพงขาว')).toHaveLength(2);
    expect(screen.queryByText(/300s Assembly Timer/i)).not.toBeNull();
    expect(screen.queryByText(/Thermal Kinetics Matrix/i)).toBeNull();

    await user.click(screen.getAllByRole('button', { name: /CP-04/i })[0]);
    expect(screen.queryByText(/ละลาย paste CP-04 ใน broth แบบคนช้า ๆ/i)).not.toBeNull();

    await user.click(screen.getAllByRole('button', { name: /CP-06/i })[0]);
    expect(screen.queryByText(/ละลาย paste CP-06 ใน CB-06 แบบ gentle simmer/i)).not.toBeNull();
  });

  it('keeps CP-02 as the default branch paste while exposing explicit branch playbooks for CP-01, CP-03, and CP-05', async () => {
    const user = userEvent.setup();

    renderMasterSauceTab({ workspaceAudience: 'branch' });

    expect(screen.getAllByText('แกงส้มปลากะพงขาว')).toHaveLength(2);

    await user.click(screen.getAllByRole('button', { name: /CP-01/i })[0]);
    expect(screen.queryByText(/ตัก CB-01-CENTRAL 300 ml ลงหม้อ induction/i)).not.toBeNull();

    await user.click(screen.getAllByRole('button', { name: /CP-03/i })[0]);
    expect(screen.queryByText(/ละลาย paste CP-03 ใน broth แบบคนช้า ๆ/i)).not.toBeNull();

    await user.click(screen.getAllByRole('button', { name: /CP-05/i })[0]);
    expect(screen.queryByText(/ละลาย paste CP-05 ใน base แบบคนช้า ๆ/i)).not.toBeNull();
  });
});