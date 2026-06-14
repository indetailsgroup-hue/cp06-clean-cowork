# Requirements Document

## Introduction

เอกสารนี้กำหนด requirements สำหรับ **Enterprise Structure & Topology (Module A1)** ซึ่งเป็น foundation module ที่กำหนดโครงสร้างบริษัท แบรนด์ สาขา ครัวกลาง คลัง และ node ต่าง ๆ ของระบบ Thai Curry Cloud Kitchen (TCCK) ให้เป็นมาตรฐานเดียวกัน

Module นี้เป็น prerequisite ของเกือบทุก module ในระบบ — B1 (Channel Master) ใช้ brand-location combinations, A7 (Branch Kitchen) ใช้ location + kitchen node definitions, A12 (Inter-Location Transfer) ใช้ location hierarchy, และ C12 (Security & Access Federation) ใช้ site_codes จาก A1 สำหรับ RLS realm boundaries

ระบบรองรับ TCCK franchise model ที่ governance roles สามารถเห็นข้อมูลทั้งหมด ในขณะที่ branch roles เห็นเฉพาะ sites ของตัวเอง

## Glossary

- **Enterprise_Structure_Manager**: module หลักที่จัดการโครงสร้างองค์กร (Company, Brand, Location) และความสัมพันธ์ระหว่างกัน
- **Company**: นิติบุคคลระดับสูงสุดในลำดับชั้น เช่น TCCK Holdings Co., Ltd. เป็นเจ้าของแบรนด์และสถานที่ทั้งหมด
- **Brand**: แบรนด์ร้านอาหารที่ดำเนินการภายใต้ Company เช่น "Thai Curry Cloud Kitchen", "Spicy Bowl" — หนึ่ง Company สามารถมีหลาย Brand
- **Location**: สถานที่ทางกายภาพที่มี site_code เป็น identifier เช่น BKK-SILOM-01 — แต่ละ Location มี location_type ที่กำหนดบทบาท
- **Location_Type**: ประเภทของ Location ได้แก่ central_kitchen (ครัวกลาง), branch_kitchen (ครัวสาขา), warehouse (คลังสินค้า), hub (ศูนย์กระจายสินค้า)
- **Kitchen_Node**: station หรือ workstation ภายในครัว เช่น สถานีผัด สถานีต้ม สถานีจัดเพลท — เป็น leaf node ใน topology
- **Kitchen_Node_Type**: ประเภทของ Kitchen_Node ได้แก่ prep_station (เตรียมวัตถุดิบ), cook_station (ปรุง), assembly_station (จัดเพลท), wash_station (ล้าง), storage_zone (เก็บชั่วคราว)
- **Brand_Location_Assignment**: ความสัมพันธ์ระหว่าง Brand กับ Location ที่ระบุว่า Location ใดให้บริการ Brand ใด — เป็น many-to-many relationship
- **Cost_Center**: หน่วยที่ใช้สำหรับ track ค่าใช้จ่าย (expense tracking) ผูกกับ Location หรือ Kitchen_Node
- **Profit_Center**: หน่วยที่ใช้สำหรับ track รายได้ (revenue tracking) ผูกกับ Brand_Location_Assignment
- **Location_Hierarchy**: โครงสร้างลำดับชั้นของ Location ที่กำหนดความสัมพันธ์ parent-child สำหรับ replenishment routing (A12 dependency)
- **Site_Code**: unique identifier ของ Location ใช้เป็น RLS realm boundary สำหรับ C12 access control ตาม format: {CITY}-{AREA}-{SEQ} เช่น BKK-SILOM-01
- **Topology_Completeness**: KPI ที่วัดว่า Location มี kitchen node configuration ครบถ้วนหรือไม่
- **Governance_Role**: roles ที่สามารถเห็นข้อมูล enterprise structure ทั้งหมด ได้แก่ admin, operations, finance, executive_owner
- **Branch_Role**: roles ที่เห็นเฉพาะข้อมูลของ sites ตาม app_metadata.site_codes ได้แก่ branch_manager, branch_operator

## Requirements

### Requirement 1: Company Management

**User Story:** As an admin, I want to create and manage company records as the top-level entity in the enterprise hierarchy, so that all brands and locations have a clear organizational parent.

#### Acceptance Criteria

1. WHEN an admin submits a valid company creation form with company_name (1–200 characters), tax_id (13-digit Thai tax ID format), and contact_email, THE Enterprise_Structure_Manager SHALL create a new Company record with a generated UUID, is_active status set to true, and created_at timestamp
2. THE Enterprise_Structure_Manager SHALL enforce uniqueness of tax_id across all Company records — IF a duplicate tax_id is submitted, THEN THE Enterprise_Structure_Manager SHALL reject the creation and return an error indicating the tax_id already exists
3. WHEN an admin updates a Company record, THE Enterprise_Structure_Manager SHALL validate that company_name is between 1 and 200 characters and tax_id matches the 13-digit format before persisting changes
4. WHEN an admin deactivates a Company, THE Enterprise_Structure_Manager SHALL set is_active to false and retain all associated Brand and Location records without deletion
5. IF a Company has at least one Brand with is_active = true, THEN THE Enterprise_Structure_Manager SHALL prevent deactivation of that Company and return an error indicating active brands must be deactivated first

### Requirement 2: Brand Management

**User Story:** As an admin or operations director, I want to create and manage brands under a company, so that each food brand can be independently tracked for operations and financials.

#### Acceptance Criteria

1. WHEN an authorized user submits a brand creation form with brand_name (1–100 characters), brand_code (3–10 uppercase alphanumeric characters), company_id (valid existing Company UUID), and optional description, THE Enterprise_Structure_Manager SHALL create a new Brand record with a generated UUID, is_active set to true, and created_at timestamp
2. THE Enterprise_Structure_Manager SHALL enforce uniqueness of brand_code within the same Company — IF a duplicate brand_code is submitted for the same company_id, THEN THE Enterprise_Structure_Manager SHALL reject the creation and return an error indicating the brand_code already exists for this company
3. IF the referenced company_id does not exist or has is_active = false, THEN THE Enterprise_Structure_Manager SHALL reject the brand creation and return an error indicating an invalid or inactive parent company
4. WHEN an authorized user deactivates a Brand, THE Enterprise_Structure_Manager SHALL set is_active to false and set all Brand_Location_Assignments for that Brand to is_active = false
5. WHEN the Enterprise_Structure_Manager retrieves the brand list, THE Enterprise_Structure_Manager SHALL return brands sorted by brand_name ascending with pagination support (default page_size = 20, configurable up to 100)

### Requirement 3: Location Management

**User Story:** As an admin or operations director, I want to create and manage locations with specific types (central kitchen, branch kitchen, warehouse, hub), so that the physical topology of the enterprise is accurately represented.

#### Acceptance Criteria

1. WHEN an authorized user submits a location creation form with location_name (1–200 characters), site_code (format: 3-letter city code, hyphen, area name up to 20 characters, hyphen, 2-digit sequence number), location_type (one of: central_kitchen, branch_kitchen, warehouse, hub), company_id (valid existing Company UUID), and address fields (address_line, district, province, postal_code), THE Enterprise_Structure_Manager SHALL create a new Location record with a generated UUID, is_active set to true, and created_at timestamp
2. THE Enterprise_Structure_Manager SHALL enforce global uniqueness of site_code across all Location records — IF a duplicate site_code is submitted, THEN THE Enterprise_Structure_Manager SHALL reject the creation and return an error indicating the site_code already exists
3. IF the referenced company_id does not exist or has is_active = false, THEN THE Enterprise_Structure_Manager SHALL reject the location creation and return an error indicating an invalid or inactive parent company
4. WHEN an authorized user updates a Location record, THE Enterprise_Structure_Manager SHALL allow changes to location_name, address fields, and is_active status but SHALL prevent modification of site_code and location_type after creation
5. WHEN an authorized user deactivates a Location, THE Enterprise_Structure_Manager SHALL set is_active to false, set all Brand_Location_Assignments for that Location to is_active = false, and set all Kitchen_Nodes at that Location to is_active = false
6. THE Enterprise_Structure_Manager SHALL validate that postal_code is exactly 5 digits for Thai addresses

### Requirement 4: Brand-Location Assignment

**User Story:** As an operations director, I want to assign brands to locations (many-to-many), so that a single kitchen location can serve multiple brands and a brand can operate from multiple locations.

#### Acceptance Criteria

1. WHEN an authorized user assigns a Brand to a Location, THE Enterprise_Structure_Manager SHALL create a Brand_Location_Assignment record with brand_id, location_id, is_active set to true, effective_from date (required), and optional effective_until date
2. THE Enterprise_Structure_Manager SHALL enforce uniqueness of (brand_id, location_id) combination for active assignments — IF an active assignment already exists for the same brand and location pair, THEN THE Enterprise_Structure_Manager SHALL reject the assignment and return an error indicating the combination already exists
3. IF the referenced brand_id has is_active = false OR the referenced location_id has is_active = false, THEN THE Enterprise_Structure_Manager SHALL reject the assignment and return an error indicating both brand and location must be active
4. WHEN an authorized user queries brand-location assignments, THE Enterprise_Structure_Manager SHALL support filtering by brand_id, location_id, is_active status, and effective date range
5. IF effective_until is provided and effective_until is earlier than effective_from, THEN THE Enterprise_Structure_Manager SHALL reject the assignment and return an error indicating effective_until must be equal to or later than effective_from
6. WHEN an authorized user deactivates a Brand_Location_Assignment, THE Enterprise_Structure_Manager SHALL set is_active to false and set effective_until to the current date if effective_until is null or in the future

### Requirement 5: Kitchen Node Topology

**User Story:** As an operations director, I want to define kitchen node topology (stations/workstations) within each kitchen location, so that production workflows (A7) can be mapped to specific physical stations.

#### Acceptance Criteria

1. WHEN an authorized user creates a Kitchen_Node, THE Enterprise_Structure_Manager SHALL require location_id (must reference a Location with location_type = central_kitchen or branch_kitchen), node_name (1–100 characters), node_type (one of: prep_station, cook_station, assembly_station, wash_station, storage_zone), capacity_units (positive integer), and sort_order (non-negative integer for display ordering within the location)
2. IF the referenced location_id does not have location_type = central_kitchen or location_type = branch_kitchen, THEN THE Enterprise_Structure_Manager SHALL reject the kitchen node creation and return an error indicating kitchen nodes can only be created in kitchen-type locations
3. THE Enterprise_Structure_Manager SHALL enforce uniqueness of (location_id, node_name) combination — IF a duplicate node_name is submitted for the same location, THEN THE Enterprise_Structure_Manager SHALL reject the creation and return an error
4. WHEN an authorized user queries kitchen nodes for a location, THE Enterprise_Structure_Manager SHALL return nodes sorted by sort_order ascending, then by node_name ascending as tiebreaker
5. WHEN an authorized user deactivates a Kitchen_Node, THE Enterprise_Structure_Manager SHALL set is_active to false without deleting the record
6. THE Enterprise_Structure_Manager SHALL compute Topology_Completeness for each kitchen-type Location as the percentage of required node_types that have at least one active Kitchen_Node — the required node_types for central_kitchen are (prep_station, cook_station, assembly_station, storage_zone) and for branch_kitchen are (prep_station, cook_station, assembly_station)
7. WHEN the Topology_Completeness for a kitchen-type Location falls below 100%, THE Enterprise_Structure_Manager SHALL display the Location with a visual indicator showing incomplete topology status

### Requirement 6: Location Hierarchy for Replenishment Routing

**User Story:** As an operations director, I want to define parent-child relationships between locations, so that replenishment routing (A12) knows which central kitchen or warehouse supplies which branch kitchens.

#### Acceptance Criteria

1. WHEN an authorized user sets a parent_location_id on a Location record, THE Enterprise_Structure_Manager SHALL validate that the parent Location exists, has is_active = true, and has location_type = central_kitchen, warehouse, or hub
2. IF setting parent_location_id would create a circular reference (the proposed parent is a descendant of the current Location in the hierarchy), THEN THE Enterprise_Structure_Manager SHALL reject the update and return an error indicating circular hierarchy is not allowed
3. THE Enterprise_Structure_Manager SHALL support a maximum hierarchy depth of 5 levels — IF setting parent_location_id would result in a hierarchy deeper than 5 levels, THEN THE Enterprise_Structure_Manager SHALL reject the update and return an error indicating maximum depth exceeded
4. WHEN an authorized user queries the location hierarchy, THE Enterprise_Structure_Manager SHALL return the tree structure with each node containing location_id, site_code, location_name, location_type, parent_location_id, and depth level
5. WHEN a parent Location is deactivated, THE Enterprise_Structure_Manager SHALL set parent_location_id to null for all direct children of that Location and log the orphaning event
6. THE Enterprise_Structure_Manager SHALL allow Location records with location_type = branch_kitchen to have at most one active parent_location_id — IF a branch_kitchen already has an active parent and a different parent is assigned, THEN THE Enterprise_Structure_Manager SHALL replace the existing parent assignment

### Requirement 7: Cost Center and Profit Center Assignment

**User Story:** As a finance user, I want to assign cost centers to locations/kitchen nodes and profit centers to brand-location combinations, so that financial reporting (A14/A15) can properly allocate revenue and expenses.

#### Acceptance Criteria

1. WHEN an authorized user creates a Cost_Center, THE Enterprise_Structure_Manager SHALL require cost_center_code (unique, 4–20 alphanumeric characters with optional hyphens), cost_center_name (1–100 characters), and entity_type with entity_id specifying what the cost center is attached to (entity_type one of: location, kitchen_node)
2. THE Enterprise_Structure_Manager SHALL enforce global uniqueness of cost_center_code — IF a duplicate cost_center_code is submitted, THEN THE Enterprise_Structure_Manager SHALL reject the creation and return an error
3. WHEN an authorized user creates a Profit_Center, THE Enterprise_Structure_Manager SHALL require profit_center_code (unique, 4–20 alphanumeric characters with optional hyphens), profit_center_name (1–100 characters), and brand_location_assignment_id referencing an active Brand_Location_Assignment
4. IF the referenced brand_location_assignment_id does not exist or has is_active = false, THEN THE Enterprise_Structure_Manager SHALL reject the profit center creation and return an error indicating an invalid or inactive brand-location assignment
5. WHEN a Location or Kitchen_Node is deactivated, THE Enterprise_Structure_Manager SHALL set the associated Cost_Center is_active to false
6. WHEN a Brand_Location_Assignment is deactivated, THE Enterprise_Structure_Manager SHALL set the associated Profit_Center is_active to false

### Requirement 8: Enterprise Data Access Control

**User Story:** As an IT admin, I want enterprise structure data to be protected by role-based access consistent with the TCCK security model, so that branch users can only see their own sites while governance roles see everything.

#### Acceptance Criteria

1. WHILE a user has Governance_Role access (roles: admin, operations, finance, executive_owner in app_metadata.roles), THE Enterprise_Structure_Manager SHALL allow read and write access to all Company, Brand, Location, Kitchen_Node, Brand_Location_Assignment, Cost_Center, and Profit_Center records
2. WHILE a user has Branch_Role access (roles: branch_manager in app_metadata.roles) without any Governance_Role, THE Enterprise_Structure_Manager SHALL allow read-only access to Location, Kitchen_Node, and Brand_Location_Assignment records where the Location site_code is in the user's app_metadata.site_codes array
3. WHILE a user has branch_operator role without branch_manager or Governance_Role, THE Enterprise_Structure_Manager SHALL allow read-only access limited to Location and Kitchen_Node records where the Location site_code is in the user's app_metadata.site_codes array
4. THE Enterprise_Structure_Manager SHALL enforce access control through Supabase RLS policies using the authenticated user's JWT claims, without bypassing security via service_role access from the client
5. IF a user attempts to create, update, or deactivate an enterprise structure record without the required Governance_Role, THEN THE Enterprise_Structure_Manager SHALL reject the operation and return a permission denied error
6. THE Enterprise_Structure_Manager SHALL expose site_codes from Location records as RLS realm boundaries for downstream modules (C12 Security & Access Federation) through a dedicated view or RPC that returns active site_codes with their associated company_id and location_type

### Requirement 9: Enterprise Structure Listing and Search

**User Story:** As an admin or operations director, I want to search and filter enterprise structure records efficiently, so that I can quickly find specific brands, locations, or kitchen nodes in a growing system.

#### Acceptance Criteria

1. WHEN an authorized user queries the brand list, THE Enterprise_Structure_Manager SHALL support filtering by company_id, is_active status, and text search on brand_name and brand_code (case-insensitive partial match)
2. WHEN an authorized user queries the location list, THE Enterprise_Structure_Manager SHALL support filtering by company_id, location_type, is_active status, parent_location_id, and text search on location_name and site_code (case-insensitive partial match)
3. WHEN an authorized user queries kitchen nodes, THE Enterprise_Structure_Manager SHALL support filtering by location_id, node_type, is_active status, and text search on node_name (case-insensitive partial match)
4. THE Enterprise_Structure_Manager SHALL return all list queries with pagination (offset-based with page and page_size parameters, default page_size = 20, maximum page_size = 100) and include total_count in the response
5. THE Enterprise_Structure_Manager SHALL return list query results within 2 seconds for datasets up to 1000 locations, 50 brands, and 5000 kitchen nodes

### Requirement 10: KPI Tracking and Topology Completeness Dashboard

**User Story:** As an operations director, I want to see key metrics about the enterprise topology at a glance, so that I can ensure all locations are properly configured before going operational.

#### Acceptance Criteria

1. THE Enterprise_Structure_Manager SHALL compute and display the following KPIs: count of active brands, count of active locations (grouped by location_type), count of active kitchen nodes, and overall topology completeness percentage (locations with 100% Topology_Completeness / total kitchen-type locations)
2. WHEN the overall topology completeness falls below 100%, THE Enterprise_Structure_Manager SHALL display a list of locations with incomplete topology, showing location_name, site_code, and the missing node_types for each
3. THE Enterprise_Structure_Manager SHALL compute and display the count of active Brand_Location_Assignments, the average number of brands per location, and the average number of locations per brand
4. THE Enterprise_Structure_Manager SHALL refresh KPI values within 5 seconds of any enterprise structure data change (create, update, deactivate operations)
5. WHILE a user has Branch_Role access without Governance_Role, THE Enterprise_Structure_Manager SHALL display KPIs scoped only to the locations matching the user's app_metadata.site_codes

### Requirement 11: Audit Trail for Enterprise Structure Changes

**User Story:** As a finance or compliance user, I want all changes to enterprise structure records to be tracked with timestamps and user attribution, so that I can trace who made what changes and when.

#### Acceptance Criteria

1. WHEN any Company, Brand, Location, Kitchen_Node, Brand_Location_Assignment, Cost_Center, or Profit_Center record is created, updated, or deactivated, THE Enterprise_Structure_Manager SHALL record an audit entry containing: entity_type, entity_id, action_type (created, updated, deactivated), changed_fields (JSON diff of old and new values), performed_by (user_id from JWT), and performed_at (UTC timestamp)
2. THE Enterprise_Structure_Manager SHALL store audit entries in an append-only audit table that does not allow UPDATE or DELETE operations
3. WHEN an authorized user queries the audit trail, THE Enterprise_Structure_Manager SHALL support filtering by entity_type, entity_id, action_type, performed_by, and date range (performed_at between start_date and end_date)
4. THE Enterprise_Structure_Manager SHALL retain audit entries for a minimum of 3 years
5. WHILE a user has Governance_Role access, THE Enterprise_Structure_Manager SHALL allow read access to all audit entries — WHILE a user has Branch_Role access, THE Enterprise_Structure_Manager SHALL allow read access only to audit entries for entities within the user's site_codes scope
