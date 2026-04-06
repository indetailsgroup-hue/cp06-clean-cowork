import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DataTableIngredientsOverview } from './DataTableIngredientsOverview';
import * as ingredientTaxonomyReleases from '../../data/app-config/ingredientTaxonomyReleases';
import { createDataTableTabTestProps } from '../../test/factories';

function createOverviewProps() {
  const props = createDataTableTabTestProps();

  return {
    ...props.overview,
    onIngredientStorageFilterChange: props.handlers.onIngredientStorageFilterChange,
    onIngredientMainFilterChange: props.handlers.onIngredientMainFilterChange,
    onIngredientSubFilterChange: props.handlers.onIngredientSubFilterChange,
  };
}

describe('DataTableIngredientsOverview', () => {
  it('renders summary metrics, sync audit details, taxonomy cards, and the integration roadmap', () => {
    render(<DataTableIngredientsOverview {...createOverviewProps()} />);

    expect(screen.queryByText('สถาปัตยกรรมข้อมูลและมาตรฐานอนุกรมวิธาน')).not.toBeNull();
    expect(screen.queryByText('Taxonomy v1.5 · ERP Ready')).not.toBeNull();
    expect(screen.queryByText('ดึงได้ 80 / Makro Found 100')).not.toBeNull();
    expect(screen.queryByText('8 / 10 รายการ')).not.toBeNull();
    expect(screen.queryByText('รายการที่ปรับจากข้อมูลจริงแล้ว 2 รายการ')).not.toBeNull();
    expect(screen.queryByText(/ตัวอย่าง: ผักคะน้า/i)).not.toBeNull();
    expect(screen.queryByText(/Data Cleansing & Mapping/i)).not.toBeNull();
  });

  it('calls each overview filter handler when the corresponding select changes', () => {
    const props = createOverviewProps();

    render(<DataTableIngredientsOverview {...props} />);

    const [storageSelect, mainSelect, subSelect] = screen.getAllByRole('combobox');

    fireEvent.change(storageSelect, { target: { value: 'แช่เย็น' } });
    fireEvent.change(mainSelect, { target: { value: 'เนื้อสัตว์' } });
    fireEvent.change(subSelect, { target: { value: 'ไก่' } });

    expect(props.onIngredientStorageFilterChange).toHaveBeenCalledWith('แช่เย็น');
    expect(props.onIngredientMainFilterChange).toHaveBeenCalledWith('เนื้อสัตว์');
    expect(props.onIngredientSubFilterChange).toHaveBeenCalledWith('ไก่');
  });

  it('uses an active ingredient taxonomy release bundle when one is available', async () => {
    const releasedBundle = ingredientTaxonomyReleases.buildFallbackIngredientTaxonomyBundle([
      {
        storage: 'Released Storage',
        main: 'Released Main',
        subs: ['Released Sub'],
        examples: ['Released Example'],
      },
    ], [
      'Released Roadmap Item',
    ]);

    vi.spyOn(ingredientTaxonomyReleases, 'loadIngredientTaxonomyReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'ingredient-taxonomy-r1',
      releasedAt: '2026-04-05T00:00:00Z',
      detail: 'active-release-found',
    });

    render(<DataTableIngredientsOverview {...createOverviewProps()} />);

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Projection ingredient-taxonomy-r1')).toBeTruthy();
    expect(screen.getByText('Released Storage')).toBeTruthy();
    expect(screen.getByText(/Released Roadmap Item/i)).toBeTruthy();
  });
});