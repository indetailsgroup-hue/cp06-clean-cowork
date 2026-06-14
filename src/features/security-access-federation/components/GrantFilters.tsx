// src/features/security-access-federation/components/GrantFilters.tsx
// Filter controls for the grant list (principal, role, category, site, status, email)
// Requirements: 10.1, 10.2

import type {
  GrantStatus,
  RoleCategory,
  RoleKey,
} from '../types/federation';

// Controlled filter values. Empty string / undefined means "no filter".
export interface GrantFilterValues {
  principal_id?: string;
  role_key?: RoleKey;
  role_category?: RoleCategory;
  site_code?: string;
  status?: GrantStatus;
  email_search?: string;
}

export interface GrantFiltersProps {
  value: GrantFilterValues;
  onChange: (next: GrantFilterValues) => void;
}

const ROLE_KEY_OPTIONS: { value: RoleKey; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'operations', label: 'Operations' },
  { value: 'finance', label: 'Finance' },
  { value: 'executive_owner', label: 'Executive Owner' },
  { value: 'branch_manager', label: 'Branch Manager' },
  { value: 'branch_operator', label: 'Branch Operator' },
  { value: 'security_admin', label: 'Security Admin' },
];

const ROLE_CATEGORY_OPTIONS: { value: RoleCategory; label: string }[] = [
  { value: 'governance', label: 'Governance' },
  { value: 'branch', label: 'Branch' },
  { value: 'security', label: 'Security' },
];

const STATUS_OPTIONS: { value: GrantStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'revoked', label: 'Revoked' },
];

const inputClass =
  'rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500';

export function GrantFilters({ value, onChange }: GrantFiltersProps) {
  // Merge a partial change into the current value, normalizing empty strings to
  // undefined so cleared filters drop out of the query params entirely.
  const update = (patch: Partial<GrantFilterValues>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div
      className="flex flex-wrap gap-3"
      role="group"
      aria-label="Grant filters"
    >
      {/* Email search */}
      <div>
        <label htmlFor="grant-email-search" className="sr-only">
          Search by principal email
        </label>
        <input
          id="grant-email-search"
          type="search"
          placeholder="Search by email…"
          value={value.email_search ?? ''}
          onChange={(e) =>
            update({ email_search: e.target.value || undefined })
          }
          className={inputClass}
        />
      </div>

      {/* Principal ID */}
      <div>
        <label htmlFor="grant-principal-filter" className="sr-only">
          Filter by principal ID
        </label>
        <input
          id="grant-principal-filter"
          type="text"
          placeholder="Principal ID…"
          value={value.principal_id ?? ''}
          onChange={(e) =>
            update({ principal_id: e.target.value || undefined })
          }
          className={inputClass}
        />
      </div>

      {/* Role key */}
      <div>
        <label htmlFor="grant-role-filter" className="sr-only">
          Filter by role
        </label>
        <select
          id="grant-role-filter"
          value={value.role_key ?? ''}
          onChange={(e) =>
            update({ role_key: (e.target.value as RoleKey) || undefined })
          }
          className={inputClass}
        >
          <option value="">All Roles</option>
          {ROLE_KEY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Role category */}
      <div>
        <label htmlFor="grant-category-filter" className="sr-only">
          Filter by role category
        </label>
        <select
          id="grant-category-filter"
          value={value.role_category ?? ''}
          onChange={(e) =>
            update({
              role_category: (e.target.value as RoleCategory) || undefined,
            })
          }
          className={inputClass}
        >
          <option value="">All Categories</option>
          {ROLE_CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Site code */}
      <div>
        <label htmlFor="grant-site-filter" className="sr-only">
          Filter by site code
        </label>
        <input
          id="grant-site-filter"
          type="text"
          placeholder="Site code…"
          value={value.site_code ?? ''}
          onChange={(e) => update({ site_code: e.target.value || undefined })}
          className={inputClass}
        />
      </div>

      {/* Status */}
      <div>
        <label htmlFor="grant-status-filter" className="sr-only">
          Filter by status
        </label>
        <select
          id="grant-status-filter"
          value={value.status ?? ''}
          onChange={(e) =>
            update({ status: (e.target.value as GrantStatus) || undefined })
          }
          className={inputClass}
        >
          <option value="">All Status</option>
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
