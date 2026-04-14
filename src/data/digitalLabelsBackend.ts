import {
  extractAccessClaimsFromJwtPayload,
  normalizeAppAccessClaims,
  type AppAccessClaims,
} from './accessControl';
import { getSupabaseClient, resolveSupabaseRuntimeConfig, type SupabaseRuntimeConfig } from '../lib/supabaseClient';
import { DIGITAL_LABEL_STATUS_RESELECT_MESSAGE, type DigitalLabelStatus } from './digitalLabels';

export type DigitalLabelsBackendMode = 'local-only' | 'supabase-auth-required' | 'supabase-ready' | 'supabase-error';

export interface DigitalLabelsBackendSnapshot {
  mode: DigitalLabelsBackendMode;
  sourceLabel: string;
  detail: string;
  actor: string | null;
  liveClaims: AppAccessClaims;
  liveLabelCount: number | null;
  configured: boolean;
}

export interface DigitalLabelSummary {
  id: string;
  labelCode: string;
  packageId: string | null;
  releaseProjectionId: string | null;
  hasActiveReleaseProjection: boolean;
  menuKey: string;
  locale: string;
  labelType: string;
  labelStatus: DigitalLabelStatus | string;
  payload: Record<string, unknown>;
  artifactUri: string | null;
  checksumSha256: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  releasedAt: string | null;
  supersededByLabelId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DigitalLabelsLiveSnapshot {
  labels: DigitalLabelSummary[];
  supersedingCandidatesByLabelId?: Record<string, DigitalLabelSummary[]>;
  error: string | null;
  fetchedAt: string | null;
}

export interface DigitalLabelsAuthActionResult {
  ok: boolean;
  actor: string | null;
  message: string;
}

export interface DigitalLabelsSessionChange {
  event: string;
  actor: string | null;
  hasSession: boolean;
}

export interface DigitalLabelActionResult {
  ok: boolean;
  labelId: string | null;
  message: string;
}

export interface SetDigitalLabelStatusInput {
  labelId: string;
  currentStatus?: DigitalLabelStatus | string | null;
  nextStatus: DigitalLabelStatus;
  supersededByLabelId?: string | null;
  expectedUpdatedAt?: string | null;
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

type DigitalLabelRow = {
  id: string;
  label_code: string;
  package_id: string | null;
  release_projection_id: string | null;
  menu_key: string;
  locale: string;
  label_type: string;
  label_status: DigitalLabelStatus;
  payload_json: Record<string, unknown> | null;
  artifact_uri: string | null;
  checksum_sha256: string | null;
  approved_by: string | null;
  approved_at: string | null;
  released_at: string | null;
  superseded_by_label_id: string | null;
  created_at: string;
  updated_at: string;
};

type ActiveReleaseProjectionRow = {
  id: string;
};

type DigitalLabelsRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

export interface DigitalLabelsAuthClient {
  auth: {
    signInWithPassword(credentials: { email: string; password: string }): Promise<{
      data: { session: MinimalSession; user: MinimalAuthUser };
      error: MinimalError;
    }>;
    signOut(): Promise<{ error: MinimalError }>;
  };
}

export interface DigitalLabelsAuthSubscriptionClient {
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

export interface DigitalLabelsProbeClient {
  auth: {
    getSession(): Promise<{
      data: { session: MinimalSession };
      error: MinimalError;
    }>;
  };
  from(table: 'digital_labels'): {
    select(columns: string, options: { count: 'exact'; head: true }): Promise<CountQueryResponse>;
  };
}

export interface DigitalLabelsLiveQueries {
  fetchLabels(limit: number): Promise<RowsQueryResponse<DigitalLabelRow>>;
  fetchLabelsByMenuLocales?(menuKeys: string[], locales: string[]): Promise<RowsQueryResponse<DigitalLabelRow>>;
  fetchActiveReleaseProjectionIds?(releaseProjectionIds: string[]): Promise<RowsQueryResponse<ActiveReleaseProjectionRow>>;
}

export interface DigitalLabelsRpcClient {
  rpc(
    fn: 'set_digital_label_status',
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

function buildDigitalLabelMenuLocaleKey(menuKey: string, locale: string): string {
  return JSON.stringify([menuKey, locale]);
}

function canUseAsSupersedingCandidate(label: Pick<DigitalLabelSummary, 'labelStatus' | 'hasActiveReleaseProjection'>): boolean {
  return label.labelStatus === 'released' && label.hasActiveReleaseProjection;
}

function mapDigitalLabelRow(
  label: DigitalLabelRow,
  activeReleaseProjectionIds: Set<string>,
): DigitalLabelSummary {
  return {
    id: label.id,
    labelCode: label.label_code,
    packageId: label.package_id,
    releaseProjectionId: label.release_projection_id,
    hasActiveReleaseProjection: label.release_projection_id ? activeReleaseProjectionIds.has(label.release_projection_id) : false,
    menuKey: label.menu_key,
    locale: label.locale,
    labelType: label.label_type,
    labelStatus: label.label_status,
    payload: normalizeObjectRecord(label.payload_json),
    artifactUri: normalizeNullableText(label.artifact_uri),
    checksumSha256: normalizeNullableText(label.checksum_sha256),
    approvedBy: normalizeNullableText(label.approved_by),
    approvedAt: label.approved_at,
    releasedAt: label.released_at,
    supersededByLabelId: label.superseded_by_label_id,
    createdAt: label.created_at,
    updatedAt: label.updated_at,
  };
}

function buildBackendSnapshot(snapshot: DigitalLabelsBackendSnapshot): DigitalLabelsBackendSnapshot {
  return snapshot;
}

function createDigitalLabelsRpcClient(client: DigitalLabelsRuntimeClient): DigitalLabelsRpcClient {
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

function resolveDigitalLabelsRpcClient(client?: DigitalLabelsRpcClient | null): DigitalLabelsRpcClient | null {
  if (client) {
    return client;
  }

  const runtimeClient = getSupabaseClient();
  return runtimeClient ? createDigitalLabelsRpcClient(runtimeClient) : null;
}

export function normalizeDigitalLabelsBackendError(error: MinimalError | string | Error | null | undefined): string {
  if (!error) {
    return 'unknown Supabase error';
  }

  if (typeof error === 'string') {
    return error;
  }

  if (error instanceof Error) {
    if (error.message.toLowerCase().includes('stale digital label status update')) {
      return DIGITAL_LABEL_STATUS_RESELECT_MESSAGE;
    }

    return error.message;
  }

  const message = error.message ?? 'unknown Supabase error';
  if (message.toLowerCase().includes('stale digital label status update')) {
    return DIGITAL_LABEL_STATUS_RESELECT_MESSAGE;
  }

  return message;
}

export function createLocalOnlyDigitalLabelsBackendSnapshot(): DigitalLabelsBackendSnapshot {
  return buildBackendSnapshot({
    mode: 'local-only',
    sourceLabel: 'Local guidance only',
    detail: 'ยังไม่มี Supabase client config ใน runtime นี้ จึงแสดง guidance และโครง status transitions เท่านั้น',
    actor: null,
    liveClaims: createEmptyAccessClaims(),
    liveLabelCount: null,
    configured: false,
  });
}

export function createEmptyDigitalLabelsLiveSnapshot(): DigitalLabelsLiveSnapshot {
  return {
    labels: [],
    supersedingCandidatesByLabelId: {},
    error: null,
    fetchedAt: null,
  };
}

export async function signInDigitalLabelsSession(
  options: {
    client?: DigitalLabelsAuthClient | null;
    email: string;
    password: string;
  },
): Promise<DigitalLabelsAuthActionResult> {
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
      message: normalizeDigitalLabelsBackendError(response.error),
    };
  }

  const actor = response.data.session?.user?.email ?? response.data.user?.email ?? email;
  return {
    ok: true,
    actor,
    message: `Signed in as ${actor}`,
  };
}

export async function signOutDigitalLabelsSession(
  options: {
    client?: DigitalLabelsAuthClient | null;
  } = {},
): Promise<DigitalLabelsAuthActionResult> {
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
      message: normalizeDigitalLabelsBackendError(response.error),
    };
  }

  return {
    ok: true,
    actor: null,
    message: 'Signed out from Supabase session',
  };
}

export function subscribeToDigitalLabelsSessionChanges(
  options: {
    client?: DigitalLabelsAuthSubscriptionClient | null;
    onChange: (change: DigitalLabelsSessionChange) => void;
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

export function createDigitalLabelsLiveQueries(client: DigitalLabelsRuntimeClient): DigitalLabelsLiveQueries {
  return {
    async fetchLabels(limit) {
      const response = await client
        .from('digital_labels')
        .select('id, label_code, package_id, release_projection_id, menu_key, locale, label_type, label_status, payload_json, artifact_uri, checksum_sha256, approved_by, approved_at, released_at, superseded_by_label_id, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as DigitalLabelRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchLabelsByMenuLocales(menuKeys, locales) {
      if (menuKeys.length === 0 || locales.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('digital_labels')
        .select('id, label_code, package_id, release_projection_id, menu_key, locale, label_type, label_status, payload_json, artifact_uri, checksum_sha256, approved_by, approved_at, released_at, superseded_by_label_id, created_at, updated_at')
        .in('menu_key', menuKeys)
        .in('locale', locales)
        .order('updated_at', { ascending: false });

      return {
        data: (response.data as DigitalLabelRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchActiveReleaseProjectionIds(releaseProjectionIds) {
      if (releaseProjectionIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('release_projections')
        .select('id')
        .in('id', releaseProjectionIds)
        .eq('release_status', 'active');

      return {
        data: (response.data as ActiveReleaseProjectionRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

export async function loadDigitalLabelsLiveSnapshot(
  options: {
    limit?: number;
    queries?: DigitalLabelsLiveQueries | null;
    client?: DigitalLabelsRuntimeClient | null;
  } = {},
): Promise<DigitalLabelsLiveSnapshot> {
  const limit = options.limit ?? 24;
  const resolvedQueries = options.queries ?? (() => {
    if (options.client) {
      return createDigitalLabelsLiveQueries(options.client);
    }

    const client = getSupabaseClient();
    return client ? createDigitalLabelsLiveQueries(client) : null;
  })();

  if (resolvedQueries === null) {
    return createEmptyDigitalLabelsLiveSnapshot();
  }

  const labelsResult = await resolvedQueries.fetchLabels(limit);
  if (labelsResult.error) {
    return {
      labels: [],
      error: normalizeDigitalLabelsBackendError(labelsResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  const labelRows = labelsResult.data ?? [];
  const visibleMenuLocaleKeys = new Set(labelRows.map((label) => buildDigitalLabelMenuLocaleKey(label.menu_key, label.locale)));
  const visibleMenuKeys = [...new Set(labelRows.map((label) => label.menu_key))];
  const visibleLocales = [...new Set(labelRows.map((label) => label.locale))];
  const relatedLabelRowsById = new Map(labelRows.map((label) => [label.id, label]));

  if (resolvedQueries.fetchLabelsByMenuLocales && visibleMenuLocaleKeys.size > 0) {
    const relatedLabelsResult = await resolvedQueries.fetchLabelsByMenuLocales(visibleMenuKeys, visibleLocales);
    if (relatedLabelsResult.error) {
      return {
        labels: [],
        error: normalizeDigitalLabelsBackendError(relatedLabelsResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    (relatedLabelsResult.data ?? []).forEach((label) => {
      if (visibleMenuLocaleKeys.has(buildDigitalLabelMenuLocaleKey(label.menu_key, label.locale))) {
        relatedLabelRowsById.set(label.id, label);
      }
    });
  }

  const allRelevantLabelRows = [...relatedLabelRowsById.values()];
  const referencedReleaseProjectionIds = [...new Set(
    allRelevantLabelRows
      .map((label) => normalizeNullableText(label.release_projection_id))
      .filter((releaseProjectionId): releaseProjectionId is string => releaseProjectionId !== null),
  )];
  let activeReleaseProjectionIds = new Set(referencedReleaseProjectionIds);

  if (resolvedQueries.fetchActiveReleaseProjectionIds) {
    const activeReleaseProjectionResult = await resolvedQueries.fetchActiveReleaseProjectionIds(referencedReleaseProjectionIds);
    if (activeReleaseProjectionResult.error) {
      return {
        labels: [],
        error: normalizeDigitalLabelsBackendError(activeReleaseProjectionResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    activeReleaseProjectionIds = new Set((activeReleaseProjectionResult.data ?? []).map((projection) => projection.id));
  }

  const mappedLabelsById = new Map(
    allRelevantLabelRows.map((label) => [label.id, mapDigitalLabelRow(label, activeReleaseProjectionIds)]),
  );
  const labels = labelRows.map((label) => mappedLabelsById.get(label.id) ?? mapDigitalLabelRow(label, activeReleaseProjectionIds));
  const labelsByMenuLocale = new Map<string, DigitalLabelSummary[]>();
  for (const label of mappedLabelsById.values()) {
    const key = buildDigitalLabelMenuLocaleKey(label.menuKey, label.locale);
    const existing = labelsByMenuLocale.get(key);
    if (existing) {
      existing.push(label);
    } else {
      labelsByMenuLocale.set(key, [label]);
    }
  }

  const supersedingCandidatesByLabelId = Object.fromEntries(
    labels.map((label) => {
      const key = buildDigitalLabelMenuLocaleKey(label.menuKey, label.locale);
      const candidates = (labelsByMenuLocale.get(key) ?? []).filter((candidate) => (
        candidate.id !== label.id && canUseAsSupersedingCandidate(candidate)
      ));
      return [label.id, candidates];
    }),
  );

  return {
    labels,
    supersedingCandidatesByLabelId,
    error: null,
    fetchedAt: new Date().toISOString(),
  };
}

export async function loadDigitalLabelsBackendSnapshot(
  options: {
    config?: SupabaseRuntimeConfig;
    client?: DigitalLabelsProbeClient | null;
  } = {},
): Promise<DigitalLabelsBackendSnapshot> {
  const config = options.config ?? resolveSupabaseRuntimeConfig();
  if (!config.configured) {
    return createLocalOnlyDigitalLabelsBackendSnapshot();
  }

  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return createLocalOnlyDigitalLabelsBackendSnapshot();
  }

  const sessionResult = await client.auth.getSession();
  if (sessionResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeDigitalLabelsBackendError(sessionResult.error),
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveLabelCount: null,
      configured: true,
    });
  }

  const session = sessionResult.data.session;
  if (!session) {
    return buildBackendSnapshot({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'พบ VITE_SUPABASE_URL และ public key แล้ว แต่ยังไม่มี authenticated session สำหรับอ่าน digital labels ภายใต้ RLS',
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveLabelCount: null,
      configured: true,
    });
  }

  const liveClaims = extractAccessClaimsFromJwtPayload(session.user ?? null);
  const labelCountResult = await client.from('digital_labels').select('*', { count: 'exact', head: true });
  if (labelCountResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeDigitalLabelsBackendError(labelCountResult.error),
      actor: session.user?.email ?? null,
      liveClaims,
      liveLabelCount: null,
      configured: true,
    });
  }

  return buildBackendSnapshot({
    mode: 'supabase-ready',
    sourceLabel: 'Supabase digital labels',
    detail: 'มี authenticated session แล้ว และสามารถอ่าน digital labels ภายใต้ current RLS scope ได้',
    actor: session.user?.email ?? null,
    liveClaims,
    liveLabelCount: labelCountResult.count ?? 0,
    configured: true,
  });
}

export async function setDigitalLabelStatus(
  options: {
    client?: DigitalLabelsRpcClient | null;
    input: SetDigitalLabelStatusInput;
  },
): Promise<DigitalLabelActionResult> {
  const client = resolveDigitalLabelsRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      labelId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live digital label action',
    };
  }

  const labelId = normalizeNullableText(options.input.labelId);
  if (labelId === null) {
    return {
      ok: false,
      labelId: null,
      message: 'ต้องระบุ digital label id ก่อนอัปเดตสถานะ',
    };
  }

  const currentStatus = normalizeNullableText(options.input.currentStatus ?? null);
  if (currentStatus === options.input.nextStatus) {
    return {
      ok: false,
      labelId,
      message: `Digital label อยู่ในสถานะ ${options.input.nextStatus} อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ`,
    };
  }

  const supersededByLabelId = normalizeNullableText(options.input.supersededByLabelId);
  if (options.input.nextStatus === 'superseded' && supersededByLabelId === null) {
    return {
      ok: false,
      labelId: null,
      message: 'ต้องระบุ superseding digital label ก่อน supersede label เดิม',
    };
  }

  if (options.input.nextStatus === 'superseded' && supersededByLabelId === labelId) {
    return {
      ok: false,
      labelId,
      message: 'Digital label เดิมไม่สามารถ supersede ด้วยตัวเองได้',
    };
  }

  const response = await client.rpc('set_digital_label_status', {
    p_label_id: labelId,
    p_next_status: options.input.nextStatus,
    p_superseded_by_label_id: supersededByLabelId,
    p_expected_updated_at: normalizeNullableText(options.input.expectedUpdatedAt),
  });

  if (response.error) {
    return {
      ok: false,
      labelId: null,
      message: normalizeDigitalLabelsBackendError(response.error),
    };
  }

  const nextLabelId = normalizeRpcUuid(response.data);
  if (nextLabelId === null) {
    return {
      ok: false,
      labelId: null,
      message: 'RPC set_digital_label_status ไม่ส่ง label id กลับมา',
    };
  }

  return {
    ok: true,
    labelId: nextLabelId,
    message: `Updated digital label status to ${options.input.nextStatus}`,
  };
}