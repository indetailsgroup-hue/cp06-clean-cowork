import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeAppAccessClaims } from '../../data/accessControl';
import * as capaBackend from '../../data/capaBackend';
import * as environmentalChecksBackend from '../../data/environmentalChecksBackend';
import { createDeferred } from '../../test/createDeferred';
import { EnvironmentalChecksTab } from './EnvironmentalChecksTab';

describe('EnvironmentalChecksTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the sign-in gate when live auth is required', async () => {
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'auth required detail',
      actor: null,
      liveClaims: normalizeAppAccessClaims(),
      liveCheckCount: null,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText(/Sign in to live environmental lane/i)).toBeTruthy();
    });

    expect(screen.getByText(/auth required detail/i)).toBeTruthy();
    expect(screen.getByText(/Environmental checks \+ hygiene evidence/i)).toBeTruthy();
  });

  it('renders visible environmental check cards when the live session is ready', async () => {
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.operator@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_operator'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [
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
          measuredValue: 42,
          measurementUnit: 'RLU',
          resultStatus: 'warning',
          observedAt: '2026-04-08T00:00:00Z',
          observedBy: 'branch.operator@thai-curry.local',
          evidenceUri: 'https://example.com/evidence.png',
          followUpRequired: true,
          notes: 'Reclean prep table',
        },
      ],
      recentBatches: [
        {
          id: 'batch-1',
          batchCode: 'PB-001',
          runtimeKey: 'master_sauce_cp02',
          releaseProjectionId: 'projection-1',
          stageType: 'cook',
          siteCode: 'BKK-SILOM-01',
          startedAt: '2026-04-08T00:00:00Z',
          finishedAt: null,
          processState: 'in_process',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    const loadCapaLiveSnapshotSpy = vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('ENV-001')).toBeTruthy();
    });

    expect(screen.getByRole('button', { name: /Record environmental check/i })).toBeTruthy();
    expect(screen.getByText(/42 RLU/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open evidence/i })).toBeTruthy();
    expect(loadCapaLiveSnapshotSpy).toHaveBeenCalledWith({
      linkedTriggerReferences: [
        {
          triggerType: 'environmental_check',
          triggerReferenceIds: ['check-1'],
        },
      ],
    });
  });

  it('locks follow-up on when the result status is warning or fail', async () => {
    const user = userEvent.setup();

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.operator@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_operator'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record'],
      }),
      liveCheckCount: 0,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [],
      recentBatches: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Record environmental check/i })).toBeTruthy();
    });

    await user.selectOptions(screen.getByLabelText(/Result status/i), 'warning');

    const followUpCheckbox = screen.getByRole('checkbox', { name: /Follow-up required for warning\/fail results/i }) as HTMLInputElement;
    expect(followUpCheckbox.checked).toBe(true);
    expect(followUpCheckbox.disabled).toBe(true);
  });

  it('locks the linked batch site and release projection before recording', async () => {
    const user = userEvent.setup();

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.operator@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_operator'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record'],
      }),
      liveCheckCount: 0,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [],
      recentBatches: [
        {
          id: 'batch-1',
          batchCode: 'PB-001',
          runtimeKey: 'master_sauce_cp02',
          releaseProjectionId: 'projection-1',
          stageType: 'cook',
          siteCode: 'BKK-SILOM-01',
          startedAt: '2026-04-08T00:00:00Z',
          finishedAt: null,
          processState: 'in_process',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});
    const recordSpy = vi.spyOn(environmentalChecksBackend, 'recordEnvironmentalCheck').mockResolvedValue({
      ok: true,
      checkId: 'check-123',
      message: 'Recorded environmental check ENV-NEW-01',
    });

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Record environmental check/i })).toBeTruthy();
    });

    await user.type(screen.getByLabelText(/Check code/i), 'ENV-NEW-01');
    await user.type(screen.getByLabelText(/Zone code/i), 'prep_cold');
    await user.type(screen.getByLabelText(/Check type/i), 'atp_swab');
    await user.type(screen.getByLabelText(/Release projection id/i), 'projection-manual');
    await user.selectOptions(screen.getByLabelText(/Linked batch/i), 'batch-1');

    const siteInput = screen.getByLabelText(/Site code/i) as HTMLInputElement;
    const projectionInput = screen.getByLabelText(/Release projection id/i) as HTMLInputElement;
    expect(siteInput.value).toBe('BKK-SILOM-01');
    expect(siteInput.disabled).toBe(true);
    expect(projectionInput.value).toBe('projection-1');
    expect(projectionInput.disabled).toBe(true);
    expect(screen.getByText(/ล็อก site code ไว้ที่ BKK-SILOM-01/i)).toBeTruthy();
    expect(screen.getByText(/ล็อก release projection ไว้ที่ projection-1/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Record environmental check/i }));

    await waitFor(() => {
      expect(recordSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          batchId: 'batch-1',
          siteCode: 'BKK-SILOM-01',
          releaseProjectionId: 'projection-1',
        }),
      });
    });
  });

  it('requires reselecting a current CAPA transition after refresh changes the live status', async () => {
    const user = userEvent.setup();

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.manager@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_manager'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record', 'capa.manage'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot')
      .mockResolvedValueOnce({
        checks: [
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
            measuredValue: 87,
            measurementUnit: 'RLU',
            resultStatus: 'fail',
            observedAt: '2026-04-08T00:00:00Z',
            observedBy: 'branch.manager@thai-curry.local',
            evidenceUri: null,
            followUpRequired: true,
            notes: 'Deep reclean required',
          },
        ],
        recentBatches: [],
        error: null,
        fetchedAt: '2026-04-08T01:00:00Z',
      })
      .mockResolvedValueOnce({
        checks: [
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
            measuredValue: 87,
            measurementUnit: 'RLU',
            resultStatus: 'fail',
            observedAt: '2026-04-08T00:00:00Z',
            observedBy: 'branch.manager@thai-curry.local',
            evidenceUri: null,
            followUpRequired: true,
            notes: 'Deep reclean required',
          },
        ],
        recentBatches: [],
        error: null,
        fetchedAt: '2026-04-08T02:00:00Z',
      });
    const loadCapaSnapshotSpy = vi.spyOn(capaBackend, 'loadCapaLiveSnapshot')
      .mockResolvedValueOnce({
        cases: [
          {
            id: 'capa-1',
            capaCode: 'CAPA-ENV-001',
            siteCode: 'BKK-SILOM-01',
            triggerType: 'environmental_check',
            triggerReferenceId: 'check-1',
            title: 'Escalate prep cold ATP failure',
            problemStatement: 'ATP swab failed after end-of-shift cleaning',
            containmentAction: 'Hold station and reclean',
            rootCause: 'Sanitizer drift',
            correctiveAction: 'Reset sanitizer and retrain team',
            preventiveAction: 'Add concentration check to close-down SOP',
            ownerEmployeeCode: 'EMP-1042',
            dueAt: '2026-04-09T12:00:00Z',
            status: 'awaiting_verification',
            context: {
              check_code: 'ENV-001',
              zone_code: 'prep_cold',
              result_status: 'fail',
            },
            verificationNotes: 'Reswab scheduled for next opening shift',
            verifiedBy: null,
            verifiedAt: null,
            closedAt: null,
            createdAt: '2026-04-08T01:00:00Z',
            updatedAt: '2026-04-08T02:00:00Z',
          },
        ],
        evidence: [],
        error: null,
        fetchedAt: '2026-04-08T03:00:00Z',
      })
      .mockResolvedValueOnce({
        cases: [
          {
            id: 'capa-1',
            capaCode: 'CAPA-ENV-001',
            siteCode: 'BKK-SILOM-01',
            triggerType: 'environmental_check',
            triggerReferenceId: 'check-1',
            title: 'Escalate prep cold ATP failure',
            problemStatement: 'ATP swab failed after end-of-shift cleaning',
            containmentAction: 'Hold station and reclean',
            rootCause: 'Sanitizer drift',
            correctiveAction: 'Reset sanitizer and retrain team',
            preventiveAction: 'Add concentration check to close-down SOP',
            ownerEmployeeCode: 'EMP-1042',
            dueAt: '2026-04-09T12:00:00Z',
            status: 'in_progress',
            context: {
              check_code: 'ENV-001',
              zone_code: 'prep_cold',
              result_status: 'fail',
            },
            verificationNotes: 'Reswab scheduled for next opening shift',
            verifiedBy: null,
            verifiedAt: null,
            closedAt: null,
            createdAt: '2026-04-08T01:00:00Z',
            updatedAt: '2026-04-08T04:00:00Z',
          },
        ],
        evidence: [],
        error: null,
        fetchedAt: '2026-04-08T04:00:00Z',
      });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});
    const transitionSpy = vi.spyOn(capaBackend, 'transitionCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-1',
      message: 'Transitioned',
    });

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('CAPA-ENV-001')).toBeTruthy();
    });

    const caseCard = screen.getByText('CAPA-ENV-001').closest('article');
    expect(caseCard).toBeTruthy();
    if (!caseCard) {
      return;
    }

    const caseWithin = within(caseCard);
    await user.selectOptions(caseWithin.getByLabelText(/Next status/i), 'closed');
    await user.click(screen.getByRole('button', { name: /Refresh live state/i }));

    await waitFor(() => {
      expect(loadCapaSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    expect((caseWithin.getByLabelText(/Next status/i) as HTMLSelectElement).value).toBe('');
    expect((caseWithin.getByRole('button', { name: /Review current transition/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(caseWithin.getByText(/Live CAPA case state changed after refresh. Choose a current transition before submitting./i)).toBeTruthy();
    expect(transitionSpy).not.toHaveBeenCalled();
  });

  it('renders linked CAPA cases for environmental follow-up rows', async () => {
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.manager@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_manager'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record', 'capa.manage'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [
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
          measuredValue: 87,
          measurementUnit: 'RLU',
          resultStatus: 'fail',
          observedAt: '2026-04-08T00:00:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Deep reclean required',
        },
      ],
      recentBatches: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-1',
          capaCode: 'CAPA-ENV-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-1',
          title: 'Escalate prep cold ATP failure',
          problemStatement: 'ATP swab failed after end-of-shift cleaning',
          containmentAction: 'Hold station and reclean',
          rootCause: 'Sanitizer was diluted',
          correctiveAction: 'Reset sanitizer and retrain team',
          preventiveAction: 'Add concentration check to close-down SOP',
          ownerEmployeeCode: 'EMP-1042',
          dueAt: '2026-04-09T12:00:00Z',
          status: 'awaiting_verification',
          context: {
            check_code: 'ENV-001',
            zone_code: 'prep_cold',
            result_status: 'fail',
          },
          verificationNotes: 'Reswab scheduled for next opening shift',
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-08T01:00:00Z',
          updatedAt: '2026-04-08T02:00:00Z',
        },
      ],
      evidence: [
        {
          id: 'evidence-1',
          caseId: 'capa-1',
          evidenceType: 'photo',
          evidenceUri: 'https://example.com/capa-photo.png',
          note: 'Photo after reclean',
          recordedBy: 'branch.manager@thai-curry.local',
          recordedAt: '2026-04-08T03:00:00Z',
          createdAt: '2026-04-08T03:00:00Z',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T03:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('CAPA-ENV-001')).toBeTruthy();
    });

    expect(screen.getByText(/Escalate prep cold ATP failure/i)).toBeTruthy();
    expect(screen.getAllByText(/Awaiting verification/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Photo after reclean/i)).toBeTruthy();
  });

  it('prefills environmental CAPA owner and due time from live claims and severity heuristics', async () => {
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.manager@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_manager'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record', 'capa.manage'],
        employeeCode: 'EMP-BR-01',
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [
        {
          id: 'check-2',
          checkCode: 'ENV-002',
          siteCode: 'BKK-SILOM-01',
          zoneCode: 'prep_cold',
          stationCode: 'prep_table',
          batchId: 'batch-2',
          batchCode: 'PB-002',
          releaseProjectionId: 'projection-2',
          checkType: 'atp_swab',
          measuredValue: 91,
          measurementUnit: 'RLU',
          resultStatus: 'fail',
          observedAt: '2026-04-08T00:00:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Immediate reclean required',
        },
      ],
      recentBatches: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('ENV-002')).toBeTruthy();
    });

    const checkCard = screen.getByText('ENV-002').closest('article');
    expect(checkCard).toBeTruthy();
    if (!checkCard) {
      return;
    }

    const checkWithin = within(checkCard);
    const ownerInput = checkWithin.getByLabelText(/Owner employee code/i) as HTMLInputElement;
    const dueInput = checkWithin.getByLabelText(/Due at/i) as HTMLInputElement;
    expect(ownerInput.value).toBe('EMP-BR-01');
    expect(dueInput.value.length).toBeGreaterThan(0);
  });

  it('updates CAPA assignment and due date from the environmental linked-case workspace', async () => {
    const user = userEvent.setup();

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.manager@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_manager'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record', 'capa.manage'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    const loadEnvironmentalSnapshotSpy = vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [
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
          measuredValue: 87,
          measurementUnit: 'RLU',
          resultStatus: 'fail',
          observedAt: '2026-04-08T00:00:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Deep reclean required',
        },
      ],
      recentBatches: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    const loadCapaSnapshotSpy = vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-1',
          capaCode: 'CAPA-ENV-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-1',
          title: 'Escalate prep cold ATP failure',
          problemStatement: 'ATP swab failed after end-of-shift cleaning',
          containmentAction: 'Hold station and reclean',
          rootCause: 'Sanitizer was diluted',
          correctiveAction: 'Reset sanitizer and retrain team',
          preventiveAction: 'Add concentration check to close-down SOP',
          ownerEmployeeCode: 'EMP-1042',
          dueAt: '2026-04-09T12:00:00Z',
          status: 'awaiting_verification',
          context: {
            check_code: 'ENV-001',
            zone_code: 'prep_cold',
            result_status: 'fail',
          },
          verificationNotes: 'Reswab scheduled for next opening shift',
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-08T01:00:00Z',
          updatedAt: '2026-04-08T02:00:00Z',
        },
      ],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T03:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});
    const updateAssignmentSpy = vi.spyOn(capaBackend, 'updateCapaCaseAssignment').mockResolvedValue({
      ok: true,
      caseId: 'capa-1',
      message: 'Assignment updated',
    });

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('CAPA-ENV-001')).toBeTruthy();
    });

    const caseCard = screen.getByText('CAPA-ENV-001').closest('article');
    expect(caseCard).toBeTruthy();
    if (!caseCard) {
      return;
    }

    const caseWithin = within(caseCard);
    const ownerInput = caseWithin.getByLabelText(/Owner employee code/i) as HTMLInputElement;
    const dueInput = caseWithin.getByLabelText(/Due at/i) as HTMLInputElement;
    await user.clear(ownerInput);
    await user.type(ownerInput, 'EMP-777');
    await user.clear(dueInput);
    await user.type(dueInput, '2026-04-11T09:30');
    await user.click(caseWithin.getByRole('button', { name: /Update assignment/i }));

    await waitFor(() => {
      expect(updateAssignmentSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          caseId: 'capa-1',
          ownerEmployeeCode: 'EMP-777',
          clearDueAt: false,
          expectedUpdatedAt: '2026-04-08T02:00:00Z',
        }),
      });
    });

    expect(loadEnvironmentalSnapshotSpy).toHaveBeenCalledTimes(2);
    expect(loadCapaSnapshotSpy).toHaveBeenCalledTimes(2);
  });

  it('submits linked CAPA transitions with the live updatedAt token', async () => {
    const user = userEvent.setup();

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.manager@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_manager'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record', 'capa.manage'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [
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
          measuredValue: 87,
          measurementUnit: 'RLU',
          resultStatus: 'fail',
          observedAt: '2026-04-08T00:00:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Deep reclean required',
        },
      ],
      recentBatches: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-1',
          capaCode: 'CAPA-ENV-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-1',
          title: 'Escalate prep cold ATP failure',
          problemStatement: 'ATP swab failed after end-of-shift cleaning',
          containmentAction: 'Hold station and reclean',
          rootCause: 'Sanitizer was diluted',
          correctiveAction: 'Reset sanitizer and retrain team',
          preventiveAction: 'Add concentration check to close-down SOP',
          ownerEmployeeCode: 'EMP-1042',
          dueAt: '2026-04-09T12:00:00Z',
          status: 'awaiting_verification',
          context: {
            check_code: 'ENV-001',
            zone_code: 'prep_cold',
            result_status: 'fail',
          },
          verificationNotes: 'Reswab scheduled for next opening shift',
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-08T01:00:00Z',
          updatedAt: '2026-04-08T02:00:00Z',
        },
      ],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T03:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});
    const transitionSpy = vi.spyOn(capaBackend, 'transitionCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-1',
      message: 'Transitioned',
    });

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('CAPA-ENV-001')).toBeTruthy();
    });

    const caseCard = screen.getByText('CAPA-ENV-001').closest('article');
    expect(caseCard).toBeTruthy();
    if (!caseCard) {
      return;
    }

    const caseWithin = within(caseCard);
    await user.selectOptions(caseWithin.getByLabelText(/Next status/i), 'closed');
    await user.click(caseWithin.getByRole('button', { name: /Update CAPA status/i }));

    await waitFor(() => {
      expect(transitionSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          caseId: 'capa-1',
          currentStatus: 'awaiting_verification',
          nextStatus: 'closed',
          expectedUpdatedAt: '2026-04-08T02:00:00Z',
        }),
      });
    });
  });

  it('blocks closing a linked CAPA locally until corrective fields are complete', async () => {
    const user = userEvent.setup();

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.manager@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_manager'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record', 'capa.manage'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot').mockResolvedValue({
      checks: [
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
          measuredValue: 87,
          measurementUnit: 'RLU',
          resultStatus: 'fail',
          observedAt: '2026-04-08T00:00:00Z',
          observedBy: 'branch.manager@thai-curry.local',
          evidenceUri: null,
          followUpRequired: true,
          notes: 'Deep reclean required',
        },
      ],
      recentBatches: [],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(capaBackend, 'loadCapaLiveSnapshot').mockResolvedValue({
      cases: [
        {
          id: 'capa-1',
          capaCode: 'CAPA-ENV-001',
          siteCode: 'BKK-SILOM-01',
          triggerType: 'environmental_check',
          triggerReferenceId: 'check-1',
          title: 'Escalate prep cold ATP failure',
          problemStatement: 'ATP swab failed after end-of-shift cleaning',
          containmentAction: 'Hold station and reclean',
          rootCause: null,
          correctiveAction: null,
          preventiveAction: null,
          ownerEmployeeCode: 'EMP-1042',
          dueAt: '2026-04-09T12:00:00Z',
          status: 'awaiting_verification',
          context: {
            check_code: 'ENV-001',
            zone_code: 'prep_cold',
            result_status: 'fail',
          },
          verificationNotes: null,
          verifiedBy: null,
          verifiedAt: null,
          closedAt: null,
          createdAt: '2026-04-08T01:00:00Z',
          updatedAt: '2026-04-08T02:00:00Z',
        },
      ],
      evidence: [],
      error: null,
      fetchedAt: '2026-04-08T03:00:00Z',
    });
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockReturnValue(() => {});
    const transitionSpy = vi.spyOn(capaBackend, 'transitionCapaCase').mockResolvedValue({
      ok: true,
      caseId: 'capa-1',
      message: 'Transitioned',
    });

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(screen.getByText('CAPA-ENV-001')).toBeTruthy();
    });

    const caseCard = screen.getByText('CAPA-ENV-001').closest('article');
    expect(caseCard).toBeTruthy();
    if (!caseCard) {
      return;
    }

    const caseWithin = within(caseCard);
    await user.selectOptions(caseWithin.getByLabelText(/Next status/i), 'closed');

    expect(caseWithin.getByText(/ต้องระบุ root cause, corrective action, preventive action ก่อนเปลี่ยน CAPA case เป็น closed/i)).toBeTruthy();
    expect((caseWithin.getByRole('button', { name: /Update CAPA status/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(transitionSpy).not.toHaveBeenCalled();
  });

  it('keeps the newest environmental refresh result when an earlier refresh resolves later', async () => {
    const firstLiveSnapshot = createDeferred<Awaited<ReturnType<typeof environmentalChecksBackend.loadEnvironmentalChecksLiveSnapshot>>>();
    const secondLiveSnapshot = createDeferred<Awaited<ReturnType<typeof environmentalChecksBackend.loadEnvironmentalChecksLiveSnapshot>>>();
    const firstCapaSnapshot = createDeferred<Awaited<ReturnType<typeof capaBackend.loadCapaLiveSnapshot>>>();
    const secondCapaSnapshot = createDeferred<Awaited<ReturnType<typeof capaBackend.loadCapaLiveSnapshot>>>();
    let handleSessionChange: ((change: environmentalChecksBackend.EnvironmentalChecksSessionChange) => void) | null = null;

    vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase environmental checks',
      detail: 'ready detail',
      actor: 'branch.operator@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['branch_operator'],
        workspaceAudiences: ['branch'],
        siteCodes: ['BKK-SILOM-01'],
        capabilities: ['environmental.record'],
      }),
      liveCheckCount: 1,
      defaultSiteCode: 'BKK-SILOM-01',
      configured: true,
    });
    const loadEnvironmentalSnapshotSpy = vi.spyOn(environmentalChecksBackend, 'loadEnvironmentalChecksLiveSnapshot')
      .mockImplementationOnce(() => firstLiveSnapshot.promise)
      .mockImplementationOnce(() => secondLiveSnapshot.promise);
    const loadCapaSnapshotSpy = vi.spyOn(capaBackend, 'loadCapaLiveSnapshot')
      .mockImplementationOnce(() => secondCapaSnapshot.promise)
      .mockImplementationOnce(() => firstCapaSnapshot.promise);
    vi.spyOn(environmentalChecksBackend, 'subscribeToEnvironmentalChecksSessionChanges').mockImplementation(({ onChange }) => {
      handleSessionChange = onChange;
      return () => {};
    });

    render(<EnvironmentalChecksTab />);

    await waitFor(() => {
      expect(handleSessionChange).not.toBeNull();
      expect(loadEnvironmentalSnapshotSpy).toHaveBeenCalledTimes(1);
    });

    act(() => {
      handleSessionChange?.({ event: 'SIGNED_IN', actor: null, hasSession: true });
    });

    await waitFor(() => {
      expect(loadEnvironmentalSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    act(() => {
      secondLiveSnapshot.resolve({
        checks: [
          {
            id: 'check-new',
            checkCode: 'ENV-NEW',
            siteCode: 'BKK-SILOM-01',
            zoneCode: 'prep_hot',
            stationCode: 'wok_line',
            batchId: null,
            batchCode: null,
            releaseProjectionId: null,
            checkType: 'atp_swab',
            measuredValue: 24,
            measurementUnit: 'RLU',
            resultStatus: 'pass',
            observedAt: '2026-04-08T02:00:00Z',
            observedBy: 'branch.operator@thai-curry.local',
            evidenceUri: null,
            followUpRequired: false,
            notes: null,
          },
        ],
        recentBatches: [],
        error: null,
        fetchedAt: '2026-04-08T02:00:00Z',
      });
    });

    await waitFor(() => {
      expect(loadCapaSnapshotSpy).toHaveBeenCalledTimes(1);
      expect(loadCapaSnapshotSpy).toHaveBeenCalledWith({
        linkedTriggerReferences: [
          {
            triggerType: 'environmental_check',
            triggerReferenceIds: ['check-new'],
          },
        ],
      });
    });

    act(() => {
      secondCapaSnapshot.resolve({
        cases: [],
        evidence: [],
        error: null,
        fetchedAt: '2026-04-08T02:05:00Z',
      });
    });

    expect(await screen.findByText('ENV-NEW')).toBeTruthy();

    act(() => {
      firstLiveSnapshot.resolve({
        checks: [
          {
            id: 'check-old',
            checkCode: 'ENV-OLD',
            siteCode: 'BKK-SILOM-01',
            zoneCode: 'prep_cold',
            stationCode: 'prep_table',
            batchId: null,
            batchCode: null,
            releaseProjectionId: null,
            checkType: 'atp_swab',
            measuredValue: 88,
            measurementUnit: 'RLU',
            resultStatus: 'fail',
            observedAt: '2026-04-08T01:00:00Z',
            observedBy: 'branch.operator@thai-curry.local',
            evidenceUri: null,
            followUpRequired: true,
            notes: 'stale',
          },
        ],
        recentBatches: [],
        error: null,
        fetchedAt: '2026-04-08T01:00:00Z',
      });
    });

    expect(loadCapaSnapshotSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByText('ENV-NEW')).toBeTruthy();
    });
    expect(screen.queryByText('ENV-OLD')).toBeNull();
  });
});