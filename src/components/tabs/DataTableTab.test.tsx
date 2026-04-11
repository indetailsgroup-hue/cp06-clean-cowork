import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTableTab } from './DataTableTab';
import { createDataTableTabTestProps } from '../../test/factories';

describe('DataTableTab', () => {
  it('renders ingredient taxonomy summary and filter controls', () => {
    render(<DataTableTab {...createDataTableTabTestProps()} />);

    expect(screen.queryByText('สถาปัตยกรรมข้อมูลและมาตรฐานอนุกรมวิธาน')).not.toBeNull();
    expect(screen.queryByText('Taxonomy v1.5 · ERP Ready')).not.toBeNull();
    expect(screen.queryByText(/Data Cleansing & Mapping/i)).not.toBeNull();
    expect(screen.getAllByRole('combobox')).toHaveLength(8);
  });

  it('toggles the unlinked menu filter from the toolbar', async () => {
    const user = userEvent.setup();
    const props = createDataTableTabTestProps();

    render(<DataTableTab {...props} activeTab="menu" />);

    await user.click(screen.getByRole('button', { name: 'เมนูยังไม่เชื่อม (2)' }));

    expect(props.handlers.onToggleUnlinkedMenu).toHaveBeenCalledTimes(1);
  });

  it('renders delete confirmation actions and wires cancel and confirm callbacks', async () => {
    const user = userEvent.setup();
    const props = createDataTableTabTestProps();

    render(<DataTableTab {...props} records={{ ...props.records, deleteConfirmIdx: 0 }} />);

    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    await user.click(screen.getByRole('button', { name: 'ลบ' }));

    expect(props.handlers.onDeleteCancel).toHaveBeenCalledTimes(1);
    expect(props.handlers.onDeleteConfirm).toHaveBeenCalledTimes(1);
  });
});