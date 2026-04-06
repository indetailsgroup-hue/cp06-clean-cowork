import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ASSEMBLY_PHASES, CP_DATABASE } from '../../../data/masterSauceScience';
import { MasterSauceProductionManualSection } from './MasterSauceProductionManualSection';

describe('MasterSauceProductionManualSection', () => {
  it('shows the full central-kitchen manual for CP-02 by default', () => {
    render(
      <MasterSauceProductionManualSection paste={CP_DATABASE['CP-02']} assemblyPhases={ASSEMBLY_PHASES} />,
    );

    expect(screen.getByRole('button', { name: 'ครัวกลาง' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/Ultimate Master Manual/i)).not.toBeNull();
    expect(screen.queryByText(/Parallel Workflow Summary/i)).not.toBeNull();
    expect(screen.queryByText(/5 นาที · แกงส้มปลากะพงขาว/i)).not.toBeNull();
    expect(screen.queryByText(/Decoupled Production Architecture/i)).not.toBeNull();
    expect(screen.queryByText(/เอกสาร 1 · เครื่องแกงส้มใต้/i)).not.toBeNull();
    expect(screen.queryByText(/เอกสาร 2 · Master Sauce แกงส้มใต้/i)).not.toBeNull();
    expect(screen.queryByText(/เอกสาร 3 · Protein \+ Vegetable Prep/i)).not.toBeNull();
  });

  it('switches branch view to a single 5-minute menu playbook and hides central-only chemistry', async () => {
    const user = userEvent.setup();

    render(
      <MasterSauceProductionManualSection paste={CP_DATABASE['CP-02']} assemblyPhases={ASSEMBLY_PHASES} />,
    );

    await user.click(screen.getByRole('button', { name: 'ครัวสาขา' }));

    expect(screen.getByRole('button', { name: 'ครัวสาขา' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/Assembly ภายใน 5 นาที/i)).not.toBeNull();
    expect(screen.getAllByText('แกงส้มปลากะพงขาว')).toHaveLength(2);
    expect(screen.queryByText(/0.0 - 0.5 นาที/i)).not.toBeNull();
    expect(screen.getAllByText(/CB-01/i).length).toBeGreaterThan(1);
    expect(screen.queryByText(/Decoupled Production Architecture/i)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'แกงส้มกุ้งแม่น้ำ' }));

    expect(screen.queryByText(/Residue Heat ให้แกนกุ้งถึง 63°C/i)).not.toBeNull();
  });

  it('shows a menu-specific branch timeline for CP-06 instead of the generic assembly template', async () => {
    render(
      <MasterSauceProductionManualSection
        paste={CP_DATABASE['CP-06']}
        assemblyPhases={ASSEMBLY_PHASES}
        workspaceAudience="branch"
      />,
    );

    expect(screen.queryByText(/Chlorophyll เป็น Pheophytin/i)).toBeNull();

    expect(screen.getAllByText('เขียวหวานไก่')).toHaveLength(2);
    expect(screen.queryByText(/0–30s/i)).toBeNull();
    expect(screen.queryByText(/ละลาย paste CP-06 ใน CB-06 แบบ gentle simmer/i)).not.toBeNull();
    expect(screen.getAllByText(/CB-06/i).length).toBeGreaterThan(1);
    expect(screen.queryByRole('button', { name: 'ครัวกลาง' })).toBeNull();
  });

  it('shows a menu-specific branch timeline for CP-04 instead of the generic assembly template', () => {
    render(
      <MasterSauceProductionManualSection
        paste={CP_DATABASE['CP-04']}
        assemblyPhases={ASSEMBLY_PHASES}
        workspaceAudience="branch"
      />,
    );

    expect(screen.getAllByText('มัสมั่นเนื้อ')).toHaveLength(2);
    expect(screen.queryByText(/0–30s/i)).toBeNull();
    expect(screen.queryByText(/ละลาย paste CP-04 ใน broth แบบคนช้า ๆ/i)).not.toBeNull();
    expect(screen.queryByText(/VG-POTATO-MED/i)).not.toBeNull();
  });
});