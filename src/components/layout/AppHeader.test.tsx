import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppHeader } from './AppHeader';

describe('AppHeader', () => {
  it('switches workspace mode and prefetches the create modal on hover and focus, then opens it on click', async () => {
    const user = userEvent.setup();
    const onPrefetchCreateModal = vi.fn();
    const onOpenCreateModal = vi.fn();
    const onWorkspaceAudienceChange = vi.fn();

    render(
      <AppHeader
        title="ฐานข้อมูลเมนู"
        workspaceAudience="central"
        workspaceAudienceLabel="ครัวกลาง"
        activeTab="menu"
        isSupplierSyncing={false}
        canCreateRecord
        onWorkspaceAudienceChange={onWorkspaceAudienceChange}
        onSupplierSync={vi.fn()}
        onOpenCreateModal={onOpenCreateModal}
        onPrefetchCreateModal={onPrefetchCreateModal}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ครัวสาขา' }));

    const createButton = screen.getByRole('button', { name: /เพิ่มข้อมูล/i });

    await user.hover(createButton);
    createButton.focus();
    await user.click(createButton);

    expect(onWorkspaceAudienceChange).toHaveBeenCalledWith('branch');
    expect(onPrefetchCreateModal).toHaveBeenCalledTimes(2);
    expect(onOpenCreateModal).toHaveBeenCalledTimes(1);
  });
});