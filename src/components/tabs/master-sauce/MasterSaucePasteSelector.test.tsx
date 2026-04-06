import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CP_DATABASE } from '../../../data/masterSauceScience';
import { MasterSaucePasteSelector } from './MasterSaucePasteSelector';

describe('MasterSaucePasteSelector', () => {
  it('renders paste buttons and calls onSelectPaste with the chosen id', async () => {
    const user = userEvent.setup();
    const onSelectPaste = vi.fn();

    render(
      <MasterSaucePasteSelector
        pastes={[CP_DATABASE['CP-01'], CP_DATABASE['CP-02'], CP_DATABASE['CP-04']]}
        selectedPasteId="CP-01"
        onSelectPaste={onSelectPaste}
      />,
    );

    expect(screen.getByRole('button', { name: /CP-01/i }).getAttribute('style')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: /CP-04/i }));

    expect(onSelectPaste).toHaveBeenCalledWith('CP-04');
  });
});