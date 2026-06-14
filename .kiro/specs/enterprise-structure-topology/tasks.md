# Implementation Plan: Enterprise Structure & Topology (Module A1)

## Overview

This plan implements the Enterprise Structure & Topology module incrementally, starting with the database foundation (enums, tables, indexes, RLS policies, RPCs), then building the TypeScript types and validation layer, followed by React Query hooks, and finally the frontend components. Each step builds on the previous to ensure no orphaned code.

## Tasks

- [x] 1. Database foundation — Enums, core tables, and indexes
  - [x] 1.1 Create enum types and core entity tables (companies, brands, locations)
    - Create Supabase migration file with enum types: `location_type`, `kitchen_node_type`, `enterprise_audit_action`, `cost_center_entity_type`
    - Create `companies` table with check constraints (company_name length, tax_id 13-digit regex, contact_email format)
    - Create `brands` table with check constraints (brand_name length, brand_code uppercase alphanumeric regex), FK to companies, unique (company_id, brand_code)
    - Create `locations` table with check constraints (location_name length, site_code regex, postal_code 5-digit), FK to companies, self-referential FK for parent_location_id, unique site_code
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 3.1, 3.2, 3.6_

  - [x] 1.2 Create relationship and leaf-node tables (brand_location_assignments, kitchen_nodes, cost_centers, profit_centers)
    - Create `brand_location_assignments` table with FKs to brands and locations, partial unique index for active assignments per (brand_id, location_id), check constraint on effective_until >= effective_from
    - Create `kitchen_nodes` table with FK to locations, check constraints (node_name length, capacity_units > 0, sort_order >= 0), unique (location_id, node_name)
    - Create `cost_centers` table with unique cost_center_code, regex check constraint, entity_type enum
    - Create `profit_centers` table with unique profit_center_code, regex check constraint, FK to brand_location_assignments
    - _Requirements: 4.1, 4.2, 4.5, 5.1, 5.3, 7.1, 7.3_

  - [x] 1.3 Create enterprise_audit_log table with immutability trigger
    - Create `enterprise_audit_log` table with enterprise_audit_action enum column
    - Create `prevent_audit_mutation()` function and trigger to block UPDATE/DELETE
    - _Requirements: 11.1, 11.2_

  - [x] 1.4 Create performance indexes
    - Add all indexes defined in design: brands (company_id, is_active, gin_trgm brand_name), locations (company_id, type, parent, is_active, gin_trgm site_code/location_name), kitchen_nodes (location_id, type, sort composite), brand_location_assignments (brand_id, location_id, is_active), cost_centers (entity composite), profit_centers (bla_id), audit_log (entity composite, performed_at, performed_by)
    - Enable pg_trgm extension if not already present
    - _Requirements: 9.5_

- [x] 2. Database security — RLS policies
  - [x] 2.1 Create RLS helper function and Company/Brand policies
    - Create `is_enterprise_governance_role()` helper function using `has_any_app_role()`
    - Enable RLS on `companies` table and create governance select/insert/update policies
    - Enable RLS on `brands` table and create governance all-operations policy
    - _Requirements: 8.1, 8.4, 8.5_

  - [x] 2.2 Create Location and Kitchen Node RLS policies (governance + branch read)
    - Enable RLS on `locations` — governance all-operations + branch_manager/branch_operator site-scoped read using `has_site_access()`
    - Enable RLS on `kitchen_nodes` — governance all-operations + branch site-scoped read via location join
    - _Requirements: 8.1, 8.2, 8.3_

  - [x] 2.3 Create Assignment, Cost/Profit Center, and Audit Log RLS policies
    - Enable RLS on `brand_location_assignments` — governance all + branch_manager site-scoped read
    - Enable RLS on `cost_centers` and `profit_centers` — governance only
    - Enable RLS on `enterprise_audit_log` — governance read + branch site-scoped read (with entity_type-based sub-queries) + service_role insert
    - _Requirements: 8.1, 8.2, 8.3, 11.5_

  - [x]* 2.4 Write integration tests for RLS policies
    - Test governance role full read/write access to all tables
    - Test branch_manager site-scoped read for locations, kitchen_nodes, assignments, audit
    - Test branch_operator limited read (no brand_location_assignments)
    - Test write operations rejected for non-governance roles
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.5**

- [x] 3. Database logic — Security Definer RPCs (CRUD and mutations)
  - [x] 3.1 Implement Company and Brand RPCs (create, deactivate)
    - Create `create_company()` RPC with governance check, input validation, audit logging
    - Create `deactivate_company()` RPC with active-brands cascade check, audit logging
    - Create `create_brand()` RPC with parent company validation (active check), audit logging
    - Create `deactivate_brand()` RPC with cascade to brand_location_assignments, audit logging
    - _Requirements: 1.1, 1.4, 1.5, 2.1, 2.3, 2.4_

  - [x] 3.2 Implement Location RPCs (create, deactivate, set_location_parent)
    - Create `create_location()` RPC with company validation, site_code format check, audit logging
    - Create `deactivate_location()` RPC with full cascade (assignments, kitchen_nodes, cost_centers, profit_centers, orphan children), audit logging
    - Create `set_location_parent()` RPC with circular reference check (recursive CTE), depth limit check (max 5), parent type validation, audit logging
    - _Requirements: 3.1, 3.3, 3.5, 6.1, 6.2, 6.3, 6.5, 6.6_

  - [x] 3.3 Implement Kitchen Node and Assignment RPCs
    - Create `create_kitchen_node()` RPC with location_type validation (central_kitchen or branch_kitchen only), audit logging
    - Create `assign_brand_to_location()` RPC with active brand/location validation, uniqueness check, effective date validation, audit logging
    - Create `deactivate_brand_location_assignment()` RPC with profit_center cascade, effective_until update, audit logging
    - _Requirements: 5.1, 5.2, 4.1, 4.2, 4.3, 4.5, 4.6, 7.6_

  - [x] 3.4 Implement Cost Center and Profit Center RPCs
    - Create `create_cost_center()` RPC with entity validation (location or kitchen_node exists and is active), audit logging
    - Create `create_profit_center()` RPC with brand_location_assignment validation (must be active), audit logging
    - _Requirements: 7.1, 7.2, 7.3, 7.4_

  - [x] 3.5 Implement read-only RPCs (hierarchy, topology, site_codes export)
    - Create `get_location_hierarchy()` RPC using recursive CTE, returning tree with depth_level
    - Create `get_topology_completeness()` RPC computing completeness percentage and missing node types per kitchen-type location
    - Create `get_active_site_codes()` RPC returning active site_codes with company_id and location_type for C12 integration
    - _Requirements: 6.4, 5.6, 8.6, 10.1, 10.2_

- [x] 4. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly, all tests pass, ask the user if questions arise.

- [x] 5. TypeScript types and Zod validation schemas
  - [x] 5.1 Create TypeScript type definitions
    - Create `src/features/enterprise-structure/types/enterprise.ts` with all interfaces: Company, Brand, Location, KitchenNode, BrandLocationAssignment, CostCenter, ProfitCenter, EnterpriseAuditEntry, TopologyCompleteness, LocationHierarchyNode, EnterpriseDashboardKPIs, PaginatedResponse, and all form input types
    - _Requirements: 1.1, 2.1, 3.1, 4.1, 5.1, 7.1, 7.3, 10.1, 11.1_

  - [x] 5.2 Create Zod validation schemas for forms
    - Create `src/features/enterprise-structure/schemas/companySchema.ts` — validate company_name (1–200), tax_id (13-digit regex), contact_email (email format)
    - Create `src/features/enterprise-structure/schemas/brandSchema.ts` — validate brand_name (1–100), brand_code (3–10 uppercase alphanumeric regex), company_id (UUID)
    - Create `src/features/enterprise-structure/schemas/locationSchema.ts` — validate location_name (1–200), site_code (regex: ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$), location_type (enum), postal_code (optional, 5-digit regex)
    - Create `src/features/enterprise-structure/schemas/kitchenNodeSchema.ts` — validate node_name (1–100), node_type (enum), capacity_units (positive int), sort_order (non-negative int)
    - Create `src/features/enterprise-structure/schemas/assignmentSchema.ts` — validate effective_from (date), effective_until (optional, >= effective_from), brand_id/location_id (UUID)
    - _Requirements: 1.1, 1.3, 2.1, 3.1, 3.6, 4.1, 4.5, 5.1_

  - [x]* 5.3 Write property tests for validation schemas
    - **Property 1: Company creation produces valid record** — verify valid inputs always pass schema
    - **Property 2: tax_id uniqueness enforcement** — verify tax_id format validation
    - **Property 8: site_code global uniqueness** — verify site_code format validation
    - **Property 11: Postal code validation** — verify 5-digit only or null acceptance
    - **Property 14: effective_until date ordering** — verify effective_until >= effective_from constraint
    - **Validates: Requirements 1.1, 1.2, 3.2, 3.6, 4.5**

  - [x]* 5.4 Write unit tests for Zod schemas
    - Test boundary values: company_name at 1 and 200 chars, brand_code at 3 and 10 chars
    - Test invalid formats: non-numeric tax_id, incorrect site_code format, 4/6-digit postal_code
    - Test null handling for optional fields (description, address fields, effective_until)
    - **Validates: Requirements 1.3, 2.1, 3.1, 3.6, 5.1**

- [x] 6. Utility functions
  - [x] 6.1 Create site code formatter and topology helpers
    - Create `src/features/enterprise-structure/utils/siteCodeFormatter.ts` — format/parse site_code, validate format
    - Create `src/features/enterprise-structure/utils/topologyHelpers.ts` — compute topology completeness on client side, determine required node types per location_type, build hierarchy tree from flat array
    - _Requirements: 3.1, 5.6, 6.4_

  - [x]* 6.2 Write property tests for utility functions
    - **Property 18: Topology completeness computation** — verify correct percentage calculation for any combination of present/missing node types
    - **Property 21: Hierarchy query correctness** — verify tree building assigns correct depth_level values
    - **Validates: Requirements 5.6, 6.4**

- [x] 7. React Query hooks for data fetching
  - [x] 7.1 Create CRUD hooks for Company and Brand
    - Create `src/features/enterprise-structure/hooks/useCompanies.ts` — useQuery for list with pagination/filter, useMutation for create/deactivate via RPC
    - Create `src/features/enterprise-structure/hooks/useBrands.ts` — useQuery for list with pagination/filter by company_id, text search; useMutation for create/deactivate via RPC
    - _Requirements: 1.1, 1.4, 2.1, 2.4, 2.5, 9.1_

  - [x] 7.2 Create CRUD hooks for Location and Kitchen Node
    - Create `src/features/enterprise-structure/hooks/useLocations.ts` — useQuery for list with pagination/filter by company_id, location_type, parent_location_id, text search; useMutation for create/deactivate/set-parent via RPC
    - Create `src/features/enterprise-structure/hooks/useKitchenNodes.ts` — useQuery for list with pagination/filter by location_id, node_type, text search; useMutation for create/deactivate via RPC
    - _Requirements: 3.1, 3.5, 5.1, 5.5, 9.2, 9.3_

  - [x] 7.3 Create hooks for Assignments, Cost/Profit Centers, and read-only RPCs
    - Create `src/features/enterprise-structure/hooks/useBrandLocationAssignments.ts` — useQuery with filter by brand_id, location_id, is_active, date range; useMutation for assign/deactivate via RPC
    - Create `src/features/enterprise-structure/hooks/useCostCenters.ts` — useQuery and useMutation for create
    - Create `src/features/enterprise-structure/hooks/useProfitCenters.ts` — useQuery and useMutation for create
    - Create `src/features/enterprise-structure/hooks/useLocationHierarchy.ts` — useQuery calling `get_location_hierarchy()` RPC
    - Create `src/features/enterprise-structure/hooks/useTopologyKPIs.ts` — useQuery calling `get_topology_completeness()` and computing dashboard KPIs
    - Create `src/features/enterprise-structure/hooks/useEnterpriseAuditTrail.ts` — useQuery with filter by entity_type, entity_id, action_type, performed_by, date range
    - _Requirements: 4.1, 4.4, 6.4, 7.1, 7.3, 9.4, 10.1, 10.4, 11.3_

- [x] 8. Checkpoint — Types, schemas, utilities, and hooks complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Frontend components — Entity management forms and lists
  - [x] 9.1 Implement Company management UI (CompanyForm + CompanyList)
    - Create `src/features/enterprise-structure/components/CompanyForm.tsx` — form with Zod validation, create company mutation, error handling with toast notifications
    - Create `src/features/enterprise-structure/components/CompanyList.tsx` — paginated table with deactivate action, text search filter
    - _Requirements: 1.1, 1.4, 9.4_

  - [x] 9.2 Implement Brand management UI (BrandForm + BrandList)
    - Create `src/features/enterprise-structure/components/BrandForm.tsx` — form with company_id selector, Zod validation, create brand mutation
    - Create `src/features/enterprise-structure/components/BrandList.tsx` — paginated table with filter by company_id, is_active, text search on brand_name/brand_code, deactivate action
    - _Requirements: 2.1, 2.5, 9.1_

  - [x] 9.3 Implement Location management UI (LocationForm + LocationList)
    - Create `src/features/enterprise-structure/components/LocationForm.tsx` — form with company_id selector, location_type dropdown, site_code input with format hint, Zod validation, create location mutation
    - Create `src/features/enterprise-structure/components/LocationList.tsx` — paginated table with filter by company_id, location_type, parent_location_id, is_active, text search on location_name/site_code, deactivate action
    - _Requirements: 3.1, 3.4, 9.2_

  - [x] 9.4 Implement Kitchen Node management UI (KitchenNodeForm + KitchenNodeList)
    - Create `src/features/enterprise-structure/components/KitchenNodeForm.tsx` — form with location_id selector (filtered to kitchen-type locations), node_type dropdown, capacity_units input, sort_order input, Zod validation
    - Create `src/features/enterprise-structure/components/KitchenNodeList.tsx` — list sorted by sort_order then node_name, filter by location_id and node_type, deactivate action, visual topology completeness indicator
    - _Requirements: 5.1, 5.4, 5.7, 9.3_

  - [x] 9.5 Implement Brand-Location Assignment and Cost/Profit Center forms
    - Create `src/features/enterprise-structure/components/BrandLocationAssignmentForm.tsx` — form with brand_id and location_id selectors (filtered to active entities), effective date inputs, Zod validation
    - Create `src/features/enterprise-structure/components/CostCenterForm.tsx` — form with entity_type selector, entity_id selector (dynamic based on type), code/name inputs
    - Create `src/features/enterprise-structure/components/ProfitCenterForm.tsx` — form with brand_location_assignment_id selector (active only), code/name inputs
    - _Requirements: 4.1, 4.3, 7.1, 7.3, 7.4_

- [x] 10. Frontend components — Hierarchy, Dashboard, and Audit
  - [x] 10.1 Implement Location Hierarchy Tree component
    - Create `src/features/enterprise-structure/components/LocationHierarchyTree.tsx` — recursive tree display with expand/collapse, set parent action, visual indicators for location_type, depth_level display
    - Wire to `useLocationHierarchy` hook
    - _Requirements: 6.4, 6.1_

  - [x] 10.2 Implement Topology Dashboard component
    - Create `src/features/enterprise-structure/components/TopologyDashboard.tsx` — display KPIs (active brands, locations by type, kitchen nodes, overall completeness %), list incomplete locations with missing node_types, avg brands/locations stats
    - Wire to `useTopologyKPIs` hook
    - Support branch-scoped KPIs for non-governance users
    - _Requirements: 10.1, 10.2, 10.3, 10.5_

  - [x] 10.3 Implement Audit Trail Viewer component
    - Create `src/features/enterprise-structure/components/AuditTrailViewer.tsx` — paginated list with filter by entity_type, entity_id, action_type, performed_by, date range; display changed_fields JSON diff in readable format
    - Wire to `useEnterpriseAuditTrail` hook
    - _Requirements: 11.1, 11.3, 11.5_

- [x] 11. Checkpoint — All components wired and functional
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Property-based tests for database logic
  - [x]* 12.1 Write property tests for Company operations
    - **Property 1: Company creation produces valid record**
    - **Property 2: tax_id uniqueness enforcement**
    - **Property 3: Company deactivation blocked by active brands**
    - **Validates: Requirements 1.1, 1.2, 1.5**

  - [x]* 12.2 Write property tests for Brand operations
    - **Property 4: brand_code uniqueness within company**
    - **Property 5: Inactive parent rejection (brand creation)**
    - **Property 6: Brand deactivation cascades to assignments**
    - **Property 7: Brand list sorted and paginated**
    - **Validates: Requirements 2.2, 2.3, 2.4, 2.5**

  - [x]* 12.3 Write property tests for Location operations
    - **Property 8: site_code global uniqueness**
    - **Property 9: Immutable fields after creation**
    - **Property 10: Deactivation cascade completeness**
    - **Property 11: Postal code validation**
    - **Validates: Requirements 3.2, 3.4, 3.5, 3.6**

  - [x]* 12.4 Write property tests for Assignment and Kitchen Node operations
    - **Property 12: Active assignment uniqueness per brand+location**
    - **Property 13: Assignment rejects inactive brand or location**
    - **Property 14: effective_until date ordering**
    - **Property 15: Kitchen node location type constraint**
    - **Property 16: Kitchen node name uniqueness per location**
    - **Property 17: Kitchen node sort order**
    - **Validates: Requirements 4.2, 4.3, 4.5, 5.1, 5.2, 5.3, 5.4**

  - [x]* 12.5 Write property tests for Hierarchy operations
    - **Property 19: Circular hierarchy prevention**
    - **Property 20: Maximum hierarchy depth**
    - **Property 21: Hierarchy query correctness**
    - **Validates: Requirements 6.2, 6.3, 6.4**

  - [x]* 12.6 Write property tests for Filtering, KPIs, and Audit
    - **Property 22: List query filter correctness**
    - **Property 23: KPI mathematical correctness**
    - **Property 24: Branch role KPI scoping**
    - **Property 25: Audit entry on every mutation**
    - **Property 26: Audit table immutability**
    - **Property 27: Audit trail filter correctness**
    - **Validates: Requirements 9.1, 9.2, 9.3, 10.1, 10.3, 10.5, 11.1, 11.2, 11.3**

  - [x]* 12.7 Write property tests for Access Control
    - **Property 28: Governance role full access**
    - **Property 29: Non-governance write denied**
    - **Property 30: Branch site-scoped read access**
    - **Validates: Requirements 8.1, 8.5, 8.2, 8.3**

- [x] 13. Integration tests for cascade and performance
  - [x]* 13.1 Write integration tests for cascade operations
    - Test full cascade: deactivate location → assignments, nodes, cost centers, profit centers all inactive
    - Test deactivate brand → all assignments inactive
    - Test deactivate assignment → profit center inactive
    - Test orphan children when parent location deactivated
    - **Validates: Requirements 3.5, 2.4, 4.6, 6.5, 7.5, 7.6**

  - [x]* 13.2 Write integration tests for performance benchmarks
    - Verify list queries return within 2 seconds for 1000 locations, 50 brands, 5000 kitchen nodes
    - Verify KPI refresh within 5 seconds of data change
    - **Validates: Requirements 9.5, 10.4**

- [x] 14. Final checkpoint — All tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document (30 properties total)
- Unit tests validate specific examples and edge cases
- Database migrations should be created as separate numbered files for each logical group
- The feature uses existing project patterns: `is_governance_role()`, `has_site_access()`, `resolve_actor()` helper functions
- All RPC functions use SECURITY DEFINER with explicit `SET search_path = public`
- React Query hooks should invalidate related queries on successful mutations (e.g., creating a brand invalidates the company's brand list)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3"] },
    { "id": 4, "tasks": ["2.4", "3.1"] },
    { "id": 5, "tasks": ["3.2", "3.3", "3.4"] },
    { "id": 6, "tasks": ["3.5", "5.1"] },
    { "id": 7, "tasks": ["5.2", "6.1"] },
    { "id": 8, "tasks": ["5.3", "5.4", "6.2"] },
    { "id": 9, "tasks": ["7.1", "7.2"] },
    { "id": 10, "tasks": ["7.3"] },
    { "id": 11, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 12, "tasks": ["9.4", "9.5"] },
    { "id": 13, "tasks": ["10.1", "10.2", "10.3"] },
    { "id": 14, "tasks": ["12.1", "12.2", "12.3"] },
    { "id": 15, "tasks": ["12.4", "12.5", "12.6", "12.7"] },
    { "id": 16, "tasks": ["13.1", "13.2"] }
  ]
}
```
