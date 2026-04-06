import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ASSEMBLY_PHASES, CHILI_SPECIES, SWEETENERS } from '../../../data/masterSauceScience';
import { MasterSauceSidebar } from './MasterSauceSidebar';

describe('MasterSauceSidebar', () => {
  it('wires timer and matrix actions and shows the active sweetener badge for the selected paste', async () => {
    const user = userEvent.setup();
    const onToggleTimer = vi.fn();
    const onResetTimer = vi.fn();
    const onOpenMatrix = vi.fn();

    render(
      <MasterSauceSidebar
        timerElapsed={0}
        timerRunning={false}
        assemblyPhases={ASSEMBLY_PHASES}
        sweeteners={SWEETENERS}
        selectedPasteId="CP-04"
        chiliSpecies={CHILI_SPECIES.slice(0, 2)}
        onToggleTimer={onToggleTimer}
        onResetTimer={onResetTimer}
        onOpenMatrix={onOpenMatrix}
      />,
    );

    expect(screen.queryByText('5:00')).not.toBeNull();
    expect(screen.queryByText('✓ CP-04')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: /เริ่ม/i }));
    await user.click(screen.getByRole('button', { name: /Reset/i }));
    await user.click(screen.getByRole('button', { name: /Thermal Kinetics Matrix/i }));

    expect(onToggleTimer).toHaveBeenCalledTimes(1);
    expect(onResetTimer).toHaveBeenCalledTimes(1);
    expect(onOpenMatrix).toHaveBeenCalledTimes(1);
  });

  it('shows the running state and disables the timer toggle when the timer is complete', () => {
    render(
      <MasterSauceSidebar
        timerElapsed={300}
        timerRunning
        assemblyPhases={ASSEMBLY_PHASES}
        sweeteners={SWEETENERS}
        selectedPasteId="CP-01"
        chiliSpecies={CHILI_SPECIES.slice(0, 1)}
        onToggleTimer={vi.fn()}
        onResetTimer={vi.fn()}
        onOpenMatrix={vi.fn()}
      />,
    );

    const toggleButton = screen.getByRole('button', { name: /หยุด/i }) as HTMLButtonElement;
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));

    expect(toggleButton.disabled).toBe(true);
    expect(screen.queryByText('0:00')).not.toBeNull();
  });
});