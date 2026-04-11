import {
  buildSupplierSyncSourceCategory,
  humanizeSupplierSyncSourceKey,
  validateSupplierSyncConfigCredentials,
  normalizeSupplierSyncSourceKey,
  validateSupplierSyncRequestCredentials,
  validateSupplierSyncSourceLimits,
  validateSupplierSyncSourceEndpoint,
  type SupplierSyncSourceConfigUpsert,
  type SupplierSyncSourceRowState,
} from '../../../hooks/supplier-sync/sourceConfigs';

const MANAGED_REQUEST_LIMIT_FIELD_CANDIDATES = ['per_page', 'perPage', 'page_size', 'pageSize', 'limit', 'size', 'take'] as const;

export type SupplierSyncSourceDraft = {
  originalCategory: string | null;
  sourceKey: string;
  label: string;
  endpoint: string;
  method: 'GET' | 'POST';
  searchQuery: string;
  pageSize: string;
  maxItems: string;
  includeTitleKeywords: string;
  includeCategoryKeywords: string;
  excludeCategoryKeywords: string;
  advancedJson: string;
  isActive: boolean;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function splitCommaValues(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function joinCommaValues(value: string[] | undefined): string {
  return Array.isArray(value) ? value.join(', ') : '';
}

function normalizePositiveInteger(value: string): number | null {
  const normalizedValue = value.trim();

  if (!/^\d+$/.test(normalizedValue)) {
    return null;
  }

  const numericValue = Number(normalizedValue);

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return null;
  }

  return numericValue;
}

function formatJson(value: Record<string, unknown>): string {
  return Object.keys(value).length > 0 ? JSON.stringify(value, null, 2) : '';
}

function parseAdvancedJson(value: string): Record<string, unknown> {
  const normalizedValue = value.trim();

  if (!normalizedValue) {
    return {};
  }

  const parsedValue = JSON.parse(normalizedValue) as unknown;

  if (!isPlainObject(parsedValue)) {
    throw new Error('Advanced JSON ต้องเป็น object เท่านั้น');
  }

  return parsedValue;
}

function pruneManagedRequestFields(request: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(request)) {
    return undefined;
  }

  const nextRequest: Record<string, unknown> = { ...request };
  const requestMethod = String(nextRequest.method || 'POST').toUpperCase() === 'GET' ? 'GET' : 'POST';
  if (isPlainObject(nextRequest.body)) {
    const nextBody = { ...nextRequest.body };
    delete nextBody.q;
    MANAGED_REQUEST_LIMIT_FIELD_CANDIDATES.forEach((fieldName) => delete nextBody[fieldName]);
    nextRequest.body = Object.keys(nextBody).length > 0 ? nextBody : undefined;
  }

  if (isPlainObject(nextRequest.query)) {
    const nextQuery = { ...nextRequest.query };
    delete nextQuery.q;
    MANAGED_REQUEST_LIMIT_FIELD_CANDIDATES.forEach((fieldName) => delete nextQuery[fieldName]);
    nextRequest.query = Object.keys(nextQuery).length > 0 ? nextQuery : undefined;
  }

  delete nextRequest.method;

  if (requestMethod === 'GET') {
    delete nextRequest.body;
  }

  return Object.fromEntries(Object.entries(nextRequest).filter(([, entryValue]) => entryValue !== undefined));
}

function pruneManagedFilterFields(filters: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(filters)) {
    return undefined;
  }

  const nextFilters = { ...filters };
  delete nextFilters.includeTitleKeywords;
  delete nextFilters.includeCategoryKeywords;
  delete nextFilters.excludeCategoryKeywords;
  delete nextFilters.maxItems;

  return Object.keys(nextFilters).length > 0 ? nextFilters : undefined;
}

function buildAdvancedJsonFromRow(rowState: SupplierSyncSourceRowState): string {
  const rawValue = rowState.row.value.trim();

  if (!rawValue || /^https?:\/\//i.test(rawValue)) {
    return '';
  }

  if (!rowState.source) {
    return rawValue;
  }

  try {
    const parsedValue = JSON.parse(rawValue) as unknown;

    if (!isPlainObject(parsedValue)) {
      return rawValue;
    }

    const nextValue: Record<string, unknown> = { ...parsedValue };
    delete nextValue.key;
    delete nextValue.label;
    delete nextValue.name;
    delete nextValue.url;
    delete nextValue.endpoint;
    delete nextValue.adapter;
    delete nextValue.active;

    const nextRequest = pruneManagedRequestFields(nextValue.request);
    const nextFilters = pruneManagedFilterFields(nextValue.filters);

    if (nextRequest) {
      nextValue.request = nextRequest;
    } else {
      delete nextValue.request;
    }

    if (nextFilters) {
      nextValue.filters = nextFilters;
    } else {
      delete nextValue.filters;
    }

    return formatJson(nextValue);
  } catch {
    return rawValue;
  }
}

function resolveRequestContainer(rowState: SupplierSyncSourceRowState): Record<string, unknown> | null {
  if (!rowState.source) {
    return null;
  }

  const requestContainer = rowState.source.request?.method === 'GET'
    ? rowState.source.request?.query
    : rowState.source.request?.body;

  return isPlainObject(requestContainer) ? requestContainer : null;
}

function resolvePageSize(rowState: SupplierSyncSourceRowState): string {
  const requestContainer = resolveRequestContainer(rowState);

  if (!requestContainer) {
    return '';
  }

  for (const fieldName of MANAGED_REQUEST_LIMIT_FIELD_CANDIDATES) {
    const fieldValue = requestContainer[fieldName];

    if (fieldValue !== undefined && fieldValue !== null && String(fieldValue).trim()) {
      return String(fieldValue);
    }
  }

  return '';
}

function clearManagedRequestSearchFields(container: Record<string, unknown>): void {
  delete container.q;
  MANAGED_REQUEST_LIMIT_FIELD_CANDIDATES.forEach((fieldName) => delete container[fieldName]);
}

function resolveRawSupplierSyncSourceConfig(rowState: SupplierSyncSourceRowState): Record<string, unknown> | null {
  const rawValue = rowState.row.value.trim();

  if (!rawValue || /^https?:\/\//i.test(rawValue)) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(rawValue) as unknown;
    return isPlainObject(parsedValue) ? parsedValue : null;
  } catch {
    return null;
  }
}

export function createEmptySupplierSyncSourceDraft(): SupplierSyncSourceDraft {
  return {
    originalCategory: null,
    sourceKey: '',
    label: '',
    endpoint: '',
    method: 'POST',
    searchQuery: '',
    pageSize: '',
    maxItems: '',
    includeTitleKeywords: '',
    includeCategoryKeywords: '',
    excludeCategoryKeywords: '',
    advancedJson: '',
    isActive: true,
  };
}

export function createSupplierSyncSourceDraftFromRow(rowState: SupplierSyncSourceRowState): SupplierSyncSourceDraft {
  const sourceKey = normalizeSupplierSyncSourceKey(
    rowState.row.category.trim().replace(/^supplier_sync_source:/i, ''),
  ) || rowState.row.category.trim().replace(/^supplier_sync_source:/i, '');
  const source = rowState.source;
  const rawConfig = resolveRawSupplierSyncSourceConfig(rowState);
  const rawRequest = isPlainObject(rawConfig?.request) ? rawConfig.request : null;
  const rawFilters = isPlainObject(rawConfig?.filters) ? rawConfig.filters : null;
  const rawMethod = String(rawRequest?.method || 'POST').toUpperCase() === 'GET' ? 'GET' : 'POST';
  const rawRequestContainer = rawMethod === 'GET'
    ? (isPlainObject(rawRequest?.query) ? rawRequest.query : null)
    : (isPlainObject(rawRequest?.body) ? rawRequest.body : null);
  const requestContainer = resolveRequestContainer(rowState);

  return {
    originalCategory: rowState.row.category,
    sourceKey,
    label: source?.label
      || (typeof rawConfig?.label === 'string' ? rawConfig.label : typeof rawConfig?.name === 'string' ? rawConfig.name : humanizeSupplierSyncSourceKey(sourceKey)),
    endpoint: source?.endpoint
      || (typeof rawConfig?.endpoint === 'string'
        ? rawConfig.endpoint
        : typeof rawConfig?.url === 'string'
          ? rawConfig.url
          : (/^https?:\/\//i.test(rowState.row.value.trim()) ? rowState.row.value.trim() : '')),
    method: source?.request?.method === 'GET' ? 'GET' : rawMethod,
    searchQuery: typeof requestContainer?.q === 'string'
      ? requestContainer.q
      : typeof rawRequestContainer?.q === 'string'
        ? rawRequestContainer.q
        : '',
    pageSize: resolvePageSize(rowState) || (typeof rawRequestContainer?.limit === 'number' || typeof rawRequestContainer?.limit === 'string'
      ? String(rawRequestContainer.limit)
      : typeof rawRequestContainer?.per_page === 'number' || typeof rawRequestContainer?.per_page === 'string'
        ? String(rawRequestContainer.per_page)
        : ''),
    maxItems: source?.filters?.maxItems
      ? String(source.filters.maxItems)
      : rawFilters?.maxItems !== undefined && rawFilters?.maxItems !== null
        ? String(rawFilters.maxItems)
        : '',
    includeTitleKeywords: joinCommaValues(source?.filters?.includeTitleKeywords || (Array.isArray(rawFilters?.includeTitleKeywords) ? rawFilters.includeTitleKeywords as string[] : undefined)),
    includeCategoryKeywords: joinCommaValues(source?.filters?.includeCategoryKeywords || (Array.isArray(rawFilters?.includeCategoryKeywords) ? rawFilters.includeCategoryKeywords as string[] : undefined)),
    excludeCategoryKeywords: joinCommaValues(source?.filters?.excludeCategoryKeywords || (Array.isArray(rawFilters?.excludeCategoryKeywords) ? rawFilters.excludeCategoryKeywords as string[] : undefined)),
    advancedJson: buildAdvancedJsonFromRow(rowState),
    isActive: source?.active !== false && rawConfig?.active !== false,
  };
}

export function validateSupplierSyncSourceDraft(draft: SupplierSyncSourceDraft): string | null {
  if (!normalizeSupplierSyncSourceKey(draft.sourceKey)) {
    return 'ต้องระบุ source key เป็นตัวอักษรหรือตัวเลข';
  }

  if (!draft.label.trim()) {
    return 'ต้องระบุชื่อ supplier source';
  }

  const endpointError = validateSupplierSyncSourceEndpoint(draft.endpoint);
  if (endpointError) {
    return endpointError;
  }

  if (draft.pageSize.trim() && normalizePositiveInteger(draft.pageSize) === null) {
    return 'page size ต้องเป็นเลขจำนวนเต็มมากกว่า 0';
  }

  if (draft.maxItems.trim() && normalizePositiveInteger(draft.maxItems) === null) {
    return 'max items ต้องเป็นเลขจำนวนเต็มมากกว่า 0';
  }

  try {
    const advancedConfig = parseAdvancedJson(draft.advancedJson);
    validateSupplierSyncSourceLimits(advancedConfig);
    const configCredentialError = validateSupplierSyncConfigCredentials(advancedConfig);
    if (configCredentialError) {
      return configCredentialError;
    }
    if (advancedConfig.active !== undefined && typeof advancedConfig.active !== 'boolean') {
      return 'active ต้องเป็น true หรือ false เท่านั้น';
    }
    if (typeof advancedConfig.adapter === 'string' && advancedConfig.adapter !== 'typesense_product_search_v1') {
      return `ยังไม่รองรับ adapter ${advancedConfig.adapter}`;
    }
    const requestHeaderError = validateSupplierSyncRequestCredentials(
      isPlainObject(advancedConfig.request) ? advancedConfig.request : undefined,
    );

    if (requestHeaderError) {
      return requestHeaderError;
    }
  } catch (error) {
    return error instanceof Error ? error.message : 'Advanced JSON parse ไม่สำเร็จ';
  }

  return null;
}

export function serializeSupplierSyncSourceDraft(draft: SupplierSyncSourceDraft): SupplierSyncSourceConfigUpsert {
  const validationError = validateSupplierSyncSourceDraft(draft);

  if (validationError) {
    throw new Error(validationError);
  }

  const advancedConfig = parseAdvancedJson(draft.advancedJson);
  const pageSize = normalizePositiveInteger(draft.pageSize);
  const maxItems = normalizePositiveInteger(draft.maxItems);
  const request = isPlainObject(advancedConfig.request) ? { ...advancedConfig.request } : {};
  const filters = isPlainObject(advancedConfig.filters) ? { ...advancedConfig.filters } : {};
  const requestQuery = isPlainObject(request.query) ? { ...request.query } : {};
  const requestBody = isPlainObject(request.body) ? { ...request.body } : {};

  clearManagedRequestSearchFields(requestQuery);
  clearManagedRequestSearchFields(requestBody);

  request.method = draft.method;

  if (draft.method === 'GET') {
    if (draft.searchQuery.trim()) {
      requestQuery.q = draft.searchQuery.trim();
    } else {
      delete requestQuery.q;
    }

    if (pageSize !== null) {
      requestQuery.limit = pageSize;
    } else {
      delete requestQuery.limit;
    }

    request.query = Object.keys(requestQuery).length > 0 ? requestQuery : undefined;
    delete request.body;
  } else {
    request.query = Object.keys(requestQuery).length > 0 ? requestQuery : undefined;

    if (draft.searchQuery.trim()) {
      requestBody.q = draft.searchQuery.trim();
    } else {
      delete requestBody.q;
    }

    if (pageSize !== null) {
      requestBody.per_page = pageSize;
    } else {
      delete requestBody.per_page;
    }

    request.body = Object.keys(requestBody).length > 0 ? requestBody : undefined;
  }

  if (splitCommaValues(draft.includeTitleKeywords).length > 0) {
    filters.includeTitleKeywords = splitCommaValues(draft.includeTitleKeywords);
  } else {
    delete filters.includeTitleKeywords;
  }

  if (splitCommaValues(draft.includeCategoryKeywords).length > 0) {
    filters.includeCategoryKeywords = splitCommaValues(draft.includeCategoryKeywords);
  } else {
    delete filters.includeCategoryKeywords;
  }

  if (splitCommaValues(draft.excludeCategoryKeywords).length > 0) {
    filters.excludeCategoryKeywords = splitCommaValues(draft.excludeCategoryKeywords);
  } else {
    delete filters.excludeCategoryKeywords;
  }

  if (maxItems !== null) {
    filters.maxItems = maxItems;
  } else {
    delete filters.maxItems;
  }

  const nextConfig = {
    ...advancedConfig,
    label: draft.label.trim(),
    endpoint: draft.endpoint.trim(),
    active: draft.isActive,
    request: Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined)),
    filters: Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined)),
  } as Record<string, unknown>;

  delete nextConfig.key;
  delete nextConfig.name;
  delete nextConfig.url;
  delete nextConfig.adapter;

  if (Object.keys(nextConfig.request as Record<string, unknown>).length === 0) {
    delete nextConfig.request;
  }

  if (Object.keys(nextConfig.filters as Record<string, unknown>).length === 0) {
    delete nextConfig.filters;
  }

  return {
    originalCategory: draft.originalCategory,
    nextRow: {
      category: buildSupplierSyncSourceCategory(draft.sourceKey),
      value: JSON.stringify(nextConfig),
    },
  };
}