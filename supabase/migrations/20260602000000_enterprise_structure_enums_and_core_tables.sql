-- Enterprise Structure & Topology (Module A1) — Enums and Core Tables
-- Creates enum types and core entity tables: companies, brands, locations
-- Does NOT include RLS policies or indexes (separate migrations)

-- =============================================================================
-- Enum Types
-- =============================================================================

create type public.location_type as enum (
  'central_kitchen',
  'branch_kitchen',
  'warehouse',
  'hub'
);

create type public.kitchen_node_type as enum (
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone'
);

create type public.enterprise_audit_action as enum (
  'created',
  'updated',
  'deactivated'
);

create type public.cost_center_entity_type as enum (
  'location',
  'kitchen_node'
);

-- =============================================================================
-- Table: companies
-- =============================================================================

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  company_name text not null
    constraint companies_name_length check (char_length(company_name) between 1 and 200),
  tax_id text not null unique
    constraint companies_tax_id_format check (tax_id ~ '^\d{13}$'),
  contact_email text not null
    constraint companies_contact_email_format check (contact_email ~ '^[^@]+@[^@]+\.[^@]+$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_companies_set_updated_at
before update on public.companies
for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: brands
-- =============================================================================

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  brand_name text not null
    constraint brands_name_length check (char_length(brand_name) between 1 and 100),
  brand_code text not null
    constraint brands_code_format check (brand_code ~ '^[A-Z0-9]{3,10}$'),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint brands_company_code_unique unique (company_id, brand_code)
);

create trigger trg_brands_set_updated_at
before update on public.brands
for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: locations
-- =============================================================================

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  parent_location_id uuid references public.locations(id),
  location_name text not null
    constraint locations_name_length check (char_length(location_name) between 1 and 200),
  site_code text not null unique
    constraint locations_site_code_format check (site_code ~ '^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$'),
  location_type public.location_type not null,
  address_line text,
  district text,
  province text,
  postal_code text
    constraint locations_postal_code_format check (postal_code is null or postal_code ~ '^\d{5}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_locations_set_updated_at
before update on public.locations
for each row execute function public.set_updated_at();
