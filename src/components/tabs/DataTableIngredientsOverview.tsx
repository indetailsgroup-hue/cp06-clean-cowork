import { useEffect, useState } from 'react';
import { Card } from '../ui/Card';
import type { DataTableOverviewProps } from './dataTableTypes';
import {
  buildFallbackIngredientTaxonomyBundle,
  loadIngredientTaxonomyReleaseSource,
  type IngredientTaxonomyReleaseSource,
} from '../../data/app-config/ingredientTaxonomyReleases';
import { OverviewFilters } from './data-table-overview/OverviewFilters';
import { OverviewMetrics } from './data-table-overview/OverviewMetrics';
import { OverviewTaxonomy } from './data-table-overview/OverviewTaxonomy';

type DataTableIngredientsOverviewProps = DataTableOverviewProps;

export function DataTableIngredientsOverview({
  ingredientRowsCount,
  filteredIngredientCount,
  ingredientMainCount,
  supplierSyncAudit,
  phase2Coverage,
  phase3Coverage,
  phase4Coverage,
  ingredientStorageFilter,
  ingredientMainFilter,
  ingredientSubFilter,
  ingredientStorageOptions,
  ingredientMainOptions,
  ingredientSubOptions,
  onIngredientStorageFilterChange,
  onIngredientMainFilterChange,
  onIngredientSubFilterChange,
}: DataTableIngredientsOverviewProps) {
  const [taxonomySource, setTaxonomySource] = useState<IngredientTaxonomyReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: buildFallbackIngredientTaxonomyBundle(),
    projectionId: null,
    releasedAt: null,
    detail: 'local-bootstrap',
  }));

  useEffect(() => {
    let ignore = false;

    void loadIngredientTaxonomyReleaseSource().then((nextSource) => {
      if (!ignore) {
        setTaxonomySource(nextSource);
      }
    });

    return () => {
      ignore = true;
    };
  }, []);

  const runtimeSourceLabel = taxonomySource.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : taxonomySource.status === 'supabase-error'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';

  return (
    <Card>
      <OverviewMetrics
        ingredientRowsCount={ingredientRowsCount}
        filteredIngredientCount={filteredIngredientCount}
        ingredientMainCount={ingredientMainCount}
        supplierSyncAudit={supplierSyncAudit}
        phase2Coverage={phase2Coverage}
        phase3Coverage={phase3Coverage}
        phase4Coverage={phase4Coverage}
      />
      <OverviewFilters
        ingredientStorageFilter={ingredientStorageFilter}
        ingredientMainFilter={ingredientMainFilter}
        ingredientSubFilter={ingredientSubFilter}
        ingredientStorageOptions={ingredientStorageOptions}
        ingredientMainOptions={ingredientMainOptions}
        ingredientSubOptions={ingredientSubOptions}
        onIngredientStorageFilterChange={onIngredientStorageFilterChange}
        onIngredientMainFilterChange={onIngredientMainFilterChange}
        onIngredientSubFilterChange={onIngredientSubFilterChange}
      />
      <OverviewTaxonomy
        taxonomyFramework={taxonomySource.bundle.taxonomyFramework}
        integrationRoadmap={taxonomySource.bundle.integrationRoadmap}
        runtimeSourceLabel={runtimeSourceLabel}
        projectionId={taxonomySource.projectionId}
        />
    </Card>
  );
}