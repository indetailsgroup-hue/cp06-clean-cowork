import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTableIngredientFilters } from './DataTableIngredientFilters';
import { createDataTableIngredientFilterProps } from '../../test/factories';

describe('DataTableIngredientFilters', () => {
  it('calls each filter handler with the selected value', async () => {
    const user = userEvent.setup();
    const props = createDataTableIngredientFilterProps();

    render(<DataTableIngredientFilters {...props} />);

    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[0], 'แช่เย็น');
    await user.selectOptions(selects[1], 'เนื้อสัตว์');
    await user.selectOptions(selects[2], 'ไก่');
    await user.selectOptions(selects[3], 'อกไก่');

    expect(props.onIngredientStorageFilterChange).toHaveBeenCalledWith('แช่เย็น');
    expect(props.onIngredientMainFilterChange).toHaveBeenCalledWith('เนื้อสัตว์');
    expect(props.onIngredientSubFilterChange).toHaveBeenCalledWith('ไก่');
    expect(props.onIngredientSpecificFilterChange).toHaveBeenCalledWith('อกไก่');
  });
});