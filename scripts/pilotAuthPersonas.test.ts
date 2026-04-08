import { describe, expect, it } from 'vitest';

import {
  buildPilotAuthManifestPacket,
  buildPilotAuthPersonas,
  buildPilotAuthSmokePersonas,
  findPilotAuthPersona,
} from './lib/pilotAuthPersonas.mjs';

describe('pilotAuthPersonas', () => {
  it('builds the full pilot persona manifest from branch/governance site inputs', () => {
    const personas = buildPilotAuthPersonas({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(personas).toHaveLength(10);
    expect(personas.map((persona) => persona.key)).toEqual([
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
    ]);

    const branchManager = findPilotAuthPersona('branch_manager', {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });
    const qaRelease = findPilotAuthPersona('qa_release', {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });
    const admin = findPilotAuthPersona('admin', {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(branchManager).not.toBeNull();
    expect(qaRelease).not.toBeNull();
    expect(admin).not.toBeNull();

    expect(branchManager?.email).toBe('branch.manager.bkk-silom-01@example.com');
    expect(branchManager?.claims.siteCodes).toEqual(['BKK-SILOM-01']);
    expect(branchManager?.claims.capabilities).toEqual([
      'override.approve_site',
      'training.verify',
      'station.certify',
      'dispatch.handover',
      'sensory.record',
      'environmental.record',
      'capa.manage',
    ]);

    expect(qaRelease?.claims.siteCodes).toEqual(['BKK-HQ-01', 'BKK-SILOM-01']);
    expect(qaRelease?.claims.capabilities).toEqual([]);

    expect(admin?.appMetadata).toEqual({
      roles: ['admin'],
      workspace_audiences: ['central', 'branch'],
      site_codes: ['BKK-HQ-01', 'BKK-SILOM-01'],
      capabilities: [
        'batch.release_local',
        'override.approve_site',
        'training.verify',
        'station.certify',
        'dispatch.handover',
        'sensory.record',
        'environmental.record',
        'capa.manage',
      ],
      market_scopes: ['th'],
      employee_code: 'EMP-ADM-9001',
    });
  });

  it('exposes a stable smoke set with checks attached for all current pilot personas', () => {
    const smokePersonas = buildPilotAuthSmokePersonas({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(smokePersonas.map((persona) => persona.key)).toEqual([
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
    ]);
    expect(smokePersonas.every((persona) => persona.checks !== null)).toBe(true);
    expect(smokePersonas.every((persona) => persona.email.endsWith('@example.com'))).toBe(true);
    expect(smokePersonas.find((persona) => persona.key === 'central_operator')?.checks.batchDispositionOther).toBe(true);
    expect(smokePersonas.find((persona) => persona.key === 'knowledge_curator')?.checks.reviewRoles.knowledge_curator).toBe(true);
    expect(smokePersonas.find((persona) => persona.key === 'finance')?.checks.vendorApproval).toBe(true);
    expect(smokePersonas.find((persona) => persona.key === 'executive_owner')?.checks.highRiskReleaseAuthority).toBe(true);
    expect(smokePersonas.find((persona) => persona.key === 'branch_operator')?.checks.rlsVisibility).toEqual({
      knowledgePackageCount: 0,
      reviewTaskCount: 0,
      homeBatchCount: 1,
      otherBatchCount: 0,
      homeActiveOverrideCount: 1,
      homeDraftOverrideCount: 0,
      otherActiveOverrideCount: 0,
      homeTrainingVerificationCount: 1,
      otherTrainingVerificationCount: 0,
      homeStationCertificationCount: 1,
      otherStationCertificationCount: 0,
      homeDispatchEventCount: 1,
      otherDispatchEventCount: 0,
    });
    expect(smokePersonas.find((persona) => persona.key === 'operations')?.checks.rlsVisibility).toEqual({
      knowledgePackageCount: 1,
      reviewTaskCount: 6,
      homeBatchCount: 1,
      otherBatchCount: 1,
      homeActiveOverrideCount: 1,
      homeDraftOverrideCount: 1,
      otherActiveOverrideCount: 1,
      homeTrainingVerificationCount: 1,
      otherTrainingVerificationCount: 1,
      homeStationCertificationCount: 1,
      otherStationCertificationCount: 1,
      homeDispatchEventCount: 1,
      otherDispatchEventCount: 1,
    });
  });

  it('builds a printable auth manifest packet for provisioning handoff', () => {
    const packet = buildPilotAuthManifestPacket({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(packet.branchSiteCode).toBe('BKK-SILOM-01');
    expect(packet.governanceSiteCode).toBe('BKK-HQ-01');
    expect(packet.marketScope).toBe('th');
    expect(packet.personaCount).toBe(10);
    expect(packet.smokePersonaCount).toBe(10);
    expect(packet.smokePersonaKeys).toEqual([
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
    ]);
    expect(packet.personas.find((persona) => persona.key === 'knowledge_curator')).toMatchObject({
      email: 'knowledge.curator.bkk-silom-01@example.com',
      smokeCovered: true,
    });
  });
});