# Design Document: Security & Access Federation (Module C12)

## Overview

Module C12 เป็น **centralized access-federation layer** ของ TCCK — governed source of truth ว่า "ผู้ใช้คนใดมี role อะไร ที่ site ใดบ้าง" และเป็นต้นทางที่ projection ออกไปเป็น JWT `app_metadata.roles` / `app_metadata.site_codes` ที่ทุก module ใช้ตัดสิน access ผ่าน RLS

C12 ไม่ได้ "คิด auth model ใหม่" แต่ **บริหารจัดการ claims ที่ codebase ใช้อยู่แล้ว** อย่างมี governance แทนการแก้ `app_metadata` ตรง ๆ แบบ manual:

- จัดการ mapping ระหว่าง `auth.users` ↔ roles ↔ site_codes ผ่าน **Access_Grant** ที่ projection ไปเป็น `app_metadata`
- Validate ทุก site_code กับ A1 ผ่าน `public.get_active_site_codes()` (canonical source — C12 ไม่ถือ site list ของตัวเอง)
- กำหนด App_Role registry + role→permission **Capability_Matrix**
- รองรับ access review / recertification, separation-of-duties, deactivation cascades, append-only audit, และ effective-access resolution

C12 สร้างบน patterns ที่มีอยู่แล้วในโปรเจค (เหมือน A1):

- Helper functions: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()` — **reuse, ไม่ redefine**
- A1 export: `public.get_active_site_codes()` → (site_code, company_id, location_type) — canonical valid sites
- Migration conventions: lowercase SQL, named constraints, `public.` schema, SECURITY DEFINER `set search_path = public`, append-only audit ผ่าน BEFORE UPDATE/DELETE trigger, `set_updated_at` trigger, RLS gated `TO authenticated`

### Key Design Decisions

1. **Grant คือหน่วยพื้นฐานเดียวที่ project**: `app_metadata` เป็น *pure projection* ของ active grants เสมอ — ไม่มี write path อื่นเข้าไปแตะ `app_metadata` โดยตรง ทำให้ RLS ทั่วระบบ consistent กับ C12 เสมอ
2. **A1 เป็น single source ของ site_codes**: ทุกการ validate site_code เรียก `public.get_active_site_codes()` ไม่มี local copy (Req 3.3)
3. **Privileged mutations ผ่าน SECURITY DEFINER เท่านั้น**: re-check caller role ภายใน function + resolve actor จาก JWT ไม่เชื่อ client-supplied actor (Req 11.6)
4. **Separation-of-Duties ที่ data layer**: requester ≠ approver บังคับใน RPC ไม่ใช่แค่ UI (Req 7.2)
5. **Graceful degradation ของ projection**: ถ้า recompute ล้มเหลว ระบบใช้ projection ล่าสุดที่สำเร็จ (stale) + บันทึก audit แทนที่จะ fail ทั้ง operation (Req 4.8)
6. **Append-only audit ผ่าน trigger**: เหมือน A1 — `federation_audit_log` ปฏิเสธ UPDATE/DELETE ที่ระดับ database

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React + TS)"
        UI[Access Federation UI]
        Hooks[React Query Hooks]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated]
        RPC[SECURITY DEFINER RPCs]
        Views[Read Views / RPCs]
    end

    subgraph "Data Layer (PostgreSQL)"
        Tables[C12 Core Tables]
        Triggers[Audit + updated_at Triggers]
        Proj[Projection Cache + auth.users.raw_app_meta_data]
        Constraints[Constraints + Partial Unique Indexes]
    end

    subgraph "External Module (A1)"
        A1[public.get_active_site_codes]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> RPC
    Hooks --> Views
    RLS --> Tables
    RPC --> Tables
    RPC --> Triggers
    RPC --> Proj
    RPC -->|validate site_code| A1
    Views --> Tables
    Tables --> Constraints
```

### Data Flow

1. **Reads (lists/own grants/effective access)**: Client → Supabase SDK → RLS-gated SELECT / SECURITY INVOKER RPC
2. **Privileged writes (grant/revoke/review/capability)**: Client → SECURITY DEFINER RPC → role re-check → validation (incl. A1) → mutation → audit → projection recompute
3. **Projection**: active grants → `recompute_app_metadata_projection(principal)` → writes `auth.users.raw_app_meta_data` + projection cache → audit
4. **Cascades**: user/site deactivation → cascade RPC → revoke/flag grants → recompute affected projections → audit

### Grant Lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: create_grant_request
    pending --> approved: approve_grant_request (approver != requester)
    pending --> rejected: reject_grant_request
    approved --> active: Access_Grant created + projected
    active --> revoked: revoke_grant / review revoked / cascade
    revoked --> [*]
    rejected --> [*]
```

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    APP_ROLES {
        text role_key PK
        role_category role_category
        text display_name
        boolean is_active
    }
    CAPABILITY_MATRIX {
        uuid id PK
        text role_key FK
        resource_class resource_class
        permission_level permission_level
    }
    ACCESS_GRANTS {
        uuid id PK
        uuid principal_id FK
        text role_key FK
        text site_code
        grant_status status
        boolean revocation_review_flag
        text granted_by
        timestamptz granted_at
        text revoked_by
        timestamptz revoked_at
    }
    GRANT_REQUESTS {
        uuid id PK
        uuid principal_id FK
        text role_key FK
        text site_code
        grant_request_status status
        text requested_by
        text decided_by
        uuid resulting_grant_id FK
    }
    ACCESS_REVIEWS {
        uuid id PK
        date review_period_start
        date review_period_due
        access_review_status status
        text created_by
        text completed_by
    }
    ACCESS_REVIEW_DECISIONS {
        uuid id PK
        uuid review_id FK
        uuid grant_id FK
        review_decision decision
        jsonb grant_snapshot
        text reviewed_by
        timestamptz decided_at
    }
    APP_METADATA_PROJECTIONS {
        uuid principal_id PK
        text_array roles
        text_array site_codes
        boolean is_stale
        timestamptz computed_at
    }
    FEDERATION_AUDIT_LOG {
        uuid id PK
        federation_event_type event_type
        uuid principal_id
        text role_key
        text site_code
        text performed_by
        timestamptz performed_at
        jsonb before_state
        jsonb after_state
    }

    APP_ROLES ||--o{ CAPABILITY_MATRIX : defines
    APP_ROLES ||--o{ ACCESS_GRANTS : grants
    APP_ROLES ||--o{ GRANT_REQUESTS : requests
    ACCESS_GRANTS ||--o| GRANT_REQUESTS : produced_by
    ACCESS_GRANTS ||--o{ ACCESS_REVIEW_DECISIONS : reviewed_in
    ACCESS_REVIEWS ||--o{ ACCESS_REVIEW_DECISIONS : contains
    ACCESS_GRANTS ||--o| APP_METADATA_PROJECTIONS : projects_to
```

> `principal_id` references `auth.users(id)`. `site_code` is validated against `public.get_active_site_codes()` at write time rather than via a foreign key (A1 owns the canonical list and lives logically across module boundary).

### API Layer (Supabase RPCs)

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `upsert_capability_entry(...)` | Insert/update a Capability_Matrix entry with branch constraints | admin, security_admin |
| `get_capability_matrix(p_role_key)` | Return permission_level for every Resource_Class (default none) | authenticated (RLS-scoped) |
| `create_grant_request(...)` | Create pending Grant_Request (no grant activated) | admin, security_admin |
| `approve_grant_request(...)` | SoD-checked approval → create active grant + project | admin, security_admin (admin required for governance/security targets) |
| `reject_grant_request(...)` | Reject pending request, no grant created | admin, security_admin |
| `create_access_grant(...)` | Shared primitive: validate + persist active grant + project | admin, security_admin (internal + non-privileged direct) |
| `revoke_grant(...)` | Revoke grant + last-admin guard + recompute projection | admin, security_admin |
| `create_access_review(...)` | Open review + snapshot in-scope active grants | admin, security_admin |
| `submit_review_decision(...)` | Record certified/revoked decision (+ revoke on revoked) | admin, security_admin |
| `complete_access_review(...)` | Close review only when all in-scope grants decided | admin, security_admin |
| `recompute_app_metadata_projection(p_principal_id)` | Recompute projection with graceful degradation | SECURITY DEFINER (internal) |
| `resolve_effective_access()` | Resolve current principal's effective roles + site_codes | authenticated (self) |
| `handle_user_deactivation(p_principal_id)` | Cascade: revoke all grants + empty projection | admin, security_admin / service |
| `handle_site_deactivation(p_site_code, p_auto_revoke)` | Flag (or auto-revoke flagged) grants for inactive site | admin, security_admin / service |
| `list_grants(...)` | Filtered, paginated grant list with email search | admin, security_admin, governance (read) |
| `get_principal_access_summary(p_principal_id)` | Partial-tolerant summary for a principal | admin, security_admin |

### Frontend Layer

```
src/features/security-access-federation/
├── components/
│   ├── AppRoleList.tsx
│   ├── CapabilityMatrixEditor.tsx
│   ├── CapabilityMatrixGrid.tsx
│   ├── GrantRequestForm.tsx
│   ├── GrantRequestList.tsx
│   ├── GrantApprovalPanel.tsx
│   ├── GrantList.tsx
│   ├── GrantFilters.tsx
│   ├── PrincipalAccessSummary.tsx
│   ├── AccessReviewForm.tsx
│   ├── AccessReviewBoard.tsx
│   ├── ReviewDecisionRow.tsx
│   ├── MyAccessPanel.tsx
│   └── FederationAuditViewer.tsx
├── hooks/
│   ├── useAppRoles.ts
│   ├── useCapabilityMatrix.ts
│   ├── useGrantRequests.ts
│   ├── useGrants.ts
│   ├── useGrantMutations.ts
│   ├── useAccessReviews.ts
│   ├── useReviewDecisions.ts
│   ├── useEffectiveAccess.ts
│   ├── usePrincipalAccessSummary.ts
│   └── useFederationAudit.ts
├── schemas/
│   ├── grantSchema.ts
│   ├── grantRequestSchema.ts
│   ├── capabilityEntrySchema.ts
│   ├── accessReviewSchema.ts
│   └── reviewDecisionSchema.ts
├── types/
│   └── federation.ts
└── utils/
    ├── projectionHelpers.ts
    ├── capabilityRules.ts
    └── grantUniqueness.ts
```

## Data Models

### Enum Types

```sql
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

create type public.review_decision as enum ('certified', 'revoked');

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
```

### Table: `app_roles`

```sql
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
```

Seed rows align governance role definitions with the existing auth model (Req 1.6): `admin`, `operations`, `finance`, `executive_owner` are governance; `branch_manager`, `branch_operator` are branch; `security_admin` is security.

### Table: `capability_matrix`

```sql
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
```

Branch-role constraints (Req 1.5) — `access_grant` must be `none`; write only on site-scoped classes; at most `read` on non-site-scoped classes other than `access_grant` — are enforced inside `upsert_capability_entry` (see RPCs), because they depend on `role_category` and on classifying which Resource_Classes are site-scoped.

### Table: `access_grants`

```sql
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
```

`site_code` nullability invariant (branch ⇒ required, non-branch ⇒ null) is enforced in `create_access_grant` (Req 2.1, 2.2) rather than a CHECK, because it requires looking up `role_category` from `app_roles`.

### Table: `grant_requests`

```sql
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
```

### Table: `access_reviews`

```sql
create table public.access_reviews (
  id uuid primary key default gen_random_uuid(),
  review_period_start date not null,
  review_period_due date not null,
  status public.access_review_status not null default 'open',
  created_by text not null,
  completed_by text,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint access_reviews_period_order check (review_period_due > review_period_start),
  constraint access_reviews_completed_fields check (
    (status <> 'completed' and completed_by is null and completed_at is null)
    or (status = 'completed' and completed_by is not null and completed_at is not null)
  )
);

create trigger access_reviews_set_updated_at
  before update on public.access_reviews
  for each row execute function public.set_updated_at();

create index idx_access_reviews_status on public.access_reviews(status);
create index idx_access_reviews_due on public.access_reviews(review_period_due);
```

### Table: `access_review_decisions`

Holds the **snapshot of in-scope grants** (seeded when the review opens) and the decision against each. `decision IS NULL` means undecided — this directly powers the "undecided grants remain" gate (Req 6.4).

```sql
create table public.access_review_decisions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.access_reviews(id),
  grant_id uuid not null references public.access_grants(id),
  grant_snapshot jsonb not null,
  decision public.review_decision,
  reviewed_by text,
  decided_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint access_review_decisions_review_grant_unique unique (review_id, grant_id),
  constraint access_review_decisions_decided_fields check (
    (decision is null and reviewed_by is null and decided_at is null)
    or (decision is not null and reviewed_by is not null and decided_at is not null)
  )
);

create trigger access_review_decisions_set_updated_at
  before update on public.access_review_decisions
  for each row execute function public.set_updated_at();

create index idx_review_decisions_review on public.access_review_decisions(review_id);
create index idx_review_decisions_grant on public.access_review_decisions(grant_id);
create index idx_review_decisions_undecided on public.access_review_decisions(review_id) where decision is null;
```

### Table: `app_metadata_projections` (projection cache)

Supporting table that stores the **last successfully computed projection** per principal. It enables graceful degradation (Req 4.8): if a recompute fails, the previous row remains and is marked stale, while `auth.users.raw_app_meta_data` keeps the last good value.

```sql
create table public.app_metadata_projections (
  principal_id uuid primary key references auth.users(id),
  roles text[] not null default '{}',
  site_codes text[] not null default '{}',
  is_stale boolean not null default false,
  computed_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger app_metadata_projections_set_updated_at
  before update on public.app_metadata_projections
  for each row execute function public.set_updated_at();
```

### Table: `federation_audit_log`

```sql
create table public.federation_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.federation_event_type not null,
  principal_id uuid,
  role_key text,
  site_code text,
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,
  after_state jsonb,
  detail jsonb not null default '{}'::jsonb
);

-- Append-only: reject UPDATE and DELETE (mirrors A1 enterprise_audit_log)
create or replace function public.prevent_federation_audit_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'federation_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger federation_audit_log_immutable
  before update or delete on public.federation_audit_log
  for each row execute function public.prevent_federation_audit_mutation();

create index idx_fed_audit_event_type on public.federation_audit_log(event_type);
create index idx_fed_audit_principal on public.federation_audit_log(principal_id);
create index idx_fed_audit_role on public.federation_audit_log(role_key);
create index idx_fed_audit_site on public.federation_audit_log(site_code);
create index idx_fed_audit_performed_by on public.federation_audit_log(performed_by);
create index idx_fed_audit_performed_at on public.federation_audit_log(performed_at);
```

Retention (Req 9.4): entries are retained ≥ 3 years; no automated deletion is implemented (append-only + immutability trigger guarantees no premature loss). Any future archival job must copy, never delete within the retention window.

### Access-Control Helpers (C12-specific, built on existing helpers)

```sql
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
```

These compose with the existing `public.is_governance_role()`, `public.has_any_app_role()`, `public.has_site_access()`, and `public.resolve_actor()` — none of which are redefined by C12 (Req 11.5).

## App Metadata Projection Mechanism

### Goal

`app_metadata.roles` and `app_metadata.site_codes` must be a faithful projection of a principal's **active** grants so that the existing `public.current_app_roles()` and `public.current_site_codes()` (which read `auth.jwt() -> 'app_metadata' -> 'roles' | 'site_codes'`) stay consistent with C12 (Req 4.2, 4.3, 4.6).

### Supabase specifics

`app_metadata` claims are sourced from `auth.users.raw_app_meta_data`. A normal `authenticated` client cannot write `auth.users`. Two supported mechanisms:

1. **Admin API** (`supabase.auth.admin.updateUserById(id, { app_metadata })`) from a trusted server context using the service role key — never from the browser.
2. **SECURITY DEFINER SQL function** owned by a role privileged on `auth.users`, updating `raw_app_meta_data` directly.

C12 uses mechanism (2) so projection is transactional with the grant mutation and auditable in the same database. The function is owned by the migration/superuser role and granted execute only where needed; it is **not** exposed to anon.

> Note: changes to `raw_app_meta_data` take effect on the user's next token refresh / new session. Existing JWTs remain valid until refresh — this is documented behavior, and Effective Access resolution (below) is the authoritative real-time view for any decision that cannot tolerate token lag.

### Projection function (with graceful degradation — Req 4.8)

```sql
create or replace function public.recompute_app_metadata_projection(p_principal_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_roles text[];
  v_site_codes text[];
  v_actor text := public.resolve_actor('system');
begin
  -- Compute target projection from ACTIVE grants only (Req 4.2, 4.3, 4.4, 4.7).
  select coalesce(array_agg(distinct g.role_key), '{}')
    into v_roles
  from public.access_grants g
  where g.principal_id = p_principal_id and g.status = 'active';

  select coalesce(array_agg(distinct g.site_code), '{}')
    into v_site_codes
  from public.access_grants g
  join public.app_roles r on r.role_key = g.role_key
  where g.principal_id = p_principal_id
    and g.status = 'active'
    and r.role_category = 'branch'        -- only branch grants contribute site_codes (Req 4.7)
    and g.site_code is not null;

  -- Write the projection into auth.users.raw_app_meta_data (Req 4.6).
  update auth.users u
  set raw_app_meta_data =
    coalesce(u.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('roles', to_jsonb(v_roles), 'site_codes', to_jsonb(v_site_codes))
  where u.id = p_principal_id;

  -- Persist last-good projection cache.
  insert into public.app_metadata_projections (principal_id, roles, site_codes, is_stale, computed_at)
  values (p_principal_id, v_roles, v_site_codes, false, timezone('utc', now()))
  on conflict (principal_id) do update
    set roles = excluded.roles,
        site_codes = excluded.site_codes,
        is_stale = false,
        computed_at = excluded.computed_at;

  -- Audit success (Req 4.5).
  insert into public.federation_audit_log (event_type, principal_id, performed_by, after_state)
  values ('projection_recomputed', p_principal_id, v_actor,
    jsonb_build_object('roles', to_jsonb(v_roles), 'site_codes', to_jsonb(v_site_codes)));

exception when others then
  -- Graceful degradation (Req 4.8): keep last successful projection, mark stale, audit failure.
  -- This block does NOT re-raise, so the caller's grant mutation can still commit
  -- with the previous (stale) app_metadata intact.
  update public.app_metadata_projections
    set is_stale = true, updated_at = timezone('utc', now())
  where principal_id = p_principal_id;

  insert into public.federation_audit_log (event_type, principal_id, performed_by, detail)
  values ('projection_failed', p_principal_id, v_actor,
    jsonb_build_object('error', sqlerrm, 'sqlstate', sqlstate));
end;
$$;
```

### Recompute triggering

`recompute_app_metadata_projection(principal)` is invoked by every RPC that changes the active grant set for a principal (Req 4.1):

- `create_access_grant` / `approve_grant_request` (grant created/reactivated)
- `revoke_grant`
- `submit_review_decision` when decision = revoked
- `handle_user_deactivation` (→ empty roles/site_codes)
- `handle_site_deactivation` (auto-revoke path) for each affected principal

It is intentionally a no-trigger, RPC-driven recompute so that projection is part of the same transaction and audit context as the mutation.

## RLS Policies

All policies are gated `to authenticated` and reuse the existing helpers (Req 11.5). No client path uses `service_role`.

```sql
-- app_roles: read for any authenticated user; write only for access admins.
alter table public.app_roles enable row level security;

create policy app_roles_read ON public.app_roles
  for select to authenticated using (true);

create policy app_roles_admin_write on public.app_roles
  for all to authenticated
  using (public.is_access_admin())
  with check (public.is_access_admin());

-- capability_matrix: read for authenticated; write only for access admins.
alter table public.capability_matrix enable row level security;

create policy capability_read on public.capability_matrix
  for select to authenticated using (true);

create policy capability_admin_write on public.capability_matrix
  for all to authenticated
  using (public.is_access_admin())
  with check (public.is_access_admin());

-- access_grants:
--   admin/security_admin: full read (writes go through SECURITY DEFINER RPCs)
--   read-only governance (operations/finance/executive_owner): read all
--   principal: read OWN grants (Req 11.3)
alter table public.access_grants enable row level security;

create policy grants_admin_read on public.access_grants
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

create policy grants_self_read on public.access_grants
  for select to authenticated
  using (principal_id = auth.uid());

-- Direct table writes are NOT granted to clients; all mutations are via
-- SECURITY DEFINER RPCs. A narrow write policy exists only for the definer
-- functions' owner context; no authenticated INSERT/UPDATE policy is created.

-- grant_requests: admins read/write-via-RPC; read-only governance read; requester/principal read own.
alter table public.grant_requests enable row level security;

create policy requests_admin_read on public.grant_requests
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

create policy requests_self_read on public.grant_requests
  for select to authenticated
  using (principal_id = auth.uid());

-- access_reviews + decisions: admins + read-only governance read; admins act via RPC.
alter table public.access_reviews enable row level security;
create policy reviews_read on public.access_reviews
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

alter table public.access_review_decisions enable row level security;
create policy review_decisions_read on public.access_review_decisions
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

-- app_metadata_projections: principal reads own; admins + read-only governance read all.
alter table public.app_metadata_projections enable row level security;
create policy projection_self_read on public.app_metadata_projections
  for select to authenticated
  using (principal_id = auth.uid() or public.is_access_admin() or public.is_federation_read_only_governance());

-- federation_audit_log: admins + ALL governance roles read (Req 9.3, 11.4); never UPDATE/DELETE (trigger).
alter table public.federation_audit_log enable row level security;
create policy fed_audit_read on public.federation_audit_log
  for select to authenticated
  using (public.is_access_admin() or public.is_governance_role());
```

> Write authority is deliberately concentrated in SECURITY DEFINER RPCs (Req 11.6): there are **no** `INSERT`/`UPDATE` policies for `authenticated` on the mutating tables, so the only way to change grants is through the role-checked functions. This prevents privilege escalation by direct table writes (Req 11.2).

## SECURITY DEFINER RPC Implementations

Every privileged RPC follows the same skeleton (Req 11.6): `security definer set search_path = public`, re-check the caller role inside the function, resolve the actor via `public.resolve_actor()`, perform validation, mutate, audit, and recompute projection where the active grant set changed.

### Shared validation helpers

```sql
-- Validate a branch grant's site_code against A1 (Req 3.1, 3.2, 3.3).
-- Returns the location_type when valid; raises otherwise.
create or replace function public.assert_active_site_code(p_site_code text)
returns public.location_type
language plpgsql stable security definer set search_path = public as $$
declare
  v_type public.location_type;
begin
  select s.location_type into v_type
  from public.get_active_site_codes() s
  where s.site_code = p_site_code;

  if not found then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;
  return v_type;
end;
$$;

-- Location types a branch role may operate in (Req 3.5).
create or replace function public.role_allows_location_type(
  p_role_key text, p_location_type public.location_type)
returns boolean
language sql stable as $$
  select case
    when p_role_key in ('branch_manager','branch_operator')
      then p_location_type in ('central_kitchen','branch_kitchen')
    else true
  end;
$$;
```

### `create_access_grant` (shared primitive — Req 2.1–2.4, 3.1–3.5)

```sql
create or replace function public.create_access_grant(
  p_principal_id uuid,
  p_role_key text,
  p_site_code text default null,
  p_source_request_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_category public.role_category;
  v_role_active boolean;
  v_loc_type public.location_type;
  v_grant_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied: admin or security_admin required' using errcode = '42501';
  end if;

  -- principal must exist
  if not exists (select 1 from auth.users where id = p_principal_id) then
    raise exception 'principal % not found', p_principal_id using errcode = 'foreign_key_violation';
  end if;

  -- role must exist and be active
  select role_category, is_active into v_category, v_role_active
  from public.app_roles where role_key = p_role_key;
  if not found then
    raise exception 'role_key % not found', p_role_key using errcode = 'foreign_key_violation';
  end if;
  if not v_role_active then
    raise exception 'role_key % is not active', p_role_key using errcode = 'check_violation';
  end if;

  -- site_code rules by category (Req 2.1, 2.2)
  if v_category = 'branch' then
    if p_site_code is null then
      raise exception 'branch role % requires a site_code', p_role_key using errcode = 'check_violation';
    end if;
    v_loc_type := public.assert_active_site_code(p_site_code);     -- Req 3.1, 3.2
    if not public.role_allows_location_type(p_role_key, v_loc_type) then
      raise exception 'role % not valid for location_type %', p_role_key, v_loc_type using errcode = 'check_violation';  -- Req 3.5
    end if;
  else
    if p_site_code is not null then
      raise exception 'governance/security role % is not site-scoped', p_role_key using errcode = 'check_violation';  -- Req 2.2
    end if;
  end if;

  -- uniqueness of active tuple (Req 2.4) — enforced by partial unique index;
  -- pre-check for a friendly error.
  if exists (
    select 1 from public.access_grants
    where principal_id = p_principal_id and role_key = p_role_key
      and coalesce(site_code, '') = coalesce(p_site_code, '') and status = 'active'
  ) then
    raise exception 'active grant already exists for principal/role/site' using errcode = 'unique_violation';
  end if;

  insert into public.access_grants (principal_id, role_key, site_code, status, granted_by, granted_at, source_request_id)
  values (p_principal_id, p_role_key, p_site_code, 'active', v_actor, timezone('utc', now()), p_source_request_id)
  returning id into v_grant_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
  values ('grant_created', p_principal_id, p_role_key, p_site_code, v_actor,
    jsonb_build_object('grant_id', v_grant_id, 'status', 'active'));

  perform public.recompute_app_metadata_projection(p_principal_id);   -- Req 4.1
  return v_grant_id;
end;
$$;
```

### `create_grant_request` (Req 7.1)

```sql
create or replace function public.create_grant_request(
  p_principal_id uuid, p_role_key text, p_site_code text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_request_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied: admin or security_admin required' using errcode = '42501';
  end if;

  insert into public.grant_requests (principal_id, role_key, site_code, status, requested_by)
  values (p_principal_id, p_role_key, p_site_code, 'pending', v_actor)
  returning id into v_request_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
  values ('grant_requested', p_principal_id, p_role_key, p_site_code, v_actor,
    jsonb_build_object('request_id', v_request_id, 'requested_by', v_actor));
  return v_request_id;   -- no grant activated (Req 7.1)
end;
$$;
```

### `approve_grant_request` (SoD + admin-for-privileged — Req 7.2, 7.3, 7.5, 7.6)

```sql
create or replace function public.approve_grant_request(p_request_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_req public.grant_requests%rowtype;
  v_category public.role_category;
  v_grant_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied: admin or security_admin required' using errcode = '42501';
  end if;

  select * into v_req from public.grant_requests where id = p_request_id;
  if not found then
    raise exception 'grant_request % not found', p_request_id;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'grant_request % is not pending', p_request_id using errcode = 'check_violation';
  end if;

  -- Separation of duties (Req 7.2)
  if v_actor = v_req.requested_by then
    raise exception 'separation of duties: requester cannot approve the same request' using errcode = 'check_violation';
  end if;

  -- Privileged targets require an admin approver (Req 7.5)
  select role_category into v_category from public.app_roles where role_key = v_req.role_key;
  if v_category in ('governance','security') and not public.has_any_app_role(array['admin']) then
    raise exception 'governance/security grants require approval by an admin' using errcode = '42501';
  end if;

  -- Create the active grant via the shared primitive (validates A1, uniqueness, etc.)
  v_grant_id := public.create_access_grant(v_req.principal_id, v_req.role_key, v_req.site_code, v_req.id);

  update public.grant_requests
    set status = 'approved', decided_by = v_actor, decided_at = timezone('utc', now()),
        resulting_grant_id = v_grant_id
  where id = p_request_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, before_state, after_state)
  values ('grant_approved', v_req.principal_id, v_req.role_key, v_req.site_code, v_actor,
    jsonb_build_object('requested_by', v_req.requested_by),
    jsonb_build_object('grant_id', v_grant_id, 'approver', v_actor));
  return v_grant_id;   -- projection already recomputed inside create_access_grant
end;
$$;
```

### `reject_grant_request` (Req 7.4)

```sql
create or replace function public.reject_grant_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_req public.grant_requests%rowtype;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select * into v_req from public.grant_requests where id = p_request_id;
  if not found or v_req.status <> 'pending' then
    raise exception 'grant_request % not found or not pending', p_request_id using errcode = 'check_violation';
  end if;

  update public.grant_requests
    set status = 'rejected', decided_by = v_actor, decided_at = timezone('utc', now())
  where id = p_request_id;   -- no grant created (Req 7.4)

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
  values ('grant_rejected', v_req.principal_id, v_req.role_key, v_req.site_code, v_actor,
    jsonb_build_object('request_id', p_request_id, 'rejected_by', v_actor));
end;
$$;
```

### Last-admin-grant guard (Req 8.5)

```sql
-- Returns true if revoking p_grant_id would remove the system's only active admin grant.
create or replace function public.is_last_active_admin_grant(p_grant_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select
    (select role_key from public.access_grants where id = p_grant_id) = 'admin'
    and (select status from public.access_grants where id = p_grant_id) = 'active'
    and (select count(*) from public.access_grants where role_key = 'admin' and status = 'active') <= 1;
$$;
```

### `revoke_grant` (Req 2.5, 8.5)

```sql
create or replace function public.revoke_grant(p_grant_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_grant public.access_grants%rowtype;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select * into v_grant from public.access_grants where id = p_grant_id;
  if not found then
    raise exception 'grant % not found', p_grant_id;
  end if;
  if v_grant.status <> 'active' then
    raise exception 'grant % is not active', p_grant_id using errcode = 'check_violation';
  end if;

  if public.is_last_active_admin_grant(p_grant_id) then
    raise exception 'at least one active admin grant must remain' using errcode = 'check_violation';  -- Req 8.5
  end if;

  update public.access_grants
    set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
  where id = p_grant_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, before_state, after_state)
  values ('grant_revoked', v_grant.principal_id, v_grant.role_key, v_grant.site_code, v_actor,
    jsonb_build_object('status', 'active'), jsonb_build_object('status', 'revoked'));

  perform public.recompute_app_metadata_projection(v_grant.principal_id);   -- Req 2.5, 4.1
end;
$$;
```

### Access review RPCs (Req 6.1–6.6)

```sql
-- Open a review and snapshot every active grant in scope (Req 6.1).
create or replace function public.create_access_review(
  p_period_start date, p_period_due date)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_review_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_period_due <= p_period_start then
    raise exception 'review_period_due must be later than review_period_start' using errcode = 'check_violation';
  end if;

  insert into public.access_reviews (review_period_start, review_period_due, status, created_by)
  values (p_period_start, p_period_due, 'open', v_actor)
  returning id into v_review_id;

  insert into public.access_review_decisions (review_id, grant_id, grant_snapshot)
  select v_review_id, g.id, to_jsonb(g)
  from public.access_grants g
  where g.status = 'active';

  insert into public.federation_audit_log (event_type, performed_by, after_state)
  values ('review_opened', v_actor, jsonb_build_object('review_id', v_review_id));
  return v_review_id;
end;
$$;

-- Record a certified/revoked decision for one grant (Req 6.2, 6.3).
create or replace function public.submit_review_decision(
  p_review_id uuid, p_grant_id uuid, p_decision public.review_decision)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_review_status public.access_review_status;
  v_principal uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select status into v_review_status from public.access_reviews where id = p_review_id;
  if v_review_status not in ('open','overdue') then
    raise exception 'review % is not open', p_review_id using errcode = 'check_violation';
  end if;

  update public.access_review_decisions
    set decision = p_decision, reviewed_by = v_actor, decided_at = timezone('utc', now())
  where review_id = p_review_id and grant_id = p_grant_id;
  if not found then
    raise exception 'grant % not in review %', p_grant_id, p_review_id using errcode = 'check_violation';
  end if;

  insert into public.federation_audit_log (event_type, role_key, performed_by, after_state)
  values ('review_decision_recorded', null, v_actor,
    jsonb_build_object('review_id', p_review_id, 'grant_id', p_grant_id, 'decision', p_decision));

  if p_decision = 'revoked' then          -- Req 6.3
    select principal_id into v_principal from public.access_grants where id = p_grant_id;
    -- reuse revoke_grant semantics but skip last-admin guard re-entry by direct update + recompute:
    if public.is_last_active_admin_grant(p_grant_id) then
      raise exception 'at least one active admin grant must remain' using errcode = 'check_violation';
    end if;
    update public.access_grants
      set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
    where id = p_grant_id and status = 'active';
    insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
    select 'grant_revoked', g.principal_id, g.role_key, g.site_code, v_actor, jsonb_build_object('status','revoked')
    from public.access_grants g where g.id = p_grant_id;
    perform public.recompute_app_metadata_projection(v_principal);
  end if;
end;
$$;

-- Complete a review only when no undecided grant remains (Req 6.4, 6.6).
create or replace function public.complete_access_review(p_review_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_undecided integer;
  v_certified integer;
  v_revoked integer;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select count(*) filter (where decision is null),
         count(*) filter (where decision = 'certified'),
         count(*) filter (where decision = 'revoked')
    into v_undecided, v_certified, v_revoked
  from public.access_review_decisions where review_id = p_review_id;

  if v_undecided > 0 then
    raise exception 'cannot complete review: % undecided grant(s) remain', v_undecided using errcode = 'check_violation';  -- Req 6.4
  end if;

  update public.access_reviews
    set status = 'completed', completed_by = v_actor, completed_at = timezone('utc', now())
  where id = p_review_id;

  insert into public.federation_audit_log (event_type, performed_by, after_state)
  values ('review_completed', v_actor,
    jsonb_build_object('review_id', p_review_id, 'certified', v_certified, 'revoked', v_revoked));  -- Req 6.6
end;
$$;
```

Overdue handling (Req 6.5) is computed by a read RPC `get_access_review_status(p_review_id)` that, when `current_date > review_period_due AND status = 'open'`, updates the status to `overdue` and returns the count of undecided grants. Decisions remain allowed while `overdue` (the `submit_review_decision` guard accepts `open` and `overdue`).

### Effective Access Resolution (Req 5.1–5.6)

```sql
create or replace function public.resolve_effective_access()
returns table (roles text[], site_codes text[], is_governance boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_principal uuid := auth.uid();          -- resolve from JWT, not client arg (Req 5.4)
begin
  return query
  with active as (
    select g.role_key, g.site_code, r.role_category
    from public.access_grants g
    join public.app_roles r on r.role_key = g.role_key
    where g.principal_id = v_principal
      and g.status = 'active'
      -- exclude entire grant if its site_code is no longer active (Req 5.2, 5.3)
      and (g.site_code is null
           or g.site_code in (select s.site_code from public.get_active_site_codes() s))
  )
  select
    coalesce(array_agg(distinct role_key), '{}'),
    coalesce(array_agg(distinct site_code) filter (where role_category = 'branch' and site_code is not null), '{}'),
    bool_or(role_category = 'governance')          -- governance scope flag (Req 5.5)
  from active;
end;
$$;
```

`v_principal` comes from `auth.uid()` (JWT), satisfying Req 5.4. Performance (Req 5.6: ≤ 1s for 50 active grants) is met by the `idx_access_grants_principal`/`status` indexes plus the small `get_active_site_codes()` set.

### Deactivation cascades (Req 8.1–8.4)

```sql
-- User deactivation: revoke all grants, project to empty (Req 8.1, 8.4).
create or replace function public.handle_user_deactivation(p_principal_id uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_count integer := 0;
  v_g record;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  for v_g in
    select * from public.access_grants where principal_id = p_principal_id and status = 'active'
  loop
    update public.access_grants
      set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
    where id = v_g.id;
    insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
    values ('grant_revoked', v_g.principal_id, v_g.role_key, v_g.site_code, v_actor,
      jsonb_build_object('cascade', 'user_deactivation'));   -- Req 8.4
    v_count := v_count + 1;
  end loop;

  perform public.recompute_app_metadata_projection(p_principal_id);  -- → empty roles/site_codes (Req 8.1)
  return v_count;
end;
$$;

-- Site deactivation: flag matching active branch grants; optionally auto-revoke flagged (Req 8.2, 8.3, 8.4).
create or replace function public.handle_site_deactivation(
  p_site_code text, p_auto_revoke boolean default false)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_count integer := 0;
  v_g record;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  -- Flag every active branch-scoped grant for that site (Req 8.2)
  update public.access_grants
    set revocation_review_flag = true
  where site_code = p_site_code and status = 'active';

  insert into public.federation_audit_log (event_type, site_code, performed_by, after_state)
  values ('site_flagged_for_review', p_site_code, v_actor,
    jsonb_build_object('auto_revoke', p_auto_revoke));

  if p_auto_revoke then          -- Req 8.3: revoke ONLY already-flagged grants
    for v_g in
      select * from public.access_grants
      where site_code = p_site_code and status = 'active' and revocation_review_flag = true
    loop
      update public.access_grants
        set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
      where id = v_g.id;
      insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
      values ('grant_revoked', v_g.principal_id, v_g.role_key, v_g.site_code, v_actor,
        jsonb_build_object('cascade', 'site_deactivation'));   -- Req 8.4
      perform public.recompute_app_metadata_projection(v_g.principal_id);  -- Req 8.3
      v_count := v_count + 1;
    end loop;
  end if;
  return v_count;
end;
$$;
```

### Listing & search (Req 10.1–10.5)

`list_grants(p_principal_id, p_role_key, p_role_category, p_site_code, p_status, p_email_search, p_page, p_page_size)`:

- Joins `auth.users` for case-insensitive partial email match (`email ilike '%' || p_email_search || '%'`) (Req 10.2)
- Applies every provided filter conjunctively (Req 10.1)
- Offset pagination: `page_size` default 20, clamped to max 100; returns `total_count` via window `count(*) over ()` (Req 10.3)
- Targets ≤ 2s at 10,000 active grants using the per-column indexes (Req 10.5)

`get_principal_access_summary(p_principal_id)` returns a JSON object assembled from independent sub-queries — active grants, the projection cache row, and the latest decision per grant — each wrapped so that a failure in one component yields a partial response with the available components rather than an all-or-nothing error (Req 10.4).

### TypeScript Types

```typescript
// src/features/security-access-federation/types/federation.ts

export type RoleKey =
  | 'admin' | 'operations' | 'finance' | 'executive_owner'
  | 'branch_manager' | 'branch_operator' | 'security_admin';

export type RoleCategory = 'governance' | 'branch' | 'security';
export type PermissionLevel = 'none' | 'read' | 'write';
export type ResourceClass =
  | 'enterprise_structure' | 'knowledge_package' | 'production_batch'
  | 'release_projection' | 'audit_event' | 'access_grant';

export type GrantStatus = 'active' | 'revoked';
export type GrantRequestStatus = 'pending' | 'approved' | 'rejected';
export type AccessReviewStatus = 'open' | 'overdue' | 'completed';
export type ReviewDecision = 'certified' | 'revoked';

export type FederationEventType =
  | 'grant_requested' | 'grant_approved' | 'grant_rejected'
  | 'grant_created' | 'grant_revoked' | 'grant_reactivated'
  | 'capability_changed' | 'review_opened' | 'review_decision_recorded'
  | 'review_completed' | 'projection_recomputed' | 'projection_failed'
  | 'site_flagged_for_review';

export interface AppRole {
  role_key: RoleKey;
  role_category: RoleCategory;
  display_name: string;
  is_active: boolean;
}

export interface CapabilityEntry {
  id: string;
  role_key: RoleKey;
  resource_class: ResourceClass;
  permission_level: PermissionLevel;
}

export interface AccessGrant {
  id: string;
  principal_id: string;
  role_key: RoleKey;
  site_code: string | null;
  status: GrantStatus;
  revocation_review_flag: boolean;
  granted_by: string;
  granted_at: string;
  revoked_by: string | null;
  revoked_at: string | null;
  source_request_id: string | null;
}

export interface GrantRequest {
  id: string;
  principal_id: string;
  role_key: RoleKey;
  site_code: string | null;
  status: GrantRequestStatus;
  requested_by: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  resulting_grant_id: string | null;
}

export interface AccessReview {
  id: string;
  review_period_start: string;
  review_period_due: string;
  status: AccessReviewStatus;
  created_by: string;
  completed_by: string | null;
  completed_at: string | null;
}

export interface AccessReviewDecision {
  id: string;
  review_id: string;
  grant_id: string;
  grant_snapshot: AccessGrant;
  decision: ReviewDecision | null;
  reviewed_by: string | null;
  decided_at: string | null;
}

export interface AppMetadataProjection {
  principal_id: string;
  roles: RoleKey[];
  site_codes: string[];
  is_stale: boolean;
  computed_at: string;
}

export interface EffectiveAccess {
  roles: RoleKey[];
  site_codes: string[];
  is_governance: boolean;
}

export interface FederationAuditEntry {
  id: string;
  event_type: FederationEventType;
  principal_id: string | null;
  role_key: RoleKey | null;
  site_code: string | null;
  performed_by: string;
  performed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  detail: Record<string, unknown>;
}

export interface PaginatedResponse<T> {
  data: T[];
  total_count: number;
  page: number;
  page_size: number;
}

export interface PrincipalAccessSummary {
  active_grants: AccessGrant[] | null;
  projection: AppMetadataProjection | null;
  latest_decisions: AccessReviewDecision[] | null;
  partial: boolean; // true when one or more components could not be retrieved
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the prework classification of every acceptance criterion. Redundant criteria were consolidated (e.g., the projection-content criteria 4.1–4.4/4.7 collapse into one property; the identical site-flagging behavior in 3.4 and 8.2 collapses into one). Criteria classified INTEGRATION (5.6, 10.5), SMOKE (3.3, 9.4, 11.5, 11.6), or pure EXAMPLE (1.2, 1.6, 5.4) are covered by the Testing Strategy rather than properties.

### Property 1: Role category alignment

*For any* App_Role record, creation SHALL succeed only when role_category matches role_key's intrinsic category (admin/operations/finance/executive_owner → governance, branch_manager/branch_operator → branch, security_admin → security), and SHALL be rejected otherwise.

**Validates: Requirements 1.1**

### Property 2: Capability matrix pair uniqueness

*For any* (role_key, resource_class) pair, the first Capability_Matrix entry SHALL be accepted and any second entry for the same pair SHALL be rejected with a duplicate error.

**Validates: Requirements 1.3**

### Property 3: Capability matrix query is total with default none

*For any* role_key and any subset of explicitly configured Capability_Matrix entries, `get_capability_matrix(role_key)` SHALL return exactly one permission_level for each of the six Resource_Classes, with every unconfigured Resource_Class defaulting to none.

**Validates: Requirements 1.4**

### Property 4: Branch-role capability constraints

*For any* branch-category role and any Capability_Matrix entry submitted for it, the entry SHALL be accepted only if: permission_level for access_grant is none; write is permitted only on site-scoped Resource_Classes; and non-site-scoped Resource_Classes (other than access_grant) carry at most read — otherwise the entry SHALL be rejected.

**Validates: Requirements 1.5**

### Property 5: Grant creation site-code rule by category

*For any* grant creation request, the request SHALL be accepted only when a branch-category role is supplied with a non-null active site_code, or a governance/security role is supplied with a null site_code; a branch role without a site_code, or a governance/security role with any site_code, SHALL be rejected.

**Validates: Requirements 2.1, 2.2**

### Property 6: Valid grant creation invariants

*For any* accepted grant creation, the persisted Access_Grant SHALL have a non-null UUID, status = active, granted_by equal to the resolved actor, a granted_at timestamp at or after invocation, exactly one role_key, and at most one site_code.

**Validates: Requirements 2.3, 2.6**

### Property 7: Active grant tuple uniqueness

*For any* (principal_id, role_key, site_code) where site_code may be null for non-branch roles, creating a second active grant for the same normalized tuple SHALL be rejected, while a grant differing in any tuple component SHALL be accepted.

**Validates: Requirements 2.4**

### Property 8: Site-code validation against A1

*For any* branch-scoped grant creation or reactivation, the grant SHALL be accepted only if its site_code appears in `public.get_active_site_codes()`; any site_code absent from that set SHALL be rejected with an unknown/inactive error.

**Validates: Requirements 3.1, 3.2**

### Property 9: Role/location-type compatibility

*For any* branch-scoped grant, if the target site_code's location_type is not permitted for the role_key, the grant SHALL be rejected; if permitted, it SHALL be accepted (given all other validations pass).

**Validates: Requirements 3.5**

### Property 10: Inactive-site flagging without auto-revocation

*For any* set of active branch grants referencing a site_code that becomes absent from `public.get_active_site_codes()`, every such grant SHALL be flagged for revocation review and SHALL remain active, while any newly submitted grant for that site_code SHALL still be rejected.

**Validates: Requirements 3.4, 8.2**

### Property 11: Projection equals active-grant content

*For any* set of a principal's grants, the App_Metadata_Projection SHALL set `roles` to the distinct role_keys of the principal's active grants and `site_codes` to the distinct site_codes of the principal's active branch-scoped grants, excluding all revoked grants and contributing no site_code from any non-branch grant.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.7**

### Property 12: Revocation removes grant from projection

*For any* active grant, after it is revoked its status SHALL be revoked and the principal's recomputed App_Metadata_Projection SHALL not contain that grant's contribution.

**Validates: Requirements 2.5**

### Property 13: Projection records an audit entry

*For any* successful projection recompute, a Federation_Audit_Log entry SHALL be recorded capturing the resulting roles and site_codes for the principal.

**Validates: Requirements 4.5**

### Property 14: Projection format compatibility

*For any* recomputed projection, `auth.users.raw_app_meta_data` SHALL contain `roles` and `site_codes` as JSON arrays at those keys such that `public.current_app_roles()` and `public.current_site_codes()` read back exactly the projected sets.

**Validates: Requirements 4.6**

### Property 15: Effective access excludes inactive-site grants

*For any* principal, `resolve_effective_access()` SHALL return the distinct active role_keys and distinct active branch site_codes computed only from active grants whose site_code (when present) is an Active_Site_Code, excluding in full any grant whose site_code is no longer active.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 16: Governance scope flag

*For any* principal holding at least one active governance-role grant, `resolve_effective_access()` SHALL report governance scope true without requiring enumeration of individual site_codes for cross-site reads.

**Validates: Requirements 5.5**

### Property 17: Review opens with full active-grant snapshot

*For any* set of active grants at review creation, the opened Access_Review SHALL have one undecided decision row per active grant in scope and exactly those grants.

**Validates: Requirements 6.1**

### Property 18: Review decision recording

*For any* decision submitted against an in-scope grant of an open or overdue review, the decision (certified or revoked), reviewer identity, and decided_at SHALL be recorded.

**Validates: Requirements 6.2**

### Property 19: Revoked decision revokes grant and reprojects

*For any* review decision of revoked, the referenced Access_Grant SHALL be set to revoked and the principal's App_Metadata_Projection SHALL be recomputed to exclude it.

**Validates: Requirements 6.3**

### Property 20: Completion blocked while undecided grants remain

*For any* Access_Review with at least one in-scope grant lacking a decision, completion SHALL be rejected with an undecided-grants error; once every in-scope grant has a decision, completion SHALL succeed.

**Validates: Requirements 6.4**

### Property 21: Overdue detection past due date

*For any* open Access_Review whose review_period_due is earlier than the current date, status resolution SHALL mark it overdue and report the count of undecided grants.

**Validates: Requirements 6.5**

### Property 22: Completion audit with decision counts

*For any* Access_Review transitioning to completed, a Federation_Audit_Log entry SHALL record the review identifier, the counts of certified and revoked decisions, and the completing reviewer.

**Validates: Requirements 6.6**

### Property 23: Grant request creates pending without activation

*For any* submitted Grant_Request, the request SHALL be persisted with status pending, requested_by from the resolved actor, and a requested_at timestamp, and SHALL NOT create any Access_Grant.

**Validates: Requirements 7.1**

### Property 24: Separation of duties on approval

*For any* pending Grant_Request, an approval whose actor equals requested_by SHALL be rejected and create no grant, while approval by a different authorized actor SHALL create the corresponding active grant, set the request to approved, and recompute the projection.

**Validates: Requirements 7.2, 7.3**

### Property 25: Rejection creates no grant

*For any* pending Grant_Request, rejection SHALL set status to rejected and SHALL create no Access_Grant.

**Validates: Requirements 7.4**

### Property 26: Privileged targets require admin approval

*For any* Grant_Request targeting a governance or security role, approval by a non-admin (e.g., security_admin without admin) SHALL be rejected, while approval by an admin SHALL activate the grant.

**Validates: Requirements 7.5**

### Property 27: Grant request lifecycle is fully audited

*For any* Grant_Request submission, approval, or rejection, a Federation_Audit_Log entry SHALL be recorded capturing the requester and (for approval/rejection) the approver identities.

**Validates: Requirements 7.6**

### Property 28: User deactivation revokes all and empties projection

*For any* principal, user deactivation SHALL set every Access_Grant for that principal to revoked and recompute the App_Metadata_Projection to empty roles and empty site_codes.

**Validates: Requirements 8.1**

### Property 29: Auto-revoke affects only flagged grants

*For any* site deactivation with auto-revoke configured, only Access_Grants already flagged for revocation review SHALL be set to revoked and their principals' projections recomputed; unflagged grants SHALL remain unchanged.

**Validates: Requirements 8.3**

### Property 30: Cascade revocation is audited per grant with trigger

*For any* deactivation cascade that revokes grants, exactly one Federation_Audit_Log entry per revoked grant SHALL be recorded identifying the cascade trigger (user_deactivation or site_deactivation).

**Validates: Requirements 8.4**

### Property 31: Last-admin-grant guard

*For any* system state in which exactly one active admin grant exists, attempting to revoke that grant (directly, via review, or via cascade) SHALL be rejected; when two or more active admin grants exist, revoking one SHALL succeed.

**Validates: Requirements 8.5**

### Property 32: Audit completeness for state-changing events

*For any* grant create/revoke/reactivate, Capability_Matrix change, or review decision, a Federation_Audit_Log entry SHALL be recorded containing event_type, principal_id, role_key, site_code, performed_by (resolved actor), performed_at (UTC), and a before/after JSON representation of the affected Access_Grant or Capability_Matrix entry.

**Validates: Requirements 9.1, 9.5**

### Property 33: Audit log immutability

*For any* existing Federation_Audit_Log entry, an UPDATE or DELETE attempt SHALL be rejected.

**Validates: Requirements 9.2**

### Property 34: Audit log filter correctness

*For any* combination of audit filters (event_type, principal_id, role_key, site_code, performed_by, performed_at date range), every returned entry SHALL satisfy all supplied filters and no violating entry SHALL be returned.

**Validates: Requirements 9.3**

### Property 35: Grant list filter correctness

*For any* combination of grant-list filters (principal_id, role_key, role_category, site_code, status), every returned grant SHALL satisfy all supplied filters and no violating grant SHALL be returned.

**Validates: Requirements 10.1**

### Property 36: Case-insensitive email search

*For any* email substring query, every returned grant's principal email SHALL contain that substring case-insensitively, and every grant whose email contains the substring SHALL be eligible for inclusion.

**Validates: Requirements 10.2**

### Property 37: Pagination bounds and total count

*For any* dataset and page/page_size parameters, the returned page SHALL contain at most the clamped page_size (default 20, maximum 100) items, and total_count SHALL equal the full filtered count independent of pagination.

**Validates: Requirements 10.3**

### Property 38: Privileged operation authorization

*For any* caller holding admin or security_admin, create/approve/revoke/review grant operations and Capability_Matrix edits SHALL be permitted; *for any* caller lacking both roles, every such operation SHALL be rejected with a permission-denied error.

**Validates: Requirements 11.1, 11.2**

### Property 39: Principal self-read access

*For any* authenticated principal, that principal SHALL be able to read their own Access_Grants and their own Effective_Access, without gaining write access to any grant.

**Validates: Requirements 11.3**

### Property 40: Read-only governance access

*For any* caller holding a governance role that is neither admin nor security_admin (operations, finance, executive_owner), read access to all grants and the Federation_Audit_Log SHALL be permitted while every grant/Capability_Matrix write SHALL be denied, and the write capability of admin/security_admin SHALL remain unaffected.

**Validates: Requirements 11.4**

## Error Handling

### Database Layer Errors

| Error Condition | SQLSTATE | Response shape | HTTP (PostgREST) |
|---|---|---|---|
| Active grant tuple duplicate (2.4) | `unique_violation` (23505) | `{ "error": "duplicate_grant", "detail": "active grant already exists" }` | 409 Conflict |
| Capability pair duplicate (1.3) | `unique_violation` (23505) | `{ "error": "duplicate_capability", "detail": "mapping already exists" }` | 409 Conflict |
| Unknown/inactive site_code (3.2) | `check_violation` (23514) | `{ "error": "invalid_site_code", "detail": "site_code unknown or inactive" }` | 422 |
| Role not valid for location_type (3.5) | `check_violation` | `{ "error": "role_location_mismatch" }` | 422 |
| Site supplied for non-branch role (2.2) | `check_violation` | `{ "error": "role_not_site_scoped" }` | 422 |
| Branch role missing site_code (2.1) | `check_violation` | `{ "error": "site_code_required" }` | 422 |
| Separation of duties (7.2) | `check_violation` | `{ "error": "separation_of_duties", "detail": "requester cannot approve" }` | 409 Conflict |
| Privileged target needs admin (7.5) | `42501` | `{ "error": "admin_approval_required" }` | 403 Forbidden |
| Last admin grant guard (8.5) | `check_violation` | `{ "error": "last_admin_grant", "detail": "at least one active admin grant must remain" }` | 409 Conflict |
| Review completion with undecided (6.4) | `check_violation` | `{ "error": "undecided_grants", "detail": "N undecided grant(s) remain" }` | 409 Conflict |
| Permission denied (11.2) | `42501` | `{ "error": "forbidden", "detail": "admin or security_admin required" }` | 403 Forbidden |
| Principal/role/request not found | (raise) | `{ "error": "not_found" }` | 404 / 400 |
| Audit log UPDATE/DELETE (9.2) | (raise) | `{ "error": "append_only", "detail": "federation_audit_log is append-only" }` | 400 |

### Projection Failure (Graceful Degradation — Req 4.8)

- `recompute_app_metadata_projection` catches all exceptions internally and **does not re-raise**, so the surrounding grant mutation still commits.
- On failure it marks `app_metadata_projections.is_stale = true` and records a `projection_failed` audit entry; the last successfully projected `raw_app_meta_data` remains in effect.
- A reconciliation job (or a manual admin re-run of the RPC) clears the stale flag once recompute succeeds. Stale principals are surfaced in the UI.

### Partial Responses (Req 10.4)

`get_principal_access_summary` assembles independent components (active grants, projection, latest decisions). A failure in any single component yields that component as `null` with `partial = true`, rather than failing the whole request.

### Client-Side Error Handling

- Zod schema validation on all forms before submission (immediate feedback, Thai-language messages).
- React Query: retry disabled for 4xx, enabled for 5xx/network.
- Toast notifications map the structured `error` codes above to localized messages.
- SoD and last-admin errors are surfaced as explicit, non-retryable warnings.

## Testing Strategy

This mirrors A1: **env-gated database tests** (real Supabase contract: SECURITY DEFINER RPCs, constraints, RLS, projection) plus **pure-function unit tests** (Zod schemas, capability rules, projection/uniqueness helpers) that run with no database.

### Property-Based Testing (PBT)

PBT is appropriate for C12 because the core logic is rich in universal properties: projection content (set algebra over active grants), uniqueness, effective-access exclusion, separation-of-duties, the last-admin invariant, cascade behavior, capability-matrix rules, and filter correctness. The DB-backed properties exercise the real RPC/constraint contract through a Supabase client; pure helpers (e.g., projection computation, tuple-normalization, capability validation, pagination clamping) are also tested directly in-memory.

- **Library**: [fast-check](https://github.com/dubzzz/fast-check) (TypeScript).
- **Configuration**: minimum 100 iterations per property test.
- **Tag format**: `Feature: security-access-federation, Property {N}: {title}`.
- **DB gating**: same pattern as enterprise-structure — the suite is skipped unless `ENTERPRISE_DB_TESTS` (and the required `SUPABASE_INTEGRATION_*` / JWT env) are set, via `describe.skipIf(!DB_READY)`. Privileged properties require admin and security_admin JWTs; SoD properties require two distinct admin/security_admin identities.

Property → test mapping: Properties 1–40 each implemented by a single property test. Pure (no DB) properties: 3, 11, 14 (shape), 35, 36, 37 can run their computation layer in-memory; the remainder assert against the live RPC/constraint contract.

### Unit Tests (Example-Based)

Focus on:
- Zod schema edge cases (empty/oversized display_name, malformed site_code, page_size boundaries 0/1/100/101).
- Specific examples: governance roles align with `is_governance_role()` (Req 1.6); `resolve_effective_access` takes no principal argument and resolves from JWT (Req 5.4); capability matrix structural mapping (Req 1.2).
- Error-message/structured-code correctness for each row in the Error Handling table.

### Edge-Case Tests

- Projection recompute failure path (Req 4.8): inject an update error and assert `is_stale = true`, prior projection intact, and a `projection_failed` audit entry — surrounding mutation still commits.
- Partial access summary (Req 10.4): simulate a failing component and assert a partial response.

### Integration Tests

- RLS enforcement with real JWTs across roles: admin, security_admin, read-only governance (operations/finance/executive_owner), branch roles, and a plain principal reading own grants (Req 11.1–11.4).
- Performance: `resolve_effective_access` < 1s for 50 active grants (Req 5.6); `list_grants` < 2s for 10,000 active grants (Req 10.5).
- End-to-end SoD and approval-of-privileged-targets flows against the live database.

### Smoke / Static Checks

- A1 is the only site-code source: no local site table; site validation queries `public.get_active_site_codes()` (Req 3.3).
- All RLS policies are gated `to authenticated` and reuse existing helpers; no client `service_role` path (Req 11.5).
- Every privileged RPC re-checks the caller role and resolves the actor via `public.resolve_actor()` (Req 11.6).
- Append-only retention: no deletion path removes audit rows within the 3-year window (Req 9.4).

### Test Organization

```
src/features/security-access-federation/
├── __tests__/
│   ├── properties/
│   │   ├── capabilityMatrix.property.test.ts      # Properties 1–4
│   │   ├── grantCreation.property.test.ts         # Properties 5–9
│   │   ├── siteValidation.property.test.ts        # Properties 8,10
│   │   ├── projection.property.test.ts            # Properties 11–14
│   │   ├── effectiveAccess.property.test.ts       # Properties 15,16
│   │   ├── accessReview.property.test.ts          # Properties 17–22
│   │   ├── separationOfDuties.property.test.ts    # Properties 23–27
│   │   ├── cascades.property.test.ts              # Properties 28–31
│   │   ├── audit.property.test.ts                 # Properties 32–34
│   │   ├── listingSearch.property.test.ts         # Properties 35–37
│   │   └── accessControl.property.test.ts         # Properties 38–40
│   ├── unit/
│   │   ├── grantSchema.test.ts
│   │   ├── capabilityEntrySchema.test.ts
│   │   ├── accessReviewSchema.test.ts
│   │   ├── projectionHelpers.test.ts
│   │   ├── capabilityRules.test.ts
│   │   └── grantUniqueness.test.ts
│   ├── edge/
│   │   ├── projectionDegradation.edge.test.ts     # Req 4.8
│   │   └── partialSummary.edge.test.ts            # Req 10.4
│   └── integration/
│       ├── rls-policies.integration.test.ts       # Req 11.1–11.4
│       ├── sod-approval.integration.test.ts       # Req 7
│       └── performance.integration.test.ts        # Req 5.6, 10.5
```

## Requirements Coverage Map

| Requirement | Acceptance Criteria | Design Elements |
|---|---|---|
| 1 Role definitions & capability matrix | 1.1–1.6 | `app_roles`, `capability_matrix`, `upsert_capability_entry`, `get_capability_matrix`; Properties 1–4 |
| 2 Grant management | 2.1–2.6 | `access_grants`, `create_access_grant`, `revoke_grant`, partial unique index; Properties 5–7,12 |
| 3 Site validation vs A1 | 3.1–3.5 | `assert_active_site_code`, `role_allows_location_type`, `get_active_site_codes()`; Properties 8–10 |
| 4 App metadata projection | 4.1–4.8 | `recompute_app_metadata_projection`, `app_metadata_projections`, degradation path; Properties 11–14 |
| 5 Effective access resolution | 5.1–5.6 | `resolve_effective_access`; Properties 15,16; perf integration |
| 6 Access review & recertification | 6.1–6.6 | `access_reviews`, `access_review_decisions`, review RPCs; Properties 17–22 |
| 7 Separation of duties | 7.1–7.6 | `grant_requests`, `create/approve/reject_grant_request`; Properties 23–27 |
| 8 Deactivation cascades | 8.1–8.5 | `handle_user_deactivation`, `handle_site_deactivation`, `is_last_active_admin_grant`; Properties 28–31 |
| 9 Federation audit trail | 9.1–9.5 | `federation_audit_log`, immutability trigger, before/after state; Properties 32–34 |
| 10 Grant listing & search | 10.1–10.5 | `list_grants`, `get_principal_access_summary`; Properties 35–37; perf integration |
| 11 Access control on C12 | 11.1–11.6 | RLS policies, `is_access_admin`, `is_federation_read_only_governance`, SECURITY DEFINER pattern; Properties 38–40 |
