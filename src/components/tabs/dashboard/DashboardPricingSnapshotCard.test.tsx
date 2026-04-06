import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach as beforeEachHook, describe, expect, it, vi } from 'vitest';
import type { MenuLinkedRow, RecipeLinkedRow } from '../../../types';
import { DashboardPricingSnapshotCard } from './DashboardPricingSnapshotCard';

const mainMenuRows: MenuLinkedRow[] = [
  {
    id: 'MN-001',
    name: 'กะเพราเนื้อ',
    category: 'อาหารหลัก',
    price: 129,
    cost: 41.2,
    margin: '68.1%',
    linkedRecipeName: 'กะเพราเนื้อ',
    recipeCost: 41.2,
    costDelta: 0,
  },
  {
    id: 'MN-002',
    name: 'แกงเขียวหวาน',
    category: 'อาหารหลัก',
    price: 119,
    cost: 50,
    margin: '58.0%',
    linkedRecipeName: 'แกงเขียวหวาน',
    recipeCost: 50,
    costDelta: 0,
  },
  {
    id: 'MN-003',
    name: 'ข้าวหมูกรอบ',
    category: 'อาหารหลัก',
    price: 109,
    cost: 0,
    margin: '0%',
    linkedRecipeName: '-',
    recipeCost: null,
    costDelta: null,
  },
];

const recipeLinkedData: RecipeLinkedRow[] = [
  {
    id: 'RC-001',
    name: 'กะเพราเนื้อ',
    linkedMenuName: 'กะเพราเนื้อ',
    ingredientCount: 8,
    ingredients: 'เนื้อ 120g',
    totalCost: '41.2',
  },
  {
    id: 'RC-002',
    name: 'แกงเขียวหวาน',
    linkedMenuName: 'แกงเขียวหวาน',
    ingredientCount: 11,
    ingredients: 'พริกแกงเขียวหวาน 80g',
    totalCost: '50',
  },
  {
    id: 'RC-003',
    name: 'สูตรทดลอง',
    linkedMenuName: '-',
    ingredientCount: 5,
    ingredients: 'ซอสหลักไทย 50ml',
    totalCost: '22',
  },
];

describe('DashboardPricingSnapshotCard', () => {
  beforeEachHook(() => {
    window.localStorage.clear();
  });

  it('renders snapshot summaries, filters rows, and routes users to menu and recipe tabs', async () => {
    const user = userEvent.setup();
    const setActiveTab = vi.fn();

    render(
      <DashboardPricingSnapshotCard
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        setActiveTab={setActiveTab}
      />,
    );

    expect(screen.queryByText('Portfolio Snapshot')).not.toBeNull();
    expect(screen.queryByText('สูตรยังไม่เชื่อมกับเมนู')).not.toBeNull();
    expect(screen.queryByText('ข้าวหมูกรอบ')).not.toBeNull();
    expect(screen.queryByText('สูตรทดลอง')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'ยังไม่เชื่อมสูตร (1)' }));

    const table = screen.getByRole('table');
    expect(within(table).queryByText('แกงเขียวหวาน')).toBeNull();
    expect(within(table).queryByText('ข้าวหมูกรอบ')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'เปิดแท็บเมนู' }));
    await user.click(screen.getByRole('button', { name: 'เปิดแท็บสูตรอาหาร' }));

    expect(setActiveTab).toHaveBeenNthCalledWith(1, 'menu');
    expect(setActiveTab).toHaveBeenNthCalledWith(2, 'recipe');
  });

  it('supports selection rules and local workspace presets', async () => {
    const user = userEvent.setup();

    render(
      <DashboardPricingSnapshotCard
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        setActiveTab={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ต่ำกว่า 62% \(1\)/i }));
    await user.click(screen.getByRole('button', { name: /เลือกเมนูเสี่ยงต่ำกว่า 62%/i }));

    expect(screen.queryByText(/เลือกไว้ 1 รายการ/i)).not.toBeNull();

    await user.type(screen.getByPlaceholderText('ตั้งชื่อ preset เช่น เมนูเสี่ยงรอบเช้า'), 'ชุดเมนูเสี่ยง');
    await user.click(screen.getByRole('button', { name: 'บันทึก workspace preset' }));

    await user.click(screen.getByRole('button', { name: /ยังไม่เชื่อมสูตร \(1\)/i }));
    await user.click(screen.getByRole('button', { name: 'ล้างรายการที่เลือก' }));

    const table = screen.getByRole('table');
    expect(within(table).queryByText('ข้าวหมูกรอบ')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'ใช้ preset ชุดเมนูเสี่ยง' }));

    expect((within(table).getByRole('checkbox', { name: 'เลือกเมนู แกงเขียวหวาน' }) as HTMLInputElement).checked).toBe(true);
    expect(within(table).queryByText('ข้าวหมูกรอบ')).toBeNull();
    expect(screen.queryByText(/เลือกไว้ 1 รายการ/i)).not.toBeNull();
  });
});