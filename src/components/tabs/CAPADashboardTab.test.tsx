import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeAppAccessClaims } from '../../data/accessControl';
import * as capaBackend from '../../data/capaBackend';
import * as capaDashboardBackend from '../../data/capaDashboardBackend';
import { createDeferred } from '../../test/createDeferred';
import { CAPADashboardTab } from './CAPADashboardTab';

describe('CAPADashboardTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the sign-in gate when live auth is required', async () => {
    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'auth required detail',
      actor: null,
      liveClaims: normalizeAppAccessClaims(),
      liveCaseCount: null,
      configured: true,
    });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getByText(/Sign in to live CAPA queue/i)).toBeTruthy();
    });

    expect(screen.getByText(/auth required detail/i)).toBeTruthy();
    expect(screen.getByText(/Cross-trigger CAPA queue/i)).toBeTruthy();
  });

  it('renders resolved cross-trigger cases and submits CAPA actions', async () => {
    const user = userEvent.setup();

    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
        employeeCode: 'EMP-QA-77',
      }),
      liveCaseCount: 2,
      configured: true,
    });
    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-env-1',
          capaCode: 'CAPA-ENV-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-1',
          title: 'Environmental ATP failure',
          problemStatement: 'ATP swab failed after close-down clean',
          containmentAction: 'Hold station and reclean',
          rootCause: 'Sanitizer drift',
          correctiveAction: 'Reset sanitizer mix',
          preventiveAction: 'Add shift verification',
          ownerEmployeeCode: 'EMP-201',
          dueAt: '2026-04-10T02:00:00Z',
          status: 'awaiting_verification',
          context: { check_code: 'ENV-001' },
          verificationNotes: 'Reswab on next open',
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-09T00:00:00Z',
          updatedAt: '2026-04-09T01:00:00Z',
        },
        {
          id: 'capa-dsp-1',
          capaCode: 'CAPA-DSP-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'dispatch_handover_event',
          triggerReferenceId: 'handover-1',
          title: 'Dispatch seal exception',
          problemStatement: 'Seal check warning on delayed handover',
          containmentAction: 'Stop dispatch and replace packaging',
          rootCause: null,
          correctiveAction: null,
          preventiveAction: null,
          ownerEmployeeCode: 'EMP-202',
          dueAt: null,
          status: 'in_progress',
          context: { order_reference: 'ORD-001' },
          verificationNotes: null,
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-09T00:00:00Z',
          updatedAt: '2026-04-09T01:00:00Z',
        },
      ],
      evidence: [
        {
          id: 'evidence-1',
          caseId: 'capa-env-1',
          evidenceType: 'photo',
          evidenceUri: 'https://example.com/evidence.png',
          note: 'Photo after reclean',
          recordedBy: 'qa.release@thai-curry.local',
          recordedAt: '2026-04-09T01:15:00Z',
          createdAt: '2026-04-09T01:15:00Z',
        },
      ],
      environmentalChecks: [
        {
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
          observedAt: '2026-04-09T00:30:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Deep reclean required',
        },
      ],
      dispatchHandovers: [
        {
          id: 'handover-1',
          orderReference: 'ORD-001',
          siteCode: 'BKK-SILOM-01',
          menuKey: 'gaeng-kiew-wan',
          runtimeKey: 'cp02',
          batchId: 'batch-2',
          batchCode: 'PB-002',
          releaseProjectionId: 'projection-2',
          handoverStatus: 'delayed',
          riderReference: 'RIDER-77',
          packagingType: 'sealed_bowl',
          sealCheck: 'warning',
          finalTempC: 64,
          dispatchWindowMin: 25,
          delayMinutes: 11,
          delayReason: 'traffic',
          handoverEvidenceUri: 'https://example.com/handover.png',
          recordedBy: 'branch.manager@thai-curry.local',
          recordedAt: '2026-04-09T00:42:00Z',
          notes: 'Escalated to QA',
        },
      ],
      operationalOverrides: [],
      recentDispatchHandovers: [],
      recentOperationalOverrides: [],
      error: null,
      fetchedAt: '2026-04-09T01:20:00Z',
    });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});
    const appendEvidenceSpy = vi.spyOn(capaBackend, 'appendCapaEvidence').mockResolvedValue({
      ok: true,
      evidenceId: 'evidence-2',
      message: 'Evidence appended',
    });
    vi.spyOn(capaBackend, 'transitionCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-env-1',
      message: 'Case transitioned',
    });

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getAllByText('CAPA-ENV-001').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText(/ENV-001/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/ORD-001/i)).toBeTruthy();
    expect(screen.getByText(/Photo after reclean/i)).toBeTruthy();

    const evidenceUriInputs = screen.getAllByPlaceholderText('https://...');
    await user.type(evidenceUriInputs[0], 'https://example.com/new-evidence.png');
    await user.click(screen.getAllByRole('button', { name: /Append evidence/i })[0]);

    await waitFor(() => {
      expect(appendEvidenceSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          caseId: 'capa-env-1',
          evidenceUri: 'https://example.com/new-evidence.png',
        }),
      });
    });
  });

  it('blocks close transitions locally until root cause, corrective action, and preventive action are filled', async () => {
    const user = userEvent.setup();

    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
      }),
      liveCaseCount: 1,
      configured: true,
    });
    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-close-1',
          capaCode: 'CAPA-ENV-010',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-10',
          title: 'Close validation regression',
          problemStatement: 'Follow-up close package is incomplete',
          containmentAction: 'Hold the station',
          rootCause: null,
          correctiveAction: null,
          preventiveAction: null,
          ownerEmployeeCode: 'EMP-210',
          dueAt: null,
          status: 'awaiting_verification',
          context: { check_code: 'ENV-010' },
          verificationNotes: null,
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-09T00:00:00Z',
          updatedAt: '2026-04-09T01:00:00Z',
        },
      ],
      evidence: [],
      environmentalChecks: [],
      dispatchHandovers: [],
      operationalOverrides: [],
      recentDispatchHandovers: [],
      recentOperationalOverrides: [],
      error: null,
      fetchedAt: '2026-04-09T01:20:00Z',
    });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});
    const transitionSpy = vi.spyOn(capaBackend, 'transitionCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-close-1',
      message: 'Case transitioned',
    });

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getAllByText('CAPA-ENV-010').length).toBeGreaterThan(0);
    });

    const caseCard = screen.getByRole('button', { name: /Update CAPA case/i }).closest('article');
    expect(caseCard).toBeTruthy();
    if (!caseCard) {
      return;
    }

    const caseWithin = within(caseCard);
    await user.selectOptions(caseWithin.getByLabelText(/Next status/i), 'closed');

    const updateButton = caseWithin.getByRole('button', { name: /Update CAPA case/i }) as HTMLButtonElement;
    expect(updateButton.disabled).toBe(true);
    expect(caseWithin.getByText(/ต้องระบุ root cause, corrective action, preventive action ก่อนเปลี่ยน CAPA case เป็น closed/i)).toBeTruthy();
    expect(transitionSpy).not.toHaveBeenCalled();

    await user.type(caseWithin.getByLabelText(/Root cause/i), 'Sanitizer drift');
    await user.type(caseWithin.getByLabelText(/Corrective action/i), 'Reset sanitizer mix');
    await user.type(caseWithin.getByLabelText(/Preventive action/i), 'Add shift-start concentration check');

    expect(updateButton.disabled).toBe(false);
    await user.click(updateButton);

    await waitFor(() => {
      expect(transitionSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          caseId: 'capa-close-1',
          nextStatus: 'closed',
          rootCause: 'Sanitizer drift',
          correctiveAction: 'Reset sanitizer mix',
          preventiveAction: 'Add shift-start concentration check',
          expectedUpdatedAt: '2026-04-09T01:00:00Z',
        }),
      });
    });
  });

  it('updates CAPA assignment and due date for an existing case', async () => {
    const user = userEvent.setup();

    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
      }),
      liveCaseCount: 1,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-env-1',
          capaCode: 'CAPA-ENV-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-1',
          title: 'Environmental ATP failure',
          problemStatement: 'ATP swab failed after close-down clean',
          containmentAction: 'Hold station and reclean',
          rootCause: 'Sanitizer drift',
          correctiveAction: 'Reset sanitizer mix',
          preventiveAction: 'Add shift verification',
          ownerEmployeeCode: 'EMP-201',
          dueAt: '2026-04-10T02:00:00Z',
          status: 'awaiting_verification',
          context: { check_code: 'ENV-001' },
          verificationNotes: 'Reswab on next open',
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-09T00:00:00Z',
          updatedAt: '2026-04-09T01:00:00Z',
        },
      ],
      evidence: [],
      environmentalChecks: [
        {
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
          observedAt: '2026-04-09T00:30:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Deep reclean required',
        },
      ],
      dispatchHandovers: [],
      operationalOverrides: [],
      recentDispatchHandovers: [],
      recentOperationalOverrides: [],
      error: null,
      fetchedAt: '2026-04-09T01:20:00Z',
    });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});
    const updateAssignmentSpy = vi.spyOn(capaBackend, 'updateCapaCaseAssignment').mockResolvedValue({
      ok: true,
      caseId: 'capa-env-1',
      message: 'Assignment updated',
    });

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getAllByText('CAPA-ENV-001').length).toBeGreaterThan(0);
    });

    const ownerInput = screen.getAllByLabelText(/Owner employee code/i)[0] as HTMLInputElement;
    const dueInput = screen.getAllByLabelText(/Due at/i)[0] as HTMLInputElement;
    await user.clear(ownerInput);
    await user.type(ownerInput, 'EMP-777');
    await user.clear(dueInput);
    await user.type(dueInput, '2026-04-11T09:30');
    await user.click(screen.getAllByRole('button', { name: /Update assignment/i })[0]);

    await waitFor(() => {
      expect(updateAssignmentSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          caseId: 'capa-env-1',
          ownerEmployeeCode: 'EMP-777',
          clearDueAt: false,
          expectedUpdatedAt: '2026-04-09T01:00:00Z',
        }),
      });
    });

    expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
  });

  it('locks terminal CAPA cases in the shared dashboard', async () => {
    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
      }),
      liveCaseCount: 1,
      configured: true,
    });
    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-closed-1',
          capaCode: 'CAPA-ENV-099',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-99',
          title: 'Closed case should be read-only',
          problemStatement: 'Already closed',
          containmentAction: 'Complete',
          rootCause: 'Done',
          correctiveAction: 'Done',
          preventiveAction: 'Done',
          ownerEmployeeCode: 'EMP-201',
          dueAt: '2026-04-10T02:00:00Z',
          status: 'closed',
          context: { check_code: 'ENV-099' },
          verificationNotes: 'Verified',
          verifiedBy: 'qa.release@thai-curry.local',
          verifiedAt: '2026-04-09T01:00:00Z',
          closedAt: '2026-04-09T02:00:00Z',
          createdAt: '2026-04-09T00:00:00Z',
          updatedAt: '2026-04-09T02:00:00Z',
        },
      ],
      evidence: [],
      environmentalChecks: [],
      dispatchHandovers: [],
      operationalOverrides: [],
      recentDispatchHandovers: [],
      recentOperationalOverrides: [],
      error: null,
      fetchedAt: '2026-04-09T02:10:00Z',
    });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getAllByText('CAPA-ENV-099').length).toBeGreaterThan(0);
    });

    const terminalCard = screen.getAllByText('CAPA-ENV-099')[0]?.closest('article');
    expect(terminalCard).toBeTruthy();
    if (!terminalCard) {
      return;
    }

    const caseWithin = within(terminalCard);
    expect((caseWithin.getByLabelText(/Owner employee code/i) as HTMLInputElement).disabled).toBe(true);
    expect((caseWithin.getByLabelText(/Next status/i) as HTMLSelectElement).disabled).toBe(true);
    expect(caseWithin.getAllByRole('button', { name: /Terminal case locked/i }).length).toBeGreaterThan(0);
  });

  it('requires reselecting a current CAPA transition after refresh changes the live status', async () => {
    const user = userEvent.setup();

    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
      }),
      liveCaseCount: 1,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot')
      .mockResolvedValueOnce({
        cases: [
          {
            id: 'capa-refresh-1',
            capaCode: 'CAPA-ENV-020',
            siteCode: 'BKK-SILOM-01',
            triggerType: 'environmental_check',
            triggerReferenceId: 'check-20',
            title: 'Refresh should invalidate stale transition',
            problemStatement: 'Initial status awaiting verification',
            containmentAction: 'Hold station',
            rootCause: 'Sanitizer drift',
            correctiveAction: 'Reset sanitizer mix',
            preventiveAction: 'Audit daily',
            ownerEmployeeCode: 'EMP-201',
            dueAt: null,
            status: 'awaiting_verification',
            context: { check_code: 'ENV-020' },
            verificationNotes: null,
            verifiedBy: null,
            verifiedAt: null,
            closedAt: null,
            createdAt: '2026-04-09T00:00:00Z',
            updatedAt: '2026-04-09T01:00:00Z',
          },
        ],
        evidence: [],
        environmentalChecks: [],
        dispatchHandovers: [],
        operationalOverrides: [],
        recentDispatchHandovers: [],
        recentOperationalOverrides: [],
        error: null,
        fetchedAt: '2026-04-09T01:20:00Z',
      })
      .mockResolvedValueOnce({
        cases: [
          {
            id: 'capa-refresh-1',
            capaCode: 'CAPA-ENV-020',
            siteCode: 'BKK-SILOM-01',
            triggerType: 'environmental_check',
            triggerReferenceId: 'check-20',
            title: 'Refresh should invalidate stale transition',
            problemStatement: 'Live status advanced elsewhere',
            containmentAction: 'Hold station',
            rootCause: 'Sanitizer drift',
            correctiveAction: 'Reset sanitizer mix',
            preventiveAction: 'Audit daily',
            ownerEmployeeCode: 'EMP-201',
            dueAt: null,
            status: 'in_progress',
            context: { check_code: 'ENV-020' },
            verificationNotes: null,
            verifiedBy: null,
            verifiedAt: null,
            closedAt: null,
            createdAt: '2026-04-09T00:00:00Z',
            updatedAt: '2026-04-09T02:00:00Z',
          },
        ],
        evidence: [],
        environmentalChecks: [],
        dispatchHandovers: [],
        operationalOverrides: [],
        recentDispatchHandovers: [],
        recentOperationalOverrides: [],
        error: null,
        fetchedAt: '2026-04-09T02:00:00Z',
      });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});
    const transitionSpy = vi.spyOn(capaBackend, 'transitionCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-refresh-1',
      message: 'Transitioned',
    });

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getAllByText('CAPA-ENV-020').length).toBeGreaterThan(0);
    });

    await user.selectOptions(screen.getByLabelText(/Next status/i), 'closed');
    await user.click(screen.getByRole('button', { name: /Refresh queue/i }));

    await waitFor(() => {
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    expect((screen.getByLabelText(/Next status/i) as HTMLSelectElement).value).toBe('');
    expect((screen.getByRole('button', { name: /Review current transition/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Live CAPA case state changed after refresh. Choose a current transition before submitting./i)).toBeTruthy();
    expect(transitionSpy).not.toHaveBeenCalled();
  });

  it('renders unlinked trigger inbox rows and opens a CAPA case from a dispatch handover', async () => {
    const user = userEvent.setup();

    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
        employeeCode: 'EMP-QA-77',
      }),
      liveCaseCount: 0,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot').mockResolvedValue({
      cases: [],
      evidence: [],
      environmentalChecks: [],
      dispatchHandovers: [],
      operationalOverrides: [],
      recentDispatchHandovers: [
        {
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
        },
      ],
      recentOperationalOverrides: [
        {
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
          riskLevel: 'low',
          requestedAdjustment: { seal_type: 'backup_stock' },
          justification: 'Primary seal stock delayed',
          requestedBy: 'branch.manager@thai-curry.local',
          requestStatus: 'submitted',
          reviewNotes: null,
          approvedBy: null,
          approvedAt: null,
          effectiveFrom: '2026-04-09T00:45:00Z',
          effectiveUntil: '2026-04-09T04:45:00Z',
          activatedAt: null,
          expiredAt: null,
          revertedAt: null,
          revertNotes: null,
          evidenceUri: null,
          createdAt: '2026-04-09T00:45:00Z',
          updatedAt: '2026-04-09T00:45:00Z',
        },
      ],
      error: null,
      fetchedAt: '2026-04-09T01:25:00Z',
    });
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockReturnValue(() => {});
    const openCapaCaseSpy = vi.spyOn(capaBackend, 'openCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-dsp-2',
      message: 'CAPA opened',
    });

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(screen.getAllByText(/ORD-002/i).length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText(/OVR-002/i).length).toBeGreaterThan(0);

    const dispatchCard = screen.getAllByText('ORD-002')[0]?.closest('article');
    expect(dispatchCard).toBeTruthy();
    if (!dispatchCard) {
      return;
    }

    const dispatchWithin = within(dispatchCard);
    const ownerInput = dispatchWithin.getByLabelText(/Owner employee code/i) as HTMLInputElement;
    const dueInput = dispatchWithin.getByLabelText(/Due at/i) as HTMLInputElement;
    expect(ownerInput.value).toBe('EMP-QA-77');
    expect(dueInput.value.length).toBeGreaterThan(0);
    await user.click(dispatchWithin.getByRole('button', { name: /Open dispatch CAPA/i }));

    await waitFor(() => {
      expect(openCapaCaseSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          capaCode: 'CAPA-ORD-002',
          ownerEmployeeCode: 'EMP-QA-77',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'dispatch_handover_event',
          triggerReferenceId: 'handover-2',
        }),
      });
    });

    expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the newest CAPA dashboard snapshot when an earlier refresh resolves later', async () => {
    const firstLiveSnapshot = createDeferred<Awaited<ReturnType<typeof capaDashboardBackend.loadCapaDashboardLiveSnapshot>>>();
    const secondLiveSnapshot = createDeferred<Awaited<ReturnType<typeof capaDashboardBackend.loadCapaDashboardLiveSnapshot>>>();
    let handleSessionChange: ((change: capaDashboardBackend.CapaDashboardSessionChange) => void) | null = null;

    vi.spyOn(capaDashboardBackend, 'loadCapaDashboardBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase CAPA dashboard',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['capa.manage'],
      }),
      liveCaseCount: 1,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(capaDashboardBackend, 'loadCapaDashboardLiveSnapshot')
      .mockImplementationOnce(() => firstLiveSnapshot.promise)
      .mockImplementationOnce(() => secondLiveSnapshot.promise);
    vi.spyOn(capaDashboardBackend, 'subscribeToCapaDashboardSessionChanges').mockImplementation(({ onChange }) => {
      handleSessionChange = onChange;
      return () => {};
    });

    render(<CAPADashboardTab />);

    await waitFor(() => {
      expect(handleSessionChange).not.toBeNull();
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(1);
    });

    act(() => {
      handleSessionChange?.({ event: 'SIGNED_IN', actor: null, hasSession: true });
    });

    await waitFor(() => {
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    act(() => {
      secondLiveSnapshot.resolve({
        cases: [
          {
            id: 'capa-new',
            capaCode: 'CAPA-NEW-001',
            siteCode: 'BKK-SILOM-01',
            triggerType: 'environmental_check',
            triggerReferenceId: 'check-new',
            title: 'Newest CAPA case',
            problemStatement: 'Latest refresh should win',
            containmentAction: 'Hold station',
            rootCause: null,
            correctiveAction: null,
            preventiveAction: null,
            ownerEmployeeCode: 'EMP-401',
            dueAt: null,
            status: 'open',
            context: {},
            verificationNotes: null,
            verifiedBy: null,
            verifiedAt: null,
            closedAt: null,
            createdAt: '2026-04-09T02:00:00Z',
            updatedAt: '2026-04-09T02:00:00Z',
          },
        ],
        evidence: [],
        environmentalChecks: [],
        dispatchHandovers: [],
        operationalOverrides: [],
        recentDispatchHandovers: [],
        recentOperationalOverrides: [],
        error: null,
        fetchedAt: '2026-04-09T02:00:00Z',
      });
    });

    expect((await screen.findAllByText('CAPA-NEW-001')).length).toBeGreaterThan(0);

    act(() => {
      firstLiveSnapshot.resolve({
        cases: [
          {
            id: 'capa-old',
            capaCode: 'CAPA-OLD-001',
            siteCode: 'BKK-SILOM-01',
            triggerType: 'dispatch_handover_event',
            triggerReferenceId: 'handover-old',
            title: 'Stale CAPA case',
            problemStatement: 'Older refresh should not overwrite',
            containmentAction: 'Pause dispatch',
            rootCause: null,
            correctiveAction: null,
            preventiveAction: null,
            ownerEmployeeCode: 'EMP-402',
            dueAt: null,
            status: 'open',
            context: {},
            verificationNotes: null,
            verifiedBy: null,
            verifiedAt: null,
            closedAt: null,
            createdAt: '2026-04-09T01:00:00Z',
            updatedAt: '2026-04-09T01:00:00Z',
          },
        ],
        evidence: [],
        environmentalChecks: [],
        dispatchHandovers: [],
        operationalOverrides: [],
        recentDispatchHandovers: [],
        recentOperationalOverrides: [],
        error: null,
        fetchedAt: '2026-04-09T01:00:00Z',
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText('CAPA-NEW-001').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('CAPA-OLD-001')).toBeNull();
  });
});