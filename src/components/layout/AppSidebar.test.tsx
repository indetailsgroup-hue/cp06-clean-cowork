import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChefHat, LayoutDashboard } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { AppSidebar } from './AppSidebar';
import type { AppNavItem } from '../../types';

const menuItems: AppNavItem[] = [
  { id: 'dashboard', icon: LayoutDashboard, label: 'ภาพรวมระบบ' },
  { id: 'master_sauce', icon: ChefHat, label: 'เครื่องแกง & Master Sauce' },
];

describe('AppSidebar', () => {
  it('prefetches tabs on hover and focus while preserving click selection', async () => {
    const user = userEvent.setup();
    const onSelectTab = vi.fn();
    const onPrefetchTab = vi.fn();

    render(
      <AppSidebar
        menuItems={menuItems}
        activeTab="dashboard"
        onSelectTab={onSelectTab}
        onPrefetchTab={onPrefetchTab}
      />,
    );

    await user.hover(screen.getByRole('button', { name: /เครื่องแกง & Master Sauce/i }));
    await user.tab();
    await user.click(screen.getByRole('button', { name: /เครื่องแกง & Master Sauce/i }));

    expect(onPrefetchTab).toHaveBeenCalledWith('master_sauce');
    expect(onPrefetchTab).toHaveBeenCalledWith('dashboard');
    expect(onSelectTab).toHaveBeenCalledWith('master_sauce');
  });

  it('renders a mobile close action when requested and calls the close handler', async () => {
    const user = userEvent.setup();
    const onRequestClose = vi.fn();

    render(
      <AppSidebar
        menuItems={menuItems}
        activeTab="dashboard"
        onSelectTab={vi.fn()}
        onRequestClose={onRequestClose}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ปิดเมนูนำทาง' }));

    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });
});