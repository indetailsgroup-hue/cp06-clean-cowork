// src/features/enterprise-structure/types/enterprise.ts
// Core type definitions for Enterprise Structure & Topology (Module A1)

// ===== Type Aliases (Enum Equivalents) =====

export type LocationType = 'central_kitchen' | 'branch_kitchen' | 'warehouse' | 'hub';

export type KitchenNodeType =
  | 'prep_station'
  | 'cook_station'
  | 'assembly_station'
  | 'wash_station'
  | 'storage_zone';

export type CostCenterEntityType = 'location' | 'kitchen_node';

export type AuditActionType = 'created' | 'updated' | 'deactivated';

// ===== Entity Interfaces =====

export interface Company {
  id: string;
  company_name: string;
  tax_id: string;
  contact_email: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Brand {
  id: string;
  company_id: string;
  brand_name: string;
  brand_code: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Location {
  id: string;
  company_id: string;
  parent_location_id: string | null;
  location_name: string;
  site_code: string;
  location_type: LocationType;
  address_line: string | null;
  district: string | null;
  province: string | null;
  postal_code: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface KitchenNode {
  id: string;
  location_id: string;
  node_name: string;
  node_type: KitchenNodeType;
  capacity_units: number;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BrandLocationAssignment {
  id: string;
  brand_id: string;
  location_id: string;
  is_active: boolean;
  effective_from: string;
  effective_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface CostCenter {
  id: string;
  cost_center_code: string;
  cost_center_name: string;
  entity_type: CostCenterEntityType;
  entity_id: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProfitCenter {
  id: string;
  profit_center_code: string;
  profit_center_name: string;
  brand_location_assignment_id: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EnterpriseAuditEntry {
  id: string;
  entity_type: string;
  entity_id: string;
  action_type: AuditActionType;
  changed_fields: Record<string, { old: unknown; new: unknown }>;
  performed_by: string;
  performed_at: string;
}

// ===== View / Computed Interfaces =====

export interface TopologyCompleteness {
  location_id: string;
  site_code: string;
  location_name: string;
  location_type: LocationType;
  completeness_pct: number;
  missing_node_types: KitchenNodeType[];
}

export interface LocationHierarchyNode {
  location_id: string;
  site_code: string;
  location_name: string;
  location_type: LocationType;
  parent_location_id: string | null;
  depth_level: number;
}

export interface EnterpriseDashboardKPIs {
  active_brands_count: number;
  active_locations_by_type: Record<LocationType, number>;
  active_kitchen_nodes_count: number;
  overall_topology_completeness_pct: number;
  active_assignments_count: number;
  avg_brands_per_location: number;
  avg_locations_per_brand: number;
}

// ===== Generic Pagination =====

export interface PaginatedResponse<T> {
  data: T[];
  total_count: number;
  page: number;
  page_size: number;
}

// ===== Form Input Types =====

export interface CreateCompanyInput {
  company_name: string;
  tax_id: string;
  contact_email: string;
}

export interface CreateBrandInput {
  company_id: string;
  brand_name: string;
  brand_code: string;
  description?: string;
}

export interface CreateLocationInput {
  company_id: string;
  location_name: string;
  site_code: string;
  location_type: LocationType;
  address_line?: string;
  district?: string;
  province?: string;
  postal_code?: string;
}

export interface CreateKitchenNodeInput {
  location_id: string;
  node_name: string;
  node_type: KitchenNodeType;
  capacity_units: number;
  sort_order?: number;
}

export interface CreateBrandLocationAssignmentInput {
  brand_id: string;
  location_id: string;
  effective_from: string;
  effective_until?: string;
}

export interface CreateCostCenterInput {
  cost_center_code: string;
  cost_center_name: string;
  entity_type: CostCenterEntityType;
  entity_id: string;
}

export interface CreateProfitCenterInput {
  profit_center_code: string;
  profit_center_name: string;
  brand_location_assignment_id: string;
}
