import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTableToolbar } from './DataTableToolbar';
import { createDataTableToolbarProps } from '../../test/factories';

describe('DataTableToolbar', () => {
  it('renders the menu unlinked toggle and calls its handler', async () => {
    const user = userEvent.setup();
    const props = createDataTableToolbarProps({
      activeTab: 'menu',
      menuUnlinkedCount: 3,
    });

    render(<DataTableToolbar {...props} />);

    await user.click(screen.getByRole('button', { name: 'เมนูยังไม่เชื่อม (3)' }));

    expect(props.onToggleUnlinkedMenu).toHaveBeenCalledTimes(1);
  });

  it('renders the recipe unlinked toggle and calls its handler', async () => {
    const user = userEvent.setup();
    const props = createDataTableToolbarProps({
      activeTab: 'recipe',
      showOnlyUnlinkedRecipe: true,
      recipeUnlinkedCount: 4,
    });

    render(<DataTableToolbar {...props} />);

    await user.click(screen.getByRole('button', { name: 'สูตรยังไม่เชื่อม (4)' }));

    expect(props.onToggleUnlinkedRecipe).toHaveBeenCalledTimes(1);
  });
});