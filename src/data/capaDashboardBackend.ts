import {
  extractAccessClaimsFromJwtPayload,
  normalizeAppAccessClaims,
  type AppAccessClaims,
} from './accessControl';
import { getSupabaseClient, resolveSupabaseRuntimeConfig, type SupabaseRuntimeConfig } from '../lib/supabaseClient';
import { type CapaCaseStatus, type CapaTriggerType } from './capa';
import { normalizeCapaBackendError, type CapaCaseSummary, type CapaEvidenceSummary } from './capaBackend';

export type CapaDashboardBackendMode = 'local-only' | 'supabase-auth-required' | 'supabase-ready' | 'supabase-error';

export interface CapaDashboardBackendSnapshot {
  mode: CapaDashboardBackendMode;
  sourceLabel: string;
  detail: string;
  actor: string | null;
  liveClaims: AppAccessClaims;
  liveCaseCount: number | null;
  configured: boolean;
}

export interface CapaEnvironmentalTriggerSummary {
  id: string;
  checkCode: string;
  siteCode: string;
  zoneCode: string;
  stationCode: string | null;
  batchId: string | null;
  batchCode: string | null;
  releaseProjectionId: string | null;
  checkType: string;
  measuredValue: number | null;
  measurementUnit: string | null;
  resultStatus: string;
  observedAt: string;
  observedBy: string;
  evidenceUri: string | null;
  followUpRequired: boolean;
  notes: string | null;
}

export interface CapaDispatchTriggerSummary {
  id: string;
  orderReference: string;
  siteCode: string;
  menuKey: string;
  runtimeKey: string;
  batchId: string;
  batchCode: string | null;
  releaseProjectionId: string | null;
  handoverStatus: string;
  riderReference: string | null;
  packagingType: string | null;
  sealCheck: string;
  finalTempC: number | null;
  dispatchWindowMin: number | null;
  delayMinutes: number | null;
  delayReason: string | null;
  handoverEvidenceUri: string | null;
  recordedBy: string;
  recordedAt: string;
  notes: string | null;
}

export interface CapaOperationalOverrideTriggerSummary {
  id: string;
  overrideCode: string;
  siteCode: string;
  runtimeKey: string | null;
  releaseProjectionId: string | null;
  packageId: string | null;
  targetScope: string;
  targetKey: string | null;
  requestType: string;
  title: string;
  riskLevel: string;
  requestedAdjustment: Record<string, unknown>;
  justification: string;
  requestedBy: string;
  requestStatus: string;
  reviewNotes: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  effectiveFrom: string;
  effectiveUntil: string;
  activatedAt: string | null;
  expiredAt: string | null;
  revertedAt: string | null;
  revertNotes: string | null;
  evidenceUri: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CapaDashboardLiveSnapshot {
  cases: CapaCaseSummary[];
  evidence: CapaEvidenceSummary[];
  environmentalChecks: CapaEnvironmentalTriggerSummary[];
  dispatchHandovers: CapaDispatchTriggerSummary[];
  operationalOverrides: CapaOperationalOverrideTriggerSummary[];
  recentDispatchHandovers: CapaDispatchTriggerSummary[];
  recentOperationalOverrides: CapaOperationalOverrideTriggerSummary[];
  error: string | null;
  fetchedAt: string | null;
}

export interface CapaDashboardAuthActionResult {
  ok: boolean;
  actor: string | null;
  message: string;
}

export interface CapaDashboardSessionChange {
  event: string;
  actor: string | null;
  hasSession: boolean;
}

type MinimalAuthUser = {
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
} | null;

type MinimalSession = {
  user?: MinimalAuthUser;
} | null;

type MinimalError = {
  message?: string;
} | null;

type CountQueryResponse = {
  count: number | null;
  error: MinimalError;
};

type RowsQueryResponse<T> = {
  data: T[] | null;
  error: MinimalError;
};

type RecentUnlinkedRowsResult<T, TLinked> = {
  data: T[] | null;
  error: MinimalError;
  linkedRows: TLinked[];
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

type EnvironmentalCheckRow = {
  id: string;
  check_code: string;
  site_code: string;
  zone_code: string;
  station_code: string | null;
  batch_id: string | null;
  release_projection_id: string | null;
  check_type: string;
  measured_value: number | null;
  measurement_unit: string | null;
  result_status: string;
  observed_at: string;
  observed_by: string;
  evidence_uri: string | null;
  follow_up_required: boolean;
  notes: string | null;
};

type DispatchHandoverRow = {
  id: string;
  order_reference: string;
  site_code: string;
  menu_key: string;
  runtime_key: string;
  batch_id: string;
  release_projection_id: string | null;
  handover_status: string;
  rider_reference: string | null;
  packaging_type: string | null;
  seal_check: string;
  final_temp_c: number | null;
  dispatch_window_min: number | null;
  delay_minutes: number | null;
  delay_reason: string | null;
  handover_evidence_uri: string | null;
  recorded_by: string;
  recorded_at: string;
  notes: string | null;
};

type OperationalOverrideRow = {
  id: string;
  override_code: string;
  site_code: string;
  runtime_key: string | null;
  release_projection_id: string | null;
  package_id: string | null;
  target_scope: string;
  target_key: string | null;
  request_type: string;
  title: string;
  risk_level: string;
  requested_adjustment: Record<string, unknown> | null;
  justification: string;
  requested_by: string;
  request_status: string;
  review_notes: string | null;
  approved_by: string | null;
  approved_at: string | null;
  effective_from: string;
  effective_until: string;
  activated_at: string | null;
  expired_at: string | null;
  reverted_at: string | null;
  revert_notes: string | null;
  evidence_uri: string | null;
  created_at: string;
  updated_at: string;
};

type ProductionBatchRow = {
  id: string;
  batch_code: string;
};

type CapaRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

export interface CapaDashboardAuthClient {
  auth: {
    signInWithPassword(credentials: { email: string; password: string }): Promise<{
      data: { session: MinimalSession; user: MinimalAuthUser };
      error: MinimalError;
    }>;
    signOut(): Promise<{ error: MinimalError }>;
  };
}

export interface CapaDashboardAuthSubscriptionClient {
  auth: {
    onAuthStateChange(
      callback: (event: string, session: MinimalSession) => void,
    ): {
      data: {
        subscription: {
          unsubscribe(): void;
        };
      };
    };
  };
}

export interface CapaDashboardProbeClient {
  auth: {
    getSession(): Promise<{
      data: { session: MinimalSession };
      error: MinimalError;
    }>;
  };
  from(table: 'capa_cases'): {
    select(columns: string, options: { count: 'exact'; head: true }): Promise<CountQueryResponse>;
  };
}

export interface CapaDashboardLiveQueries {
  fetchCases(limit: number): Promise<RowsQueryResponse<CapaCaseRow>>;
  fetchCasesByTriggerReferences?(
    triggerType: CapaTriggerType | string,
    triggerReferenceIds: string[],
  ): Promise<RowsQueryResponse<CapaCaseRow>>;
  fetchEvidence(caseIds: string[], limit: number): Promise<RowsQueryResponse<CapaEvidenceRow>>;
  fetchEnvironmentalChecks(ids: string[]): Promise<RowsQueryResponse<EnvironmentalCheckRow>>;
  fetchDispatchHandovers(ids: string[]): Promise<RowsQueryResponse<DispatchHandoverRow>>;
  fetchOperationalOverrides(ids: string[]): Promise<RowsQueryResponse<OperationalOverrideRow>>;
  fetchRecentDispatchHandovers(limit: number, offset?: number): Promise<RowsQueryResponse<DispatchHandoverRow>>;
  fetchRecentOperationalOverrides(limit: number, offset?: number): Promise<RowsQueryResponse<OperationalOverrideRow>>;
  fetchProductionBatches(ids: string[]): Promise<RowsQueryResponse<ProductionBatchRow>>;
}

function createEmptyAccessClaims(): AppAccessClaims {
  return normalizeAppAccessClaims();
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

function dedupeCapaCaseRows(rows: CapaCaseRow[]): CapaCaseRow[] {
  const rowById = new Map<string, CapaCaseRow>();

  rows.forEach((row) => {
    rowById.set(row.id, row);
  });

  return [...rowById.values()].sort((leftRow, rightRow) => (
    new Date(rightRow.created_at).getTime() - new Date(leftRow.created_at).getTime()
  ));
}

function mapCapaCases(rows: CapaCaseRow[]): CapaCaseSummary[] {
  return rows.map((capaCase) => {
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
  });
}

function mapCapaEvidence(rows: CapaEvidenceRow[]): CapaEvidenceSummary[] {
  return rows.map((evidence) => ({
    id: evidence.id,
    caseId: evidence.capa_case_id,
    evidenceType: evidence.evidence_type,
    evidenceUri: normalizeNullableText(evidence.evidence_uri),
    note: normalizeNullableText(evidence.note),
    recordedBy: evidence.recorded_by,
    recordedAt: evidence.recorded_at,
    createdAt: evidence.created_at,
  }));
}

function mapDispatchHandovers(
  rows: DispatchHandoverRow[],
  batchById: ReadonlyMap<string, string>,
): CapaDispatchTriggerSummary[] {
  return rows.map((row) => ({
    id: row.id,
    orderReference: row.order_reference,
    siteCode: row.site_code,
    menuKey: row.menu_key,
    runtimeKey: row.runtime_key,
    batchId: row.batch_id,
    batchCode: batchById.get(row.batch_id) ?? null,
    releaseProjectionId: normalizeNullableText(row.release_projection_id),
    handoverStatus: row.handover_status,
    riderReference: normalizeNullableText(row.rider_reference),
    packagingType: normalizeNullableText(row.packaging_type),
    sealCheck: row.seal_check,
    finalTempC: typeof row.final_temp_c === 'number' ? row.final_temp_c : null,
    dispatchWindowMin: typeof row.dispatch_window_min === 'number' ? row.dispatch_window_min : null,
    delayMinutes: typeof row.delay_minutes === 'number' ? row.delay_minutes : null,
    delayReason: normalizeNullableText(row.delay_reason),
    handoverEvidenceUri: normalizeNullableText(row.handover_evidence_uri),
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
    notes: normalizeNullableText(row.notes),
  }));
}

function mapOperationalOverrides(rows: OperationalOverrideRow[]): CapaOperationalOverrideTriggerSummary[] {
  return rows.map((row) => ({
    id: row.id,
    overrideCode: row.override_code,
    siteCode: row.site_code,
    runtimeKey: normalizeNullableText(row.runtime_key),
    releaseProjectionId: normalizeNullableText(row.release_projection_id),
    packageId: normalizeNullableText(row.package_id),
    targetScope: row.target_scope,
    targetKey: normalizeNullableText(row.target_key),
    requestType: row.request_type,
    title: row.title,
    riskLevel: row.risk_level,
    requestedAdjustment: normalizeObjectRecord(row.requested_adjustment),
    justification: row.justification,
    requestedBy: row.requested_by,
    requestStatus: row.request_status,
    reviewNotes: normalizeNullableText(row.review_notes),
    approvedBy: normalizeNullableText(row.approved_by),
    approvedAt: normalizeNullableText(row.approved_at),
    effectiveFrom: row.effective_from,
    effectiveUntil: row.effective_until,
    activatedAt: normalizeNullableText(row.activated_at),
    expiredAt: normalizeNullableText(row.expired_at),
    revertedAt: normalizeNullableText(row.reverted_at),
    revertNotes: normalizeNullableText(row.revert_notes),
    evidenceUri: normalizeNullableText(row.evidence_uri),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function collectRecentUnlinkedRows<
  T extends { id: string },
  TLinked extends { id: string; trigger_reference_id: string | null },
>(
  fetchPage: (limit: number, offset?: number) => Promise<RowsQueryResponse<T>>,
  pageSize: number,
  limit: number,
  linkedIds: ReadonlySet<string>,
  resolveLinkedRows?: (rowIds: string[]) => Promise<RowsQueryResponse<TLinked>>,
  maxPages: number = Number.POSITIVE_INFINITY,
): Promise<RecentUnlinkedRowsResult<T, TLinked>> {
  const rows: T[] = [];
  const seenIds = new Set<string>();
  const knownLinkedIds = new Set(linkedIds);
  const checkedIds = new Set<string>();
  const linkedRowsById = new Map<string, TLinked>();
  let offset = 0;
  let fetchedPages = 0;

  while (true) {
    const pageResult = await fetchPage(pageSize, offset);
    fetchedPages += 1;
    if (pageResult.error) {
      return {
        data: null,
        error: pageResult.error,
        linkedRows: [],
      };
    }

    const pageRows = pageResult.data ?? [];
    if (resolveLinkedRows) {
      const unresolvedIds = [...new Set(
        pageRows
          .map((row) => row.id.trim())
          .filter((rowId) => rowId.length > 0 && !knownLinkedIds.has(rowId) && !checkedIds.has(rowId)),
      )];

      if (unresolvedIds.length > 0) {
        const linkedLookupResult = await resolveLinkedRows(unresolvedIds);
        if (linkedLookupResult.error) {
          return {
            data: null,
            error: linkedLookupResult.error,
            linkedRows: [],
          };
        }

        unresolvedIds.forEach((rowId) => {
          checkedIds.add(rowId);
        });
        (linkedLookupResult.data ?? []).forEach((linkedRow) => {
          const triggerReferenceId = normalizeNullableText(linkedRow.trigger_reference_id);

          if (triggerReferenceId !== null) {
            knownLinkedIds.add(triggerReferenceId);
          }

          if (linkedRow.id.trim().length > 0) {
            linkedRowsById.set(linkedRow.id, linkedRow);
          }
        });
      }
    }

    pageRows.forEach((row) => {
      if (rows.length >= limit || knownLinkedIds.has(row.id) || seenIds.has(row.id)) {
        return;
      }

      seenIds.add(row.id);
      rows.push(row);
    });

    if (pageRows.length < pageSize) {
      break;
    }

    if (fetchedPages >= maxPages) {
      break;
    }

    if (rows.length >= limit && !resolveLinkedRows) {
      break;
    }

    offset += pageRows.length;
  }

  return {
    data: rows,
    error: null,
    linkedRows: [...linkedRowsById.values()],
  };
}

function buildBackendSnapshot(snapshot: CapaDashboardBackendSnapshot): CapaDashboardBackendSnapshot {
  return snapshot;
}

export function createLocalOnlyCapaDashboardBackendSnapshot(): CapaDashboardBackendSnapshot {
  return buildBackendSnapshot({
    mode: 'local-only',
    sourceLabel: 'Local guidance only',
    detail: 'ยังไม่มี Supabase client config ใน runtime นี้ จึงแสดง guidance ของ CAPA queue เท่านั้น',
    actor: null,
    liveClaims: createEmptyAccessClaims(),
    liveCaseCount: null,
    configured: false,
  });
}

export function createEmptyCapaDashboardLiveSnapshot(): CapaDashboardLiveSnapshot {
  return {
    cases: [],
    evidence: [],
    environmentalChecks: [],
    dispatchHandovers: [],
    operationalOverrides: [],
    recentDispatchHandovers: [],
    recentOperationalOverrides: [],
    error: null,
    fetchedAt: null,
  };
}

export async function signInCapaDashboardSession(
  options: {
    client?: CapaDashboardAuthClient | null;
    email: string;
    password: string;
  },
): Promise<CapaDashboardAuthActionResult> {
  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return {
      ok: false,
      actor: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับการ sign in',
    };
  }

  const email = options.email.trim();
  const password = options.password;
  if (email.length === 0 || password.trim().length === 0) {
    return {
      ok: false,
      actor: null,
      message: 'ต้องกรอก email และ password ก่อน sign in',
    };
  }

  const response = await client.auth.signInWithPassword({ email, password });
  if (response.error) {
    return {
      ok: false,
      actor: null,
      message: normalizeCapaBackendError(response.error),
    };
  }

  const actor = response.data.session?.user?.email ?? response.data.user?.email ?? email;
  return {
    ok: true,
    actor,
    message: `Signed in as ${actor}`,
  };
}

export async function signOutCapaDashboardSession(
  options: {
    client?: CapaDashboardAuthClient | null;
  } = {},
): Promise<CapaDashboardAuthActionResult> {
  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return {
      ok: false,
      actor: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับการ sign out',
    };
  }

  const response = await client.auth.signOut();
  if (response.error) {
    return {
      ok: false,
      actor: null,
      message: normalizeCapaBackendError(response.error),
    };
  }

  return {
    ok: true,
    actor: null,
    message: 'Signed out from Supabase session',
  };
}

export function subscribeToCapaDashboardSessionChanges(
  options: {
    client?: CapaDashboardAuthSubscriptionClient | null;
    onChange: (change: CapaDashboardSessionChange) => void;
  },
): () => void {
  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return () => {};
  }

  const authListener = client.auth.onAuthStateChange((event, session) => {
    options.onChange({
      event,
      actor: normalizeNullableText(session?.user?.email),
      hasSession: session !== null,
    });
  });

  return () => {
    authListener.data.subscription.unsubscribe();
  };
}

export async function loadCapaDashboardBackendSnapshot(
  options: {
    config?: SupabaseRuntimeConfig;
    client?: CapaDashboardProbeClient | null;
  } = {},
): Promise<CapaDashboardBackendSnapshot> {
  const config = options.config ?? resolveSupabaseRuntimeConfig();
  if (!config.configured) {
    return createLocalOnlyCapaDashboardBackendSnapshot();
  }

  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return createLocalOnlyCapaDashboardBackendSnapshot();
  }

  const sessionResult = await client.auth.getSession();
  if (sessionResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeCapaBackendError(sessionResult.error),
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveCaseCount: null,
      configured: true,
    });
  }

  const session = sessionResult.data.session;
  if (!session) {
    return buildBackendSnapshot({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'พบ VITE_SUPABASE_URL และ public key แล้ว แต่ยังไม่มี authenticated session สำหรับอ่าน CAPA queue ภายใต้ RLS',
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveCaseCount: null,
      configured: true,
    });
  }

  const liveClaims = extractAccessClaimsFromJwtPayload(session.user ?? null);
  const caseCountResult = await client.from('capa_cases').select('*', { count: 'exact', head: true });
  if (caseCountResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeCapaBackendError(caseCountResult.error),
      actor: session.user?.email ?? null,
      liveClaims,
      liveCaseCount: null,
      configured: true,
    });
  }

  return buildBackendSnapshot({
    mode: 'supabase-ready',
    sourceLabel: 'Supabase CAPA dashboard',
    detail: 'มี authenticated session แล้ว และสามารถอ่าน CAPA cases ภายใต้ current RLS scope ได้',
    actor: session.user?.email ?? null,
    liveClaims,
    liveCaseCount: caseCountResult.count ?? 0,
    configured: true,
  });
}

export function createCapaDashboardLiveQueries(client: CapaRuntimeClient): CapaDashboardLiveQueries {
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
        return { data: [], error: null };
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
        return { data: [], error: null };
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
    async fetchEnvironmentalChecks(ids) {
      if (ids.length === 0) {
        return { data: [], error: null };
      }

      const response = await client
        .from('environmental_checks')
        .select('id, check_code, site_code, zone_code, station_code, batch_id, release_projection_id, check_type, measured_value, measurement_unit, result_status, observed_at, observed_by, evidence_uri, follow_up_required, notes')
        .in('id', ids);

      return {
        data: (response.data as EnvironmentalCheckRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchDispatchHandovers(ids) {
      if (ids.length === 0) {
        return { data: [], error: null };
      }

      const response = await client
        .from('dispatch_handover_events')
        .select('id, order_reference, site_code, menu_key, runtime_key, batch_id, release_projection_id, handover_status, rider_reference, packaging_type, seal_check, final_temp_c, dispatch_window_min, delay_minutes, delay_reason, handover_evidence_uri, recorded_by, recorded_at, notes')
        .in('id', ids);

      return {
        data: (response.data as DispatchHandoverRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchOperationalOverrides(ids) {
      if (ids.length === 0) {
        return { data: [], error: null };
      }

      const response = await client
        .from('operational_override_requests')
        .select('id, override_code, site_code, runtime_key, release_projection_id, package_id, target_scope, target_key, request_type, title, risk_level, requested_adjustment, justification, requested_by, request_status, review_notes, approved_by, approved_at, effective_from, effective_until, activated_at, expired_at, reverted_at, revert_notes, evidence_uri, created_at, updated_at')
        .in('id', ids);

      return {
        data: (response.data as OperationalOverrideRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchRecentDispatchHandovers(limit, offset = 0) {
      const response = await client
        .from('dispatch_handover_events')
        .select('id, order_reference, site_code, menu_key, runtime_key, batch_id, release_projection_id, handover_status, rider_reference, packaging_type, seal_check, final_temp_c, dispatch_window_min, delay_minutes, delay_reason, handover_evidence_uri, recorded_by, recorded_at, notes')
        .order('recorded_at', { ascending: false })
        .range(offset, offset + Math.max(limit, 1) - 1);

      return {
        data: (response.data as DispatchHandoverRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchRecentOperationalOverrides(limit, offset = 0) {
      const response = await client
        .from('operational_override_requests')
        .select('id, override_code, site_code, runtime_key, release_projection_id, package_id, target_scope, target_key, request_type, title, risk_level, requested_adjustment, justification, requested_by, request_status, review_notes, approved_by, approved_at, effective_from, effective_until, activated_at, expired_at, reverted_at, revert_notes, evidence_uri, created_at, updated_at')
        .order('created_at', { ascending: false })
        .range(offset, offset + Math.max(limit, 1) - 1);

      return {
        data: (response.data as OperationalOverrideRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchProductionBatches(ids) {
      if (ids.length === 0) {
        return { data: [], error: null };
      }

      const response = await client
        .from('production_batches')
        .select('id, batch_code')
        .in('id', ids);

      return {
        data: (response.data as ProductionBatchRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

export async function loadCapaDashboardLiveSnapshot(
  options: {
    limit?: number;
    queries?: CapaDashboardLiveQueries | null;
    client?: CapaRuntimeClient | null;
  } = {},
): Promise<CapaDashboardLiveSnapshot> {
  if ('queries' in options && options.queries === null) {
    return createEmptyCapaDashboardLiveSnapshot();
  }

  const limit = options.limit ?? 24;
  const triggerInboxLimit = Math.max(8, Math.floor(limit / 3));
  const triggerQueryPageSize = Math.max(triggerInboxLimit, 8);
  const triggerLookbackPages = Math.max(2, Math.ceil(limit / triggerQueryPageSize));
  const resolvedQueries = options.queries ?? (() => {
    if (options.client) {
      return createCapaDashboardLiveQueries(options.client);
    }

    const client = getSupabaseClient();
    return client ? createCapaDashboardLiveQueries(client) : null;
  })();

  if (resolvedQueries === null) {
    return createEmptyCapaDashboardLiveSnapshot();
  }

  const casesResult = await resolvedQueries.fetchCases(limit);
  if (casesResult.error) {
    return {
      ...createEmptyCapaDashboardLiveSnapshot(),
      error: normalizeCapaBackendError(casesResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  let caseRows = dedupeCapaCaseRows(casesResult.data ?? []);
  let mappedCases = mapCapaCases(caseRows);
  const initialCaseIds = mappedCases.map((capaCase) => capaCase.id).filter((value) => value.trim().length > 0);
  const evidenceResult = await resolvedQueries.fetchEvidence(initialCaseIds, Math.max(limit * 3, 24));
  if (evidenceResult.error) {
    return {
      ...createEmptyCapaDashboardLiveSnapshot(),
      cases: mappedCases,
      error: normalizeCapaBackendError(evidenceResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  let mappedEvidence = mapCapaEvidence(evidenceResult.data ?? []);
  const dispatchTriggerIds = mappedCases
    .filter((capaCase) => capaCase.triggerType === 'dispatch_handover_event' && capaCase.triggerReferenceId)
    .map((capaCase) => capaCase.triggerReferenceId as string);
  const operationalOverrideIds = mappedCases
    .filter((capaCase) => capaCase.triggerType === 'operational_override_request' && capaCase.triggerReferenceId)
    .map((capaCase) => capaCase.triggerReferenceId as string);
  const linkedDispatchTriggerIds = new Set(dispatchTriggerIds);
  const linkedOperationalOverrideIds = new Set(operationalOverrideIds);
  const lookupLinkedCases = async (
    triggerType: CapaTriggerType,
    triggerReferenceIds: string[],
  ): Promise<RowsQueryResponse<CapaCaseRow>> => {
    if (!resolvedQueries.fetchCasesByTriggerReferences || triggerReferenceIds.length === 0) {
      return { data: [], error: null };
    }

    return resolvedQueries.fetchCasesByTriggerReferences(triggerType, triggerReferenceIds);
  };

  const [
    recentDispatchHandoversResult,
    recentOverridesResult,
  ] = await Promise.all([
    collectRecentUnlinkedRows(
      (pageLimit, offset) => resolvedQueries.fetchRecentDispatchHandovers(pageLimit, offset),
      triggerQueryPageSize,
      triggerInboxLimit,
      linkedDispatchTriggerIds,
      resolvedQueries.fetchCasesByTriggerReferences
        ? (triggerReferenceIds) => lookupLinkedCases('dispatch_handover_event', triggerReferenceIds)
        : undefined,
      triggerLookbackPages,
    ),
    collectRecentUnlinkedRows(
      (pageLimit, offset) => resolvedQueries.fetchRecentOperationalOverrides(pageLimit, offset),
      triggerQueryPageSize,
      triggerInboxLimit,
      linkedOperationalOverrideIds,
      resolvedQueries.fetchCasesByTriggerReferences
        ? (triggerReferenceIds) => lookupLinkedCases('operational_override_request', triggerReferenceIds)
        : undefined,
      triggerLookbackPages,
    ),
  ]);

  const triggerError = recentDispatchHandoversResult.error
    ?? recentOverridesResult.error;
  if (triggerError) {
    return {
      ...createEmptyCapaDashboardLiveSnapshot(),
      cases: mappedCases,
      evidence: mappedEvidence,
      error: normalizeCapaBackendError(triggerError),
      fetchedAt: new Date().toISOString(),
    };
  }

  caseRows = dedupeCapaCaseRows([
    ...caseRows,
    ...recentDispatchHandoversResult.linkedRows,
    ...recentOverridesResult.linkedRows,
  ]);
  mappedCases = mapCapaCases(caseRows);

  const supplementalCaseIds = mappedCases
    .map((capaCase) => capaCase.id)
    .filter((caseId) => caseId.trim().length > 0 && !initialCaseIds.includes(caseId));

  if (supplementalCaseIds.length > 0) {
    const supplementalEvidenceResult = await resolvedQueries.fetchEvidence(supplementalCaseIds, Math.max(limit * 2, 12));
    if (supplementalEvidenceResult.error) {
      return {
        ...createEmptyCapaDashboardLiveSnapshot(),
        cases: mappedCases,
        evidence: mappedEvidence,
        error: normalizeCapaBackendError(supplementalEvidenceResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    mappedEvidence = [...mappedEvidence, ...mapCapaEvidence(supplementalEvidenceResult.data ?? [])];
  }

  const environmentalCheckIds = mappedCases
    .filter((capaCase) => capaCase.triggerType === 'environmental_check' && capaCase.triggerReferenceId)
    .map((capaCase) => capaCase.triggerReferenceId as string);
  const resolvedDispatchTriggerIds = mappedCases
    .filter((capaCase) => capaCase.triggerType === 'dispatch_handover_event' && capaCase.triggerReferenceId)
    .map((capaCase) => capaCase.triggerReferenceId as string);
  const resolvedOperationalOverrideIds = mappedCases
    .filter((capaCase) => capaCase.triggerType === 'operational_override_request' && capaCase.triggerReferenceId)
    .map((capaCase) => capaCase.triggerReferenceId as string);

  const [
    environmentalChecksResult,
    linkedDispatchHandoversResult,
    linkedOverridesResult,
  ] = await Promise.all([
    resolvedQueries.fetchEnvironmentalChecks(environmentalCheckIds),
    resolvedQueries.fetchDispatchHandovers(resolvedDispatchTriggerIds),
    resolvedQueries.fetchOperationalOverrides(resolvedOperationalOverrideIds),
  ]);

  const resolvedTriggerError = environmentalChecksResult.error
    ?? linkedDispatchHandoversResult.error
    ?? linkedOverridesResult.error;
  if (resolvedTriggerError) {
    return {
      ...createEmptyCapaDashboardLiveSnapshot(),
      cases: mappedCases,
      evidence: mappedEvidence,
      error: normalizeCapaBackendError(resolvedTriggerError),
      fetchedAt: new Date().toISOString(),
    };
  }

  const batchIds = [
    ...(environmentalChecksResult.data ?? []).map((row) => row.batch_id).filter((value): value is string => typeof value === 'string' && value.trim().length > 0),
    ...(linkedDispatchHandoversResult.data ?? []).map((row) => row.batch_id).filter((value): value is string => typeof value === 'string' && value.trim().length > 0),
    ...(recentDispatchHandoversResult.data ?? []).map((row) => row.batch_id).filter((value): value is string => typeof value === 'string' && value.trim().length > 0),
  ];
  const batchesResult = await resolvedQueries.fetchProductionBatches([...new Set(batchIds)]);
  if (batchesResult.error) {
    return {
      ...createEmptyCapaDashboardLiveSnapshot(),
      cases: mappedCases,
      evidence: mappedEvidence,
      error: normalizeCapaBackendError(batchesResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  const batchById = new Map((batchesResult.data ?? []).map((batch) => [batch.id, batch.batch_code]));
  const mappedDispatchHandovers = mapDispatchHandovers(linkedDispatchHandoversResult.data ?? [], batchById);
  const mappedRecentDispatchHandovers = mapDispatchHandovers(recentDispatchHandoversResult.data ?? [], batchById);
  const mappedOperationalOverrides = mapOperationalOverrides(linkedOverridesResult.data ?? []);
  const mappedRecentOperationalOverrides = mapOperationalOverrides(recentOverridesResult.data ?? []);

  return {
    cases: mappedCases,
    evidence: mappedEvidence,
    environmentalChecks: (environmentalChecksResult.data ?? []).map((row) => ({
      id: row.id,
      checkCode: row.check_code,
      siteCode: row.site_code,
      zoneCode: row.zone_code,
      stationCode: normalizeNullableText(row.station_code),
      batchId: normalizeNullableText(row.batch_id),
      batchCode: row.batch_id ? batchById.get(row.batch_id) ?? null : null,
      releaseProjectionId: normalizeNullableText(row.release_projection_id),
      checkType: row.check_type,
      measuredValue: typeof row.measured_value === 'number' ? row.measured_value : null,
      measurementUnit: normalizeNullableText(row.measurement_unit),
      resultStatus: row.result_status,
      observedAt: row.observed_at,
      observedBy: row.observed_by,
      evidenceUri: normalizeNullableText(row.evidence_uri),
      followUpRequired: row.follow_up_required === true,
      notes: normalizeNullableText(row.notes),
    })),
    dispatchHandovers: mappedDispatchHandovers,
    operationalOverrides: mappedOperationalOverrides,
    recentDispatchHandovers: mappedRecentDispatchHandovers,
    recentOperationalOverrides: mappedRecentOperationalOverrides,
    error: null,
    fetchedAt: new Date().toISOString(),
  };
}