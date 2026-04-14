import type { ConfigRow, SupplierSyncSourceConfig, SupplierSyncSourceRequestConfig } from '../../types';

export const SUPPLIER_SYNC_SOURCE_CATEGORY_PREFIX = 'supplier_sync_source:';

export type SupplierSyncSourceConfigUpsert = {
  originalCategory: string | null;
  nextRow: ConfigRow;
};

export type SupplierSyncSourceRowState = {
  row: ConfigRow;
  source: SupplierSyncSourceConfig | null;
  error: string | null;
};

const DEFAULT_REQUEST_BODY = {
  q: '',
  per_page: 100,
};

const SUPPLIER_SYNC_LIMIT_FIELD_CANDIDATES = ['per_page', 'perPage', 'page_size', 'pageSize', 'limit', 'size', 'take'] as const;
const RESERVED_SUPPLIER_SYNC_REQUEST_HEADERS = new Set([
  'connection',
  'content-length',
  'forwarded',
  'host',
  'transfer-encoding',
  'x-forwarded-for',
  'x-forwarded-host',
]);
const HTTP_HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const SUPPORTED_SUPPLIER_SYNC_ADAPTER = 'typesense_product_search_v1';
const SUPPLIER_SYNC_CREDENTIAL_FIELD_NAME_PATTERN = /(?:^|[-_])(?:access[-_]?token|api[-_]?key|auth(?:orization)?|bearer|client[-_]?secret|cookie|password|refresh[-_]?token|secret|session(?:[-_]?id)?|token)$/i;
const EXACT_SENSITIVE_SUPPLIER_SYNC_FIELD_NAMES = new Set([
  'access_token',
  'api-key',
  'api_key',
  'apikey',
  'authorization',
  'bearer',
  'client-secret',
  'client_secret',
  'cookie',
  'password',
  'proxy-authorization',
  'refresh_token',
  'session',
  'session-id',
  'session_id',
  'set-cookie',
  'token',
  'x-access-token',
  'x-api-key',
  'x-auth-token',
  'x-client-secret',
]);

export const REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE = '[redacted-browser-secret]';

const PRIVATE_HOST_PATTERNS = [
  /^0\.0\.0\.0$/,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^192\.168\./,
  /^::1$/,
  /^localhost$/i,
];

const INTERNAL_HOST_SUFFIXES = [
  '.corp',
  '.home',
  '.internal',
  '.intranet',
  '.lan',
  '.local',
  '.localdomain',
  '.localhost',
  '.private',
];

const looksLikeUrl = (value: string) => /^https?:\/\//i.test(value.trim());

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const normalizeSupplierSyncHostname = (value: string) => (
  value
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/%.+$/, '')
    .replace(/\.+$/, '')
);

function isIpv4Hostname(hostname: string): boolean {
  const octets = hostname.split('.');

  return octets.length === 4
    && octets.every((octet) => /^\d+$/.test(octet) && Number(octet) >= 0 && Number(octet) <= 255);
}

function isPrivateIpv4Hostname(hostname: string): boolean {
  if (!isIpv4Hostname(hostname)) {
    return false;
  }

  const [firstOctet, secondOctet] = hostname.split('.').map((octet) => Number(octet));

  return firstOctet === 0
    || firstOctet === 10
    || firstOctet === 127
    || (firstOctet === 100 && secondOctet >= 64 && secondOctet <= 127)
    || (firstOctet === 169 && secondOctet === 254)
    || (firstOctet === 172 && secondOctet >= 16 && secondOctet <= 31)
    || (firstOctet === 192 && secondOctet === 168)
    || (firstOctet === 198 && (secondOctet === 18 || secondOctet === 19))
    || firstOctet >= 224;
}

function isPrivateIpv6Hostname(hostname: string): boolean {
  const normalizedHostname = normalizeSupplierSyncHostname(hostname);

  if (!normalizedHostname.includes(':')) {
    return false;
  }

  if (normalizedHostname === '::' || normalizedHostname === '::1') {
    return true;
  }

  const ipv4MappedMatch = normalizedHostname.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (ipv4MappedMatch?.[1]) {
    return isPrivateIpv4Hostname(ipv4MappedMatch[1]);
  }

  return /^(?:fc|fd)[0-9a-f]{0,2}:/i.test(normalizedHostname)
    || /^fe(?:8|9|a|b)[0-9a-f]?:/i.test(normalizedHostname);
}

function isLikelyInternalHostname(hostname: string): boolean {
  if (!hostname.includes('.')) {
    return true;
  }

  return INTERNAL_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

function hasDisallowedSupplierSyncHostname(hostname: string): boolean {
  return PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(hostname))
    || isPrivateIpv4Hostname(hostname)
    || isPrivateIpv6Hostname(hostname)
    || isLikelyInternalHostname(hostname);
}

function getSupplierSyncRequestMethod(request: SupplierSyncSourceRequestConfig | undefined): 'GET' | 'POST' {
  const method = String(request?.method || 'POST').toUpperCase();

  if (method === 'GET' || method === 'POST') {
    return method;
  }

  throw new Error('supplier source request method ต้องเป็น GET หรือ POST');
}

function mergeSupplierSyncRequestConfig(
  baseRequest: SupplierSyncSourceRequestConfig | undefined,
  overrideRequest: SupplierSyncSourceRequestConfig | undefined,
): SupplierSyncSourceRequestConfig {
  const method = getSupplierSyncRequestMethod(overrideRequest ?? baseRequest);
  const nextRequest: SupplierSyncSourceRequestConfig = {
    ...baseRequest,
    ...overrideRequest,
    method,
  };
  const nextHeaders = {
    ...(baseRequest?.headers || {}),
    ...(overrideRequest?.headers || {}),
  };
  const nextQuery = {
    ...(baseRequest?.query || {}),
    ...(overrideRequest?.query || {}),
  };
  const nextBody = {
    ...(baseRequest?.body || {}),
    ...(overrideRequest?.body || {}),
  };

  nextRequest.headers = Object.keys(nextHeaders).length > 0 ? nextHeaders : undefined;
  nextRequest.query = Object.keys(nextQuery).length > 0 ? nextQuery : undefined;
  nextRequest.body = method === 'GET'
    ? undefined
    : (Object.keys(nextBody).length > 0 ? nextBody : undefined);

  return nextRequest;
}

function validatePositiveIntegerField(value: unknown, fieldName: string): void {
  if (value === undefined || value === null || String(value).trim() === '') {
    return;
  }

  const numericValue = Number(value);
  if (!Number.isInteger(numericValue) || numericValue <= 0) {
    throw new Error(`${fieldName} ต้องเป็นจำนวนเต็มมากกว่า 0`);
  }
}

function isSupplierSyncCredentialFieldName(fieldName: string): boolean {
  const normalizedFieldName = fieldName.trim().toLowerCase();

  return EXACT_SENSITIVE_SUPPLIER_SYNC_FIELD_NAMES.has(normalizedFieldName)
    || SUPPLIER_SYNC_CREDENTIAL_FIELD_NAME_PATTERN.test(normalizedFieldName);
}

function formatSupplierSyncCredentialFieldError(path: string): string {
  return `${path} ไม่อนุญาตใน browser-managed supplier source; เก็บ secret ไว้ที่ server เท่านั้น`;
}

function findSupplierSyncCredentialPath(value: unknown, path: string): string | null {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const nestedPath = findSupplierSyncCredentialPath(value[index], `${path}[${index}]`);

      if (nestedPath) {
        return nestedPath;
      }
    }

    return null;
  }

  if (!isPlainObject(value)) {
    return null;
  }

  for (const [fieldName, fieldValue] of Object.entries(value)) {
    const fieldPath = `${path}.${fieldName}`;

    if (isSupplierSyncCredentialFieldName(fieldName)) {
      return fieldPath;
    }

    const nestedPath = findSupplierSyncCredentialPath(fieldValue, fieldPath);

    if (nestedPath) {
      return nestedPath;
    }
  }

  return null;
}

function findSupplierSyncEndpointCredentialPath(endpoint: string, path: string = 'endpoint'): string | null {
  try {
    const parsedUrl = new URL(endpoint.trim());

    if (parsedUrl.username.trim()) {
      return `${path}.username`;
    }

    if (parsedUrl.password.trim()) {
      return `${path}.password`;
    }

    const queryKeys = new Set(parsedUrl.searchParams.keys());

    for (const queryKey of queryKeys) {
      if (isSupplierSyncCredentialFieldName(queryKey)) {
        return `${path}.query.${queryKey}`;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function redactSupplierSyncEndpoint(endpoint: string): string {
  try {
    const parsedUrl = new URL(endpoint.trim());
    let changed = false;

    if (parsedUrl.username.trim()) {
      parsedUrl.username = REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE;
      changed = true;
    }

    if (parsedUrl.password.trim()) {
      parsedUrl.password = REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE;
      changed = true;
    }

    Array.from(new Set(parsedUrl.searchParams.keys())).forEach((queryKey) => {
      if (isSupplierSyncCredentialFieldName(queryKey)) {
        parsedUrl.searchParams.set(queryKey, REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
        changed = true;
      }
    });

    return changed ? parsedUrl.toString() : endpoint;
  } catch {
    return endpoint;
  }
}

function redactSupplierSyncEndpointText(rawValue: string): string {
  return rawValue.replace(/https?:\/\/[^"'\s]+/gi, (candidate) => redactSupplierSyncEndpoint(candidate));
}

function sanitizeSupplierSyncConfigValue(fieldName: string, fieldValue: unknown): unknown {
  if ((fieldName === 'endpoint' || fieldName === 'url') && typeof fieldValue === 'string' && looksLikeUrl(fieldValue)) {
    return redactSupplierSyncEndpoint(fieldValue);
  }

  return redactSupplierSyncCredentialFields(fieldValue);
}

function redactSupplierSyncCredentialFields(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => redactSupplierSyncCredentialFields(entry));
  }

  if (!isPlainObject(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([fieldName, fieldValue]) => (
      isSupplierSyncCredentialFieldName(fieldName)
        ? [fieldName, REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE]
        : [fieldName, sanitizeSupplierSyncConfigValue(fieldName, fieldValue)]
    )),
  );
}

function redactSupplierSyncCredentialText(rawValue: string): string {
  return rawValue.replace(
    /("([^"\\]*(?:access[-_]?token|api[-_]?key|auth(?:orization)?|bearer|client[-_]?secret|cookie|password|refresh[-_]?token|secret|session(?:[-_]?id)?|token)[^"\\]*)"\s*:\s*)"((?:[^"\\]|\\.)*)"/gi,
    `$1"${REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE}"`,
  );
}

function sanitizeSupplierSyncSourceRow(row: ConfigRow): ConfigRow {
  const trimmedValue = row.value.trim();

  if (!isSupplierSyncSourceCategory(row.category) || !trimmedValue) {
    return { ...row };
  }

  if (looksLikeUrl(trimmedValue)) {
    return {
      ...row,
      value: redactSupplierSyncEndpoint(trimmedValue),
    };
  }

  try {
    const parsedValue = JSON.parse(trimmedValue) as unknown;

    if (!isPlainObject(parsedValue)) {
      return { ...row };
    }

    return {
      ...row,
      value: JSON.stringify(redactSupplierSyncCredentialFields(parsedValue)),
    };
  } catch {
    return {
      ...row,
      value: redactSupplierSyncEndpointText(redactSupplierSyncCredentialText(row.value)),
    };
  }
}

export function sanitizeSupplierSyncSourceRows(configRows: ConfigRow[]): ConfigRow[] {
  return configRows.map((row) => sanitizeSupplierSyncSourceRow(row));
}

export function validateSupplierSyncSourceLimits(parsed: Partial<SupplierSyncSourceConfig>): void {
  SUPPLIER_SYNC_LIMIT_FIELD_CANDIDATES.forEach((fieldName) => {
    validatePositiveIntegerField(parsed.request?.query?.[fieldName], `request.query.${fieldName}`);
    validatePositiveIntegerField(parsed.request?.body?.[fieldName], `request.body.${fieldName}`);
  });

  validatePositiveIntegerField(parsed.filters?.maxItems, 'filters.maxItems');
}

export function validateSupplierSyncRequestHeaders(headers: Record<string, unknown> | undefined): string | null {
  if (!headers) {
    return null;
  }

  for (const headerName of Object.keys(headers)) {
    if (!HTTP_HEADER_NAME_PATTERN.test(headerName.trim())) {
      return `request.headers.${headerName} ไม่ใช่ชื่อ header ที่ถูกต้อง`;
    }

    if (RESERVED_SUPPLIER_SYNC_REQUEST_HEADERS.has(headerName.trim().toLowerCase())) {
      return `request.headers.${headerName} ไม่อนุญาต`;
    }
  }

  const credentialPath = findSupplierSyncCredentialPath(headers, 'request.headers');

  if (credentialPath) {
    return formatSupplierSyncCredentialFieldError(credentialPath);
  }

  return null;
}

export function validateSupplierSyncRequestCredentials(request: SupplierSyncSourceRequestConfig | undefined): string | null {
  const requestHeaderError = validateSupplierSyncRequestHeaders(
    isPlainObject(request?.headers) ? request.headers : undefined,
  );

  if (requestHeaderError) {
    return requestHeaderError;
  }

  const queryCredentialPath = findSupplierSyncCredentialPath(request?.query, 'request.query');

  if (queryCredentialPath) {
    return formatSupplierSyncCredentialFieldError(queryCredentialPath);
  }

  const bodyCredentialPath = findSupplierSyncCredentialPath(request?.body, 'request.body');

  if (bodyCredentialPath) {
    return formatSupplierSyncCredentialFieldError(bodyCredentialPath);
  }

  return null;
}

export function validateSupplierSyncConfigCredentials(config: unknown, path: string = 'config'): string | null {
  const credentialPath = findSupplierSyncCredentialPath(config, path);

  if (credentialPath) {
    return formatSupplierSyncCredentialFieldError(credentialPath);
  }

  return null;
}

export const normalizeSupplierSyncSourceKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

export const humanizeSupplierSyncSourceKey = (value: string) =>
  value
    .split(/[_-]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');

export function validateSupplierSyncSourceEndpoint(endpoint: string): string | null {
  const normalizedEndpoint = endpoint.trim();

  if (!normalizedEndpoint) {
    return 'endpoint ต้องเป็น URL ที่ถูกต้องและขึ้นต้นด้วย https://';
  }

  try {
    const parsedUrl = new URL(normalizedEndpoint);
    if (parsedUrl.protocol !== 'https:') {
      return 'endpoint ต้องเป็น URL ที่ขึ้นต้นด้วย https:// เท่านั้น';
    }

    const endpointCredentialPath = findSupplierSyncEndpointCredentialPath(parsedUrl.toString());
    if (endpointCredentialPath) {
      return formatSupplierSyncCredentialFieldError(endpointCredentialPath);
    }

    const hostname = normalizeSupplierSyncHostname(parsedUrl.hostname);
    if (hasDisallowedSupplierSyncHostname(hostname)) {
      return 'endpoint ต้องเป็น public hostname ที่เข้าถึงได้จริง ห้ามใช้ localhost, private IP, หรือ .local';
    }
  } catch {
    return 'endpoint ต้องเป็น URL ที่ถูกต้องและขึ้นต้นด้วย https://';
  }

  return null;
}

export function isSupplierSyncSourceCategory(category: string): boolean {
  return category.trim().toLowerCase().startsWith(SUPPLIER_SYNC_SOURCE_CATEGORY_PREFIX);
}

export function buildSupplierSyncSourceCategory(sourceKey: string): string {
  return `${SUPPLIER_SYNC_SOURCE_CATEGORY_PREFIX}${normalizeSupplierSyncSourceKey(sourceKey) || 'supplier_feed'}`;
}

function getSupplierSyncSourceCategoryKey(category: string): string | null {
  const trimmedCategory = category.trim();

  if (!isSupplierSyncSourceCategory(category)) {
    return null;
  }

  return normalizeSupplierSyncSourceKey(trimmedCategory.slice(SUPPLIER_SYNC_SOURCE_CATEGORY_PREFIX.length)) || 'supplier_feed';
}

function createDefaultSupplierSyncSource(args: {
  endpoint: string;
  key: string;
  label: string;
  method?: 'GET' | 'POST';
}): SupplierSyncSourceConfig {
  const method = args.method === 'GET' ? 'GET' : 'POST';

  return {
    key: args.key,
    label: args.label,
    endpoint: args.endpoint,
    adapter: 'typesense_product_search_v1',
    active: true,
    request: method === 'GET'
      ? { method }
      : {
        method,
        body: DEFAULT_REQUEST_BODY,
      },
  };
}

export const DEFAULT_SUPPLIER_SYNC_SOURCES: SupplierSyncSourceConfig[] = [
  createDefaultSupplierSyncSource({
    endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
    key: 'makro_search_api',
    label: 'Makro Search API',
  }),
];

function mergeSourceConfig(
  baseConfig: SupplierSyncSourceConfig,
  overrides: Partial<SupplierSyncSourceConfig>,
): SupplierSyncSourceConfig {
  return {
    ...baseConfig,
    ...overrides,
    key: baseConfig.key,
    label: overrides.label || baseConfig.label,
    endpoint: overrides.endpoint || baseConfig.endpoint,
    adapter: overrides.adapter || baseConfig.adapter,
    request: mergeSupplierSyncRequestConfig(baseConfig.request, overrides.request),
    filters: {
      ...baseConfig.filters,
      ...overrides.filters,
    },
  };
}

function parseSourceRow(row: ConfigRow): SupplierSyncSourceConfig | null {
  const trimmedCategory = row.category.trim();
  const normalizedCategory = trimmedCategory.toLowerCase();

  if (!normalizedCategory.startsWith(SUPPLIER_SYNC_SOURCE_CATEGORY_PREFIX)) {
    return null;
  }

  const sourceKey = normalizeSupplierSyncSourceKey(trimmedCategory.slice(SUPPLIER_SYNC_SOURCE_CATEGORY_PREFIX.length)) || 'supplier_feed';
  const rawValue = row.value.trim();

  if (!rawValue) {
    throw new Error(`supplier source \"${row.category}\" ไม่มีค่า endpoint หรือ JSON config`);
  }

  if (looksLikeUrl(rawValue)) {
    const endpointError = validateSupplierSyncSourceEndpoint(rawValue);
    if (endpointError) {
      throw new Error(endpointError);
    }

    return createDefaultSupplierSyncSource({
      endpoint: rawValue,
      key: sourceKey,
      label: humanizeSupplierSyncSourceKey(sourceKey),
    });
  }

  try {
    const parsed = JSON.parse(rawValue) as Partial<SupplierSyncSourceConfig> & {
      name?: string;
      url?: string;
    };
    const endpoint = typeof parsed.endpoint === 'string'
      ? parsed.endpoint
      : typeof parsed.url === 'string'
        ? parsed.url
        : '';

    if (!endpoint) {
      throw new Error('missing endpoint');
    }

    const endpointError = validateSupplierSyncSourceEndpoint(endpoint);
    if (endpointError) {
      throw new Error(endpointError);
    }

    validateSupplierSyncSourceLimits(parsed);
    const configCredentialError = validateSupplierSyncConfigCredentials(parsed);
    if (configCredentialError) {
      throw new Error(configCredentialError);
    }

    const requestCredentialError = validateSupplierSyncRequestCredentials(parsed.request);
    if (requestCredentialError) {
      throw new Error(requestCredentialError);
    }

    if (parsed.adapter && parsed.adapter !== SUPPORTED_SUPPLIER_SYNC_ADAPTER) {
      throw new Error(`supplier source ${sourceKey} ยังไม่รองรับ adapter ${parsed.adapter}`);
    }

    if (parsed.active !== undefined && typeof parsed.active !== 'boolean') {
      throw new Error('active ต้องเป็น true หรือ false เท่านั้น');
    }

    return mergeSourceConfig(
      createDefaultSupplierSyncSource({
        endpoint,
        key: sourceKey,
        label: parsed.label || parsed.name || humanizeSupplierSyncSourceKey(sourceKey),
        method: getSupplierSyncRequestMethod(parsed.request),
      }),
      parsed,
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid JSON';
    throw new Error(`supplier source \"${row.category}\" parse ไม่ได้: ${detail}`);
  }
}

function markDuplicateSupplierSyncSourceRows(rowStates: SupplierSyncSourceRowState[]): SupplierSyncSourceRowState[] {
  const sourceKeyCounts = rowStates.reduce<Map<string, number>>((counts, rowState) => {
    const sourceKey = getSupplierSyncSourceCategoryKey(rowState.row.category);

    if (!sourceKey) {
      return counts;
    }

    counts.set(sourceKey, (counts.get(sourceKey) || 0) + 1);
    return counts;
  }, new Map());

  return rowStates.map((rowState) => {
    const sourceKey = getSupplierSyncSourceCategoryKey(rowState.row.category);

    if (!sourceKey || (sourceKeyCounts.get(sourceKey) || 0) < 2) {
      return rowState;
    }

    return {
      row: rowState.row,
      source: null,
      error: rowState.error
        ? `${rowState.error}; supplier source key ซ้ำกัน: ${sourceKey}`
        : `supplier source key ซ้ำกัน: ${sourceKey}`,
    } satisfies SupplierSyncSourceRowState;
  });
}

export function getSupplierSyncSourceRows(configRows: ConfigRow[]): SupplierSyncSourceRowState[] {
  const rowStates = sanitizeSupplierSyncSourceRows(configRows)
    .filter((row) => isSupplierSyncSourceCategory(row.category))
    .map((row) => {
      try {
        return {
          row,
          source: parseSourceRow(row),
          error: null,
        } satisfies SupplierSyncSourceRowState;
      } catch (error) {
        return {
          row,
          source: null,
          error: error instanceof Error ? error.message : 'invalid supplier source config',
        } satisfies SupplierSyncSourceRowState;
      }
    });

  return markDuplicateSupplierSyncSourceRows(rowStates);
}

export function getSupplierSyncSourceRestoreConstraint(configRows: ConfigRow[]): string | null {
  const invalidRows = getSupplierSyncSourceRows(configRows).filter((rowState) => rowState.error);

  if (invalidRows.length === 0) {
    return null;
  }

  const [firstInvalidRow] = invalidRows;

  if (!firstInvalidRow) {
    return null;
  }

  return invalidRows.length === 1
    ? `ไม่สามารถนำเข้า/เรียกคืน supplier source ได้: ${firstInvalidRow.error}`
    : `ไม่สามารถนำเข้า/เรียกคืน supplier source ได้ เพราะมี ${invalidRows.length} แถวที่ไม่ผ่าน validation; แถวแรก ${firstInvalidRow.row.category}: ${firstInvalidRow.error}`;
}

export function upsertSupplierSyncSourceRows(
  configRows: ConfigRow[],
  { originalCategory, nextRow }: SupplierSyncSourceConfigUpsert,
): ConfigRow[] {
  const nextSourceKey = getSupplierSyncSourceCategoryKey(nextRow.category);
  const hasCategoryCollision = configRows.some(
    (row) => row.category !== originalCategory && getSupplierSyncSourceCategoryKey(row.category) === nextSourceKey,
  );

  if (hasCategoryCollision) {
    throw new Error(
      `supplier source key ซ้ำกัน: ${nextSourceKey || nextRow.category.replace(/^supplier_sync_source:/i, '')}`,
    );
  }

  const hasOriginalRow = Boolean(originalCategory) && configRows.some((row) => row.category === originalCategory);
  const nextConfigRows = configRows.reduce<ConfigRow[]>((rows, row) => {
    if (row.category === originalCategory) {
      rows.push(nextRow);
      return rows;
    }

    rows.push(row);
    return rows;
  }, []);

  return hasOriginalRow ? nextConfigRows : nextConfigRows.concat(nextRow);
}

export function parseConfiguredSupplierSyncSources(configRows: ConfigRow[]): SupplierSyncSourceConfig[] {
  return getSupplierSyncSourceRows(configRows)
    .map((entry) => entry.source)
    .filter((row): row is SupplierSyncSourceConfig => Boolean(row) && row.active !== false);
}

export function parseSupplierSyncSources(configRows: ConfigRow[]): SupplierSyncSourceConfig[] {
  const sourceRows = getSupplierSyncSourceRows(configRows);
  if (sourceRows.length === 0) {
    return DEFAULT_SUPPLIER_SYNC_SOURCES;
  }

  const parsedSources = sourceRows
    .map((entry) => entry.source)
    .filter((row): row is SupplierSyncSourceConfig => Boolean(row) && row.active !== false);

  return parsedSources;
}