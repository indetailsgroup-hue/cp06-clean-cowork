// src/features/enterprise-structure/hooks/useTopologyKPIs.ts
// Read-only hooks for topology completeness and enterprise dashboard KPIs
// Requirements: 10.1, 10.4

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  TopologyCompleteness,
  EnterpriseDashboardKPIs,
  LocationType,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const topologyKPIKeys = {
  all: ['topology_kpis'] as const,
  completeness: () => [...topologyKPIKeys.all, 'completeness'] as const,
  dashboard: () => [...topologyKPIKeys.all, 'dashboard'] as const,
};

// ===== Topology Completeness Fetch =====

async function fetchTopologyCompleteness(): Promise<TopologyCompleteness[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_topology_completeness');

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as TopologyCompleteness[];
}

export function useTopologyCompleteness(
  options?: Omit<UseQueryOptions<TopologyCompleteness[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<TopologyCompleteness[]>({
    queryKey: topologyKPIKeys.completeness(),
    queryFn: fetchTopologyCompleteness,
    ...options,
  });
}

// ===== Dashboard KPIs Fetch =====

async function fetchDashboardKPIs(): Promise<EnterpriseDashboardKPIs> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Fetch counts from multiple tables in parallel
  const [brandsResult, locationsResult, kitchenNodesResult, assignmentsResult, completenessResult] =
    await Promise.all([
      supabase
        .from('brands')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabase
        .from('locations')
        .select('id, location_type', { count: 'exact' })
        .eq('is_active', true),
      supabase
        .from('kitchen_nodes')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabase
        .from('brand_location_assignments')
        .select('id, brand_id, location_id', { count: 'exact' })
        .eq('is_active', true),
      supabase.rpc('get_topology_completeness'),
    ]);

  if (brandsResult.error) throw new Error(brandsResult.error.message);
  if (locationsResult.error) throw new Error(locationsResult.error.message);
  if (kitchenNodesResult.error) throw new Error(kitchenNodesResult.error.message);
  if (assignmentsResult.error) throw new Error(assignmentsResult.error.message);
  if (completenessResult.error) throw new Error(completenessResult.error.message);

  const activeBrandsCount = brandsResult.count ?? 0;
  const activeKitchenNodesCount = kitchenNodesResult.count ?? 0;
  const activeAssignmentsCount = assignmentsResult.count ?? 0;

  // Compute locations by type
  const locations = (locationsResult.data ?? []) as Array<{ id: string; location_type: LocationType }>;
  const activeLocationsByType: Record<LocationType, number> = {
    central_kitchen: 0,
    branch_kitchen: 0,
    warehouse: 0,
    hub: 0,
  };
  for (const loc of locations) {
    activeLocationsByType[loc.location_type] =
      (activeLocationsByType[loc.location_type] ?? 0) + 1;
  }

  // Compute overall topology completeness
  const completenessData = (completenessResult.data ?? []) as TopologyCompleteness[];
  const totalKitchenLocations = completenessData.length;
  const completeLocations = completenessData.filter(
    (c) => c.completeness_pct === 100,
  ).length;
  const overallCompletenessPercent =
    totalKitchenLocations > 0
      ? Math.round((completeLocations / totalKitchenLocations) * 100 * 10) / 10
      : 100;

  // Compute avg brands per location and avg locations per brand
  const assignments = (assignmentsResult.data ?? []) as Array<{
    id: string;
    brand_id: string;
    location_id: string;
  }>;

  const uniqueBrandsInAssignments = new Set(assignments.map((a) => a.brand_id));
  const uniqueLocationsInAssignments = new Set(assignments.map((a) => a.location_id));

  const avgBrandsPerLocation =
    uniqueLocationsInAssignments.size > 0
      ? Math.round((activeAssignmentsCount / uniqueLocationsInAssignments.size) * 100) / 100
      : 0;

  const avgLocationsPerBrand =
    uniqueBrandsInAssignments.size > 0
      ? Math.round((activeAssignmentsCount / uniqueBrandsInAssignments.size) * 100) / 100
      : 0;

  return {
    active_brands_count: activeBrandsCount,
    active_locations_by_type: activeLocationsByType,
    active_kitchen_nodes_count: activeKitchenNodesCount,
    overall_topology_completeness_pct: overallCompletenessPercent,
    active_assignments_count: activeAssignmentsCount,
    avg_brands_per_location: avgBrandsPerLocation,
    avg_locations_per_brand: avgLocationsPerBrand,
  };
}

export function useDashboardKPIs(
  options?: Omit<UseQueryOptions<EnterpriseDashboardKPIs>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<EnterpriseDashboardKPIs>({
    queryKey: topologyKPIKeys.dashboard(),
    queryFn: fetchDashboardKPIs,
    ...options,
  });
}
