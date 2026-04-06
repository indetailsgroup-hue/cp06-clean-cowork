import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormModal } from './FormModal';
import {
  masterSauceFormConfig,
  recipeFormConfig,
  salesFormConfig,
  selectFormConfig,
  testIngredientOptions,
} from '../../test/factories';

describe('FormModal', () => {
  it('prefills edit data and submits the edited recipe payload with the edit CTA', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <FormModal
        isOpen
        onClose={() => undefined}
        onSubmit={onSubmit}
        activeTab="recipe"
        config={recipeFormConfig}
        editData={{ menu: 'ข้าวไก่', ingredients: 'อกไก่ 100g, น้ำปลา 10ml' }}
        ingredientOptions={testIngredientOptions}
      />,
    );

    expect(screen.queryByText('กำลังแก้ไขข้อมูลที่มีอยู่')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'บันทึกการแก้ไข' })).not.toBeNull();
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('ข้าวไก่');

    const selects = screen.getAllByRole('combobox');
    expect((selects[0] as HTMLSelectElement).value).toBe('อกไก่');
    expect((selects[1] as HTMLSelectElement).value).toBe('g');
    expect((selects[2] as HTMLSelectElement).value).toBe('น้ำปลา');
    expect((selects[3] as HTMLSelectElement).value).toBe('ml');

    const qtyInputs = screen.getAllByRole('spinbutton');
    expect((qtyInputs[0] as HTMLInputElement).value).toBe('100');
    expect((qtyInputs[1] as HTMLInputElement).value).toBe('10');

    await user.clear(qtyInputs[1] as HTMLInputElement);
    await user.type(qtyInputs[1] as HTMLInputElement, '15');
    await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไข' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      menu: 'ข้าวไก่',
      ingredients: 'อกไก่ 100g, น้ำปลา 15ml',
    });
  });

  it('submits normalized dynamic ingredients payload for recipe forms', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <FormModal
        isOpen
        onClose={() => undefined}
        onSubmit={onSubmit}
        activeTab="recipe"
        config={recipeFormConfig}
        editData={null}
        ingredientOptions={testIngredientOptions}
      />,
    );

    const textboxes = screen.getAllByRole('textbox');
    await user.type(textboxes[0], 'ข้าวไก่');

    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[0], 'อกไก่');
    await user.type(screen.getByRole('spinbutton'), '120');
    await user.click(screen.getByRole('button', { name: 'บันทึกข้อมูล' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      menu: 'ข้าวไก่',
      ingredients: 'อกไก่ 120g',
    });
  });

  it('disables submit for invalid sales quantity and prevents submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <FormModal
        isOpen
        onClose={() => undefined}
        onSubmit={onSubmit}
        activeTab="sales"
        config={salesFormConfig}
        editData={null}
        ingredientOptions={testIngredientOptions}
      />,
    );

    const saveButton = screen.getByRole('button', { name: 'บันทึกข้อมูล' }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    expect(screen.queryByText('จำนวนจานต้องอย่างน้อย 1')).not.toBeNull();

    await user.type(screen.getAllByRole('textbox')[0], 'ข้าวไก่');
    await user.click(saveButton);

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows select validation text and enables submit after a value is chosen', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <FormModal
        isOpen
        onClose={() => undefined}
        onSubmit={onSubmit}
        activeTab="config"
        config={selectFormConfig}
        editData={null}
        ingredientOptions={testIngredientOptions}
      />,
    );

    expect(screen.queryByText('กรุณาเลือกค่า')).not.toBeNull();

    const saveButton = screen.getByRole('button', { name: 'บันทึกข้อมูล' }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    await user.selectOptions(screen.getByRole('combobox'), 'อาหารหลัก');

    expect(screen.queryByText('กรุณาเลือกค่า')).toBeNull();
    expect(saveButton.disabled).toBe(false);
  });

  it('blocks submit and shows yield guidance when master sauce yield is invalid', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <FormModal
        isOpen
        onClose={() => undefined}
        onSubmit={onSubmit}
        activeTab="master_sauce"
        config={masterSauceFormConfig}
        editData={null}
        ingredientOptions={testIngredientOptions}
      />,
    );

    const saveButton = screen.getByRole('button', { name: 'บันทึกข้อมูล' }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    expect(screen.queryByText('yield ต้องมากกว่า 0')).not.toBeNull();

    await user.type(screen.getAllByRole('textbox')[0], 'ซอสใหม่');
    await user.click(saveButton);

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('calls onClose from both the header close button and the cancel action', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <FormModal
        isOpen
        onClose={onClose}
        onSubmit={() => undefined}
        activeTab="config"
        config={selectFormConfig}
        editData={null}
        ingredientOptions={testIngredientOptions}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ปิดหน้าต่าง' }));
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));

    expect(onClose).toHaveBeenCalledTimes(2);
  });
});