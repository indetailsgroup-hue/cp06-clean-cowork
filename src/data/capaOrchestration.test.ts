import { describe, expect, it } from 'vitest';
import { normalizeAppAccessClaims } from './accessControl';
import {
  buildDispatchCapaOpenFormState,
  buildEnvironmentalCapaOpenFormState,
  buildOperationalOverrideCapaOpenFormState,
  formatDateTimeLocalInputValue,
  getCapaAttentionLabel,
  getCapaAttentionLevel,
  summarizeCapaAttention,
} from './capaOrchestration';

describe('capaOrchestration', () => {
  it('builds environmental CAPA defaults from live employee claims and severity heuristics', () => {
    const claims = normalizeAppAccessClaims({ employeeCode: 'EMP-ENV-01' });
    const draft = buildEnvironmentalCapaOpenFormState({
      id: 'check-1',
      checkCode: 'ENV-001',
      siteCode: 'BKK-SILOM-01',
      zoneCode: 'prep_cold',
      stationCode: 'prep_table',
      batchId: 'batch-1',
      batchCode: 'PB-001',
      releaseProjectionId: 'projection-1',
      checkType: 'atp_swab',
      measuredValue: 88,
      measurementUnit: 'RLU',
      resultStatus: 'fail',
      observedAt: '2026-04-09T00:00:00Z',
      observedBy: 'branch.manager@thai-curry.local',
      evidenceUri: null,
      followUpRequired: true,
      notes: 'Deep reclean required',
    }, claims, new Date('2026-04-09T00:00:00Z'));

    expect(draft.ownerEmployeeCode).toBe('EMP-ENV-01');
    expect(draft.dueAt).toBe(formatDateTimeLocalInputValue('2026-04-09T04:00:00Z'));
    expect(draft.problemStatement).toContain('returned Fail');
  });

  it('builds dispatch CAPA defaults with faster SLA for warning delays', () => {
    const claims = normalizeAppAccessClaims({ employeeCode: 'EMP-DSP-01' });
    const draft = buildDispatchCapaOpenFormState({
      id: 'handover-2',
      orderReference: 'ORD-002',
      siteCode: 'BKK-SILOM-01',
      menuKey: 'massaman-gai',
      runtimeKey: 'cp03',
      batchId: 'batch-2',
      batchCode: 'PB-002',
      releaseProjectionId: 'projection-2',
      handoverStatus: 'warning',
      riderReference: 'RIDER-88',
      packagingType: 'sealed_bowl',
      sealCheck: 'warning',
      finalTempC: 66,
      dispatchWindowMin: 24,
      delayMinutes: 9,
      delayReason: 'traffic',
      handoverEvidenceUri: null,
      recordedBy: 'branch.operator@thai-curry.local',
      recordedAt: '2026-04-09T00:50:00Z',
      notes: 'Queued for follow-up',
    }, claims, new Date('2026-04-09T00:00:00Z'));

    expect(draft.ownerEmployeeCode).toBe('EMP-DSP-01');
    expect(draft.dueAt).toBe(formatDateTimeLocalInputValue('2026-04-09T04:50:00Z'));
    expect(draft.capaCode).toBe('CAPA-ORD-002');
  });

  it('builds override CAPA defaults and clamps due date to the effective window', () => {
    const claims = normalizeAppAccessClaims({ employeeCode: 'EMP-OVR-01' });
    const draft = buildOperationalOverrideCapaOpenFormState({
      id: 'override-2',
      overrideCode: 'OVR-002',
      siteCode: 'BKK-SILOM-01',
      runtimeKey: 'cp03',
      releaseProjectionId: 'projection-4',
      packageId: null,
      targetScope: 'site_only',
      targetKey: null,
      requestType: 'seal_substitution',
      title: 'Use temporary seal stock',
      riskLevel: 'high',
      requestedAdjustment: { seal_type: 'backup_stock' },
      justification: 'Primary seal stock delayed',
      requestedBy: 'branch.manager@thai-curry.local',
      requestStatus: 'approved',
      reviewNotes: null,
      approvedBy: null,
      approvedAt: null,
      effectiveFrom: '2026-04-09T00:45:00Z',
      effectiveUntil: '2026-04-09T03:00:00Z',
      activatedAt: null,
      expiredAt: null,
      revertedAt: null,
      revertNotes: null,
      evidenceUri: null,
      createdAt: '2026-04-09T00:45:00Z',
      updatedAt: '2026-04-09T00:45:00Z',
    }, claims, new Date('2026-04-09T00:00:00Z'));

    expect(draft.ownerEmployeeCode).toBe('EMP-OVR-01');
    expect(draft.dueAt).toBe(formatDateTimeLocalInputValue('2026-04-09T03:00:00Z'));
    expect(draft.problemStatement).toContain('OVR-002');
  });

  it('summarizes CAPA attention buckets from due_at and case status', () => {
    const now = new Date('2026-04-09T12:00:00Z');
    const summary = summarizeCapaAttention([
      { status: 'open', dueAt: '2026-04-09T11:00:00Z' },
      { status: 'in_progress', dueAt: '2026-04-10T08:00:00Z' },
      { status: 'awaiting_verification', dueAt: null },
      { status: 'closed', dueAt: '2026-04-09T08:00:00Z' },
    ], now);

    expect(summary).toEqual({
      overdueCount: 1,
      dueSoonCount: 1,
      scheduledCount: 0,
      noDueCount: 1,
      completedCount: 1,
    });
    expect(getCapaAttentionLevel({ status: 'open', dueAt: '2026-04-09T11:00:00Z' }, now)).toBe('overdue');
    expect(getCapaAttentionLabel('due_soon')).toBe('Due soon');
  });
});