const FULL_ADMIN_CAPABILITIES = [
  'batch.release_local',
  'override.approve_site',
  'training.verify',
  'station.certify',
  'dispatch.handover',
  'sensory.record',
  'environmental.record',
  'capa.manage',
];

export const DEFAULT_BRANCH_SITE_CODE = 'BKK-SILOM-01';
export const DEFAULT_GOVERNANCE_SITE_CODE = 'BKK-HQ-01';
export const DEFAULT_MARKET_SCOPE = 'th';
const BRANCH_OPERATOR_EMPLOYEE_CODE = 'EMP-BR-1001';
const BRANCH_MANAGER_EMPLOYEE_CODE = 'EMP-BM-1001';
const CENTRAL_OPERATOR_EMPLOYEE_CODE = 'EMP-CO-4001';
const KNOWLEDGE_CURATOR_EMPLOYEE_CODE = 'EMP-KC-5001';
const FOOD_SCIENCE_EMPLOYEE_CODE = 'EMP-FS-3001';
const OPERATIONS_EMPLOYEE_CODE = 'EMP-OP-6001';
const FINANCE_EMPLOYEE_CODE = 'EMP-FI-7001';
const QA_RELEASE_EMPLOYEE_CODE = 'EMP-QA-2001';
const EXECUTIVE_OWNER_EMPLOYEE_CODE = 'EMP-EO-8001';
const ADMIN_EMPLOYEE_CODE = 'EMP-ADM-9001';

const REVIEW_ROLES = [
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
];

const GOVERNANCE_ROLES = [
  'central_operator',
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
  'admin',
];

const RELEASE_AUTHORITY_ROLES = ['qa_release', 'executive_owner', 'admin'];
const HIGH_RISK_RELEASE_AUTHORITY_ROLES = ['executive_owner', 'admin'];
const OVERRIDE_APPROVAL_ROLES = ['central_operator', 'qa_release', 'executive_owner', 'admin'];
const BATCH_DISPOSITION_ROLES = ['central_operator', 'qa_release', 'admin'];
const VENDOR_APPROVAL_ROLES = ['food_science', 'finance', 'qa_release', 'executive_owner', 'admin'];
const SUPPLIER_COA_ROLES = ['food_science', 'qa_release', 'executive_owner', 'admin'];
const DIGITAL_LABEL_ROLES = ['knowledge_curator', 'qa_release', 'executive_owner', 'admin'];

const REVIEW_ROLE_ACCESS_MAP = {
  knowledge_curator: ['knowledge_curator', 'qa_release', 'executive_owner', 'admin'],
  food_science: ['food_science', 'qa_release', 'executive_owner', 'admin'],
  operations: ['operations', 'qa_release', 'executive_owner', 'admin'],
  finance: ['finance', 'qa_release', 'executive_owner', 'admin'],
  qa_release: ['qa_release', 'executive_owner', 'admin'],
  executive_owner: ['executive_owner', 'admin'],
};

const personaBlueprints = [
  {
    key: 'branch_operator',
    label: 'Branch Operator',
    emailPrefix: 'branch.operator',
    buildClaims: ({ branchSiteCode, marketScope }) => ({
      roles: ['branch_operator'],
      workspaceAudiences: ['branch'],
      siteCodes: [branchSiteCode],
      capabilities: ['dispatch.handover', 'environmental.record'],
      marketScopes: [marketScope],
      employeeCode: BRANCH_OPERATOR_EMPLOYEE_CODE,
    }),
    checks: {
      releaseAuthority: false,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: false,
      requestOperationalOverrideOther: false,
      approveOperationalOverrideHome: false,
      approveOperationalOverrideOther: false,
      trainingVerificationHome: false,
      trainingVerificationOther: false,
      stationCertificationHome: false,
      stationCertificationOther: false,
      dispatchHome: true,
      dispatchOther: false,
      sensoryHome: false,
      sensoryOther: false,
      environmentalHome: true,
      environmentalOther: false,
      capaHome: false,
      capaOther: false,
      vendorApproval: false,
      supplierCoa: false,
      digitalLabels: false,
    },
  },
  {
    key: 'branch_manager',
    label: 'Branch Manager',
    emailPrefix: 'branch.manager',
    buildClaims: ({ branchSiteCode, marketScope }) => ({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: [branchSiteCode],
      capabilities: [
        'override.approve_site',
        'training.verify',
        'station.certify',
        'dispatch.handover',
        'sensory.record',
        'environmental.record',
        'capa.manage',
      ],
      marketScopes: [marketScope],
      employeeCode: BRANCH_MANAGER_EMPLOYEE_CODE,
    }),
    checks: {
      releaseAuthority: false,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: false,
      approveOperationalOverrideHome: true,
      approveOperationalOverrideOther: false,
      trainingVerificationHome: true,
      trainingVerificationOther: false,
      stationCertificationHome: true,
      stationCertificationOther: false,
      dispatchHome: true,
      dispatchOther: false,
      sensoryHome: true,
      sensoryOther: false,
      environmentalHome: true,
      environmentalOther: false,
      capaHome: true,
      capaOther: false,
      vendorApproval: false,
      supplierCoa: false,
      digitalLabels: false,
    },
  },
  {
    key: 'central_operator',
    label: 'Central Operator',
    emailPrefix: 'central.operator',
    buildClaims: ({ branchSiteCode, governanceSiteCode, marketScope }) => ({
      roles: ['central_operator'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode, branchSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: CENTRAL_OPERATOR_EMPLOYEE_CODE,
    }),
  },
  {
    key: 'knowledge_curator',
    label: 'Knowledge Curator',
    emailPrefix: 'knowledge.curator',
    buildClaims: ({ governanceSiteCode, marketScope }) => ({
      roles: ['knowledge_curator'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: KNOWLEDGE_CURATOR_EMPLOYEE_CODE,
    }),
  },
  {
    key: 'food_science',
    label: 'Food Science',
    emailPrefix: 'food.science',
    buildClaims: ({ governanceSiteCode, marketScope }) => ({
      roles: ['food_science'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: FOOD_SCIENCE_EMPLOYEE_CODE,
    }),
    checks: {
      releaseAuthority: false,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: true,
      approveOperationalOverrideHome: false,
      approveOperationalOverrideOther: false,
      trainingVerificationHome: true,
      trainingVerificationOther: true,
      stationCertificationHome: true,
      stationCertificationOther: true,
      dispatchHome: true,
      dispatchOther: true,
      sensoryHome: true,
      sensoryOther: true,
      environmentalHome: true,
      environmentalOther: true,
      capaHome: true,
      capaOther: true,
      vendorApproval: true,
      supplierCoa: true,
      digitalLabels: false,
    },
  },
  {
    key: 'operations',
    label: 'Operations',
    emailPrefix: 'operations',
    buildClaims: ({ branchSiteCode, governanceSiteCode, marketScope }) => ({
      roles: ['operations'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode, branchSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: OPERATIONS_EMPLOYEE_CODE,
    }),
  },
  {
    key: 'finance',
    label: 'Finance',
    emailPrefix: 'finance',
    buildClaims: ({ governanceSiteCode, marketScope }) => ({
      roles: ['finance'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: FINANCE_EMPLOYEE_CODE,
    }),
  },
  {
    key: 'qa_release',
    label: 'QA Release',
    emailPrefix: 'qa.release',
    buildClaims: ({ branchSiteCode, governanceSiteCode, marketScope }) => ({
      roles: ['qa_release'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode, branchSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: QA_RELEASE_EMPLOYEE_CODE,
    }),
    checks: {
      releaseAuthority: true,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: true,
      approveOperationalOverrideHome: true,
      approveOperationalOverrideOther: true,
      trainingVerificationHome: true,
      trainingVerificationOther: true,
      stationCertificationHome: true,
      stationCertificationOther: true,
      dispatchHome: true,
      dispatchOther: true,
      sensoryHome: true,
      sensoryOther: true,
      environmentalHome: true,
      environmentalOther: true,
      capaHome: true,
      capaOther: true,
      vendorApproval: true,
      supplierCoa: true,
      digitalLabels: true,
    },
  },
  {
    key: 'executive_owner',
    label: 'Executive Owner',
    emailPrefix: 'executive.owner',
    buildClaims: ({ governanceSiteCode, marketScope }) => ({
      roles: ['executive_owner'],
      workspaceAudiences: ['central'],
      siteCodes: [governanceSiteCode],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: EXECUTIVE_OWNER_EMPLOYEE_CODE,
    }),
  },
  {
    key: 'admin',
    label: 'Admin',
    emailPrefix: 'admin',
    buildClaims: ({ branchSiteCode, governanceSiteCode, marketScope }) => ({
      roles: ['admin'],
      workspaceAudiences: ['central', 'branch'],
      siteCodes: [governanceSiteCode, branchSiteCode],
      capabilities: FULL_ADMIN_CAPABILITIES,
      marketScopes: [marketScope],
      employeeCode: ADMIN_EMPLOYEE_CODE,
    }),
    checks: {
      releaseAuthority: true,
      highRiskReleaseAuthority: true,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: true,
      approveOperationalOverrideHome: true,
      approveOperationalOverrideOther: true,
      trainingVerificationHome: true,
      trainingVerificationOther: true,
      stationCertificationHome: true,
      stationCertificationOther: true,
      dispatchHome: true,
      dispatchOther: true,
      sensoryHome: true,
      sensoryOther: true,
      environmentalHome: true,
      environmentalOther: true,
      capaHome: true,
      capaOther: true,
      vendorApproval: true,
      supplierCoa: true,
      digitalLabels: true,
    },
  },
];

function normalizeStringList(values) {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))];
}

function hasRole(claims, role) {
  return claims.roles.includes(role);
}

function hasAnyRole(claims, roles) {
  return roles.some((role) => hasRole(claims, role));
}

function hasCapability(claims, capability) {
  return claims.capabilities.includes(capability);
}

function hasSiteAccess(claims, siteCode) {
  return claims.siteCodes.includes(siteCode);
}

function isGovernanceRole(claims) {
  return hasAnyRole(claims, GOVERNANCE_ROLES);
}

function buildReviewRoleChecks(claims) {
  return Object.fromEntries(
    REVIEW_ROLES.map((reviewRole) => [reviewRole, hasAnyRole(claims, REVIEW_ROLE_ACCESS_MAP[reviewRole])]),
  );
}

function buildDerivedChecks(claims, branchSiteCode) {
  const isGovernance = isGovernanceRole(claims);
  const homeSiteAccess = hasSiteAccess(claims, branchSiteCode);
  const hasHomeSelfScope = claims.employeeCode === BRANCH_OPERATOR_EMPLOYEE_CODE && homeSiteAccess;
  const canApproveOverrideAtHome = hasAnyRole(claims, OVERRIDE_APPROVAL_ROLES)
    || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'override.approve_site'));
  const canBatchDispositionAtHome = hasAnyRole(claims, BATCH_DISPOSITION_ROLES)
    || (hasRole(claims, 'branch_manager') && homeSiteAccess);
  const canManageTrainingAtHome = isGovernance
    || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'training.verify'));
  const canManageStationAtHome = isGovernance
    || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'station.certify'));

  return {
    releaseAuthority: hasAnyRole(claims, RELEASE_AUTHORITY_ROLES),
    highRiskReleaseAuthority: hasAnyRole(claims, HIGH_RISK_RELEASE_AUTHORITY_ROLES),
    batchDispositionHome: canBatchDispositionAtHome,
    batchDispositionOther: hasAnyRole(claims, BATCH_DISPOSITION_ROLES),
    requestOperationalOverrideHome: isGovernance || (hasRole(claims, 'branch_manager') && homeSiteAccess),
    requestOperationalOverrideOther: isGovernance,
    approveOperationalOverrideHome: canApproveOverrideAtHome,
    approveOperationalOverrideOther: hasAnyRole(claims, OVERRIDE_APPROVAL_ROLES),
    trainingVerificationHome: isGovernance || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'training.verify')),
    trainingVerificationOther: isGovernance,
    stationCertificationHome: isGovernance || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'station.certify')),
    stationCertificationOther: isGovernance,
    dispatchHome: isGovernance
      || (hasAnyRole(claims, ['branch_operator', 'branch_manager']) && homeSiteAccess && hasCapability(claims, 'dispatch.handover')),
    dispatchOther: isGovernance,
    sensoryHome: isGovernance || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'sensory.record')),
    sensoryOther: isGovernance,
    environmentalHome: isGovernance
      || (hasAnyRole(claims, ['branch_operator', 'branch_manager']) && homeSiteAccess && hasCapability(claims, 'environmental.record')),
    environmentalOther: isGovernance,
    capaHome: isGovernance || (hasRole(claims, 'branch_manager') && homeSiteAccess && hasCapability(claims, 'capa.manage')),
    capaOther: isGovernance,
    vendorApproval: hasAnyRole(claims, VENDOR_APPROVAL_ROLES),
    supplierCoa: hasAnyRole(claims, SUPPLIER_COA_ROLES),
    digitalLabels: hasAnyRole(claims, DIGITAL_LABEL_ROLES),
    reviewRoles: buildReviewRoleChecks(claims),
    rlsVisibility: {
      knowledgePackageCount: isGovernance ? 1 : 0,
      reviewTaskCount: isGovernance ? REVIEW_ROLES.length : 0,
      homeBatchCount: (isGovernance || homeSiteAccess) ? 1 : 0,
      otherBatchCount: isGovernance ? 1 : 0,
      homeActiveOverrideCount: (isGovernance || homeSiteAccess) ? 1 : 0,
      homeDraftOverrideCount: (isGovernance || hasRole(claims, 'branch_manager')) && homeSiteAccess ? 1 : (isGovernance ? 1 : 0),
      otherActiveOverrideCount: isGovernance ? 1 : 0,
      homeTrainingVerificationCount: (canManageTrainingAtHome || hasHomeSelfScope) ? 1 : 0,
      otherTrainingVerificationCount: isGovernance ? 1 : 0,
      homeStationCertificationCount: (canManageStationAtHome || hasHomeSelfScope) ? 1 : 0,
      otherStationCertificationCount: isGovernance ? 1 : 0,
      homeDispatchEventCount: (isGovernance || homeSiteAccess) ? 1 : 0,
      otherDispatchEventCount: isGovernance ? 1 : 0,
    },
  };
}

function slugifySiteCode(siteCode) {
  return siteCode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function cloneClaims(claims) {
  return {
    roles: [...claims.roles],
    workspaceAudiences: [...claims.workspaceAudiences],
    siteCodes: [...claims.siteCodes],
    capabilities: [...claims.capabilities],
    marketScopes: [...claims.marketScopes],
    employeeCode: claims.employeeCode,
  };
}

function toAppMetadata(claims) {
  return {
    roles: [...claims.roles],
    workspace_audiences: [...claims.workspaceAudiences],
    site_codes: [...claims.siteCodes],
    capabilities: [...claims.capabilities],
    market_scopes: [...claims.marketScopes],
    employee_code: claims.employeeCode,
  };
}

function cloneChecks(checks) {
  return checks
    ? {
      ...checks,
      ...(checks.reviewRoles ? { reviewRoles: { ...checks.reviewRoles } } : {}),
    }
    : null;
}

export function buildPilotAuthPersonas(options = {}) {
  const branchSiteCode = options.branchSiteCode?.trim() || DEFAULT_BRANCH_SITE_CODE;
  const governanceSiteCode = options.governanceSiteCode?.trim() || DEFAULT_GOVERNANCE_SITE_CODE;
  const marketScope = options.marketScope?.trim() || DEFAULT_MARKET_SCOPE;
  const siteSlug = slugifySiteCode(branchSiteCode);

  return personaBlueprints.map((blueprint) => {
    const claims = cloneClaims(
      blueprint.buildClaims({
        branchSiteCode,
        governanceSiteCode,
        marketScope,
      }),
    );

    claims.roles = normalizeStringList(claims.roles);
    claims.workspaceAudiences = normalizeStringList(claims.workspaceAudiences);
    claims.siteCodes = normalizeStringList(claims.siteCodes);
    claims.capabilities = normalizeStringList(claims.capabilities);
    claims.marketScopes = normalizeStringList(claims.marketScopes);
    claims.employeeCode = claims.employeeCode?.trim() || null;

    return {
      key: blueprint.key,
      label: blueprint.label,
      email: `${blueprint.emailPrefix}.${siteSlug}@example.com`,
      claims,
      appMetadata: toAppMetadata(claims),
      checks: {
        ...buildDerivedChecks(claims, branchSiteCode),
        ...cloneChecks(blueprint.checks ?? null),
      },
    };
  });
}

export function buildPilotAuthSmokePersonas(options = {}) {
  return buildPilotAuthPersonas(options).filter((persona) => persona.checks !== null);
}

export function findPilotAuthPersona(key, options = {}) {
  return buildPilotAuthPersonas(options).find((persona) => persona.key === key) ?? null;
}

export function buildPilotAuthManifestPacket(options = {}) {
  const branchSiteCode = options.branchSiteCode?.trim() || DEFAULT_BRANCH_SITE_CODE;
  const governanceSiteCode = options.governanceSiteCode?.trim() || DEFAULT_GOVERNANCE_SITE_CODE;
  const marketScope = options.marketScope?.trim() || DEFAULT_MARKET_SCOPE;
  const personas = buildPilotAuthPersonas({
    branchSiteCode,
    governanceSiteCode,
    marketScope,
  });
  const smokePersonas = buildPilotAuthSmokePersonas({
    branchSiteCode,
    governanceSiteCode,
    marketScope,
  });

  return {
    generatedAt: new Date().toISOString(),
    branchSiteCode,
    governanceSiteCode,
    marketScope,
    personaCount: personas.length,
    smokePersonaCount: smokePersonas.length,
    smokePersonaKeys: smokePersonas.map((persona) => persona.key),
    personas: personas.map((persona) => ({
      key: persona.key,
      label: persona.label,
      email: persona.email,
      claims: persona.claims,
      appMetadata: persona.appMetadata,
      smokeCovered: smokePersonas.some((smokePersona) => smokePersona.key === persona.key),
    })),
  };
}