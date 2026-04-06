import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTableRecordsCard } from './DataTableRecordsCard';
import { createDataTableRecordsCardProps } from '../../test/factories';

describe('DataTableRecordsCard', () => {
  it('renders the empty state when there are no rows', () => {
    const props = createDataTableRecordsCardProps({
      tbl: {
        columns: ['ชื่อ'],
        rawData: [{ name: 'อกไก่' }],
        data: [],
      },
    });

    render(<DataTableRecordsCard {...props} />);

    expect(screen.queryByText('ไม่มีข้อมูลในระบบ')).not.toBeNull();
  });

  it('wires edit and delete request actions for table rows', async () => {
    const user = userEvent.setup();
    const props = createDataTableRecordsCardProps({ activeTab: 'menu' });

    render(<DataTableRecordsCard {...props} />);

    await user.click(screen.getByRole('button', { name: /แก้ไข/i }));
    await user.click(screen.getAllByRole('button', { name: 'ลบ' })[0]);

    expect(props.onEditRow).toHaveBeenCalledWith(0);
    expect(props.onDeleteRequest).toHaveBeenCalledWith(0);
  });
});