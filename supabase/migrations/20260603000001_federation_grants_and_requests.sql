-- Security & Access Federation (Module C12) — Access Grants & Grant Requests
-- Creates the access_grants table (the single unit that projects to app_metadata)
-- and the grant_requests table (separation-of-duties request workflow).
-- Reuses existing helper public.set_updated_at() — does NOT redefine it.
-- Applies after 20260603000000 (enums, app_roles, capability_matrix).

-- =============================================================================
-- Table: access_grants
-- =============================================================================

create table public.access_grants (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references auth.users(id),
  role_key text not null references public.app_roles(role_key),
  site_code text,
  status public.grant_status not null default 'active',
  revocation_review_flag boolean not null default false,
  granted_by text not null,
  granted_at timestamptz not null default timezone('utc', now()),
  revoked_by text,
  revoked_at timestamptz,
  source_request_id uuid,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint access_grants_revoked_fields check (
    (status = 'active' and revoked_by is null and revoked_at is null)
    or (status = 'revoked' and revoked_by is not null and revoked_at is not null)
  )
);

create trigger access_grants_set_updated_at
  before update on public.access_grants
  for each row execute function public.set_updated_at();

-- One active grant per (principal_id, role_key, site_code), with site_code nullable
-- for non-branch roles. coalesce normalizes null so governance/security roles
-- get a single active row per (principal, role).
create unique index access_grants_active_unique
  on public.access_grants (principal_id, role_key, coalesce(site_code, ''))
  where status = 'active';

create index idx_access_grants_principal on public.access_grants(principal_id);
create index idx_access_grants_role on public.access_grants(role_key);
create index idx_access_grants_site on public.access_grants(site_code);
create index idx_access_grants_status on public.access_grants(status);
create index idx_access_grants_review_flag on public.access_grants(revocation_review_flag) where revocation_review_flag = true;

-- =============================================================================
-- Table: grant_requests
-- =============================================================================

create table public.grant_requests (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references auth.users(id),
  role_key text not null references public.app_roles(role_key),
  site_code text,
  status public.grant_request_status not null default 'pending',
  requested_by text not null,
  requested_at timestamptz not null default timezone('utc', now()),
  decided_by text,
  decided_at timestamptz,
  resulting_grant_id uuid references public.access_grants(id),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint grant_requests_decision_fields check (
    (status = 'pending' and decided_by is null and decided_at is null)
    or (status in ('approved','rejected') and decided_by is not null and decided_at is not null)
  ),
  constraint grant_requests_approved_has_grant check (
    status <> 'approved' or resulting_grant_id is not null
  )
);

create trigger grant_requests_set_updated_at
  before update on public.grant_requests
  for each row execute function public.set_updated_at();

create index idx_grant_requests_principal on public.grant_requests(principal_id);
create index idx_grant_requests_status on public.grant_requests(status);
