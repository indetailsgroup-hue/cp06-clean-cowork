import { useState } from 'react';
import { Card } from '../ui/Card';
import type { DataTableOverviewProps } from './dataTableTypes';
import {
  getIngredientTaxonomyRuntimeSourceLabel,
} from '../../data/app-config/ingredientTaxonomyRuntime';
import { OverviewFilters } from './data-table-overview/OverviewFilters';
import { OverviewMetrics } from './data-table-overview/OverviewMetrics';
import { OverviewTaxonomy, type TaxonomyRefreshFeedback } from './data-table-overview/OverviewTaxonomy';

function buildTaxonomyRefreshFeedback(
  previousProjectionId: string | null,
  previousStatus: DataTableOverviewProps['ingredientTaxonomySource']['status'],
  nextSource: DataTableOverviewProps['ingredientTaxonomySource'],
): TaxonomyRefreshFeedback {
  if (nextSource.status === 'release-projection') {
    const retainedProjection = previousStatus === 'release-projection' && previousProjectionId === nextSource.projectionId;

    return {
      tone: 'success',
      message: retainedProjection
        ? `รีเฟรช taxonomy runtime แล้ว และยังใช้ Projection ${nextSource.projectionId}`
        : `รีเฟรช taxonomy runtime แล้ว และสลับไปใช้ Projection ${nextSource.projectionId}`,
    };
  }

  if (nextSource.status === 'supabase-error') {
    return {
      tone: 'error',
      message: 'รีเฟรช taxonomy runtime ไม่สำเร็จจาก Supabase จึงใช้ local fallback bundle ต่อ',
    };
  }

  return {
    tone: 'info',
    message: nextSource.detail === 'no-active-release'
      ? 'รีเฟรช taxonomy runtime แล้ว แต่ยังไม่มี active release จึงใช้ local fallback bundle'
      : 'รีเฟรช taxonomy runtime แล้ว และกำลังใช้ local fallback bundle',
  };
}

type DataTableIngredientsOverviewProps = DataTableOverviewProps;

export function DataTableIngredientsOverview({
  ingredientRowsCount,
  filteredIngredientCount,
  ingredientMainCount,
  ingredientTaxonomySource,
  onRefreshIngredientTaxonomyRuntime,
  supplierSyncAudit,
  phase2Coverage,
  phase3Coverage,
  phase4Coverage,
  ingredientStorageFilter,
  ingredientMainFilter,
  ingredientSubFilter,
  ingredientSpecificFilter,
  ingredientStorageOptions,
  ingredientMainOptions,
  ingredientSubOptions,
  ingredientSpecificOptions,
  onIngredientStorageFilterChange,
  onIngredientMainFilterChange,
  onIngredientSubFilterChange,
  onIngredientSpecificFilterChange,
}: DataTableIngredientsOverviewProps) {
  const [isRefreshingTaxonomyRuntime, setIsRefreshingTaxonomyRuntime] = useState(false);
  const [taxonomyRefreshFeedback, setTaxonomyRefreshFeedback] = useState<TaxonomyRefreshFeedback>(null);

  const runtimeSourceLabel = getIngredientTaxonomyRuntimeSourceLabel(ingredientTaxonomySource);

  const handleRefreshTaxonomyRuntime = async () => {
    if (isRefreshingTaxonomyRuntime) {
      return;
    }

    setIsRefreshingTaxonomyRuntime(true);
    setTaxonomyRefreshFeedback(null);

    try {
      const nextSource = await onRefreshIngredientTaxonomyRuntime();
      setTaxonomyRefreshFeedback(
        buildTaxonomyRefreshFeedback(
          ingredientTaxonomySource.projectionId,
          ingredientTaxonomySource.status,
          nextSource,
        ),
      );
    } catch (error) {
      setTaxonomyRefreshFeedback({
        tone: 'error',
        message: `รีเฟรช taxonomy runtime ไม่สำเร็จ: ${error instanceof Error ? error.message : 'unexpected-error'}`,
      });
    } finally {
      setIsRefreshingTaxonomyRuntime(false);
    }
  };

  return (
    <Card>
      <OverviewMetrics
        ingredientRowsCount={ingredientRowsCount}
        filteredIngredientCount={filteredIngredientCount}
        ingredientMainCount={ingredientMainCount}
        supplierSyncAudit={supplierSyncAudit}
        runtimeSourceLabel={runtimeSourceLabel}
        projectionId={ingredientTaxonomySource.projectionId}
        phase2Coverage={phase2Coverage}
        phase3Coverage={phase3Coverage}
        phase4Coverage={phase4Coverage}
      />
      <OverviewFilters
        ingredientStorageFilter={ingredientStorageFilter}
        ingredientMainFilter={ingredientMainFilter}
        ingredientSubFilter={ingredientSubFilter}
        ingredientSpecificFilter={ingredientSpecificFilter}
        ingredientStorageOptions={ingredientStorageOptions}
        ingredientMainOptions={ingredientMainOptions}
        ingredientSubOptions={ingredientSubOptions}
        ingredientSpecificOptions={ingredientSpecificOptions}
        onIngredientStorageFilterChange={onIngredientStorageFilterChange}
        onIngredientMainFilterChange={onIngredientMainFilterChange}
        onIngredientSubFilterChange={onIngredientSubFilterChange}
        onIngredientSpecificFilterChange={onIngredientSpecificFilterChange}
      />
      <OverviewTaxonomy
        taxonomyFramework={ingredientTaxonomySource.bundle.taxonomyFramework}
        integrationRoadmap={ingredientTaxonomySource.bundle.integrationRoadmap}
        runtimeSourceLabel={runtimeSourceLabel}
        projectionId={ingredientTaxonomySource.projectionId}
        isRefreshingTaxonomyRuntime={isRefreshingTaxonomyRuntime}
        taxonomyRefreshFeedback={taxonomyRefreshFeedback}
        onRefreshIngredientTaxonomyRuntime={handleRefreshTaxonomyRuntime}
      />
    </Card>
  );
}