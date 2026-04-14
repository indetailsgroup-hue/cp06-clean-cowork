import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DataTableIngredientsOverview } from './DataTableIngredientsOverview';
import * as ingredientTaxonomyReleases from '../../data/app-config/ingredientTaxonomyReleases';
import { resetIngredientTaxonomyRuntimeSource } from '../../data/app-config/ingredientTaxonomyRuntime';
import { createDataTableTabTestProps } from '../../test/factories';

function createOverviewProps() {
  const props = createDataTableTabTestProps();

  return {
    ...props.overview,
    onIngredientStorageFilterChange: props.handlers.onIngredientStorageFilterChange,
    onIngredientMainFilterChange: props.handlers.onIngredientMainFilterChange,
    onIngredientSubFilterChange: props.handlers.onIngredientSubFilterChange,
    onIngredientSpecificFilterChange: props.handlers.onIngredientSpecificFilterChange,
  };
}

describe('DataTableIngredientsOverview', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetIngredientTaxonomyRuntimeSource();
  });

  it('renders summary metrics, sync audit details, taxonomy cards, and the integration roadmap', () => {
    render(<DataTableIngredientsOverview {...createOverviewProps()} />);

    expect(screen.queryByText('สถาปัตยกรรมข้อมูลและมาตรฐานอนุกรมวิธาน')).not.toBeNull();
    expect(screen.queryByText('Taxonomy v1.5 · ERP Ready')).not.toBeNull();
    expect(screen.queryByText('ดึงได้ 80 SKU จาก 1 แหล่งข้อมูล')).not.toBeNull();
    expect(screen.queryByText('พบทั้งหมด 100 รายการ · Raw pulled 90 รายการ')).not.toBeNull();
    expect(screen.queryByText('แหล่งที่ sync: Makro Search API')).not.toBeNull();
    expect(screen.queryByText(/Taxonomy authority: Runtime source · local fallback bundle/i)).not.toBeNull();
    expect(screen.queryByText('8 / 10 รายการ')).not.toBeNull();
    expect(screen.queryByText('รายการที่ปรับจากข้อมูลจริงแล้ว 2 รายการ')).not.toBeNull();
    expect(screen.queryByText(/ตัวอย่าง: ผักคะน้า/i)).not.toBeNull();
    expect(screen.queryByText(/Data Cleansing & Mapping/i)).not.toBeNull();
  });

  it('calls each overview filter handler when the corresponding select changes', () => {
    const props = createOverviewProps();

    render(<DataTableIngredientsOverview {...props} />);

    const [storageSelect, mainSelect, subSelect, specificSelect] = screen.getAllByRole('combobox');

    fireEvent.change(storageSelect, { target: { value: 'แช่เย็น' } });
    fireEvent.change(mainSelect, { target: { value: 'เนื้อสัตว์' } });
    fireEvent.change(subSelect, { target: { value: 'ไก่' } });
    fireEvent.change(specificSelect, { target: { value: 'อกไก่' } });

    expect(props.onIngredientStorageFilterChange).toHaveBeenCalledWith('แช่เย็น');
    expect(props.onIngredientMainFilterChange).toHaveBeenCalledWith('เนื้อสัตว์');
    expect(props.onIngredientSubFilterChange).toHaveBeenCalledWith('ไก่');
    expect(props.onIngredientSpecificFilterChange).toHaveBeenCalledWith('อกไก่');
  });

  it('uses an active ingredient taxonomy release bundle when one is available', () => {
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

    render(
      <DataTableIngredientsOverview
        {...createOverviewProps()}
        ingredientTaxonomySource={{
          status: 'release-projection',
          bundle: releasedBundle,
          projectionId: 'ingredient-taxonomy-r1',
          releasedAt: '2026-04-05T00:00:00Z',
          detail: 'active-release-found',
        }}
      />,
    );

    expect(screen.getAllByText(/Runtime source · active release projection/i)).toHaveLength(2);
    expect(screen.getAllByText('Projection ingredient-taxonomy-r1')).toHaveLength(2);
    expect(screen.getByText(/Taxonomy authority: Runtime source · active release projection/i)).toBeTruthy();
    expect(screen.getByText('Released Storage')).toBeTruthy();
    expect(screen.getByText(/Released Roadmap Item/i)).toBeTruthy();
  });

  it('refreshes the taxonomy runtime on demand and reports the refresh result', async () => {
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
    const onRefreshIngredientTaxonomyRuntime = vi.fn().mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'ingredient-taxonomy-r2',
      releasedAt: '2026-04-09T04:00:00Z',
      detail: 'active-release-found',
    });

    render(
      <DataTableIngredientsOverview
        {...createOverviewProps()}
        onRefreshIngredientTaxonomyRuntime={onRefreshIngredientTaxonomyRuntime}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Refresh taxonomy runtime' }));

    await waitFor(() => {
      expect(onRefreshIngredientTaxonomyRuntime).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('รีเฟรช taxonomy runtime แล้ว และสลับไปใช้ Projection ingredient-taxonomy-r2')).toBeTruthy();
  });
});