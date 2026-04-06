import { isWorkspaceAudience, type WorkspaceAudience } from './workspaceAudience';

export const appRoles = [
  'branch_operator',
  'branch_manager',
  'central_operator',
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
  'admin',
] as const;

export type AppRole = typeof appRoles[number];

export const appCapabilities = [
  'batch.release_local',
  'override.approve_site',
  'training.verify',
  'station.certify',
  'dispatch.handover',
  'sensory.record',
  'environmental.record',
  'capa.manage',
] as const;

export type AppCapability = typeof appCapabilities[number];

export const digitalLabelStatuses = ['draft', 'approved', 'released', 'superseded', 'retired'] as const;

export type DigitalLabelStatus = typeof digitalLabelStatuses[number];

export const reviewRoles = [
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
] as const;

export type ReviewRole = typeof reviewRoles[number];

export interface AppAccessClaims {
  roles: AppRole[];
  workspaceAudiences: WorkspaceAudience[];
  siteCodes: string[];
  capabilities: string[];
  marketScopes: string[];
  employeeCode: string | null;
}

interface AppAccessClaimsInput {
  roles?: readonly string[];
  workspaceAudiences?: readonly string[];
  siteCodes?: readonly string[];
  capabilities?: readonly string[];
  marketScopes?: readonly string[];
  employeeCode?: string | null;
}

const governanceRoles: readonly AppRole[] = [
  'central_operator',
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
  'admin',
];

const releaseAuthorityRoles: readonly AppRole[] = ['qa_release', 'executive_owner', 'admin'];
const highRiskReleaseAuthorityRoles: readonly AppRole[] = ['executive_owner', 'admin'];

const reviewRoleAccessMap: Record<ReviewRole, readonly AppRole[]> = {
  knowledge_curator: ['knowledge_curator', 'qa_release', 'executive_owner', 'admin'],
  food_science: ['food_science', 'qa_release', 'executive_owner', 'admin'],
  operations: ['operations', 'qa_release', 'executive_owner', 'admin'],
  finance: ['finance', 'qa_release', 'executive_owner', 'admin'],
  qa_release: ['qa_release', 'executive_owner', 'admin'],
  executive_owner: ['executive_owner', 'admin'],
};

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function normalizeStringList(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))];
}

export function isAppRole(value: string): value is AppRole {
  return (appRoles as readonly string[]).includes(value);
}

export function isReviewRole(value: string): value is ReviewRole {
  return (reviewRoles as readonly string[]).includes(value);
}

export function normalizeAppAccessClaims(input: AppAccessClaimsInput = {}): AppAccessClaims {
  const roles = normalizeStringList(input.roles ?? []).filter(isAppRole);
  const workspaceAudiences = normalizeStringList(input.workspaceAudiences ?? []).filter(isWorkspaceAudience);

  return {
    roles,
    workspaceAudiences,
    siteCodes: normalizeStringList(input.siteCodes ?? []),
    capabilities: normalizeStringList(input.capabilities ?? []),
    marketScopes: normalizeStringList(input.marketScopes ?? []),
    employeeCode: input.employeeCode?.trim() || null,
  };
}

export function extractAccessClaimsFromJwtPayload(payload: unknown): AppAccessClaims {
  if (!payload || typeof payload !== 'object') {
    return normalizeAppAccessClaims();
  }

  const appMetadata = (payload as { app_metadata?: Record<string, unknown> }).app_metadata;

  if (!appMetadata || typeof appMetadata !== 'object') {
    return normalizeAppAccessClaims();
  }

  return normalizeAppAccessClaims({
    roles: Array.isArray(appMetadata.roles) ? appMetadata.roles.filter(isString) : [],
    workspaceAudiences: Array.isArray(appMetadata.workspace_audiences)
      ? appMetadata.workspace_audiences.filter(isString)
      : [],
    siteCodes: Array.isArray(appMetadata.site_codes) ? appMetadata.site_codes.filter(isString) : [],
    capabilities: Array.isArray(appMetadata.capabilities) ? appMetadata.capabilities.filter(isString) : [],
    marketScopes: Array.isArray(appMetadata.market_scopes) ? appMetadata.market_scopes.filter(isString) : [],
    employeeCode: isString(appMetadata.employee_code) ? appMetadata.employee_code : null,
  });
}

export function hasAppRole(claims: AppAccessClaims, role: AppRole): boolean {
  return claims.roles.includes(role);
}

export function hasAnyAppRole(claims: AppAccessClaims, roles: readonly AppRole[]): boolean {
  return roles.some((role) => hasAppRole(claims, role));
}

export function hasCapability(claims: AppAccessClaims, capability: AppCapability | string): boolean {
  return claims.capabilities.includes(capability.trim());
}

export function canAccessWorkspaceAudience(claims: AppAccessClaims, audience: WorkspaceAudience): boolean {
  return claims.workspaceAudiences.includes(audience);
}

export function hasSiteAccess(claims: AppAccessClaims, siteCode: string): boolean {
  return claims.siteCodes.includes(siteCode.trim());
}

export function isGovernanceRole(claims: AppAccessClaims): boolean {
  return hasAnyAppRole(claims, governanceRoles);
}

export function isReleaseAuthority(claims: AppAccessClaims): boolean {
  return hasAnyAppRole(claims, releaseAuthorityRoles);
}

export function isHighRiskReleaseAuthority(claims: AppAccessClaims): boolean {
  return hasAnyAppRole(claims, highRiskReleaseAuthorityRoles);
}

export function canReviewTaskRole(claims: AppAccessClaims, reviewRole: ReviewRole): boolean {
  return hasAnyAppRole(claims, reviewRoleAccessMap[reviewRole]);
}

export function canManageBatchDisposition(claims: AppAccessClaims, siteCode: string): boolean {
  return hasAnyAppRole(claims, ['central_operator', 'qa_release', 'admin'])
    || (hasAppRole(claims, 'branch_manager') && hasSiteAccess(claims, siteCode));
}

export function canRequestOperationalOverride(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims) || (hasAppRole(claims, 'branch_manager') && hasSiteAccess(claims, siteCode));
}

export function canApproveOperationalOverride(claims: AppAccessClaims, siteCode: string): boolean {
  return hasAnyAppRole(claims, ['central_operator', 'qa_release', 'executive_owner', 'admin'])
    || (
      hasAppRole(claims, 'branch_manager')
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'override.approve_site')
    );
}

export function canManageTrainingVerification(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims)
    || (
      hasAppRole(claims, 'branch_manager')
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'training.verify')
    );
}

export function canManageStationCertification(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims)
    || (
      hasAppRole(claims, 'branch_manager')
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'station.certify')
    );
}

export function canRecordDispatchHandover(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims)
    || (
      hasAnyAppRole(claims, ['branch_operator', 'branch_manager'])
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'dispatch.handover')
    );
}

export function canManageVendorApproval(claims: AppAccessClaims): boolean {
  return hasAnyAppRole(claims, ['food_science', 'finance', 'qa_release', 'executive_owner', 'admin']);
}

export function canVerifySupplierCoa(claims: AppAccessClaims): boolean {
  return hasAnyAppRole(claims, ['food_science', 'qa_release', 'executive_owner', 'admin']);
}

export function canRecordSensorySession(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims)
    || (
      hasAppRole(claims, 'branch_manager')
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'sensory.record')
    );
}

export function canRecordEnvironmentalCheck(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims)
    || (
      hasAnyAppRole(claims, ['branch_operator', 'branch_manager'])
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'environmental.record')
    );
}

export function canManageCapa(claims: AppAccessClaims, siteCode: string): boolean {
  return isGovernanceRole(claims)
    || (
      hasAppRole(claims, 'branch_manager')
      && hasSiteAccess(claims, siteCode)
      && hasCapability(claims, 'capa.manage')
    );
}

export function canManageDigitalLabels(claims: AppAccessClaims): boolean {
  return hasAnyAppRole(claims, ['knowledge_curator', 'qa_release', 'executive_owner', 'admin']);
}

export function canTransitionDigitalLabelStatus(
  claims: AppAccessClaims,
  currentStatus: DigitalLabelStatus,
  nextStatus: DigitalLabelStatus,
  hasActiveReleaseProjection: boolean = false,
): boolean {
  if (!canManageDigitalLabels(claims) || currentStatus === nextStatus) {
    return false;
  }

  const isValidTransition = (
    (currentStatus === 'draft' && (nextStatus === 'approved' || nextStatus === 'retired'))
    || (currentStatus === 'approved' && (nextStatus === 'released' || nextStatus === 'retired'))
    || (currentStatus === 'released' && (nextStatus === 'superseded' || nextStatus === 'retired'))
  );

  if (!isValidTransition) {
    return false;
  }

  if (nextStatus === 'released') {
    return isReleaseAuthority(claims) && hasActiveReleaseProjection;
  }

  return true;
}

export function canStartAgentWorkflow(claims: AppAccessClaims, siteCode: string | null = null): boolean {
  return isGovernanceRole(claims)
    || (
      siteCode !== null
      && hasAppRole(claims, 'branch_manager')
      && hasSiteAccess(claims, siteCode)
    );
}

export function canOperateAgentControlPlane(claims: AppAccessClaims): boolean {
  return isGovernanceRole(claims);
}

export function canViewAgentWorkflow(
  claims: AppAccessClaims,
  requestedBy: string | null,
  siteCode: string | null,
  currentActor: string | null = null,
): boolean {
  const normalizedRequestedBy = requestedBy?.trim() || null;
  const normalizedCurrentActor = currentActor?.trim() || null;

  return isGovernanceRole(claims)
    || (
      normalizedRequestedBy !== null
      && normalizedCurrentActor !== null
      && normalizedRequestedBy === normalizedCurrentActor
    )
    || (
      siteCode !== null
      && hasSiteAccess(claims, siteCode)
    );
}

export function canAuthorizeStationLogin(
  claims: AppAccessClaims,
  siteCode: string,
  operatorEmployeeCode: string,
): boolean {
  return isGovernanceRole(claims)
    || (hasAppRole(claims, 'branch_manager') && hasSiteAccess(claims, siteCode))
    || (claims.employeeCode === operatorEmployeeCode && hasSiteAccess(claims, siteCode));
}