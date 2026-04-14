import { getSupabaseClient } from '../lib/supabaseClient';
import {
  CAPA_ASSIGNMENT_RESELECT_MESSAGE,
  CAPA_TRANSITION_RESELECT_MESSAGE,
  capaTriggerTypes,
  isCapaCaseStatus,
  isTerminalCapaCaseStatus,
  resolveCapaTransitionState,
  type CapaCaseStatus,
  type CapaTriggerType,
} from './capa';

export interface CapaCaseSummary {
  id: string;
  capaCode: string;
  siteCode: string;
  triggerType: CapaTriggerType | string;
  triggerReferenceId: string | null;
  title: string;
  problemStatement: string;
  containmentAction: string | null;
  rootCause: string | null;
  correctiveAction: string | null;
  preventiveAction: string | null;
  ownerEmployeeCode: string;
  dueAt: string | null;
  status: CapaCaseStatus | string;
  context: Record<string, unknown>;
  verificationNotes: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CapaEvidenceSummary {
  id: string;
  caseId: string;
  evidenceType: string;
  evidenceUri: string | null;
  note: string | null;
  recordedBy: string;
  recordedAt: string;
  createdAt: string;
}

export interface CapaLiveSnapshot {
  cases: CapaCaseSummary[];
  evidence: CapaEvidenceSummary[];
  error: string | null;
  fetchedAt: string | null;
}

export interface CapaTriggerReferenceHydrationRequest {
  triggerType: CapaTriggerType | string;
  triggerReferenceIds: string[];
}

export interface OpenCapaCaseInput {
  capaCode: string;
  siteCode: string;
  triggerType: CapaTriggerType | string;
  title: string;
  problemStatement: string;
  ownerEmployeeCode: string;
  triggerReferenceId?: string | null;
  dueAt?: string | null;
  context?: Record<string, unknown>;
  containmentAction?: string | null;
}

export interface AppendCapaEvidenceInput {
  caseId: string;
  evidenceType: string;
  evidenceUri?: string | null;
  note?: string | null;
}

export interface TransitionCapaCaseInput {
  caseId: string;
  nextStatus: CapaCaseStatus;
  currentStatus?: CapaCaseStatus | string;
  rootCause?: string | null;
  correctiveAction?: string | null;
  preventiveAction?: string | null;
  verificationNotes?: string | null;
  expectedUpdatedAt?: string | null;
}

export interface UpdateCapaCaseAssignmentInput {
  caseId: string;
  ownerEmployeeCode: string;
  dueAt?: string | null;
  clearDueAt?: boolean;
  currentStatus?: CapaCaseStatus | string;
  expectedUpdatedAt?: string | null;
}

export interface CapaCaseActionResult {
  ok: boolean;
  caseId: string | null;
  message: string;
}

export interface CapaEvidenceActionResult {
  ok: boolean;
  evidenceId: string | null;
  message: string;
}

type MinimalError = {
  message?: string;
} | null;

type RowsQueryResponse<T> = {
  data: T[] | null;
  error: MinimalError;
};

type RpcQueryResponse<T> = {
  data: T | null;
  error: MinimalError;
};

type CapaCaseRow = {
  id: string;
  capa_code: string;
  site_code: string;
  trigger_type: CapaTriggerType | string;
  trigger_reference_id: string | null;
  title: string;
  problem_statement: string;
  containment_action: string | null;
  root_cause: string | null;
  corrective_action: string | null;
  preventive_action: string | null;
  owner_employee_code: string;
  due_at: string | null;
  status: CapaCaseStatus | string;
  context_json: Record<string, unknown> | null;
  verified_by: string | null;
  verified_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
};

type CapaEvidenceRow = {
  id: string;
  capa_case_id: string;
  evidence_type: string;
  evidence_uri: string | null;
  note: string | null;
  recorded_by: string;
  recorded_at: string;
  created_at: string;
};

type CapaRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

export interface CapaLiveQueries {
  fetchCases(limit: number): Promise<RowsQueryResponse<CapaCaseRow>>;
  fetchCasesByTriggerReferences?(
    triggerType: CapaTriggerType | string,
    triggerReferenceIds: string[],
  ): Promise<RowsQueryResponse<CapaCaseRow>>;
  fetchEvidence(caseIds: string[], limit: number): Promise<RowsQueryResponse<CapaEvidenceRow>>;
}

export interface CapaRpcClient {
  rpc(
    fn: 'open_capa_case' | 'append_capa_evidence' | 'transition_capa_case' | 'update_capa_case_assignment',
    params: Record<string, unknown>,
  ): Promise<RpcQueryResponse<unknown>>;
}

function normalizeNullableText(value: string | null | undefined): string | null {
  const normalizedValue = value?.trim() ?? '';
  return normalizedValue.length > 0 ? normalizedValue : null;
}

function normalizeObjectRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function normalizeRpcUuid(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }

  if (Array.isArray(value) && value.length === 1) {
    return normalizeRpcUuid(value[0]);
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const candidate = value as { id?: unknown };
    return typeof candidate.id === 'string' && candidate.id.trim().length > 0 ? candidate.id : null;
  }

  return null;
}

export function getCapaTransitionConstraint(input: TransitionCapaCaseInput): string | null {
  if (input.nextStatus !== 'closed') {
    return null;
  }

  const missingFields = [
    ['root cause', normalizeNullableText(input.rootCause)],
    ['corrective action', normalizeNullableText(input.correctiveAction)],
    ['preventive action', normalizeNullableText(input.preventiveAction)],
  ]
    .filter(([, value]) => value === null)
    .map(([label]) => label);

  if (missingFields.length === 0) {
    return null;
  }

  return `ต้องระบุ ${missingFields.join(', ')} ก่อนเปลี่ยน CAPA case เป็น closed`;
}

function dedupeCapaCaseRows(rows: CapaCaseRow[]): CapaCaseRow[] {
  const rowById = new Map<string, CapaCaseRow>();

  rows.forEach((row) => {
    rowById.set(row.id, row);
  });

  return [...rowById.values()].sort((leftRow, rightRow) => (
    new Date(rightRow.created_at).getTime() - new Date(leftRow.created_at).getTime()
  ));
}

function createCapaRpcClient(client: CapaRuntimeClient): CapaRpcClient {
  return {
    async rpc(fn, params) {
      const response = await client.rpc(fn, params);

      return {
        data: (response.data as unknown) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

function resolveCapaRpcClient(client?: CapaRpcClient | null): CapaRpcClient | null {
  if (client) {
    return client;
  }

  const runtimeClient = getSupabaseClient();
  return runtimeClient ? createCapaRpcClient(runtimeClient) : null;
}

export function normalizeCapaBackendError(error: MinimalError | string | Error | null | undefined): string {
  if (!error) {
    return 'unknown Supabase error';
  }

  const message = typeof error === 'string'
    ? error
    : error instanceof Error
      ? error.message
      : (error.message ?? 'unknown Supabase error');

  if (message.toLowerCase().includes('stale capa assignment update')) {
    return CAPA_ASSIGNMENT_RESELECT_MESSAGE;
  }

  if (message.toLowerCase().includes('stale capa transition update')) {
    return CAPA_TRANSITION_RESELECT_MESSAGE;
  }

  return message;
}

export function createEmptyCapaLiveSnapshot(): CapaLiveSnapshot {
  return {
    cases: [],
    evidence: [],
    error: null,
    fetchedAt: null,
  };
}

export function createCapaLiveQueries(client: CapaRuntimeClient): CapaLiveQueries {
  return {
    async fetchCases(limit) {
      const response = await client
        .from('capa_cases')
        .select('id, capa_code, site_code, trigger_type, trigger_reference_id, title, problem_statement, containment_action, root_cause, corrective_action, preventive_action, owner_employee_code, due_at, status, context_json, verified_by, verified_at, closed_at, created_at, updated_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as CapaCaseRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchCasesByTriggerReferences(triggerType, triggerReferenceIds) {
      if (triggerReferenceIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('capa_cases')
        .select('id, capa_code, site_code, trigger_type, trigger_reference_id, title, problem_statement, containment_action, root_cause, corrective_action, preventive_action, owner_employee_code, due_at, status, context_json, verified_by, verified_at, closed_at, created_at, updated_at')
        .eq('trigger_type', triggerType)
        .in('trigger_reference_id', triggerReferenceIds)
        .order('created_at', { ascending: false });

      return {
        data: (response.data as CapaCaseRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchEvidence(caseIds, limit) {
      if (caseIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('capa_evidence')
        .select('id, capa_case_id, evidence_type, evidence_uri, note, recorded_by, recorded_at, created_at')
        .in('capa_case_id', caseIds)
        .order('recorded_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as CapaEvidenceRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

export async function loadCapaLiveSnapshot(
  options: {
    limit?: number;
    linkedTriggerReferences?: CapaTriggerReferenceHydrationRequest[];
    queries?: CapaLiveQueries | null;
    client?: CapaRuntimeClient | null;
  } = {},
): Promise<CapaLiveSnapshot> {
  const limit = options.limit ?? 18;
  const resolvedQueries = options.queries ?? (() => {
    if (options.client) {
      return createCapaLiveQueries(options.client);
    }

    const client = getSupabaseClient();
    return client ? createCapaLiveQueries(client) : null;
  })();

  if (resolvedQueries === null) {
    return createEmptyCapaLiveSnapshot();
  }

  const casesResult = await resolvedQueries.fetchCases(limit);
  if (casesResult.error) {
    return {
      cases: [],
      evidence: [],
      error: normalizeCapaBackendError(casesResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  let caseRows = casesResult.data ?? [];
  const linkedTriggerReferences = (options.linkedTriggerReferences ?? [])
    .map(({ triggerType, triggerReferenceIds }) => ({
      triggerType,
      triggerReferenceIds: [...new Set(
        triggerReferenceIds
          .map((triggerReferenceId) => triggerReferenceId.trim())
          .filter((triggerReferenceId) => triggerReferenceId.length > 0),
      )],
    }))
    .filter(({ triggerReferenceIds }) => triggerReferenceIds.length > 0);

  if (linkedTriggerReferences.length > 0 && resolvedQueries.fetchCasesByTriggerReferences) {
    const linkedCaseResults = await Promise.all(
      linkedTriggerReferences.map(({ triggerType, triggerReferenceIds }) => (
        resolvedQueries.fetchCasesByTriggerReferences!(triggerType, triggerReferenceIds)
      )),
    );
    const linkedCaseError = linkedCaseResults.find((result) => result.error)?.error;

    if (linkedCaseError) {
      return {
        cases: [],
        evidence: [],
        error: normalizeCapaBackendError(linkedCaseError),
        fetchedAt: new Date().toISOString(),
      };
    }

    caseRows = dedupeCapaCaseRows([
      ...caseRows,
      ...linkedCaseResults.flatMap((result) => result.data ?? []),
    ]);
  }

  const caseIds = caseRows.map((capaCase) => capaCase.id).filter((value) => value.trim().length > 0);
  const evidenceResult = await resolvedQueries.fetchEvidence(caseIds, Math.max(limit * 3, 24));
  if (evidenceResult.error) {
    return {
      cases: [],
      evidence: [],
      error: normalizeCapaBackendError(evidenceResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  return {
    cases: caseRows.map((capaCase) => {
      const context = normalizeObjectRecord(capaCase.context_json);
      const verificationNotes = typeof context.verification_notes === 'string' && context.verification_notes.trim().length > 0
        ? context.verification_notes.trim()
        : null;

      return {
        id: capaCase.id,
        capaCode: capaCase.capa_code,
        siteCode: capaCase.site_code,
        triggerType: capaCase.trigger_type,
        triggerReferenceId: normalizeNullableText(capaCase.trigger_reference_id),
        title: capaCase.title,
        problemStatement: capaCase.problem_statement,
        containmentAction: normalizeNullableText(capaCase.containment_action),
        rootCause: normalizeNullableText(capaCase.root_cause),
        correctiveAction: normalizeNullableText(capaCase.corrective_action),
        preventiveAction: normalizeNullableText(capaCase.preventive_action),
        ownerEmployeeCode: capaCase.owner_employee_code,
        dueAt: normalizeNullableText(capaCase.due_at),
        status: capaCase.status,
        context,
        verificationNotes,
        verifiedBy: normalizeNullableText(capaCase.verified_by),
        verifiedAt: normalizeNullableText(capaCase.verified_at),
        closedAt: normalizeNullableText(capaCase.closed_at),
        createdAt: capaCase.created_at,
        updatedAt: capaCase.updated_at,
      };
    }),
    evidence: (evidenceResult.data ?? []).map((evidence) => ({
      id: evidence.id,
      caseId: evidence.capa_case_id,
      evidenceType: evidence.evidence_type,
      evidenceUri: normalizeNullableText(evidence.evidence_uri),
      note: normalizeNullableText(evidence.note),
      recordedBy: evidence.recorded_by,
      recordedAt: evidence.recorded_at,
      createdAt: evidence.created_at,
    })),
    error: null,
    fetchedAt: new Date().toISOString(),
  };
}

export async function openCapaCase(
  options: {
    client?: CapaRpcClient | null;
    input: OpenCapaCaseInput;
  },
): Promise<CapaCaseActionResult> {
  const client = resolveCapaRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      caseId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ CAPA action',
    };
  }

  const capaCode = normalizeNullableText(options.input.capaCode);
  const siteCode = normalizeNullableText(options.input.siteCode);
  const triggerType = normalizeNullableText(options.input.triggerType);
  const title = normalizeNullableText(options.input.title);
  const problemStatement = normalizeNullableText(options.input.problemStatement);
  const ownerEmployeeCode = normalizeNullableText(options.input.ownerEmployeeCode);

  if (capaCode === null || siteCode === null || triggerType === null || title === null || problemStatement === null || ownerEmployeeCode === null) {
    return {
      ok: false,
      caseId: null,
      message: 'ต้องระบุ CAPA code, site code, trigger type, title, problem statement, และ owner employee code ก่อนเปิด CAPA case',
    };
  }

  if (!capaTriggerTypes.includes(triggerType as CapaTriggerType)) {
    return {
      ok: false,
      caseId: null,
      message: `trigger type ${triggerType} ยังไม่รองรับสำหรับ CAPA case`,
    };
  }

  const response = await client.rpc('open_capa_case', {
    p_capa_code: capaCode,
    p_site_code: siteCode,
    p_trigger_type: triggerType,
    p_title: title,
    p_problem_statement: problemStatement,
    p_owner_employee_code: ownerEmployeeCode,
    p_trigger_reference_id: normalizeNullableText(options.input.triggerReferenceId),
    p_due_at: normalizeNullableText(options.input.dueAt),
    p_context_json: options.input.context ?? {},
    p_containment_action: normalizeNullableText(options.input.containmentAction),
  });

  if (response.error) {
    return {
      ok: false,
      caseId: null,
      message: normalizeCapaBackendError(response.error),
    };
  }

  const caseId = normalizeRpcUuid(response.data);
  if (caseId === null) {
    return {
      ok: false,
      caseId: null,
      message: 'RPC open_capa_case ไม่ส่ง case id กลับมา',
    };
  }

  return {
    ok: true,
    caseId,
    message: `Opened CAPA case ${capaCode}`,
  };
}

export async function appendCapaEvidence(
  options: {
    client?: CapaRpcClient | null;
    input: AppendCapaEvidenceInput;
  },
): Promise<CapaEvidenceActionResult> {
  const client = resolveCapaRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      evidenceId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ CAPA evidence action',
    };
  }

  const caseId = normalizeNullableText(options.input.caseId);
  const evidenceType = normalizeNullableText(options.input.evidenceType);
  const evidenceUri = normalizeNullableText(options.input.evidenceUri);
  const note = normalizeNullableText(options.input.note);

  if (caseId === null || evidenceType === null) {
    return {
      ok: false,
      evidenceId: null,
      message: 'ต้องระบุ case id และ evidence type ก่อน append CAPA evidence',
    };
  }

  if (evidenceUri === null && note === null) {
    return {
      ok: false,
      evidenceId: null,
      message: 'ต้องระบุ evidence URI หรือ note อย่างน้อยหนึ่งอย่างก่อน append CAPA evidence',
    };
  }

  const response = await client.rpc('append_capa_evidence', {
    p_capa_case_id: caseId,
    p_evidence_type: evidenceType,
    p_evidence_uri: evidenceUri,
    p_note: note,
  });

  if (response.error) {
    return {
      ok: false,
      evidenceId: null,
      message: normalizeCapaBackendError(response.error),
    };
  }

  const evidenceId = normalizeRpcUuid(response.data);
  if (evidenceId === null) {
    return {
      ok: false,
      evidenceId: null,
      message: 'RPC append_capa_evidence ไม่ส่ง evidence id กลับมา',
    };
  }

  return {
    ok: true,
    evidenceId,
    message: `Appended CAPA evidence ${evidenceType}`,
  };
}

export async function transitionCapaCase(
  options: {
    client?: CapaRpcClient | null;
    input: TransitionCapaCaseInput;
  },
): Promise<CapaCaseActionResult> {
  const client = resolveCapaRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      caseId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ CAPA transition action',
    };
  }

  const caseId = normalizeNullableText(options.input.caseId);
  if (caseId === null) {
    return {
      ok: false,
      caseId: null,
      message: 'ต้องระบุ case id ก่อนเปลี่ยนสถานะ CAPA case',
    };
  }

  if (options.input.currentStatus === options.input.nextStatus) {
    return {
      ok: false,
      caseId,
      message: `CAPA case อยู่ในสถานะ ${options.input.nextStatus} อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ`,
    };
  }

  if (options.input.currentStatus && isCapaCaseStatus(options.input.currentStatus)) {
    const transitionState = resolveCapaTransitionState(options.input.currentStatus, options.input.nextStatus);

    if (transitionState.isTerminalCase) {
      return {
        ok: false,
        caseId,
        message: 'Closed และ void CAPA cases เป็น terminal state จึงเปลี่ยน status เพิ่มไม่ได้',
      };
    }

    if (!transitionState.nextStatusIsValid) {
      return {
        ok: false,
        caseId,
        message: CAPA_TRANSITION_RESELECT_MESSAGE,
      };
    }
  }

  const transitionConstraint = getCapaTransitionConstraint(options.input);
  if (transitionConstraint) {
    return {
      ok: false,
      caseId: null,
      message: transitionConstraint,
    };
  }

  const response = await client.rpc('transition_capa_case', {
    p_capa_case_id: caseId,
    p_next_status: options.input.nextStatus,
    p_root_cause: normalizeNullableText(options.input.rootCause),
    p_corrective_action: normalizeNullableText(options.input.correctiveAction),
    p_preventive_action: normalizeNullableText(options.input.preventiveAction),
    p_verification_notes: normalizeNullableText(options.input.verificationNotes),
    p_expected_updated_at: normalizeNullableText(options.input.expectedUpdatedAt),
  });

  if (response.error) {
    return {
      ok: false,
      caseId: null,
      message: normalizeCapaBackendError(response.error),
    };
  }

  const nextCaseId = normalizeRpcUuid(response.data);
  if (nextCaseId === null) {
    return {
      ok: false,
      caseId: null,
      message: 'RPC transition_capa_case ไม่ส่ง case id กลับมา',
    };
  }

  return {
    ok: true,
    caseId: nextCaseId,
    message: `Transitioned CAPA case to ${options.input.nextStatus}`,
  };
}

export async function updateCapaCaseAssignment(
  options: {
    client?: CapaRpcClient | null;
    input: UpdateCapaCaseAssignmentInput;
  },
): Promise<CapaCaseActionResult> {
  const client = resolveCapaRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      caseId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ CAPA assignment action',
    };
  }

  const caseId = normalizeNullableText(options.input.caseId);
  const ownerEmployeeCode = normalizeNullableText(options.input.ownerEmployeeCode);

  if (caseId === null || ownerEmployeeCode === null) {
    return {
      ok: false,
      caseId: null,
      message: 'ต้องระบุ case id และ owner employee code ก่อนอัปเดต CAPA assignment',
    };
  }

  if (options.input.currentStatus && isTerminalCapaCaseStatus(options.input.currentStatus)) {
    return {
      ok: false,
      caseId: null,
      message: 'Closed และ void CAPA cases เป็น terminal state จึงอัปเดต assignment หรือ due date เพิ่มไม่ได้',
    };
  }

  const response = await client.rpc('update_capa_case_assignment', {
    p_capa_case_id: caseId,
    p_owner_employee_code: ownerEmployeeCode,
    p_due_at: normalizeNullableText(options.input.dueAt),
    p_clear_due_at: options.input.clearDueAt === true,
    p_expected_updated_at: normalizeNullableText(options.input.expectedUpdatedAt),
  });

  if (response.error) {
    return {
      ok: false,
      caseId: null,
      message: normalizeCapaBackendError(response.error),
    };
  }

  const updatedCaseId = normalizeRpcUuid(response.data);
  if (updatedCaseId === null) {
    return {
      ok: false,
      caseId: null,
      message: 'RPC update_capa_case_assignment ไม่ส่ง case id กลับมา',
    };
  }

  return {
    ok: true,
    caseId: updatedCaseId,
    message: `Updated CAPA assignment for ${updatedCaseId}`,
  };
}