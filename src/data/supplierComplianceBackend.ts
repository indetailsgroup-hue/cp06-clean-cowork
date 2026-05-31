import {
  extractAccessClaimsFromJwtPayload,
  normalizeAppAccessClaims,
  type AppAccessClaims,
} from './accessControl';
import {
  getAllowedVendorApprovalStatuses,
  requiresCoaDeviationSummary,
  SUPPLIER_COA_VERIFICATION_RESELECT_MESSAGE,
  SUPPLIER_VENDOR_APPROVAL_RESELECT_MESSAGE,
  type CoaVerificationStatus,
  type RiskLevel,
  type VendorApprovalStatus,
} from './supplierCompliance';
import { getSupabaseClient, resolveSupabaseRuntimeConfig, type SupabaseRuntimeConfig } from '../lib/supabaseClient';

export type SupplierComplianceBackendMode = 'local-only' | 'supabase-auth-required' | 'supabase-ready' | 'supabase-error';

export interface SupplierComplianceBackendSnapshot {
  mode: SupplierComplianceBackendMode;
  sourceLabel: string;
  detail: string;
  actor: string | null;
  liveClaims: AppAccessClaims;
  liveVendorCount: number | null;
  liveCoaCount: number | null;
  configured: boolean;
}

export interface SupplierComplianceVendorSummary {
  id: string;
  vendorCode: string;
  vendorName: string;
  legalEntityName: string | null;
  countryCode: string | null;
  ingredientScope: string[];
  riskLevel: RiskLevel | string;
  approvalStatus: VendorApprovalStatus | string;
  qualificationPayload: Record<string, unknown>;
  approvedBy: string | null;
  approvedAt: string | null;
  suspendedBy: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierComplianceCoaSummary {
  id: string;
  coaCode: string;
  vendorId: string;
  vendorName: string | null;
  sourceLotId: string;
  sourceLotCode: string | null;
  ingredientKey: string | null;
  releaseProjectionId: string | null;
  certificateReference: string | null;
  sampledAt: string | null;
  expiresAt: string | null;
  labName: string | null;
  methodSummary: string | null;
  markerResults: Record<string, unknown>;
  deviationSummary: string | null;
  verificationStatus: CoaVerificationStatus | string;
  verifiedBy: string | null;
  verifiedAt: string | null;
  documentUri: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierComplianceSourceLotSummary {
  id: string;
  internalLotCode: string;
  supplierCode: string;
  supplierLotCode: string;
  ingredientKey: string;
  receivedAt: string;
  expiryAt: string | null;
  coaReference: string | null;
  incomingQcStatus: string;
  approvedVendorId: string | null;
  approvedVendorName: string | null;
}

export interface SupplierComplianceLiveSnapshot {
  vendors: SupplierComplianceVendorSummary[];
  coas: SupplierComplianceCoaSummary[];
  sourceLots: SupplierComplianceSourceLotSummary[];
  error: string | null;
  fetchedAt: string | null;
}

export interface SupplierComplianceAuthActionResult {
  ok: boolean;
  actor: string | null;
  message: string;
}

export interface SupplierComplianceSessionChange {
  event: string;
  actor: string | null;
  hasSession: boolean;
}

export interface SupplierComplianceEntityActionResult {
  ok: boolean;
  entityId: string | null;
  message: string;
}

export interface SupplierComplianceVendorStatusInput {
  vendorId: string;
  currentStatus?: VendorApprovalStatus | string;
  nextStatus: VendorApprovalStatus;
  notes?: string | null;
  suspensionReason?: string | null;
  expectedUpdatedAt?: string | null;
}

export interface SupplierComplianceRecordCoaInput {
  coaCode: string;
  vendorId: string;
  sourceLotId: string;
  releaseProjectionId?: string | null;
  certificateReference?: string | null;
  sampledAt?: string | null;
  expiresAt?: string | null;
  labName?: string | null;
  methodSummary?: string | null;
  markerResultsJson?: Record<string, unknown>;
  documentUri?: string | null;
  deviationSummary?: string | null;
}

export interface SupplierComplianceVerifyCoaInput {
  coaId: string;
  currentStatus?: CoaVerificationStatus | string;
  verificationStatus: Exclude<CoaVerificationStatus, 'pending' | 'superseded'>;
  deviationSummary?: string | null;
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

type SupplierComplianceVendorRow = {
  id: string;
  vendor_code: string;
  vendor_name: string;
  legal_entity_name: string | null;
  country_code: string | null;
  ingredient_scope: string[] | null;
  risk_level: RiskLevel;
  approval_status: VendorApprovalStatus;
  qualification_payload: Record<string, unknown> | null;
  approved_by: string | null;
  approved_at: string | null;
  suspended_by: string | null;
  suspended_at: string | null;
  suspension_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type SupplierComplianceCoaRow = {
  id: string;
  coa_code: string;
  vendor_id: string;
  source_lot_id: string;
  release_projection_id: string | null;
  certificate_reference: string | null;
  sampled_at: string | null;
  expires_at: string | null;
  lab_name: string | null;
  method_summary: string | null;
  marker_results_json: Record<string, unknown> | null;
  deviation_summary: string | null;
  verification_status: CoaVerificationStatus;
  verified_by: string | null;
  verified_at: string | null;
  document_uri: string | null;
  created_at: string;
  updated_at: string;
};

type SupplierComplianceSourceLotRow = {
  id: string;
  internal_lot_code: string;
  supplier_code: string;
  supplier_lot_code: string;
  ingredient_key: string;
  received_at: string;
  expiry_at: string | null;
  coa_reference: string | null;
  incoming_qc_status: string;
  approved_vendor_id: string | null;
};

type SupplierComplianceRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

export interface SupplierComplianceAuthClient {
  auth: {
    signInWithPassword(credentials: { email: string; password: string }): Promise<{
      data: { session: MinimalSession; user: MinimalAuthUser };
      error: MinimalError;
    }>;
    signOut(): Promise<{ error: MinimalError }>;
  };
}

export interface SupplierComplianceAuthSubscriptionClient {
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

export interface SupplierComplianceProbeClient {
  auth: {
    getSession(): Promise<{
      data: { session: MinimalSession };
      error: MinimalError;
    }>;
  };
  from(table: 'approved_vendors' | 'supplier_coa_records'): {
    select(columns: string, options: { count: 'exact'; head: true }): Promise<CountQueryResponse>;
  };
}

export interface SupplierComplianceLiveQueries {
  fetchVendors(limit: number, offset?: number): Promise<RowsQueryResponse<SupplierComplianceVendorRow>>;
  fetchCoas(limit: number): Promise<RowsQueryResponse<SupplierComplianceCoaRow>>;
  fetchCoasBySourceLotIds?(sourceLotIds: string[]): Promise<RowsQueryResponse<SupplierComplianceCoaRow>>;
  fetchSourceLots(limit: number): Promise<RowsQueryResponse<SupplierComplianceSourceLotRow>>;
  fetchVendorsByIds?(vendorIds: string[]): Promise<RowsQueryResponse<SupplierComplianceVendorRow>>;
  fetchSourceLotsByIds?(sourceLotIds: string[]): Promise<RowsQueryResponse<SupplierComplianceSourceLotRow>>;
}

export interface SupplierComplianceRpcClient {
  rpc(
    fn: 'set_vendor_approval_status' | 'record_supplier_coa' | 'verify_supplier_coa',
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

function normalizeTextArray(value: string[] | null | undefined): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getSupplierComplianceReleaseProjectionConstraint(releaseProjectionId: string | null | undefined): string | null {
  const normalizedReleaseProjectionId = normalizeNullableText(releaseProjectionId);
  if (normalizedReleaseProjectionId === null) {
    return null;
  }

  if (!UUID_PATTERN.test(normalizedReleaseProjectionId)) {
    return 'release projection id ต้องเป็น UUID ที่ถูกต้องก่อนบันทึก COA';
  }

  return null;
}

function dedupeRowsById<T extends { id: string }>(rows: T[]): T[] {
  const rowById = new Map<string, T>();

  rows.forEach((row) => {
    rowById.set(row.id, row);
  });

  return [...rowById.values()];
}

function buildBackendSnapshot(snapshot: SupplierComplianceBackendSnapshot): SupplierComplianceBackendSnapshot {
  return snapshot;
}

function createSupplierComplianceRpcClient(client: SupplierComplianceRuntimeClient): SupplierComplianceRpcClient {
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

function resolveSupplierComplianceRpcClient(client?: SupplierComplianceRpcClient | null): SupplierComplianceRpcClient | null {
  if (client) {
    return client;
  }

  const runtimeClient = getSupabaseClient();
  return runtimeClient ? createSupplierComplianceRpcClient(runtimeClient) : null;
}

export function normalizeSupplierComplianceBackendError(error: MinimalError | string | Error | null | undefined): string {
  if (!error) {
    return 'unknown Supabase error';
  }

  if (typeof error === 'string') {
    if (error.toLowerCase().includes('stale vendor approval update')) {
      return SUPPLIER_VENDOR_APPROVAL_RESELECT_MESSAGE;
    }

    if (error.toLowerCase().includes('stale supplier coa verification update')) {
      return SUPPLIER_COA_VERIFICATION_RESELECT_MESSAGE;
    }

    return error;
  }

  if (error instanceof Error) {
    if (error.message.toLowerCase().includes('stale vendor approval update')) {
      return SUPPLIER_VENDOR_APPROVAL_RESELECT_MESSAGE;
    }

    if (error.message.toLowerCase().includes('stale supplier coa verification update')) {
      return SUPPLIER_COA_VERIFICATION_RESELECT_MESSAGE;
    }

    return error.message;
  }

  const message = error.message ?? 'unknown Supabase error';
  if (message.toLowerCase().includes('stale vendor approval update')) {
    return SUPPLIER_VENDOR_APPROVAL_RESELECT_MESSAGE;
  }

  if (message.toLowerCase().includes('stale supplier coa verification update')) {
    return SUPPLIER_COA_VERIFICATION_RESELECT_MESSAGE;
  }

  return message;
}

export function createLocalOnlySupplierComplianceBackendSnapshot(): SupplierComplianceBackendSnapshot {
  return buildBackendSnapshot({
    mode: 'local-only',
    sourceLabel: 'Local summary only',
    detail: 'ยังไม่มี Supabase client config ใน runtime นี้ จึงแสดงเฉพาะ release-backed summary และ local fallback bundle',
    actor: null,
    liveClaims: createEmptyAccessClaims(),
    liveVendorCount: null,
    liveCoaCount: null,
    configured: false,
  });
}

export function createEmptySupplierComplianceLiveSnapshot(): SupplierComplianceLiveSnapshot {
  return {
    vendors: [],
    coas: [],
    sourceLots: [],
    error: null,
    fetchedAt: null,
  };
}

export async function signInSupplierComplianceSession(
  options: {
    client?: SupplierComplianceAuthClient | null;
    email: string;
    password: string;
  },
): Promise<SupplierComplianceAuthActionResult> {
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
      message: normalizeSupplierComplianceBackendError(response.error),
    };
  }

  const actor = response.data.session?.user?.email ?? response.data.user?.email ?? email;
  return {
    ok: true,
    actor,
    message: `Signed in as ${actor}`,
  };
}

export async function signOutSupplierComplianceSession(
  options: {
    client?: SupplierComplianceAuthClient | null;
  } = {},
): Promise<SupplierComplianceAuthActionResult> {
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
      message: normalizeSupplierComplianceBackendError(response.error),
    };
  }

  return {
    ok: true,
    actor: null,
    message: 'Signed out from Supabase session',
  };
}

export function subscribeToSupplierComplianceSessionChanges(
  options: {
    client?: SupplierComplianceAuthSubscriptionClient | null;
    onChange: (change: SupplierComplianceSessionChange) => void;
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

export function createSupplierComplianceLiveQueries(
  client: SupplierComplianceRuntimeClient,
): SupplierComplianceLiveQueries {
  return {
    async fetchVendors(limit, offset = 0) {
      const response = await client
        .from('approved_vendors')
        .select('id, vendor_code, vendor_name, legal_entity_name, country_code, ingredient_scope, risk_level, approval_status, qualification_payload, approved_by, approved_at, suspended_by, suspended_at, suspension_reason, notes, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .range(offset, offset + Math.max(limit, 1) - 1);

      return {
        data: (response.data as SupplierComplianceVendorRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchCoas(limit) {
      const response = await client
        .from('supplier_coa_records')
        .select('id, coa_code, vendor_id, source_lot_id, release_projection_id, certificate_reference, sampled_at, expires_at, lab_name, method_summary, marker_results_json, deviation_summary, verification_status, verified_by, verified_at, document_uri, created_at, updated_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as SupplierComplianceCoaRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchCoasBySourceLotIds(sourceLotIds) {
      if (sourceLotIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('supplier_coa_records')
        .select('id, coa_code, vendor_id, source_lot_id, release_projection_id, certificate_reference, sampled_at, expires_at, lab_name, method_summary, marker_results_json, deviation_summary, verification_status, verified_by, verified_at, document_uri, created_at, updated_at')
        .in('source_lot_id', sourceLotIds)
        .order('created_at', { ascending: false });

      return {
        data: (response.data as SupplierComplianceCoaRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchSourceLots(limit) {
      const response = await client
        .from('source_lots')
        .select('id, internal_lot_code, supplier_code, supplier_lot_code, ingredient_key, received_at, expiry_at, coa_reference, incoming_qc_status, approved_vendor_id')
        .order('received_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as SupplierComplianceSourceLotRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchVendorsByIds(vendorIds) {
      if (vendorIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('approved_vendors')
        .select('id, vendor_code, vendor_name, legal_entity_name, country_code, ingredient_scope, risk_level, approval_status, qualification_payload, approved_by, approved_at, suspended_by, suspended_at, suspension_reason, notes, created_at, updated_at')
        .in('id', vendorIds);

      return {
        data: (response.data as SupplierComplianceVendorRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchSourceLotsByIds(sourceLotIds) {
      if (sourceLotIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('source_lots')
        .select('id, internal_lot_code, supplier_code, supplier_lot_code, ingredient_key, received_at, expiry_at, coa_reference, incoming_qc_status, approved_vendor_id')
        .in('id', sourceLotIds);

      return {
        data: (response.data as SupplierComplianceSourceLotRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

export async function loadSupplierComplianceLiveSnapshot(
  options: {
    limit?: number;
    queries?: SupplierComplianceLiveQueries | null;
    client?: SupplierComplianceRuntimeClient | null;
  } = {},
): Promise<SupplierComplianceLiveSnapshot> {
  const limit = options.limit ?? 16;
  const vendorPageSize = Math.max(limit, 50);
  const resolvedQueries = options.queries ?? (() => {
    if (options.client) {
      return createSupplierComplianceLiveQueries(options.client);
    }

    const client = getSupabaseClient();
    return client ? createSupplierComplianceLiveQueries(client) : null;
  })();

  if (resolvedQueries === null) {
    return createEmptySupplierComplianceLiveSnapshot();
  }

  const vendorRows: SupplierComplianceVendorRow[] = [];
  let vendorOffset = 0;

  for (;;) {
    const vendorPageResult = await resolvedQueries.fetchVendors(vendorPageSize, vendorOffset);
    if (vendorPageResult.error) {
      return {
        vendors: [],
        coas: [],
        sourceLots: [],
        error: normalizeSupplierComplianceBackendError(vendorPageResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    const vendorPage = vendorPageResult.data ?? [];
    vendorRows.push(...vendorPage);

    if (vendorPage.length < vendorPageSize) {
      break;
    }

    vendorOffset += vendorPage.length;
  }

  const [coasResult, sourceLotsResult] = await Promise.all([
    resolvedQueries.fetchCoas(limit),
    resolvedQueries.fetchSourceLots(limit * 2),
  ]);

  const detailError = coasResult.error ?? sourceLotsResult.error;
  if (detailError) {
    return {
      vendors: [],
      coas: [],
      sourceLots: [],
      error: normalizeSupplierComplianceBackendError(detailError),
      fetchedAt: new Date().toISOString(),
    };
  }

  const recentSourceLotRows = sourceLotsResult.data ?? [];
  let coaRows = coasResult.data ?? [];
  const recentSourceLotIds = [...new Set(
    recentSourceLotRows
      .map((lot) => lot.id)
      .filter((sourceLotId) => sourceLotId.trim().length > 0),
  )];

  if (recentSourceLotIds.length > 0 && resolvedQueries.fetchCoasBySourceLotIds) {
    const sourceLotCoasResult = await resolvedQueries.fetchCoasBySourceLotIds(recentSourceLotIds);
    if (sourceLotCoasResult.error) {
      return {
        vendors: [],
        coas: [],
        sourceLots: [],
        error: normalizeSupplierComplianceBackendError(sourceLotCoasResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    coaRows = dedupeRowsById([...coaRows, ...(sourceLotCoasResult.data ?? [])]);
  }

  let sourceLotContextRows = recentSourceLotRows;
  let sourceLotById = new Map(sourceLotContextRows.map((lot) => [lot.id, lot]));

  const missingSourceLotIds = [...new Set(
    coaRows
      .map((coa) => coa.source_lot_id)
      .filter((sourceLotId) => sourceLotId.trim().length > 0 && !sourceLotById.has(sourceLotId)),
  )];

  if (missingSourceLotIds.length > 0 && resolvedQueries.fetchSourceLotsByIds) {
    const missingSourceLotsResult = await resolvedQueries.fetchSourceLotsByIds(missingSourceLotIds);
    if (missingSourceLotsResult.error) {
      return {
        vendors: [],
        coas: [],
        sourceLots: [],
        error: normalizeSupplierComplianceBackendError(missingSourceLotsResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    sourceLotContextRows = dedupeRowsById([...sourceLotContextRows, ...(missingSourceLotsResult.data ?? [])]);
    sourceLotById = new Map(sourceLotContextRows.map((lot) => [lot.id, lot]));
  }

  let visibleVendorRows = dedupeRowsById(vendorRows);
  let vendorById = new Map(visibleVendorRows.map((vendor) => [vendor.id, vendor]));

  const missingVendorIds = [...new Set(
    [
      ...coaRows.map((coa) => coa.vendor_id),
      ...sourceLotContextRows
        .map((lot) => lot.approved_vendor_id)
        .filter((vendorId): vendorId is string => typeof vendorId === 'string' && vendorId.trim().length > 0),
    ]
      .filter((vendorId) => vendorId.trim().length > 0 && !vendorById.has(vendorId)),
  )];

  if (missingVendorIds.length > 0 && resolvedQueries.fetchVendorsByIds) {
    const missingVendorsResult = await resolvedQueries.fetchVendorsByIds(missingVendorIds);
    if (missingVendorsResult.error) {
      return {
        vendors: [],
        coas: [],
        sourceLots: [],
        error: normalizeSupplierComplianceBackendError(missingVendorsResult.error),
        fetchedAt: new Date().toISOString(),
      };
    }

    visibleVendorRows = dedupeRowsById([...visibleVendorRows, ...(missingVendorsResult.data ?? [])]);
    vendorById = new Map(visibleVendorRows.map((vendor) => [vendor.id, vendor]));
  }

  return {
    vendors: visibleVendorRows.map((vendor) => ({
      id: vendor.id,
      vendorCode: vendor.vendor_code,
      vendorName: vendor.vendor_name,
      legalEntityName: normalizeNullableText(vendor.legal_entity_name),
      countryCode: normalizeNullableText(vendor.country_code),
      ingredientScope: normalizeTextArray(vendor.ingredient_scope),
      riskLevel: vendor.risk_level,
      approvalStatus: vendor.approval_status,
      qualificationPayload: normalizeObjectRecord(vendor.qualification_payload),
      approvedBy: normalizeNullableText(vendor.approved_by),
      approvedAt: vendor.approved_at,
      suspendedBy: normalizeNullableText(vendor.suspended_by),
      suspendedAt: vendor.suspended_at,
      suspensionReason: normalizeNullableText(vendor.suspension_reason),
      notes: normalizeNullableText(vendor.notes),
      createdAt: vendor.created_at,
      updatedAt: vendor.updated_at,
    })),
    coas: coaRows.map((coa) => ({
      id: coa.id,
      coaCode: coa.coa_code,
      vendorId: coa.vendor_id,
      vendorName: vendorById.get(coa.vendor_id)?.vendor_name ?? null,
      sourceLotId: coa.source_lot_id,
      sourceLotCode: sourceLotById.get(coa.source_lot_id)?.internal_lot_code ?? null,
      ingredientKey: sourceLotById.get(coa.source_lot_id)?.ingredient_key ?? null,
      releaseProjectionId: coa.release_projection_id,
      certificateReference: normalizeNullableText(coa.certificate_reference),
      sampledAt: coa.sampled_at,
      expiresAt: coa.expires_at,
      labName: normalizeNullableText(coa.lab_name),
      methodSummary: normalizeNullableText(coa.method_summary),
      markerResults: normalizeObjectRecord(coa.marker_results_json),
      deviationSummary: normalizeNullableText(coa.deviation_summary),
      verificationStatus: coa.verification_status,
      verifiedBy: normalizeNullableText(coa.verified_by),
      verifiedAt: coa.verified_at,
      documentUri: normalizeNullableText(coa.document_uri),
      createdAt: coa.created_at,
      updatedAt: coa.updated_at,
    })),
    sourceLots: recentSourceLotRows.map((lot) => ({
      id: lot.id,
      internalLotCode: lot.internal_lot_code,
      supplierCode: lot.supplier_code,
      supplierLotCode: lot.supplier_lot_code,
      ingredientKey: lot.ingredient_key,
      receivedAt: lot.received_at,
      expiryAt: lot.expiry_at,
      coaReference: normalizeNullableText(lot.coa_reference),
      incomingQcStatus: lot.incoming_qc_status,
      approvedVendorId: lot.approved_vendor_id,
      approvedVendorName: lot.approved_vendor_id ? vendorById.get(lot.approved_vendor_id)?.vendor_name ?? null : null,
    })),
    error: null,
    fetchedAt: new Date().toISOString(),
  };
}

export async function loadSupplierComplianceBackendSnapshot(
  options: {
    config?: SupabaseRuntimeConfig;
    client?: SupplierComplianceProbeClient | null;
  } = {},
): Promise<SupplierComplianceBackendSnapshot> {
  const config = options.config ?? resolveSupabaseRuntimeConfig();
  if (!config.configured) {
    return createLocalOnlySupplierComplianceBackendSnapshot();
  }

  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return createLocalOnlySupplierComplianceBackendSnapshot();
  }

  const sessionResult = await client.auth.getSession();
  if (sessionResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeSupplierComplianceBackendError(sessionResult.error),
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveVendorCount: null,
      liveCoaCount: null,
      configured: true,
    });
  }

  const session = sessionResult.data.session;
  if (!session) {
    return buildBackendSnapshot({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'พบ VITE_SUPABASE_URL และ public key แล้ว แต่ยังไม่มี authenticated session สำหรับอ่าน approved vendors และ supplier COA ผ่าน RLS',
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveVendorCount: null,
      liveCoaCount: null,
      configured: true,
    });
  }

  const liveClaims = extractAccessClaimsFromJwtPayload(session.user ?? null);
  const [vendorCountResult, coaCountResult] = await Promise.all([
    client.from('approved_vendors').select('*', { count: 'exact', head: true }),
    client.from('supplier_coa_records').select('*', { count: 'exact', head: true }),
  ]);

  const countError = vendorCountResult.error ?? coaCountResult.error;
  if (countError) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeSupplierComplianceBackendError(countError),
      actor: session.user?.email ?? null,
      liveClaims,
      liveVendorCount: null,
      liveCoaCount: null,
      configured: true,
    });
  }

  return buildBackendSnapshot({
    mode: 'supabase-ready',
    sourceLabel: 'Supabase supplier compliance',
    detail: 'มี authenticated session แล้ว และสามารถอ่าน vendor/COA counts ภายใต้ RLS ปัจจุบันได้',
    actor: session.user?.email ?? null,
    liveClaims,
    liveVendorCount: vendorCountResult.count ?? 0,
    liveCoaCount: coaCountResult.count ?? 0,
    configured: true,
  });
}

export async function setSupplierVendorApprovalStatus(
  options: {
    client?: SupplierComplianceRpcClient | null;
    input: SupplierComplianceVendorStatusInput;
  },
): Promise<SupplierComplianceEntityActionResult> {
  const client = resolveSupplierComplianceRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      entityId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live vendor approval action',
    };
  }

  const vendorId = normalizeNullableText(options.input.vendorId);
  const suspensionReason = normalizeNullableText(options.input.suspensionReason);
  if (vendorId === null) {
    return {
      ok: false,
      entityId: null,
      message: 'ต้องระบุ vendor id ก่อนอัปเดตสถานะ',
    };
  }

  if (options.input.currentStatus === options.input.nextStatus) {
    return {
      ok: false,
      entityId: vendorId,
      message: `Vendor อยู่ในสถานะ ${options.input.nextStatus} อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ`,
    };
  }

  if (options.input.currentStatus) {
    const allowedStatuses = getAllowedVendorApprovalStatuses(options.input.currentStatus);

    if (!allowedStatuses.includes(options.input.nextStatus)) {
      if (options.input.currentStatus === 'revoked') {
        return {
          ok: false,
          entityId: null,
          message: `revoked vendor ${vendorId} cannot transition to ${options.input.nextStatus}`,
        };
      }

      if (options.input.nextStatus === 'pending_review') {
        return {
          ok: false,
          entityId: null,
          message: `vendor ${vendorId} cannot transition back to pending_review from ${options.input.currentStatus}`,
        };
      }
    }
  }

  if (options.input.nextStatus === 'suspended' && suspensionReason === null) {
    return {
      ok: false,
      entityId: null,
      message: `suspension reason is required when suspending vendor ${vendorId}`,
    };
  }

  const response = await client.rpc('set_vendor_approval_status', {
    p_vendor_id: vendorId,
    p_next_status: options.input.nextStatus,
    p_notes: normalizeNullableText(options.input.notes),
    p_suspension_reason: suspensionReason,
    p_expected_updated_at: normalizeNullableText(options.input.expectedUpdatedAt),
  });

  if (response.error) {
    return {
      ok: false,
      entityId: null,
      message: normalizeSupplierComplianceBackendError(response.error),
    };
  }

  const entityId = normalizeRpcUuid(response.data);
  if (entityId === null) {
    return {
      ok: false,
      entityId: null,
      message: 'RPC set_vendor_approval_status ไม่ส่ง vendor id กลับมา',
    };
  }

  return {
    ok: true,
    entityId,
    message: `Updated vendor status to ${options.input.nextStatus}`,
  };
}

export async function recordSupplierComplianceCoa(
  options: {
    client?: SupplierComplianceRpcClient | null;
    input: SupplierComplianceRecordCoaInput;
  },
): Promise<SupplierComplianceEntityActionResult> {
  const client = resolveSupplierComplianceRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      entityId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live supplier COA action',
    };
  }

  const coaCode = normalizeNullableText(options.input.coaCode);
  const vendorId = normalizeNullableText(options.input.vendorId);
  const sourceLotId = normalizeNullableText(options.input.sourceLotId);

  if (coaCode === null || vendorId === null || sourceLotId === null) {
    return {
      ok: false,
      entityId: null,
      message: 'ต้องระบุ COA code, vendor, และ source lot ก่อนบันทึก COA',
    };
  }

  const releaseProjectionConstraint = getSupplierComplianceReleaseProjectionConstraint(options.input.releaseProjectionId);
  if (releaseProjectionConstraint) {
    return {
      ok: false,
      entityId: null,
      message: releaseProjectionConstraint,
    };
  }

  const markerResults = options.input.markerResultsJson ?? {};
  if (!markerResults || typeof markerResults !== 'object' || Array.isArray(markerResults)) {
    return {
      ok: false,
      entityId: null,
      message: 'marker results ต้องเป็น JSON object',
    };
  }

  const response = await client.rpc('record_supplier_coa', {
    p_coa_code: coaCode,
    p_vendor_id: vendorId,
    p_source_lot_id: sourceLotId,
    p_release_projection_id: normalizeNullableText(options.input.releaseProjectionId),
    p_certificate_reference: normalizeNullableText(options.input.certificateReference),
    p_sampled_at: normalizeNullableText(options.input.sampledAt),
    p_expires_at: normalizeNullableText(options.input.expiresAt),
    p_lab_name: normalizeNullableText(options.input.labName),
    p_method_summary: normalizeNullableText(options.input.methodSummary),
    p_marker_results_json: markerResults,
    p_document_uri: normalizeNullableText(options.input.documentUri),
    p_deviation_summary: normalizeNullableText(options.input.deviationSummary),
  });

  if (response.error) {
    return {
      ok: false,
      entityId: null,
      message: normalizeSupplierComplianceBackendError(response.error),
    };
  }

  const entityId = normalizeRpcUuid(response.data);
  if (entityId === null) {
    return {
      ok: false,
      entityId: null,
      message: 'RPC record_supplier_coa ไม่ส่ง coa id กลับมา',
    };
  }

  return {
    ok: true,
    entityId,
    message: `Recorded supplier COA ${coaCode}`,
  };
}

export async function verifySupplierComplianceCoa(
  options: {
    client?: SupplierComplianceRpcClient | null;
    input: SupplierComplianceVerifyCoaInput;
  },
): Promise<SupplierComplianceEntityActionResult> {
  const client = resolveSupplierComplianceRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      entityId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live supplier COA verification',
    };
  }

  const coaId = normalizeNullableText(options.input.coaId);
  const deviationSummary = normalizeNullableText(options.input.deviationSummary);
  if (coaId === null) {
    return {
      ok: false,
      entityId: null,
      message: 'ต้องระบุ supplier COA id ก่อน verify',
    };
  }

  if (options.input.currentStatus === options.input.verificationStatus) {
    return {
      ok: false,
      entityId: coaId,
      message: `Supplier COA อยู่ในสถานะ ${options.input.verificationStatus} อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ`,
    };
  }

  if ((options.input.verificationStatus as string) === 'superseded') {
    return {
      ok: false,
      entityId: null,
      message: 'current runtime ยังไม่รองรับ supplier COA supersede โดยไม่มี replacement-link contract',
    };
  }

  // NOTE: 'superseded' is only a valid currentStatus, not a verificationStatus transition target.
  // This guard is handled by the currentStatus check below.

  if (options.input.currentStatus === 'superseded') {
    return {
      ok: false,
      entityId: null,
      message: `supplier COA ${coaId} is already superseded`,
    };
  }

  if (requiresCoaDeviationSummary(options.input.verificationStatus) && deviationSummary === null) {
    return {
      ok: false,
      entityId: null,
      message: `deviation summary is required when supplier COA verification becomes ${options.input.verificationStatus}`,
    };
  }

  const response = await client.rpc('verify_supplier_coa', {
    p_coa_id: coaId,
    p_verification_status: options.input.verificationStatus,
    p_deviation_summary: deviationSummary,
    p_expected_updated_at: normalizeNullableText(options.input.expectedUpdatedAt),
  });

  if (response.error) {
    return {
      ok: false,
      entityId: null,
      message: normalizeSupplierComplianceBackendError(response.error),
    };
  }

  const entityId = normalizeRpcUuid(response.data);
  if (entityId === null) {
    return {
      ok: false,
      entityId: null,
      message: 'RPC verify_supplier_coa ไม่ส่ง coa id กลับมา',
    };
  }

  return {
    ok: true,
    entityId,
    message: `Updated supplier COA status to ${options.input.verificationStatus}`,
  };
}