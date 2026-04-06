import { describe, expect, it } from 'vitest';
import {
  canApproveOperationalOverride,
  canAccessWorkspaceAudience,
  canAuthorizeStationLogin,
  canManageBatchDisposition,
  canManageCapa,
  canManageDigitalLabels,
  canTransitionDigitalLabelStatus,
  canManageVendorApproval,
  canOperateAgentControlPlane,
  canManageStationCertification,
  canManageTrainingVerification,
  canRecordDispatchHandover,
  canRecordEnvironmentalCheck,
  canRecordSensorySession,
  canRequestOperationalOverride,
  canStartAgentWorkflow,
  canVerifySupplierCoa,
  canViewAgentWorkflow,
  canReviewTaskRole,
  extractAccessClaimsFromJwtPayload,
  hasCapability,
  hasSiteAccess,
  isGovernanceRole,
  isHighRiskReleaseAuthority,
  isReleaseAuthority,
  normalizeAppAccessClaims,
} from './accessControl';

describe('accessControl', () => {
  it('extracts and normalizes JWT app metadata into frontend access claims', () => {
    const claims = extractAccessClaimsFromJwtPayload({
      app_metadata: {
        roles: ['branch_manager', 'branch_manager', 'unknown-role'],
        workspace_audiences: ['branch', 'branch', 'invalid'],
        site_codes: ['BKK-SILOM-01', '  BKK-SILOM-01  ', ''],
        capabilities: ['batch.release_local', 'batch.release_local', ''],
        market_scopes: ['th', 'th', ''],
        employee_code: ' EMP-1042 ',
      },
    });

    expect(claims).toEqual({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
      capabilities: ['batch.release_local'],
      marketScopes: ['th'],
      employeeCode: 'EMP-1042',
    });
  });

  it('maps governance, release, and high-risk authorities correctly', () => {
    const qaClaims = normalizeAppAccessClaims({
      roles: ['qa_release'],
      workspaceAudiences: ['central'],
    });
    const executiveClaims = normalizeAppAccessClaims({
      roles: ['executive_owner'],
      workspaceAudiences: ['central'],
    });

    expect(isGovernanceRole(qaClaims)).toBe(true);
    expect(isReleaseAuthority(qaClaims)).toBe(true);
    expect(isHighRiskReleaseAuthority(qaClaims)).toBe(false);

    expect(isReleaseAuthority(executiveClaims)).toBe(true);
    expect(isHighRiskReleaseAuthority(executiveClaims)).toBe(true);
  });

  it('checks workspace audience and site access for branch roles', () => {
    const claims = normalizeAppAccessClaims({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
    });

    expect(canAccessWorkspaceAudience(claims, 'branch')).toBe(true);
    expect(canAccessWorkspaceAudience(claims, 'central')).toBe(false);
    expect(hasSiteAccess(claims, 'BKK-SILOM-01')).toBe(true);
    expect(hasSiteAccess(claims, 'BKK-RAMA9-02')).toBe(false);
  });

  it('matches review-task authority to the same role rules as the SQL helper', () => {
    const foodScienceClaims = normalizeAppAccessClaims({
      roles: ['food_science'],
      workspaceAudiences: ['central'],
    });
    const releaseClaims = normalizeAppAccessClaims({
      roles: ['qa_release'],
      workspaceAudiences: ['central'],
    });

    expect(canReviewTaskRole(foodScienceClaims, 'food_science')).toBe(true);
    expect(canReviewTaskRole(foodScienceClaims, 'finance')).toBe(false);

    expect(canReviewTaskRole(releaseClaims, 'food_science')).toBe(true);
    expect(canReviewTaskRole(releaseClaims, 'qa_release')).toBe(true);
    expect(canReviewTaskRole(releaseClaims, 'executive_owner')).toBe(false);
  });

  it('matches batch disposition authority to the documented four-role contract', () => {
    const branchManagerClaims = normalizeAppAccessClaims({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
    });
    const centralOperatorClaims = normalizeAppAccessClaims({
      roles: ['central_operator'],
      workspaceAudiences: ['central'],
    });
    const releaseClaims = normalizeAppAccessClaims({
      roles: ['qa_release'],
      workspaceAudiences: ['central'],
    });
    const adminClaims = normalizeAppAccessClaims({
      roles: ['admin'],
      workspaceAudiences: ['central'],
    });
    const executiveClaims = normalizeAppAccessClaims({
      roles: ['executive_owner'],
      workspaceAudiences: ['central'],
    });

    expect(canManageBatchDisposition(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canManageBatchDisposition(branchManagerClaims, 'BKK-RAMA9-02')).toBe(false);
    expect(canManageBatchDisposition(centralOperatorClaims, 'BKK-RAMA9-02')).toBe(true);
    expect(canManageBatchDisposition(releaseClaims, 'BKK-RAMA9-02')).toBe(true);
    expect(canManageBatchDisposition(adminClaims, 'BKK-RAMA9-02')).toBe(true);
    expect(canManageBatchDisposition(executiveClaims, 'BKK-RAMA9-02')).toBe(false);
  });

  it('maps phase-2 capability-driven override and training permissions', () => {
    const branchManagerClaims = normalizeAppAccessClaims({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
      capabilities: ['override.approve_site', 'training.verify', 'station.certify'],
    });

    expect(canRequestOperationalOverride(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canApproveOperationalOverride(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canApproveOperationalOverride(branchManagerClaims, 'BKK-RAMA9-02')).toBe(false);
    expect(canManageTrainingVerification(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canManageStationCertification(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(hasCapability(branchManagerClaims, 'training.verify')).toBe(true);
  });

  it('maps dispatch capability and station-login permissions to the same rules as the SQL helpers', () => {
    const dispatchCapableOperatorClaims = normalizeAppAccessClaims({
      roles: ['branch_operator'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
      capabilities: ['dispatch.handover'],
      employeeCode: 'EMP-1042',
    });
    const operatorClaims = normalizeAppAccessClaims({
      roles: ['branch_operator'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
      employeeCode: 'EMP-1042',
    });
    const governanceClaims = normalizeAppAccessClaims({
      roles: ['central_operator'],
      workspaceAudiences: ['central'],
    });

    expect(canRecordDispatchHandover(dispatchCapableOperatorClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canRecordDispatchHandover(operatorClaims, 'BKK-SILOM-01')).toBe(false);
    expect(canRecordDispatchHandover(dispatchCapableOperatorClaims, 'BKK-RAMA9-02')).toBe(false);
    expect(canRecordDispatchHandover(governanceClaims, 'BKK-RAMA9-02')).toBe(true);

    expect(canAuthorizeStationLogin(operatorClaims, 'BKK-SILOM-01', 'EMP-1042')).toBe(true);
    expect(canAuthorizeStationLogin(operatorClaims, 'BKK-SILOM-01', 'EMP-9999')).toBe(false);
    expect(canAuthorizeStationLogin(governanceClaims, 'BKK-RAMA9-02', 'EMP-9999')).toBe(true);
  });

  it('maps phase-2b vendor, sensory, environmental, CAPA, and label guards to the frontend contract', () => {
    const branchManagerClaims = normalizeAppAccessClaims({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
      capabilities: ['sensory.record', 'environmental.record', 'capa.manage'],
    });
    const branchOperatorClaims = normalizeAppAccessClaims({
      roles: ['branch_operator'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
      capabilities: ['environmental.record'],
    });
    const foodScienceClaims = normalizeAppAccessClaims({
      roles: ['food_science'],
      workspaceAudiences: ['central'],
    });
    const curatorClaims = normalizeAppAccessClaims({
      roles: ['knowledge_curator'],
      workspaceAudiences: ['central'],
    });
    const releaseClaims = normalizeAppAccessClaims({
      roles: ['qa_release'],
      workspaceAudiences: ['central'],
    });

    expect(canManageVendorApproval(foodScienceClaims)).toBe(true);
    expect(canVerifySupplierCoa(foodScienceClaims)).toBe(true);
    expect(canManageVendorApproval(branchManagerClaims)).toBe(false);

    expect(canRecordSensorySession(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canRecordSensorySession(branchManagerClaims, 'BKK-RAMA9-02')).toBe(false);
    expect(canRecordEnvironmentalCheck(branchOperatorClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canRecordEnvironmentalCheck(branchOperatorClaims, 'BKK-RAMA9-02')).toBe(false);
    expect(canManageCapa(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canManageCapa(branchManagerClaims, 'BKK-RAMA9-02')).toBe(false);

    expect(canManageDigitalLabels(curatorClaims)).toBe(true);
    expect(canManageDigitalLabels(branchOperatorClaims)).toBe(false);
    expect(canTransitionDigitalLabelStatus(curatorClaims, 'draft', 'approved')).toBe(true);
    expect(canTransitionDigitalLabelStatus(curatorClaims, 'approved', 'released', true)).toBe(false);
    expect(canTransitionDigitalLabelStatus(releaseClaims, 'approved', 'released', false)).toBe(false);
    expect(canTransitionDigitalLabelStatus(releaseClaims, 'approved', 'released', true)).toBe(true);
    expect(canTransitionDigitalLabelStatus(curatorClaims, 'released', 'superseded')).toBe(true);
    expect(canTransitionDigitalLabelStatus(curatorClaims, 'released', 'approved')).toBe(false);
  });

  it('maps agent control-plane workflow visibility and operation guards to the frontend contract', () => {
    const branchManagerClaims = normalizeAppAccessClaims({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
    });
    const governanceClaims = normalizeAppAccessClaims({
      roles: ['knowledge_curator'],
      workspaceAudiences: ['central'],
    });

    expect(canStartAgentWorkflow(branchManagerClaims, 'BKK-SILOM-01')).toBe(true);
    expect(canStartAgentWorkflow(branchManagerClaims, 'BKK-RAMA9-02')).toBe(false);
    expect(canStartAgentWorkflow(governanceClaims)).toBe(true);

    expect(canOperateAgentControlPlane(branchManagerClaims)).toBe(false);
    expect(canOperateAgentControlPlane(governanceClaims)).toBe(true);

    expect(canViewAgentWorkflow(branchManagerClaims, 'manager@thai-curry.local', 'BKK-SILOM-01', 'other@thai-curry.local')).toBe(true);
    expect(canViewAgentWorkflow(branchManagerClaims, 'manager@thai-curry.local', 'BKK-RAMA9-02', 'other@thai-curry.local')).toBe(false);
    expect(canViewAgentWorkflow(branchManagerClaims, 'manager@thai-curry.local', null, 'manager@thai-curry.local')).toBe(true);
    expect(canViewAgentWorkflow(governanceClaims, 'someone@thai-curry.local', 'BKK-RAMA9-02', null)).toBe(true);
  });
});