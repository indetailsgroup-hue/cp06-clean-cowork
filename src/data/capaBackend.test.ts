import { describe, expect, it } from 'vitest';
import {
  appendCapaEvidence,
  createEmptyCapaLiveSnapshot,
  loadCapaLiveSnapshot,
  openCapaCase,
  transitionCapaCase,
  updateCapaCaseAssignment,
  type CapaLiveQueries,
  type CapaRpcClient,
} from './capaBackend';

function createLiveQueries(options: {
  cases?: Awaited<ReturnType<CapaLiveQueries['fetchCases']>>['data'];
  linkedCases?: Awaited<ReturnType<NonNullable<CapaLiveQueries['fetchCasesByTriggerReferences']>>>['data'];
  evidence?: Awaited<ReturnType<CapaLiveQueries['fetchEvidence']>>['data'];
  error?: string | null;
} = {}): CapaLiveQueries {
  return {
    async fetchCases() {
      return {
        data: options.cases ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchCasesByTriggerReferences(triggerType, triggerReferenceIds) {
      return {
        data: (options.linkedCases ?? options.cases ?? []).filter((capaCase) => (
          capaCase.trigger_type === triggerType
          && typeof capaCase.trigger_reference_id === 'string'
          && triggerReferenceIds.includes(capaCase.trigger_reference_id)
        )),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchEvidence() {
      return {
        data: options.evidence ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
  };
}

function createRpcClient(options: {
  responseId?: string | null;
  rpcError?: string | null;
} = {}): { client: CapaRpcClient; calls: Array<{ fn: string; params: Record<string, unknown> }> } {
  const calls: Array<{ fn: string; params: Record<string, unknown> }> = [];

  return {
    client: {
      async rpc(fn, params) {
        calls.push({ fn, params });

        if (options.rpcError) {
          return {
            data: null,
            error: { message: options.rpcError },
          };
        }

        return {
          data: options.responseId ?? 'capa-123',
          error: null,
        };
      },
    },
    calls,
  };
}

describe('capaBackend', () => {
  it('maps CAPA cases and evidence into a live snapshot', async () => {
    const result = await loadCapaLiveSnapshot({
      queries: createLiveQueries({
        cases: [
          {
            id: 'capa-1',
            capa_code: 'CAPA-ENV-001',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'environmental_check',
            trigger_reference_id: 'check-1',
            title: 'Reclean prep table',
            problem_statement: 'ATP swab exceeded warning band',
            containment_action: 'Hold the table and reclean',
            root_cause: 'Sanitizer concentration too low',
            corrective_action: 'Replace sanitizer and retrain shift lead',
            preventive_action: 'Add start-of-shift concentration check',
            owner_employee_code: 'EMP-1042',
            due_at: '2026-04-10T08:00:00Z',
            status: 'awaiting_verification',
            context_json: {
              check_code: 'ENV-001',
              verification_notes: 'Reswab pending after sanitation reset',
            },
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-09T00:00:00Z',
            updated_at: '2026-04-09T01:00:00Z',
          },
        ],
        evidence: [
          {
            id: 'evidence-1',
            capa_case_id: 'capa-1',
            evidence_type: 'photo',
            evidence_uri: 'https://example.com/evidence.png',
            note: 'Surface after reclean',
            recorded_by: 'qa.release@thai-curry.local',
            recorded_at: '2026-04-09T02:00:00Z',
            created_at: '2026-04-09T02:00:00Z',
          },
        ],
      }),
    });

    expect(result.error).toBeNull();
    expect(result.cases[0]).toMatchObject({
      capaCode: 'CAPA-ENV-001',
      triggerReferenceId: 'check-1',
      verificationNotes: 'Reswab pending after sanitation reset',
      status: 'awaiting_verification',
    });
    expect(result.evidence[0]).toMatchObject({
      caseId: 'capa-1',
      evidenceType: 'photo',
      evidenceUri: 'https://example.com/evidence.png',
    });
  });

  it('returns an empty snapshot when no live queries are available', async () => {
    const result = await loadCapaLiveSnapshot({ queries: null, client: null });

    expect(result.cases).toEqual(createEmptyCapaLiveSnapshot().cases);
    expect(result.evidence).toEqual(createEmptyCapaLiveSnapshot().evidence);
    expect(result.error).toBeNull();
  });

  it('hydrates linked trigger cases outside the recent CAPA slice', async () => {
    const result = await loadCapaLiveSnapshot({
      linkedTriggerReferences: [
        {
          triggerType: 'environmental_check',
          triggerReferenceIds: ['check-off-page'],
        },
      ],
      queries: createLiveQueries({
        cases: [],
        linkedCases: [
          {
            id: 'capa-off-page',
            capa_code: 'CAPA-ENV-099',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'environmental_check',
            trigger_reference_id: 'check-off-page',
            title: 'Older linked environmental case',
            problem_statement: 'Linked outside recent slice',
            containment_action: 'Hold and reclean',
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-999',
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-01T00:10:00Z',
          },
        ],
        evidence: [
          {
            id: 'evidence-off-page',
            capa_case_id: 'capa-off-page',
            evidence_type: 'photo',
            evidence_uri: 'https://example.com/off-page.png',
            note: 'Older linked evidence',
            recorded_by: 'qa.release@thai-curry.local',
            recorded_at: '2026-04-01T01:00:00Z',
            created_at: '2026-04-01T01:00:00Z',
          },
        ],
      }),
    });

    expect(result.error).toBeNull();
    expect(result.cases).toHaveLength(1);
    expect(result.cases[0]).toMatchObject({ capaCode: 'CAPA-ENV-099', triggerReferenceId: 'check-off-page' });
    expect(result.evidence[0]).toMatchObject({ caseId: 'capa-off-page', evidenceUri: 'https://example.com/off-page.png' });
  });

  it('uses the open CAPA case RPC contract', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-999' });
    const result = await openCapaCase({
      client,
      input: {
        capaCode: 'CAPA-ENV-NEW',
        siteCode: 'BKK-SILOM-01',
        triggerType: 'environmental_check',
        title: 'Escalate ATP failure',
        problemStatement: 'ATP swab failed at prep table',
        ownerEmployeeCode: 'EMP-2048',
        triggerReferenceId: 'check-9',
        dueAt: '2026-04-10T08:00:00Z',
        containmentAction: 'Stop use and sanitize',
        context: { check_code: 'ENV-009' },
      },
    });

    expect(result).toMatchObject({ ok: true, caseId: 'capa-999' });
    expect(calls[0]).toMatchObject({
      fn: 'open_capa_case',
      params: {
        p_capa_code: 'CAPA-ENV-NEW',
        p_site_code: 'BKK-SILOM-01',
        p_trigger_type: 'environmental_check',
        p_owner_employee_code: 'EMP-2048',
      },
    });
  });

  it('rejects unsupported CAPA trigger types before calling RPC', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-999' });
    const result = await openCapaCase({
      client,
      input: {
        capaCode: 'CAPA-ENV-NEW',
        siteCode: 'BKK-SILOM-01',
        triggerType: 'manual_note',
        title: 'Escalate ATP failure',
        problemStatement: 'ATP swab failed at prep table',
        ownerEmployeeCode: 'EMP-2048',
      },
    });

    expect(result).toEqual({
      ok: false,
      caseId: null,
      message: 'trigger type manual_note ยังไม่รองรับสำหรับ CAPA case',
    });
    expect(calls).toHaveLength(0);
  });

  it('uses the append CAPA evidence RPC contract', async () => {
    const { client, calls } = createRpcClient({ responseId: 'evidence-999' });
    const result = await appendCapaEvidence({
      client,
      input: {
        caseId: 'capa-1',
        evidenceType: 'verification_record',
        evidenceUri: 'https://example.com/verification.pdf',
        note: 'Verification complete',
      },
    });

    expect(result).toMatchObject({ ok: true, evidenceId: 'evidence-999' });
    expect(calls[0]).toMatchObject({
      fn: 'append_capa_evidence',
      params: {
        p_capa_case_id: 'capa-1',
        p_evidence_type: 'verification_record',
      },
    });
  });

  it('rejects empty CAPA evidence payloads before calling RPC', async () => {
    const { client, calls } = createRpcClient({ responseId: 'evidence-999' });
    const result = await appendCapaEvidence({
      client,
      input: {
        caseId: 'capa-1',
        evidenceType: 'verification_record',
        evidenceUri: '   ',
        note: '   ',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      evidenceId: null,
      message: 'ต้องระบุ evidence URI หรือ note อย่างน้อยหนึ่งอย่างก่อน append CAPA evidence',
    });
    expect(calls).toHaveLength(0);
  });

  it('uses the CAPA transition RPC contract', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-1' });
    const result = await transitionCapaCase({
      client,
      input: {
        caseId: 'capa-1',
        nextStatus: 'closed',
        rootCause: 'Sanitizer drift',
        correctiveAction: 'Reset sanitizer and retrain shift',
        preventiveAction: 'Daily sanitizer audit',
        verificationNotes: 'ATP reswab returned to pass band',
        expectedUpdatedAt: '2026-04-09T01:00:00Z',
      },
    });

    expect(result).toMatchObject({ ok: true, caseId: 'capa-1' });
    expect(calls[0]).toMatchObject({
      fn: 'transition_capa_case',
      params: {
        p_capa_case_id: 'capa-1',
        p_next_status: 'closed',
        p_root_cause: 'Sanitizer drift',
        p_expected_updated_at: '2026-04-09T01:00:00Z',
      },
    });
  });

  it('maps stale CAPA transition conflicts to a reselect message', async () => {
    const { client, calls } = createRpcClient({ rpcError: 'stale CAPA transition update' });
    const result = await transitionCapaCase({
      client,
      input: {
        caseId: 'capa-1',
        currentStatus: 'awaiting_verification',
        nextStatus: 'closed',
        rootCause: 'Sanitizer drift',
        correctiveAction: 'Reset sanitizer and retrain shift',
        preventiveAction: 'Daily sanitizer audit',
        expectedUpdatedAt: '2026-04-09T01:00:00Z',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      caseId: null,
      message: 'Live CAPA case state changed after refresh. Choose a current transition before submitting.',
    });
    expect(calls).toHaveLength(1);
  });

  it('rejects close transitions with missing corrective fields before calling RPC', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-1' });
    const result = await transitionCapaCase({
      client,
      input: {
        caseId: 'capa-1',
        nextStatus: 'closed',
        rootCause: 'Sanitizer drift',
        correctiveAction: '   ',
        preventiveAction: null,
      },
    });

    expect(result).toMatchObject({
      ok: false,
      caseId: null,
      message: 'ต้องระบุ corrective action, preventive action ก่อนเปลี่ยน CAPA case เป็น closed',
    });
    expect(calls).toHaveLength(0);
  });

  it('rejects no-op CAPA transitions before calling RPC when the current status matches', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-1' });
    const result = await transitionCapaCase({
      client,
      input: {
        caseId: 'capa-1',
        currentStatus: 'in_progress',
        nextStatus: 'in_progress',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      caseId: 'capa-1',
      message: 'CAPA case อยู่ในสถานะ in_progress อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ',
    });
    expect(calls).toHaveLength(0);
  });

  it('rejects stale CAPA transitions before calling RPC when the live status changed', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-1' });
    const result = await transitionCapaCase({
      client,
      input: {
        caseId: 'capa-1',
        currentStatus: 'in_progress',
        nextStatus: 'closed',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      caseId: 'capa-1',
      message: 'Live CAPA case state changed after refresh. Choose a current transition before submitting.',
    });
    expect(calls).toHaveLength(0);
  });

  it('uses the CAPA assignment RPC contract', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-1' });
    const result = await updateCapaCaseAssignment({
      client,
      input: {
        caseId: 'capa-1',
        ownerEmployeeCode: 'EMP-3001',
        dueAt: '2026-04-10T12:00:00Z',
        clearDueAt: false,
        expectedUpdatedAt: '2026-04-09T01:00:00Z',
      },
    });

    expect(result).toMatchObject({ ok: true, caseId: 'capa-1' });
    expect(calls[0]).toMatchObject({
      fn: 'update_capa_case_assignment',
      params: {
        p_capa_case_id: 'capa-1',
        p_owner_employee_code: 'EMP-3001',
        p_due_at: '2026-04-10T12:00:00Z',
        p_clear_due_at: false,
        p_expected_updated_at: '2026-04-09T01:00:00Z',
      },
    });
  });

  it('maps stale CAPA assignment conflicts to a reselect message', async () => {
    const { client, calls } = createRpcClient({ rpcError: 'stale CAPA assignment update' });
    const result = await updateCapaCaseAssignment({
      client,
      input: {
        caseId: 'capa-1',
        ownerEmployeeCode: 'EMP-3001',
        expectedUpdatedAt: '2026-04-09T01:00:00Z',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      caseId: null,
      message: 'Live CAPA case assignment changed after refresh. Reload the current owner and due date before submitting.',
    });
    expect(calls).toHaveLength(1);
  });

  it('rejects assignment updates for terminal CAPA cases before calling RPC', async () => {
    const { client, calls } = createRpcClient({ responseId: 'capa-1' });
    const result = await updateCapaCaseAssignment({
      client,
      input: {
        caseId: 'capa-1',
        ownerEmployeeCode: 'EMP-3001',
        currentStatus: 'closed',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      caseId: null,
      message: 'Closed และ void CAPA cases เป็น terminal state จึงอัปเดต assignment หรือ due date เพิ่มไม่ได้',
    });
    expect(calls).toHaveLength(0);
  });
});