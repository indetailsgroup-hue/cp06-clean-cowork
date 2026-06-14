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
