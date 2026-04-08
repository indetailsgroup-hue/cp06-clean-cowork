import type { ComponentProps } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ingredientsData } from '../../../data/catalog/ingredientsData';
import { masterSauceData } from '../../../data/app-config/seed-data/masterSauceData';
import { createFormConfigs } from '../../../data/formConfigs';
import { ASSEMBLY_PHASES, CP_DATABASE } from '../../../data/masterSauceScience';
import { PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY } from '../../../data/master-sauce-science/productionManualOverrides';
import { normalizeLocalIngredient } from '../../../utils/ingredientCatalog';
import { MasterSauceCatalogSection } from './MasterSauceCatalogSection';
import { recipeData } from '../../../data/catalogData';

function renderCatalogSection(overrides: Partial<ComponentProps<typeof MasterSauceCatalogSection>> = {}) {
  const { editFormConfigs } = createFormConfigs([], []);
  const normalizedIngredientRows = ingredientsData.map((row) => normalizeLocalIngredient(row, recipeData));
  const props: ComponentProps<typeof MasterSauceCatalogSection> = {
    cpDatabase: CP_DATABASE,
    selectedPasteId: 'CP-01',
    assemblyPhases: ASSEMBLY_PHASES,
    ingredientOptions: normalizedIngredientRows.map((row) => ({
      name: row.name,
      useUnit: row.useUnit,
    })),
    workflowConfig: editFormConfigs.master_sauce,
    rows: masterSauceData,
    editRowIdx: null,
    deleteConfirmIdx: null,
    onEditRow: vi.fn(),
    onSaveRow: vi.fn(async (editId) => editId),
    onManualSaved: vi.fn(),
    onDeleteRequest: vi.fn(),
    onDeleteCancel: vi.fn(),
    onDeleteConfirm: vi.fn(),
    ...overrides,
  };

  return {
    props,
    ...render(<MasterSauceCatalogSection {...props} />),
  };
}

describe('MasterSauceCatalogSection', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('opens the workflow popup from a table row and saves formula edits through the direct master_sauce callback', async () => {
    const user = userEvent.setup();
    const onSaveRow = vi.fn(async () => 'CP-48');

    renderCatalogSection({ onSaveRow });

    await user.click(screen.getByRole('button', { name: /เครื่องแกงส้มภาคใต้/i }));

    const dialog = await screen.findByRole('dialog', { name: /workflow-เครื่องแกงส้มภาคใต้/i });

    expect(dialog).toBeTruthy();
    expect(screen.getByText(/Central \+ Branch Editor/i)).toBeTruthy();
    expect(screen.getByText(/Parallel Workflow Summary/i)).toBeTruthy();
    expect(screen.getByText(/5 นาที · แกงส้มปลากะพงขาว/i)).toBeTruthy();
    expect(within(dialog).getByText(/CP-02 · เครื่องแกงส้มภาคใต้ \(แกงเหลือง\)/i)).toBeTruthy();
    expect(screen.getByText('ผลผลิตรวม (kg)')).toBeTruthy();
    expect(screen.getByText('ส่วนผสมทั้งหมด')).toBeTruthy();
    expect(screen.getByText(/กรอกเป็นกิโลกรัม เช่น/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /เพิ่มวัตถุดิบ/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'แก้ไข' })).toBeNull();
    const comboboxes = within(dialog).getAllByRole('combobox');
    expect((comboboxes[0] as HTMLSelectElement).value).toContain('พริกขี้หนูแห้ง');
    const spinbuttonValues = within(dialog)
      .getAllByRole('spinbutton')
      .map((input) => (input as HTMLInputElement).value);
    expect(spinbuttonValues).toContain('4000');
    expect(spinbuttonValues).toContain('1800');

    const nameInput = within(dialog).getAllByRole('textbox')[0] as HTMLInputElement;
    await user.clear(nameInput);
    await user.type(nameInput, 'เครื่องแกงส้มภาคใต้สูตรปรับปรุง');
    await user.click(screen.getByRole('button', { name: /บันทึกสูตรจาก Popup/i }));

    await waitFor(() => {
      expect(onSaveRow).toHaveBeenCalledWith('CP-48', expect.objectContaining({
        name: 'เครื่องแกงส้มภาคใต้สูตรปรับปรุง',
        ingredients: expect.any(String),
        yield: expect.any(String),
      }));
    });
  }, 10000);

  it('searches by the linked curry paste alias and keeps the kitchen sheet synced with the selected paste', async () => {
    const user = userEvent.setup();

    renderCatalogSection({ selectedPasteId: 'CP-02' });

    expect(await screen.findByRole('heading', { level: 4, name: 'เครื่องแกงส้มภาคใต้ (แกงเหลือง)' })).toBeTruthy();
    expect(screen.getAllByText(/linked CP-02/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText('8,800 g').length).toBeGreaterThan(1);
    expect(screen.getAllByText(/พริกขี้หนูแห้ง \(ยอดสน\) 4000g/i).length).toBeGreaterThan(1);

    await user.clear(screen.getByPlaceholderText('ค้นหาชื่อซอส เครื่องแกง หรือส่วนผสม'));
    await user.type(screen.getByPlaceholderText('ค้นหาชื่อซอส เครื่องแกง หรือส่วนผสม'), 'เครื่องแกงส้มภาคใต้ (แกงเหลือง)');

    expect(await screen.findByRole('heading', { level: 4, name: 'เครื่องแกงส้มภาคใต้ (แกงเหลือง)' })).toBeTruthy();
    expect(within(screen.getByText('Visible Recipes').parentElement as HTMLElement).getByText('1')).toBeTruthy();
  });

  it('persists edited production manual content from inside the popup', async () => {
    const user = userEvent.setup();
    const onManualSaved = vi.fn();

    renderCatalogSection({ onManualSaved });

    await user.click(screen.getByRole('button', { name: /เครื่องแกงส้มภาคใต้/i }));

    const summaryField = screen.getAllByRole('textbox', { name: /Summary/i })[0];
    await user.clear(summaryField);
    await user.type(summaryField, 'สรุปใหม่สำหรับ popup workflow');
    await user.click(screen.getByRole('button', { name: /บันทึก Manual/i }));

    expect(onManualSaved).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY)).toContain('สรุปใหม่สำหรับ popup workflow');
  });
});