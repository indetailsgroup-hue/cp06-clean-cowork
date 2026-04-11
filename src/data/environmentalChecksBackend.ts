import {
  extractAccessClaimsFromJwtPayload,
  normalizeAppAccessClaims,
  type AppAccessClaims,
} from './accessControl';
import {
  defaultEnvironmentalPilotSiteCode,
  requiresEnvironmentalFollowUp,
  type MeasurePassFailStatus,
} from './environmentalChecks';
import { getSupabaseClient, resolveSupabaseRuntimeConfig, type SupabaseRuntimeConfig } from '../lib/supabaseClient';

export type EnvironmentalChecksBackendMode = 'local-only' | 'supabase-auth-required' | 'supabase-ready' | 'supabase-error';

export interface EnvironmentalChecksBackendSnapshot {
  mode: EnvironmentalChecksBackendMode;
  sourceLabel: string;
  detail: string;
  actor: string | null;
  liveClaims: AppAccessClaims;
  liveCheckCount: number | null;
  defaultSiteCode: string;
  configured: boolean;
}

export interface EnvironmentalCheckSummary {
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
  resultStatus: MeasurePassFailStatus | string;
  observedAt: string;
  observedBy: string;
  evidenceUri: string | null;
  followUpRequired: boolean;
  notes: string | null;
}

export interface EnvironmentalBatchSummary {
  id: string;
  batchCode: string;
  runtimeKey: string;
  releaseProjectionId: string | null;
  stageType: string;
  siteCode: string;
  startedAt: string;
  finishedAt: string | null;
  processState: string;
}

export interface EnvironmentalChecksLiveSnapshot {
  checks: EnvironmentalCheckSummary[];
  recentBatches: EnvironmentalBatchSummary[];
  error: string | null;
  fetchedAt: string | null;
}

export interface EnvironmentalChecksAuthActionResult {
  ok: boolean;
  actor: string | null;
  message: string;
}

export interface EnvironmentalChecksSessionChange {
  event: string;
  actor: string | null;
  hasSession: boolean;
}

export interface EnvironmentalCheckActionResult {
  ok: boolean;
  checkId: string | null;
  message: string;
}

export interface RecordEnvironmentalCheckInput {
  checkCode: string;
  siteCode: string;
  zoneCode: string;
  checkType: string;
  stationCode?: string | null;
  batchId?: string | null;
  releaseProjectionId?: string | null;
  measuredValue?: number | null;
  measurementUnit?: string | null;
  resultStatus?: MeasurePassFailStatus;
  evidenceUri?: string | null;
  followUpRequired?: boolean;
  notes?: string | null;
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

type RpcQueryResponse<T> = {
  data: T | null;
  error: MinimalError;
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
  result_status: MeasurePassFailStatus;
  observed_at: string;
  observed_by: string;
  evidence_uri: string | null;
  follow_up_required: boolean;
  notes: string | null;
};

type ProductionBatchRow = {
  id: string;
  batch_code: string;
  runtime_key: string;
  release_projection_id: string | null;
  stage_type: string;
  site_code: string;
  started_at: string;
  finished_at: string | null;
  process_state: string;
};

type EnvironmentalChecksRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

export interface EnvironmentalChecksAuthClient {
  auth: {
    signInWithPassword(credentials: { email: string; password: string }): Promise<{
      data: { session: MinimalSession; user: MinimalAuthUser };
      error: MinimalError;
    }>;
    signOut(): Promise<{ error: MinimalError }>;
  };
}

export interface EnvironmentalChecksAuthSubscriptionClient {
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

export interface EnvironmentalChecksProbeClient {
  auth: {
    getSession(): Promise<{
      data: { session: MinimalSession };
      error: MinimalError;
    }>;
  };
  from(table: 'environmental_checks'): {
    select(columns: string, options: { count: 'exact'; head: true }): Promise<CountQueryResponse>;
  };
}

export interface EnvironmentalChecksLiveQueries {
  fetchChecks(limit: number): Promise<RowsQueryResponse<EnvironmentalCheckRow>>;
  fetchRecentBatches(limit: number): Promise<RowsQueryResponse<ProductionBatchRow>>;
  fetchBatchesByIds?(batchIds: string[]): Promise<RowsQueryResponse<ProductionBatchRow>>;
}

export interface EnvironmentalChecksRpcClient {
  rpc(
    fn: 'record_environmental_check',
    params: Record<string, unknown>,
  ): Promise<RpcQueryResponse<unknown>>;
}

function createEmptyAccessClaims(): AppAccessClaims {
  return normalizeAppAccessClaims();
}

function normalizeNullableText(value: string | null | undefined): string | null {
  const normalizedValue = value?.trim() ?? '';
  return normalizedValue.length > 0 ? normalizedValue : null;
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

function getDefaultEnvironmentalSiteCode(claims: AppAccessClaims): string {
  return claims.siteCodes.find((siteCode) => siteCode.trim().length > 0) ?? defaultEnvironmentalPilotSiteCode;
}

function buildBackendSnapshot(snapshot: EnvironmentalChecksBackendSnapshot): EnvironmentalChecksBackendSnapshot {
  return snapshot;
}

function createEnvironmentalChecksRpcClient(client: EnvironmentalChecksRuntimeClient): EnvironmentalChecksRpcClient {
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

function resolveEnvironmentalChecksRpcClient(client?: EnvironmentalChecksRpcClient | null): EnvironmentalChecksRpcClient | null {
  if (client) {
    return client;
  }

  const runtimeClient = getSupabaseClient();
  return runtimeClient ? createEnvironmentalChecksRpcClient(runtimeClient) : null;
}

export function normalizeEnvironmentalChecksBackendError(error: MinimalError | string | Error | null | undefined): string {
  if (!error) {
    return 'unknown Supabase error';
  }

  if (typeof error === 'string') {
    return error;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return error.message ?? 'unknown Supabase error';
}

export function createLocalOnlyEnvironmentalChecksBackendSnapshot(): EnvironmentalChecksBackendSnapshot {
  return buildBackendSnapshot({
    mode: 'local-only',
    sourceLabel: 'Local guidance only',
    detail: 'ยังไม่มี Supabase client config ใน runtime นี้ จึงแสดง guidance สำหรับ hygiene lane และ form scaffold เท่านั้น',
    actor: null,
    liveClaims: createEmptyAccessClaims(),
    liveCheckCount: null,
    defaultSiteCode: defaultEnvironmentalPilotSiteCode,
    configured: false,
  });
}

export function createEmptyEnvironmentalChecksLiveSnapshot(): EnvironmentalChecksLiveSnapshot {
  return {
    checks: [],
    recentBatches: [],
    error: null,
    fetchedAt: null,
  };
}

export async function signInEnvironmentalChecksSession(
  options: {
    client?: EnvironmentalChecksAuthClient | null;
    email: string;
    password: string;
  },
): Promise<EnvironmentalChecksAuthActionResult> {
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
      message: normalizeEnvironmentalChecksBackendError(response.error),
    };
  }

  const actor = response.data.session?.user?.email ?? response.data.user?.email ?? email;
  return {
    ok: true,
    actor,
    message: `Signed in as ${actor}`,
  };
}

export async function signOutEnvironmentalChecksSession(
  options: {
    client?: EnvironmentalChecksAuthClient | null;
  } = {},
): Promise<EnvironmentalChecksAuthActionResult> {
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
      message: normalizeEnvironmentalChecksBackendError(response.error),
    };
  }

  return {
    ok: true,
    actor: null,
    message: 'Signed out from Supabase session',
  };
}

export function subscribeToEnvironmentalChecksSessionChanges(
  options: {
    client?: EnvironmentalChecksAuthSubscriptionClient | null;
    onChange: (change: EnvironmentalChecksSessionChange) => void;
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

export function createEnvironmentalChecksLiveQueries(client: EnvironmentalChecksRuntimeClient): EnvironmentalChecksLiveQueries {
  return {
    async fetchChecks(limit) {
      const response = await client
        .from('environmental_checks')
        .select('id, check_code, site_code, zone_code, station_code, batch_id, release_projection_id, check_type, measured_value, measurement_unit, result_status, observed_at, observed_by, evidence_uri, follow_up_required, notes')
        .order('observed_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as EnvironmentalCheckRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchRecentBatches(limit) {
      const response = await client
        .from('production_batches')
        .select('id, batch_code, runtime_key, release_projection_id, stage_type, site_code, started_at, finished_at, process_state')
        .order('started_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as ProductionBatchRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchBatchesByIds(batchIds) {
      if (batchIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('production_batches')
        .select('id, batch_code, runtime_key, release_projection_id, stage_type, site_code, started_at, finished_at, process_state')
        .in('id', batchIds);

      return {
        data: (response.data as ProductionBatchRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

export async function loadEnvironmentalChecksLiveSnapshot(
  options: {
    limit?: number;
    queries?: EnvironmentalChecksLiveQueries | null;
    client?: EnvironmentalChecksRuntimeClient | null;
  } = {},
): Promise<EnvironmentalChecksLiveSnapshot> {
  const limit = options.limit ?? 24;
  const resolvedQueries = options.queries ?? (() => {
    if (options.client) {
      return createEnvironmentalChecksLiveQueries(options.client);
    }

    const client = getSupabaseClient();
    return client ? createEnvironmentalChecksLiveQueries(client) : null;
  })();

  if (resolvedQueries === null) {
    return createEmptyEnvironmentalChecksLiveSnapshot();
  }

  const [checksResult, batchesResult] = await Promise.all([
    resolvedQueries.fetchChecks(limit),
    resolvedQueries.fetchRecentBatches(Math.max(8, Math.floor(limit / 2))),
  ]);

  const detailError = checksResult.error ?? batchesResult.error;
  if (detailError) {
    return {
      checks: [],
      recentBatches: [],
      error: normalizeEnvironmentalChecksBackendError(detailError),
      fetchedAt: new Date().toISOString(),
    };
  }

  const mapBatchRow = (batch: ProductionBatchRow): EnvironmentalBatchSummary => ({
    id: batch.id,
    batchCode: batch.batch_code,
    runtimeKey: batch.runtime_key,
    releaseProjectionId: batch.release_projection_id,
    stageType: batch.stage_type,
    siteCode: batch.site_code,
    startedAt: batch.started_at,
    finishedAt: batch.finished_at,
    processState: batch.process_state,
  });
  const checkRows = checksResult.data ?? [];
  const batches = (batchesResult.data ?? []).map((batch) => ({
    ...mapBatchRow(batch),
  }));
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  const missingBatchIds = [...new Set(
    checkRows
      .map((check) => check.batch_id)
      .filter((batchId): batchId is string => typeof batchId === 'string' && batchId.trim().length > 0 && !batchById.has(batchId)),
  )];

  if (missingBatchIds.length > 0 && resolvedQueries.fetchBatchesByIds) {
    const missingBatchesResult = await resolvedQueries.fetchBatchesByIds(missingBatchIds);
    if (missingBatchesResult.error) {
      return {
        checks: [],
        recentBatches: [],
        error: normalizeEnvironmentalChecksBackendError(missingBatchesResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    (missingBatchesResult.data ?? [])
      .map(mapBatchRow)
      .forEach((batch) => {
        batchById.set(batch.id, batch);
      });
  }

  return {
    checks: checkRows.map((check) => ({
      id: check.id,
      checkCode: check.check_code,
      siteCode: check.site_code,
      zoneCode: check.zone_code,
      stationCode: normalizeNullableText(check.station_code),
      batchId: check.batch_id,
      batchCode: check.batch_id ? batchById.get(check.batch_id)?.batchCode ?? null : null,
      releaseProjectionId: check.release_projection_id,
      checkType: check.check_type,
      measuredValue: typeof check.measured_value === 'number' ? check.measured_value : null,
      measurementUnit: normalizeNullableText(check.measurement_unit),
      resultStatus: check.result_status,
      observedAt: check.observed_at,
      observedBy: check.observed_by,
      evidenceUri: normalizeNullableText(check.evidence_uri),
      followUpRequired: check.follow_up_required === true,
      notes: normalizeNullableText(check.notes),
    })),
    recentBatches: batches,
    error: null,
    fetchedAt: new Date().toISOString(),
  };
}

export async function loadEnvironmentalChecksBackendSnapshot(
  options: {
    config?: SupabaseRuntimeConfig;
    client?: EnvironmentalChecksProbeClient | null;
  } = {},
): Promise<EnvironmentalChecksBackendSnapshot> {
  const config = options.config ?? resolveSupabaseRuntimeConfig();
  if (!config.configured) {
    return createLocalOnlyEnvironmentalChecksBackendSnapshot();
  }

  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return createLocalOnlyEnvironmentalChecksBackendSnapshot();
  }

  const sessionResult = await client.auth.getSession();
  if (sessionResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeEnvironmentalChecksBackendError(sessionResult.error),
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveCheckCount: null,
      defaultSiteCode: defaultEnvironmentalPilotSiteCode,
      configured: true,
    });
  }

  const session = sessionResult.data.session;
  if (!session) {
    return buildBackendSnapshot({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'พบ VITE_SUPABASE_URL และ public key แล้ว แต่ยังไม่มี authenticated session สำหรับอ่านหรือบันทึก environmental checks ภายใต้ RLS',
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveCheckCount: null,
      defaultSiteCode: defaultEnvironmentalPilotSiteCode,
      configured: true,
    });
  }

  const liveClaims = extractAccessClaimsFromJwtPayload(session.user ?? null);
  const checkCountResult = await client.from('environmental_checks').select('*', { count: 'exact', head: true });
  if (checkCountResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeEnvironmentalChecksBackendError(checkCountResult.error),
      actor: session.user?.email ?? null,
      liveClaims,
      liveCheckCount: null,
      defaultSiteCode: getDefaultEnvironmentalSiteCode(liveClaims),
      configured: true,
    });
  }

  return buildBackendSnapshot({
    mode: 'supabase-ready',
    sourceLabel: 'Supabase environmental checks',
    detail: 'มี authenticated session แล้ว และสามารถอ่าน environmental checks ภายใต้ current site/governance RLS scope ได้',
    actor: session.user?.email ?? null,
    liveClaims,
    liveCheckCount: checkCountResult.count ?? 0,
    defaultSiteCode: getDefaultEnvironmentalSiteCode(liveClaims),
    configured: true,
  });
}

export async function recordEnvironmentalCheck(
  options: {
    client?: EnvironmentalChecksRpcClient | null;
    input: RecordEnvironmentalCheckInput;
  },
): Promise<EnvironmentalCheckActionResult> {
  const client = resolveEnvironmentalChecksRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      checkId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live environmental check action',
    };
  }

  const checkCode = normalizeNullableText(options.input.checkCode);
  const siteCode = normalizeNullableText(options.input.siteCode);
  const zoneCode = normalizeNullableText(options.input.zoneCode);
  const checkType = normalizeNullableText(options.input.checkType);

  if (checkCode === null || siteCode === null || zoneCode === null || checkType === null) {
    return {
      ok: false,
      checkId: null,
      message: 'ต้องระบุ check code, site code, zone code, และ check type ก่อนบันทึก environmental check',
    };
  }

  const resultStatus = options.input.resultStatus ?? 'na';
  if (requiresEnvironmentalFollowUp(resultStatus) && options.input.followUpRequired !== true) {
    return {
      ok: false,
      checkId: null,
      message: 'Warning และ fail environmental checks ต้องตั้ง follow-up required = true ก่อนบันทึก',
    };
  }

  const response = await client.rpc('record_environmental_check', {
    p_check_code: checkCode,
    p_site_code: siteCode,
    p_zone_code: zoneCode,
    p_check_type: checkType,
    p_station_code: normalizeNullableText(options.input.stationCode),
    p_batch_id: normalizeNullableText(options.input.batchId),
    p_release_projection_id: normalizeNullableText(options.input.releaseProjectionId),
    p_measured_value: typeof options.input.measuredValue === 'number' ? options.input.measuredValue : null,
    p_measurement_unit: normalizeNullableText(options.input.measurementUnit),
    p_result_status: resultStatus,
    p_evidence_uri: normalizeNullableText(options.input.evidenceUri),
    p_follow_up_required: options.input.followUpRequired === true,
    p_notes: normalizeNullableText(options.input.notes),
  });

  if (response.error) {
    return {
      ok: false,
      checkId: null,
      message: normalizeEnvironmentalChecksBackendError(response.error),
    };
  }

  const nextCheckId = normalizeRpcUuid(response.data);
  if (nextCheckId === null) {
    return {
      ok: false,
      checkId: null,
      message: 'RPC record_environmental_check ไม่ส่ง check id กลับมา',
    };
  }

  return {
    ok: true,
    checkId: nextCheckId,
    message: `Recorded environmental check ${checkCode}`,
  };
}