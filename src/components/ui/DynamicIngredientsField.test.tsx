import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DynamicIngredientsField } from './DynamicIngredientsField';
import type { IngredientOption } from '../../types';
import type { DynamicIngredientRow } from '../../utils/formModal';

const ingredientOptions: IngredientOption[] = [
  { name: 'อกไก่', useUnit: 'g' },
  { name: 'น้ำปลา', useUnit: 'ml' },
];

function StatefulField({ initialRows }: { initialRows: DynamicIngredientRow[] }) {
  const [rows, setRows] = useState(initialRows);

  return (
    <DynamicIngredientsField
      rows={rows}
      ingredientOptions={ingredientOptions}
      invalidRowCount={0}
      onChange={setRows}
      onResetSingleRow={() => ({ ingredient: '', qty: '', unit: 'g' })}
    />
  );
}

describe('DynamicIngredientsField', () => {
  it('updates the unit to the ingredient default when a new ingredient is selected', async () => {
    const user = userEvent.setup();
    render(<StatefulField initialRows={[{ ingredient: '', qty: '', unit: 'g' }]} />);

    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[0], 'น้ำปลา');

    expect((screen.getAllByRole('combobox')[1] as HTMLSelectElement).value).toBe('ml');
  });

  it('adds a new empty row when the add button is clicked', async () => {
    const user = userEvent.setup();
    render(<StatefulField initialRows={[{ ingredient: 'อกไก่', qty: '100', unit: 'g' }]} />);

    await user.click(screen.getByRole('button', { name: 'เพิ่มวัตถุดิบ' }));

    expect(screen.getAllByRole('combobox')).toHaveLength(4);
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
    expect((screen.getAllByRole('spinbutton')[1] as HTMLInputElement).value).toBe('');
  });

  it('resets the only row instead of removing the field entirely', async () => {
    const user = userEvent.setup();
    render(<StatefulField initialRows={[{ ingredient: 'อกไก่', qty: '100', unit: 'g' }]} />);

    await user.click(screen.getByRole('button', { name: 'ลบวัตถุดิบ 1' }));

    expect(screen.getAllByRole('combobox')).toHaveLength(2);
    expect((screen.getAllByRole('combobox')[0] as HTMLSelectElement).value).toBe('');
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('');
  });
});