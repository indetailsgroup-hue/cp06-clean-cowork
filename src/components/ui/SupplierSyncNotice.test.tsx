import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SupplierSyncNotice } from './SupplierSyncNotice';
import {
  applyIngredientTaxonomyReleaseSource,
  resetIngredientTaxonomyRuntimeSource,
} from '../../data/app-config/ingredientTaxonomyRuntime';
import { buildFallbackIngredientTaxonomyBundle } from '../../data/app-config/ingredientTaxonomyReleases';

describe('SupplierSyncNotice', () => {
  beforeEach(() => {
    resetIngredientTaxonomyRuntimeSource();
  });

  it('renders nothing outside the ingredients tab or while status is idle', () => {
    const { container, rerender } = render(
      <SupplierSyncNotice activeTab="menu" status={{ type: 'success', message: 'Sync สำเร็จ' }} />,
    );

    expect(container.firstChild).toBeNull();

    rerender(
      <SupplierSyncNotice activeTab="ingredients" status={{ type: 'idle', message: '' }} />,
    );

    expect(container.firstChild).toBeNull();
  });

  it('shows the runtime taxonomy authority used by the current sync session', () => {
    applyIngredientTaxonomyReleaseSource({
      status: 'release-projection',
      bundle: buildFallbackIngredientTaxonomyBundle(),
      projectionId: 'ingredient-taxonomy-r1',
      releasedAt: '2026-04-09T00:00:00.000Z',
      detail: 'active-release-found',
    });

    render(
      <SupplierSyncNotice
        activeTab="ingredients"
        status={{ type: 'success', message: 'Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 1 รายการ' }}
      />,
    );

    expect(screen.getByText('Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 1 รายการ')).toBeTruthy();
    expect(screen.getByText(/Taxonomy authority: Runtime source · active release projection/i)).toBeTruthy();
    expect(screen.getByText(/Projection ingredient-taxonomy-r1/i)).toBeTruthy();
  });

  it('pins the taxonomy authority that the sync used even after the runtime cache refreshes', () => {
    const { rerender } = render(
      <SupplierSyncNotice
        activeTab="ingredients"
        status={{
          type: 'success',
          message: 'Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 1 รายการ',
          taxonomySource: {
            status: 'release-projection',
            projectionId: 'ingredient-taxonomy-r1',
          },
        }}
      />,
    );

    applyIngredientTaxonomyReleaseSource({
      status: 'release-projection',
      bundle: buildFallbackIngredientTaxonomyBundle(),
      projectionId: 'ingredient-taxonomy-r2',
      releasedAt: '2026-04-09T01:00:00.000Z',
      detail: 'active-release-found',
    });

    rerender(
      <SupplierSyncNotice
        activeTab="ingredients"
        status={{
          type: 'success',
          message: 'Sync สำเร็จ: เพิ่ม 1 รายการ · อัปเดต 1 รายการ',
          taxonomySource: {
            status: 'release-projection',
            projectionId: 'ingredient-taxonomy-r1',
          },
        }}
      />,
    );

    expect(screen.getByText(/Projection ingredient-taxonomy-r1/i)).toBeTruthy();
    expect(screen.queryByText(/Projection ingredient-taxonomy-r2/i)).toBeNull();
  });
});