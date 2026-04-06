import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CP_DATABASE } from '../../../data/masterSauceScience';
import { MasterSauceHeroCard } from './MasterSauceHeroCard';

describe('MasterSauceHeroCard', () => {
  it('renders paste summary metrics and wires external action buttons', async () => {
    const user = userEvent.setup();
    const onOpenSop = vi.fn();
    const onOpenLabReport = vi.fn();

    render(
      <MasterSauceHeroCard
        paste={CP_DATABASE['CP-04']}
        onOpenSop={onOpenSop}
        onOpenLabReport={onOpenLabReport}
      />,
    );

    expect(screen.queryByText('เครื่องแกงมัสมั่น')).not.toBeNull();
    expect(screen.queryByText('62%')).not.toBeNull();
    expect(screen.queryByText('5.3')).not.toBeNull();
    expect(screen.queryByText('30%')).not.toBeNull();
    expect(screen.queryByText('10d / 6mo')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: /SOP Card/i }));
    await user.click(screen.getByRole('button', { name: /Lab Report/i }));

    expect(onOpenSop).toHaveBeenCalledTimes(1);
    expect(onOpenLabReport).toHaveBeenCalledTimes(1);
  });
});