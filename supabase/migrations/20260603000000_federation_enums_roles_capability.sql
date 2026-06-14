-- Security & Access Federation (Module C12) — Enums, Roles, Capability Matrix, Access Helpers
-- Creates C12 enum types, the app_roles registry (+ seed), the capability_matrix table,
-- and the C12-specific access-control helper functions.
-- Reuses existing helpers (public.set_updated_at, public.has_any_app_role) — does NOT redefine them.
-- Applies after A1 (20260602000000+) because C12 builds on the same conventions and auth model.

-- =============================================================================
-- Enum Types
-- =============================================================================

create type public.role_category as enum ('governance', 'branch', 'security');

create type public.permission_level as enum ('none', 'read', 'write');

create type public.resource_class as enum (
  'enterprise_structure',
  'knowledge_package',
  'production_batch',
  'release_projection',
  'audit_event',
  'access_grant'
);

create type public.grant_status as enum ('active', 'revoked');

create type public.grant_request_status as enum ('pending', 'approved', 'rejected');

create type public.access_review_status as enum ('open', 'overdue', 'completed');

create type public.access_review_decision as enum ('certified', 'revoked');

create type public.federation_event_type as enum (
  'grant_requested',
  'grant_approved',
  'grant_rejected',
  'grant_created',
  'grant_revoked',
  'grant_reactivated',
  'capability_changed',
  'review_opened',
  'review_decision_recorded',
  'review_completed',
  'projection_recomputed',
  'projection_failed',
  'site_flagged_for_review'
);

-- =============================================================================
-- Table: app_roles
-- =============================================================================

create table public.app_roles (
  role_key text primary key
    check (role_key in ('admin','operations','finance','executive_owner','branch_manager','branch_operator','security_admin')),
  role_category public.role_category not null,
  display_name text not null check (char_length(display_name) between 1 and 100),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint app_roles_category_alignment check (
    (role_key in ('admin','operations','finance','executive_owner') and role_category = 'governance')
    or (role_key in ('branch_manager','branch_operator') and role_category = 'branch')
    or (role_key = 'security_admin' and role_category = 'security')
  )
);

create trigger app_roles_set_updated_at
  before update on public.app_roles
  for each row execute function public.set_updated_at();

-- Seed the seven roles aligned with the existing auth model (Req 1.6).
insert into public.app_roles (role_key, role_category, display_name, is_active) values
  ('admin',            'governance', 'Administrator',     true),
  ('operations',       'governance', 'Operations',        true),
  ('finance',          'governance', 'Finance',           true),
  ('executive_owner',  'governance', 'Executive Owner',   true),
  ('branch_manager',   'branch',     'Branch Manager',    true),
  ('branch_operator',  'branch',     'Branch Operator',   true),
  ('security_admin',   'security',   'Security Admin',    true);

-- =============================================================================
-- Table: capability_matrix
-- =============================================================================

create table public.capability_matrix (
  id uuid primary key default gen_random_uuid(),
  role_key text not null references public.app_roles(role_key),
  resource_class public.resource_class not null,
  permission_level public.permission_level not null default 'none',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint capability_matrix_role_resource_unique unique (role_key, resource_class)
);

create trigger capability_matrix_set_updated_at
  before update on public.capability_matrix
  for each row execute function public.set_updated_at();

create index idx_capability_matrix_role on public.capability_matrix(role_key);

-- =============================================================================
-- Access-Control Helpers (C12-specific, built on existing helpers)
-- =============================================================================

-- Caller may manage C12 (create/approve/revoke/review grants, edit matrix).
-- Reuses existing has_any_app_role(); does NOT redefine the auth model.
create or replace function public.is_access_admin()
returns boolean
language sql stable as $$
  select public.has_any_app_role(array['admin', 'security_admin']);
$$;

-- Caller may read C12 governance data without write access:
-- operations, finance, executive_owner (governance roles that are not admin/security_admin).
create or replace function public.is_federation_read_only_governance()
returns boolean
language sql stable as $$
  select public.has_any_app_role(array['operations', 'finance', 'executive_owner'])
    and not public.is_access_admin();
$$;
