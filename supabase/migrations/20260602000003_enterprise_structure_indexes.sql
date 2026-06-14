-- Enterprise Structure & Topology (Module A1) — Performance Indexes
-- Creates all performance indexes for common query patterns
-- Enables pg_trgm extension for fuzzy text search on brand_name, site_code, location_name

-- =============================================================================
-- Extension: pg_trgm (trigram-based fuzzy text matching)
-- =============================================================================

create extension if not exists pg_trgm;

-- =============================================================================
-- Indexes: brands
-- =============================================================================

create index idx_brands_company_id on public.brands(company_id);
create index idx_brands_is_active on public.brands(is_active);
create index idx_brands_name_search on public.brands using gin(brand_name gin_trgm_ops);

-- =============================================================================
-- Indexes: locations
-- =============================================================================

create index idx_locations_company_id on public.locations(company_id);
create index idx_locations_type on public.locations(location_type);
create index idx_locations_parent on public.locations(parent_location_id);
create index idx_locations_is_active on public.locations(is_active);
create index idx_locations_site_code_search on public.locations using gin(site_code gin_trgm_ops);
create index idx_locations_name_search on public.locations using gin(location_name gin_trgm_ops);

-- =============================================================================
-- Indexes: kitchen_nodes
-- =============================================================================

create index idx_kitchen_nodes_location_id on public.kitchen_nodes(location_id);
create index idx_kitchen_nodes_type on public.kitchen_nodes(node_type);
create index idx_kitchen_nodes_sort on public.kitchen_nodes(location_id, sort_order, node_name);

-- =============================================================================
-- Indexes: brand_location_assignments
-- =============================================================================

create index idx_bla_brand_id on public.brand_location_assignments(brand_id);
create index idx_bla_location_id on public.brand_location_assignments(location_id);
create index idx_bla_is_active on public.brand_location_assignments(is_active);

-- =============================================================================
-- Indexes: cost_centers
-- =============================================================================

create index idx_cost_centers_entity on public.cost_centers(entity_type, entity_id);

-- =============================================================================
-- Indexes: profit_centers
-- =============================================================================

create index idx_profit_centers_bla on public.profit_centers(brand_location_assignment_id);

-- =============================================================================
-- Indexes: enterprise_audit_log
-- =============================================================================

create index idx_audit_entity on public.enterprise_audit_log(entity_type, entity_id);
create index idx_audit_performed_at on public.enterprise_audit_log(performed_at);
create index idx_audit_performed_by on public.enterprise_audit_log(performed_by);
