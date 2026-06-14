# Design Document: Enterprise Structure & Topology (Module A1)

## Overview

Module A1 เป็น foundation layer ที่กำหนดโครงสร้างองค์กรทั้งหมดของ TCCK — Company, Brand, Location, Kitchen Node, และ relationships ระหว่างกัน ทุก downstream module (B1 Channel Master, A7 Branch Kitchen, A12 Inter-Location Transfer, C12 Security Federation) ต้องอ้างอิง entities จาก A1

Design นี้สร้างบน patterns ที่มีอยู่แล้วในโปรเจค:
- JWT claims ผ่าน `app_metadata.roles` และ `app_metadata.site_codes`
- Helper functions เช่น `is_governance_role()`, `has_site_access()`, `resolve_actor()`
- Security definer RPCs สำหรับ state mutations ที่สำคัญ
- Append-only `audit_events` table สำหรับ audit trail

### Key Design Decisions

1. **Schema-first approach**: ใช้ PostgreSQL constraints + triggers แทน application-level validation เพื่อให้ data integrity อยู่ที่ database layer
2. **RLS as primary access control**: ไม่ bypass RLS ด้วย service_role จาก client — ทุก access ผ่าน authenticated role + RLS policies
3. **Materialized KPI view**: ใช้ materialized view + trigger-based refresh สำหรับ topology completeness KPI เพื่อให้ query performance ไม่เกิน 2 วินาที
4. **Immutable audit trail**: ใช้ trigger-based audit logging ที่ table level เพื่อ capture ทุก change โดยไม่ต้องพึ่ง application code

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (Next.js / Vite)"
        UI[Enterprise Structure UI]
        Hooks[React Query Hooks]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies]
        RPC[Security Definer RPCs]
        Views[Database Views]
    end

    subgraph "Data Layer (PostgreSQL)"
        Tables[Core Tables]
        Triggers[Audit Triggers]
        MV[Materialized Views - KPIs]
        Constraints[Check Constraints + Unique Indexes]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> RPC
    Hooks --> Views
    RLS --> Tables
    RPC --> Tables
    RPC --> Triggers
    Views --> Tables
    Views --> MV
    Tables --> Constraints
```

### Data Flow

1. **Reads**: Client → Supabase JS SDK → RLS-gated SELECT on tables/views
2. **Writes (simple)**: Client → Supabase JS SDK → RLS-gated INSERT/UPDATE (for governance roles only)
3. **Writes (complex/cascading)**: Client → Security Definer RPC → internal logic + audit logging
4. **KPI queries**: Client → Materialized view (refreshed by triggers on entity changes)

## Components and Interfaces

### Database Layer

#### Core Tables

```mermaid
erDiagram
    COMPANIES {
        uuid id PK
        text company_name
        text tax_id UK
        text contact_email
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    BRANDS {
        uuid id PK
        uuid company_id FK
        text brand_name
        text brand_code
        text description
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    LOCATIONS {
        uuid id PK
        uuid company_id FK
        uuid parent_location_id FK
        text location_name
        text site_code UK
        location_type location_type
        text address_line
        text district
        text province
        text postal_code
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    BRAND_LOCATION_ASSIGNMENTS {
        uuid id PK
        uuid brand_id FK
        uuid location_id FK
        boolean is_active
        date effective_from
        date effective_until
        timestamptz created_at
        timestamptz updated_at
    }

    KITCHEN_NODES {
        uuid id PK
        uuid location_id FK
        text node_name
        kitchen_node_type node_type
        integer capacity_units
        integer sort_order
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    COST_CENTERS {
        uuid id PK
        text cost_center_code UK
        text cost_center_name
        text entity_type
        uuid entity_id
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    PROFIT_CENTERS {
        uuid id PK
        text profit_center_code UK
        text profit_center_name
        uuid brand_location_assignment_id FK
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    ENTERPRISE_AUDIT_LOG {
        uuid id PK
        text entity_type
        uuid entity_id
        text action_type
        jsonb changed_fields
        text performed_by
        timestamptz performed_at
    }

    COMPANIES ||--o{ BRANDS : owns
    COMPANIES ||--o{ LOCATIONS : owns
    LOCATIONS ||--o{ LOCATIONS : parent_of
    BRANDS ||--o{ BRAND_LOCATION_ASSIGNMENTS : assigned_to
    LOCATIONS ||--o{ BRAND_LOCATION_ASSIGNMENTS : serves
    LOCATIONS ||--o{ KITCHEN_NODES : contains
    BRAND_LOCATION_ASSIGNMENTS ||--o| PROFIT_CENTERS : tracked_by
    LOCATIONS ||--o{ COST_CENTERS : tracked_by
    KITCHEN_NODES ||--o{ COST_CENTERS : tracked_by
```

### API Layer (Supabase RPCs)

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `create_company(...)` | Create company with validation | Governance roles |
| `deactivate_company(...)` | Deactivate with cascade check | Governance roles |
| `create_brand(...)` | Create brand with parent validation | Governance roles |
| `deactivate_brand(...)` | Deactivate brand + cascade assignments | Governance roles |
| `create_location(...)` | Create location with site_code validation | Governance roles |
| `deactivate_location(...)` | Deactivate + cascade nodes/assignments | Governance roles |
| `set_location_parent(...)` | Set hierarchy with cycle/depth check | Governance roles |
| `create_kitchen_node(...)` | Create node with location_type check | Governance roles |
| `assign_brand_to_location(...)` | Create assignment with validation | Governance roles |
| `deactivate_brand_location_assignment(...)` | Deactivate + cascade profit center | Governance roles |
| `create_cost_center(...)` | Create cost center with entity validation | Governance roles |
| `create_profit_center(...)` | Create profit center with assignment validation | Governance roles |
| `get_location_hierarchy(...)` | Return tree structure via recursive CTE | Authenticated (RLS-scoped) |
| `get_topology_completeness(...)` | Return KPI dashboard data | Authenticated (RLS-scoped) |
| `get_active_site_codes(...)` | RLS realm boundary export for C12 | Authenticated |

### Frontend Layer

```
src/features/enterprise-structure/
├── components/
│   ├── CompanyForm.tsx
│   ├── CompanyList.tsx
│   ├── BrandForm.tsx
│   ├── BrandList.tsx
│   ├── LocationForm.tsx
│   ├── LocationList.tsx
│   ├── LocationHierarchyTree.tsx
│   ├── KitchenNodeForm.tsx
│   ├── KitchenNodeList.tsx
│   ├── BrandLocationAssignmentForm.tsx
│   ├── CostCenterForm.tsx
│   ├── ProfitCenterForm.tsx
│   ├── TopologyDashboard.tsx
│   └── AuditTrailViewer.tsx
├── hooks/
│   ├── useCompanies.ts
│   ├── useBrands.ts
│   ├── useLocations.ts
│   ├── useKitchenNodes.ts
│   ├── useBrandLocationAssignments.ts
│   ├── useCostCenters.ts
│   ├── useProfitCenters.ts
│   ├── useLocationHierarchy.ts
│   ├── useTopologyKPIs.ts
│   └── useEnterpriseAuditTrail.ts
├── schemas/
│   ├── companySchema.ts
│   ├── brandSchema.ts
│   ├── locationSchema.ts
│   ├── kitchenNodeSchema.ts
│   └── assignmentSchema.ts
├── types/
│   └── enterprise.ts
└── utils/
    ├── siteCodeFormatter.ts
    └── topologyHelpers.ts
```

## Data Models

### Enum Types

```sql
CREATE TYPE public.location_type AS ENUM (
  'central_kitchen',
  'branch_kitchen',
  'warehouse',
  'hub'
);

CREATE TYPE public.kitchen_node_type AS ENUM (
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone'
);

CREATE TYPE public.enterprise_audit_action AS ENUM (
  'created',
  'updated',
  'deactivated'
);

CREATE TYPE public.cost_center_entity_type AS ENUM (
  'location',
  'kitchen_node'
);
```

### Table: `companies`

```sql
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL CHECK (char_length(company_name) BETWEEN 1 AND 200),
  tax_id text NOT NULL UNIQUE CHECK (tax_id ~ '^\d{13}$'),
  contact_email text NOT NULL CHECK (contact_email ~ '^[^@]+@[^@]+\.[^@]+$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

### Table: `brands`

```sql
CREATE TABLE public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  brand_name text NOT NULL CHECK (char_length(brand_name) BETWEEN 1 AND 100),
  brand_code text NOT NULL CHECK (brand_code ~ '^[A-Z0-9]{3,10}$'),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, brand_code)
);
```

### Table: `locations`

```sql
CREATE TABLE public.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  parent_location_id uuid REFERENCES public.locations(id),
  location_name text NOT NULL CHECK (char_length(location_name) BETWEEN 1 AND 200),
  site_code text NOT NULL UNIQUE CHECK (site_code ~ '^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$'),
  location_type public.location_type NOT NULL,
  address_line text,
  district text,
  province text,
  postal_code text CHECK (postal_code IS NULL OR postal_code ~ '^\d{5}$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

### Table: `brand_location_assignments`

```sql
CREATE TABLE public.brand_location_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL REFERENCES public.brands(id),
  location_id uuid NOT NULL REFERENCES public.locations(id),
  is_active boolean NOT NULL DEFAULT true,
  effective_from date NOT NULL,
  effective_until date CHECK (effective_until IS NULL OR effective_until >= effective_from),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Partial unique index: only one active assignment per brand+location
CREATE UNIQUE INDEX brand_location_active_unique
  ON public.brand_location_assignments (brand_id, location_id)
  WHERE is_active = true;
```

### Table: `kitchen_nodes`

```sql
CREATE TABLE public.kitchen_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id),
  node_name text NOT NULL CHECK (char_length(node_name) BETWEEN 1 AND 100),
  node_type public.kitchen_node_type NOT NULL,
  capacity_units integer NOT NULL CHECK (capacity_units > 0),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (location_id, node_name)
);
```

### Table: `cost_centers`

```sql
CREATE TABLE public.cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cost_center_code text NOT NULL UNIQUE CHECK (cost_center_code ~ '^[A-Za-z0-9\-]{4,20}$'),
  cost_center_name text NOT NULL CHECK (char_length(cost_center_name) BETWEEN 1 AND 100),
  entity_type public.cost_center_entity_type NOT NULL,
  entity_id uuid NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

### Table: `profit_centers`

```sql
CREATE TABLE public.profit_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profit_center_code text NOT NULL UNIQUE CHECK (profit_center_code ~ '^[A-Za-z0-9\-]{4,20}$'),
  profit_center_name text NOT NULL CHECK (char_length(profit_center_name) BETWEEN 1 AND 100),
  brand_location_assignment_id uuid NOT NULL REFERENCES public.brand_location_assignments(id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

### Table: `enterprise_audit_log`

```sql
CREATE TABLE public.enterprise_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action_type public.enterprise_audit_action NOT NULL,
  changed_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  performed_by text NOT NULL,
  performed_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent UPDATE and DELETE via trigger
CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'enterprise_audit_log is append-only: % not allowed', TG_OP;
END;
$$;

CREATE TRIGGER enterprise_audit_log_immutable
  BEFORE UPDATE OR DELETE ON public.enterprise_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();
```

### Indexes

```sql
-- Performance indexes for common query patterns
CREATE INDEX idx_brands_company_id ON public.brands(company_id);
CREATE INDEX idx_brands_is_active ON public.brands(is_active);
CREATE INDEX idx_brands_name_search ON public.brands USING gin(brand_name gin_trgm_ops);

CREATE INDEX idx_locations_company_id ON public.locations(company_id);
CREATE INDEX idx_locations_type ON public.locations(location_type);
CREATE INDEX idx_locations_parent ON public.locations(parent_location_id);
CREATE INDEX idx_locations_is_active ON public.locations(is_active);
CREATE INDEX idx_locations_site_code_search ON public.locations USING gin(site_code gin_trgm_ops);
CREATE INDEX idx_locations_name_search ON public.locations USING gin(location_name gin_trgm_ops);

CREATE INDEX idx_kitchen_nodes_location_id ON public.kitchen_nodes(location_id);
CREATE INDEX idx_kitchen_nodes_type ON public.kitchen_nodes(node_type);
CREATE INDEX idx_kitchen_nodes_sort ON public.kitchen_nodes(location_id, sort_order, node_name);

CREATE INDEX idx_bla_brand_id ON public.brand_location_assignments(brand_id);
CREATE INDEX idx_bla_location_id ON public.brand_location_assignments(location_id);
CREATE INDEX idx_bla_is_active ON public.brand_location_assignments(is_active);

CREATE INDEX idx_cost_centers_entity ON public.cost_centers(entity_type, entity_id);
CREATE INDEX idx_profit_centers_bla ON public.profit_centers(brand_location_assignment_id);

CREATE INDEX idx_audit_entity ON public.enterprise_audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_performed_at ON public.enterprise_audit_log(performed_at);
CREATE INDEX idx_audit_performed_by ON public.enterprise_audit_log(performed_by);
```

### RLS Policies

```sql
-- Helper: governance role check for enterprise structure
-- Reuses existing public.is_governance_role() but for A1 specifically
-- admin, operations, finance, executive_owner can read/write everything
CREATE OR REPLACE FUNCTION public.is_enterprise_governance_role()
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT public.has_any_app_role(ARRAY['admin', 'operations', 'finance', 'executive_owner']);
$$;

-- Companies: governance read/write
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

CREATE POLICY companies_governance_select ON public.companies
  FOR SELECT TO authenticated
  USING (public.is_enterprise_governance_role());

CREATE POLICY companies_governance_insert ON public.companies
  FOR INSERT TO authenticated
  WITH CHECK (public.is_enterprise_governance_role());

CREATE POLICY companies_governance_update ON public.companies
  FOR UPDATE TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

-- Brands: governance full access
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;

CREATE POLICY brands_governance_all ON public.brands
  FOR ALL TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

-- Locations: governance full, branch read (site-scoped)
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY locations_governance_all ON public.locations
  FOR ALL TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

CREATE POLICY locations_branch_read ON public.locations
  FOR SELECT TO authenticated
  USING (
    public.has_any_app_role(ARRAY['branch_manager', 'branch_operator'])
    AND public.has_site_access(locations.site_code)
  );

-- Kitchen Nodes: governance full, branch read (via location site_code)
ALTER TABLE public.kitchen_nodes ENABLE ROW LEVEL SECURITY;

CREATE POLICY kitchen_nodes_governance_all ON public.kitchen_nodes
  FOR ALL TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

CREATE POLICY kitchen_nodes_branch_read ON public.kitchen_nodes
  FOR SELECT TO authenticated
  USING (
    public.has_any_app_role(ARRAY['branch_manager', 'branch_operator'])
    AND EXISTS (
      SELECT 1 FROM public.locations l
      WHERE l.id = kitchen_nodes.location_id
        AND public.has_site_access(l.site_code)
    )
  );

-- Brand Location Assignments: governance full, branch_manager read (site-scoped)
ALTER TABLE public.brand_location_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY bla_governance_all ON public.brand_location_assignments
  FOR ALL TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

CREATE POLICY bla_branch_manager_read ON public.brand_location_assignments
  FOR SELECT TO authenticated
  USING (
    public.has_any_app_role(ARRAY['branch_manager'])
    AND EXISTS (
      SELECT 1 FROM public.locations l
      WHERE l.id = brand_location_assignments.location_id
        AND public.has_site_access(l.site_code)
    )
  );

-- Cost Centers: governance only
ALTER TABLE public.cost_centers ENABLE ROW LEVEL SECURITY;

CREATE POLICY cost_centers_governance_all ON public.cost_centers
  FOR ALL TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

-- Profit Centers: governance only
ALTER TABLE public.profit_centers ENABLE ROW LEVEL SECURITY;

CREATE POLICY profit_centers_governance_all ON public.profit_centers
  FOR ALL TO authenticated
  USING (public.is_enterprise_governance_role())
  WITH CHECK (public.is_enterprise_governance_role());

-- Enterprise Audit Log: governance read, branch read (scoped)
ALTER TABLE public.enterprise_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY audit_governance_read ON public.enterprise_audit_log
  FOR SELECT TO authenticated
  USING (public.is_enterprise_governance_role());

CREATE POLICY audit_branch_read ON public.enterprise_audit_log
  FOR SELECT TO authenticated
  USING (
    public.has_any_app_role(ARRAY['branch_manager', 'branch_operator'])
    AND (
      (entity_type = 'location' AND EXISTS (
        SELECT 1 FROM public.locations l WHERE l.id = enterprise_audit_log.entity_id
          AND public.has_site_access(l.site_code)
      ))
      OR (entity_type = 'kitchen_node' AND EXISTS (
        SELECT 1 FROM public.kitchen_nodes kn
        JOIN public.locations l ON l.id = kn.location_id
        WHERE kn.id = enterprise_audit_log.entity_id
          AND public.has_site_access(l.site_code)
      ))
      OR (entity_type = 'brand_location_assignment' AND EXISTS (
        SELECT 1 FROM public.brand_location_assignments bla
        JOIN public.locations l ON l.id = bla.location_id
        WHERE bla.id = enterprise_audit_log.entity_id
          AND public.has_site_access(l.site_code)
      ))
    )
  );

-- Audit log: INSERT only via service_role or trigger (no direct client insert)
CREATE POLICY audit_insert_service ON public.enterprise_audit_log
  FOR INSERT TO service_role
  WITH CHECK (true);
```

### Key RPC Implementations

#### `deactivate_company`

```sql
CREATE OR REPLACE FUNCTION public.deactivate_company(p_company_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_active_brand_count integer;
  v_actor text := public.resolve_actor('system');
BEGIN
  IF NOT public.is_enterprise_governance_role() THEN
    RAISE EXCEPTION 'permission denied: governance role required';
  END IF;

  SELECT count(*) INTO v_active_brand_count
  FROM public.brands WHERE company_id = p_company_id AND is_active = true;

  IF v_active_brand_count > 0 THEN
    RAISE EXCEPTION 'cannot deactivate company with % active brand(s) — deactivate brands first', v_active_brand_count;
  END IF;

  UPDATE public.companies SET is_active = false, updated_at = now()
  WHERE id = p_company_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'company % not found or already inactive', p_company_id;
  END IF;

  INSERT INTO public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  VALUES ('company', p_company_id, 'deactivated', '{"is_active": {"old": true, "new": false}}'::jsonb, v_actor);

  RETURN p_company_id;
END;
$$;
```

#### `deactivate_location` (cascading)

```sql
CREATE OR REPLACE FUNCTION public.deactivate_location(p_location_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor text := public.resolve_actor('system');
  v_site_code text;
BEGIN
  IF NOT public.is_enterprise_governance_role() THEN
    RAISE EXCEPTION 'permission denied: governance role required';
  END IF;

  SELECT site_code INTO v_site_code
  FROM public.locations WHERE id = p_location_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'location % not found or already inactive', p_location_id;
  END IF;

  -- Deactivate the location
  UPDATE public.locations SET is_active = false, updated_at = now() WHERE id = p_location_id;

  -- Cascade: deactivate brand_location_assignments
  UPDATE public.brand_location_assignments SET is_active = false, updated_at = now()
  WHERE location_id = p_location_id AND is_active = true;

  -- Cascade: deactivate kitchen_nodes
  UPDATE public.kitchen_nodes SET is_active = false, updated_at = now()
  WHERE location_id = p_location_id AND is_active = true;

  -- Cascade: deactivate associated cost_centers
  UPDATE public.cost_centers SET is_active = false, updated_at = now()
  WHERE entity_type = 'location' AND entity_id = p_location_id AND is_active = true;

  UPDATE public.cost_centers SET is_active = false, updated_at = now()
  WHERE entity_type = 'kitchen_node' AND entity_id IN (
    SELECT id FROM public.kitchen_nodes WHERE location_id = p_location_id
  ) AND is_active = true;

  -- Cascade: orphan children
  UPDATE public.locations SET parent_location_id = NULL, updated_at = now()
  WHERE parent_location_id = p_location_id;

  -- Cascade: deactivate profit_centers for affected assignments
  UPDATE public.profit_centers SET is_active = false, updated_at = now()
  WHERE brand_location_assignment_id IN (
    SELECT id FROM public.brand_location_assignments WHERE location_id = p_location_id
  ) AND is_active = true;

  INSERT INTO public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  VALUES ('location', p_location_id, 'deactivated',
    jsonb_build_object('is_active', jsonb_build_object('old', true, 'new', false), 'site_code', v_site_code),
    v_actor);

  RETURN p_location_id;
END;
$$;
```

#### `set_location_parent` (hierarchy with cycle/depth check)

```sql
CREATE OR REPLACE FUNCTION public.set_location_parent(
  p_location_id uuid,
  p_parent_location_id uuid
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parent_type public.location_type;
  v_parent_active boolean;
  v_depth integer;
  v_is_circular boolean;
  v_actor text := public.resolve_actor('system');
  v_old_parent uuid;
BEGIN
  IF NOT public.is_enterprise_governance_role() THEN
    RAISE EXCEPTION 'permission denied: governance role required';
  END IF;

  IF p_parent_location_id IS NULL THEN
    SELECT parent_location_id INTO v_old_parent FROM public.locations WHERE id = p_location_id;
    UPDATE public.locations SET parent_location_id = NULL, updated_at = now() WHERE id = p_location_id;
    INSERT INTO public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
    VALUES ('location', p_location_id, 'updated',
      jsonb_build_object('parent_location_id', jsonb_build_object('old', v_old_parent, 'new', null)), v_actor);
    RETURN p_location_id;
  END IF;

  -- Validate parent exists, is active, and has valid type
  SELECT location_type, is_active INTO v_parent_type, v_parent_active
  FROM public.locations WHERE id = p_parent_location_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'parent location % not found', p_parent_location_id;
  END IF;

  IF NOT v_parent_active THEN
    RAISE EXCEPTION 'parent location must be active';
  END IF;

  IF v_parent_type NOT IN ('central_kitchen', 'warehouse', 'hub') THEN
    RAISE EXCEPTION 'parent location must be central_kitchen, warehouse, or hub; got %', v_parent_type;
  END IF;

  -- Check circular reference
  WITH RECURSIVE ancestors AS (
    SELECT parent_location_id FROM public.locations WHERE id = p_parent_location_id
    UNION ALL
    SELECT l.parent_location_id FROM public.locations l
    JOIN ancestors a ON l.id = a.parent_location_id
    WHERE l.parent_location_id IS NOT NULL
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE parent_location_id = p_location_id)
  INTO v_is_circular;

  IF v_is_circular OR p_parent_location_id = p_location_id THEN
    RAISE EXCEPTION 'circular hierarchy not allowed';
  END IF;

  -- Check depth: count levels from proposed parent up to root
  WITH RECURSIVE depth_check AS (
    SELECT p_parent_location_id AS loc_id, 1 AS lvl
    UNION ALL
    SELECT l.parent_location_id, dc.lvl + 1
    FROM public.locations l
    JOIN depth_check dc ON l.id = dc.loc_id
    WHERE l.parent_location_id IS NOT NULL
  )
  SELECT max(lvl) + 1 INTO v_depth FROM depth_check;

  IF v_depth > 5 THEN
    RAISE EXCEPTION 'maximum hierarchy depth of 5 levels exceeded (would be %)', v_depth;
  END IF;

  SELECT parent_location_id INTO v_old_parent FROM public.locations WHERE id = p_location_id;

  UPDATE public.locations
  SET parent_location_id = p_parent_location_id, updated_at = now()
  WHERE id = p_location_id;

  INSERT INTO public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  VALUES ('location', p_location_id, 'updated',
    jsonb_build_object('parent_location_id', jsonb_build_object('old', v_old_parent, 'new', p_parent_location_id)), v_actor);

  RETURN p_location_id;
END;
$$;
```

#### `get_location_hierarchy` (recursive CTE)

```sql
CREATE OR REPLACE FUNCTION public.get_location_hierarchy(p_root_id uuid DEFAULT NULL)
RETURNS TABLE (
  location_id uuid,
  site_code text,
  location_name text,
  location_type public.location_type,
  parent_location_id uuid,
  depth_level integer
)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  WITH RECURSIVE tree AS (
    SELECT l.id, l.site_code, l.location_name, l.location_type, l.parent_location_id, 0 AS depth_level
    FROM public.locations l
    WHERE CASE
      WHEN p_root_id IS NOT NULL THEN l.id = p_root_id
      ELSE l.parent_location_id IS NULL
    END
    AND l.is_active = true

    UNION ALL

    SELECT l.id, l.site_code, l.location_name, l.location_type, l.parent_location_id, t.depth_level + 1
    FROM public.locations l
    JOIN tree t ON l.parent_location_id = t.id
    WHERE l.is_active = true
  )
  SELECT t.id, t.site_code, t.location_name, t.location_type, t.parent_location_id, t.depth_level
  FROM tree t
  ORDER BY t.depth_level, t.location_name;
$$;
```

#### `get_topology_completeness`

```sql
CREATE OR REPLACE FUNCTION public.get_topology_completeness()
RETURNS TABLE (
  location_id uuid,
  site_code text,
  location_name text,
  location_type public.location_type,
  completeness_pct numeric,
  missing_node_types text[]
)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  WITH required_types AS (
    SELECT 'central_kitchen'::public.location_type AS lt, ARRAY['prep_station', 'cook_station', 'assembly_station', 'storage_zone']::text[] AS required
    UNION ALL
    SELECT 'branch_kitchen'::public.location_type, ARRAY['prep_station', 'cook_station', 'assembly_station']::text[]
  ),
  location_nodes AS (
    SELECT l.id, l.site_code, l.location_name, l.location_type,
      array_agg(DISTINCT kn.node_type::text) FILTER (WHERE kn.id IS NOT NULL AND kn.is_active) AS present_types
    FROM public.locations l
    LEFT JOIN public.kitchen_nodes kn ON kn.location_id = l.id
    WHERE l.is_active = true
      AND l.location_type IN ('central_kitchen', 'branch_kitchen')
    GROUP BY l.id, l.site_code, l.location_name, l.location_type
  )
  SELECT
    ln.id,
    ln.site_code,
    ln.location_name,
    ln.location_type,
    ROUND(
      (SELECT count(*) FROM unnest(COALESCE(ln.present_types, ARRAY[]::text[])) pt
       WHERE pt = ANY(rt.required))::numeric
      / array_length(rt.required, 1)::numeric * 100, 1
    ) AS completeness_pct,
    (SELECT array_agg(r) FROM unnest(rt.required) r
     WHERE r != ALL(COALESCE(ln.present_types, ARRAY[]::text[]))) AS missing_node_types
  FROM location_nodes ln
  JOIN required_types rt ON rt.lt = ln.location_type
  ORDER BY completeness_pct ASC, ln.location_name;
$$;
```

#### `get_active_site_codes` (C12 export)

```sql
CREATE OR REPLACE FUNCTION public.get_active_site_codes()
RETURNS TABLE (
  site_code text,
  company_id uuid,
  location_type public.location_type
)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT l.site_code, l.company_id, l.location_type
  FROM public.locations l
  WHERE l.is_active = true
  ORDER BY l.site_code;
$$;
```

### TypeScript Types

```typescript
// src/features/enterprise-structure/types/enterprise.ts

export type LocationType = 'central_kitchen' | 'branch_kitchen' | 'warehouse' | 'hub';
export type KitchenNodeType = 'prep_station' | 'cook_station' | 'assembly_station' | 'wash_station' | 'storage_zone';
export type CostCenterEntityType = 'location' | 'kitchen_node';
export type AuditActionType = 'created' | 'updated' | 'deactivated';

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

// Pagination
export interface PaginatedResponse<T> {
  data: T[];
  total_count: number;
  page: number;
  page_size: number;
}

// Form input types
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
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Company creation produces valid record

*For any* valid company input (company_name 1–200 characters, tax_id matching 13-digit format, valid contact_email), creating a company SHALL produce a record with a non-null UUID, is_active = true, and created_at timestamp equal to or after the time of invocation.

**Validates: Requirements 1.1**

### Property 2: tax_id uniqueness enforcement

*For any* two company creation attempts with the same tax_id value, the second attempt SHALL be rejected with an error, regardless of other field values.

**Validates: Requirements 1.2**

### Property 3: Company deactivation blocked by active brands

*For any* Company that has at least one Brand with is_active = true, attempting to deactivate that Company SHALL be rejected with an error indicating active brands must be deactivated first.

**Validates: Requirements 1.5**

### Property 4: brand_code uniqueness within company

*For any* Company and brand_code, creating two Brands with the same brand_code under the same company_id SHALL fail on the second attempt; however, the same brand_code under a different company_id SHALL succeed.

**Validates: Requirements 2.2**

### Property 5: Inactive parent rejection

*For any* Brand or Location creation referencing a company_id that does not exist or has is_active = false, the creation SHALL be rejected with an error indicating invalid or inactive parent.

**Validates: Requirements 2.3, 3.3**

### Property 6: Brand deactivation cascades to assignments

*For any* Brand with N active Brand_Location_Assignments (N ≥ 0), deactivating the Brand SHALL result in all N assignments having is_active = false.

**Validates: Requirements 2.4**

### Property 7: Brand list sorted and paginated

*For any* set of brands and page_size between 1 and 100, the returned list SHALL be sorted by brand_name ascending and contain at most page_size items, with total_count reflecting the full filtered count.

**Validates: Requirements 2.5, 9.4**

### Property 8: site_code global uniqueness

*For any* two Location creation attempts with the same site_code value, the second attempt SHALL be rejected with an error, regardless of other field values.

**Validates: Requirements 3.2**

### Property 9: Immutable fields after creation

*For any* existing Location, attempting to modify site_code or location_type SHALL be rejected, while modifying location_name or address fields SHALL succeed.

**Validates: Requirements 3.4**

### Property 10: Deactivation cascade completeness

*For any* Location that is deactivated, ALL of the following SHALL also be set to is_active = false: (a) Brand_Location_Assignments referencing that location, (b) Kitchen_Nodes at that location, (c) Cost_Centers attached to that location or its kitchen nodes, (d) Profit_Centers attached to affected assignments. Additionally, direct child locations SHALL have parent_location_id set to null.

**Validates: Requirements 3.5, 6.5, 7.5, 7.6**

### Property 11: Postal code validation

*For any* string that is exactly 5 digits, postal_code validation SHALL pass. *For any* string that is not exactly 5 digits (including null, which is allowed), non-null values SHALL be rejected.

**Validates: Requirements 3.6**

### Property 12: Active assignment uniqueness per brand+location

*For any* (brand_id, location_id) pair that already has an active Brand_Location_Assignment, creating another active assignment for the same pair SHALL be rejected.

**Validates: Requirements 4.2**

### Property 13: Assignment rejects inactive brand or location

*For any* Brand_Location_Assignment creation where either the brand_id references an inactive Brand OR the location_id references an inactive Location, the creation SHALL be rejected.

**Validates: Requirements 4.3**

### Property 14: effective_until date ordering

*For any* Brand_Location_Assignment where effective_until is provided and effective_until < effective_from, the creation SHALL be rejected. When effective_until >= effective_from or is null, it SHALL succeed.

**Validates: Requirements 4.5**

### Property 15: Kitchen node location type constraint

*For any* kitchen node creation, if the referenced Location has location_type = central_kitchen or branch_kitchen, creation SHALL succeed; if location_type = warehouse or hub, creation SHALL be rejected.

**Validates: Requirements 5.1, 5.2**

### Property 16: Kitchen node name uniqueness per location

*For any* Location and node_name, creating two Kitchen_Nodes with the same (location_id, node_name) combination SHALL fail on the second attempt.

**Validates: Requirements 5.3**

### Property 17: Kitchen node sort order

*For any* set of Kitchen_Nodes at a Location, querying them SHALL return results sorted by sort_order ascending, then node_name ascending as tiebreaker.

**Validates: Requirements 5.4**

### Property 18: Topology completeness computation

*For any* kitchen-type Location (central_kitchen requires prep_station, cook_station, assembly_station, storage_zone; branch_kitchen requires prep_station, cook_station, assembly_station), the computed Topology_Completeness percentage SHALL equal (count of distinct present required node_types with at least one active node / count of total required node_types) × 100.

**Validates: Requirements 5.6**

### Property 19: Circular hierarchy prevention

*For any* Location hierarchy, setting a Location's parent_location_id to itself or to any of its descendants SHALL be rejected with a circular hierarchy error.

**Validates: Requirements 6.2**

### Property 20: Maximum hierarchy depth

*For any* Location hierarchy, setting parent_location_id such that the resulting depth exceeds 5 levels SHALL be rejected with a maximum depth exceeded error.

**Validates: Requirements 6.3**

### Property 21: Hierarchy query correctness

*For any* location hierarchy, the recursive query SHALL return all active nodes with correct depth_level values where root nodes have depth_level = 0 and each child's depth_level equals parent's depth_level + 1.

**Validates: Requirements 6.4**

### Property 22: List query filter correctness

*For any* list query with filter parameters (company_id, location_type, is_active, text search, node_type, etc.), ALL returned results SHALL match every specified filter criterion. No result that violates any filter SHALL be included.

**Validates: Requirements 9.1, 9.2, 9.3**

### Property 23: KPI mathematical correctness

*For any* set of active enterprise entities, the computed KPIs SHALL satisfy: active_brands_count = count of brands with is_active=true; active_locations_by_type = correct grouping; overall_topology_completeness_pct = (locations at 100% / total kitchen-type locations) × 100; avg_brands_per_location = active_assignments_count / distinct active locations with assignments.

**Validates: Requirements 10.1, 10.3**

### Property 24: Branch role KPI scoping

*For any* user with Branch_Role and site_codes = S, the returned KPIs SHALL be computed only from Locations where site_code ∈ S, and their associated entities.

**Validates: Requirements 10.5**

### Property 25: Audit entry on every mutation

*For any* create, update, or deactivate operation on any enterprise structure entity (Company, Brand, Location, Kitchen_Node, Brand_Location_Assignment, Cost_Center, Profit_Center), an audit entry SHALL be created containing the correct entity_type, entity_id, action_type, changed_fields (JSON diff), performed_by (from JWT), and performed_at (UTC timestamp).

**Validates: Requirements 11.1**

### Property 26: Audit table immutability

*For any* existing audit entry in enterprise_audit_log, attempting to UPDATE or DELETE that entry SHALL be rejected.

**Validates: Requirements 11.2**

### Property 27: Audit trail filter correctness

*For any* audit query with filters (entity_type, entity_id, action_type, performed_by, date range), ALL returned entries SHALL match every specified filter criterion.

**Validates: Requirements 11.3**

### Property 28: Governance role full access

*For any* user with a governance role (admin, operations, finance, executive_owner) and any enterprise structure record, SELECT operations SHALL succeed and return the record; INSERT/UPDATE operations on valid data SHALL succeed.

**Validates: Requirements 8.1**

### Property 29: Non-governance write denied

*For any* user without a governance role (branch_manager, branch_operator, or any other role), attempting to create, update, or deactivate any enterprise structure record SHALL be rejected with a permission denied error.

**Validates: Requirements 8.5**

### Property 30: Branch site-scoped read access

*For any* branch_manager user with site_codes = S, querying Locations SHALL return only records where site_code ∈ S; querying Kitchen_Nodes SHALL return only nodes at locations with site_code ∈ S; querying Brand_Location_Assignments SHALL return only assignments for locations with site_code ∈ S. For branch_operator users, Brand_Location_Assignments SHALL NOT be visible.

**Validates: Requirements 8.2, 8.3**

## Error Handling

### Database Layer Errors

| Error Condition | Response | HTTP Status |
|---|---|---|
| Uniqueness violation (tax_id, site_code, brand_code, etc.) | `{ "error": "duplicate_key", "detail": "X already exists" }` | 409 Conflict |
| Foreign key violation (invalid company_id, etc.) | `{ "error": "invalid_reference", "detail": "referenced entity not found" }` | 422 Unprocessable |
| Check constraint violation (invalid format, range) | `{ "error": "validation_error", "detail": "field X failed validation: Y" }` | 422 Unprocessable |
| RLS policy denial | `{ "error": "forbidden", "detail": "insufficient permissions" }` | 403 Forbidden |
| Circular hierarchy detection | `{ "error": "circular_hierarchy", "detail": "circular hierarchy not allowed" }` | 422 Unprocessable |
| Max depth exceeded | `{ "error": "max_depth_exceeded", "detail": "maximum hierarchy depth of 5 levels exceeded" }` | 422 Unprocessable |
| Business rule violation (active brands prevent deactivation) | `{ "error": "business_rule", "detail": "cannot deactivate company with active brands" }` | 409 Conflict |

### Client-Side Error Handling

- Zod schema validation on forms before submission (immediate feedback)
- React Query error boundaries for unexpected failures
- Toast notifications for user-facing errors with Thai language support
- Retry logic disabled for 4xx errors, enabled for 5xx/network errors

### Audit Trail for Errors

- Failed mutation attempts that reach the RPC layer are NOT audited (permission denied = no record)
- Successful mutations always produce an audit entry
- RPC exceptions are logged server-side via Supabase Edge Function error logs

## Testing Strategy

### Property-Based Testing (PBT)

This feature is suitable for property-based testing because:
- Core logic involves **pure validation functions** (site_code format, tax_id format, postal_code)
- **Uniqueness constraints** are universal properties across all inputs
- **Cascade logic** has clear invariants (all children deactivated)
- **Topology completeness computation** is a pure function with varied inputs
- **Hierarchy operations** (cycle detection, depth check) have well-defined mathematical properties

**Library**: [fast-check](https://github.com/dubzzz/fast-check) (TypeScript PBT library)

**Configuration**: Minimum 100 iterations per property test

**Tag format**: `Feature: enterprise-structure-topology, Property {N}: {title}`

### Unit Tests (Example-Based)

Focus on:
- Specific edge cases (empty strings, boundary lengths, null handling)
- Integration points between RPCs (e.g., deactivation triggers)
- Error message correctness
- TypeScript type validation with Zod schemas

### Integration Tests

Focus on:
- RLS policy enforcement with real JWT tokens (multiple role scenarios)
- Cascade operations across multiple tables
- Performance benchmarks (query response < 2s for specified dataset sizes)
- KPI refresh timing (< 5 seconds after mutation)

### Test Organization

```
src/features/enterprise-structure/
├── __tests__/
│   ├── properties/
│   │   ├── company.property.test.ts
│   │   ├── brand.property.test.ts
│   │   ├── location.property.test.ts
│   │   ├── kitchenNode.property.test.ts
│   │   ├── assignment.property.test.ts
│   │   ├── hierarchy.property.test.ts
│   │   ├── topologyCompleteness.property.test.ts
│   │   ├── filtering.property.test.ts
│   │   └── audit.property.test.ts
│   ├── unit/
│   │   ├── siteCodeValidator.test.ts
│   │   ├── taxIdValidator.test.ts
│   │   ├── companySchema.test.ts
│   │   ├── brandSchema.test.ts
│   │   └── locationSchema.test.ts
│   └── integration/
│       ├── rls-policies.integration.test.ts
│       ├── cascade-operations.integration.test.ts
│       ├── performance.integration.test.ts
│       └── kpi-refresh.integration.test.ts
```
