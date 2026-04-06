import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTableRowActions } from './DataTableRowActions';
import { createRowActionHandlers } from '../../test/factories';

describe('DataTableRowActions', () => {
  it('calls edit and delete request handlers with the current row index', async () => {
    const user = userEvent.setup();
    const handlers = createRowActionHandlers();

    render(
      <DataTableRowActions
        rowIndex={3}
        isDeleteConfirming={false}
        onEditRow={handlers.onEditRow}
        onDeleteRequest={handlers.onDeleteRequest}
        onDeleteCancel={handlers.onDeleteCancel}
        onDeleteConfirm={handlers.onDeleteConfirm}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'แก้ไข' }));
    await user.click(screen.getByRole('button', { name: 'ลบ' }));

    expect(handlers.onEditRow).toHaveBeenCalledWith(3);
    expect(handlers.onDeleteRequest).toHaveBeenCalledWith(3);
  });

  it('shows delete confirmation controls and wires cancel and confirm handlers', async () => {
    const user = userEvent.setup();
    const handlers = createRowActionHandlers();

    render(
      <DataTableRowActions
        rowIndex={0}
        isDeleteConfirming
        onEditRow={handlers.onEditRow}
        onDeleteRequest={handlers.onDeleteRequest}
        onDeleteCancel={handlers.onDeleteCancel}
        onDeleteConfirm={handlers.onDeleteConfirm}
      />,
    );

    expect(screen.queryByText('ยืนยันลบ?')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    await user.click(screen.getByRole('button', { name: 'ลบ' }));

    expect(handlers.onDeleteCancel).toHaveBeenCalledTimes(1);
    expect(handlers.onDeleteConfirm).toHaveBeenCalledTimes(1);
  });
});