import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const DEFAULT_TIMEOUT_MS = 20000;
const RESULT_LIMIT_FIELD_CANDIDATES = ['per_page', 'perPage', 'page_size', 'pageSize', 'limit', 'size', 'take'];
const RESERVED_SUPPLIER_REQUEST_HEADERS = new Set([
  'connection',
  'content-length',
  'forwarded',
  'host',
  'transfer-encoding',
  'x-forwarded-for',
  'x-forwarded-host',
]);
const HTTP_HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const SUPPLIER_CREDENTIAL_FIELD_NAME_PATTERN = /(?:^|[-_])(?:access[-_]?token|api[-_]?key|auth(?:orization)?|bearer|client[-_]?secret|cookie|password|refresh[-_]?token|secret|session(?:[-_]?id)?|token)$/i;
const EXACT_SENSITIVE_SUPPLIER_FIELD_NAMES = new Set([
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

function normalizeEndpointHostname(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/%.+$/, '')
    .replace(/\.+$/, '');
}

function isIpv4Hostname(hostname) {
  const octets = String(hostname || '').split('.');

  return octets.length === 4
    && octets.every((octet) => /^\d+$/.test(octet) && Number(octet) >= 0 && Number(octet) <= 255);
}

function isPrivateIpv4Hostname(hostname) {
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

function isPrivateIpv6Hostname(hostname) {
  const normalizedHostname = normalizeEndpointHostname(hostname);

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

function isLikelyInternalHostname(hostname) {
  if (!hostname.includes('.')) {
    return true;
  }

  return INTERNAL_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

function hasDisallowedHostname(hostname) {
  return PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(hostname))
    || isPrivateIpv4Hostname(hostname)
    || isPrivateIpv6Hostname(hostname)
    || isLikelyInternalHostname(hostname);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toArray(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    return [value];
  }

  return [];
}

function toKeywordArray(value) {
  return Array.isArray(value)
    ? value.map((entry) => String(entry || '').trim().toLowerCase()).filter(Boolean)
    : [];
}

function containsKeyword(text, keywords) {
  return keywords.some((keyword) => text.includes(keyword));
}

function normalizePositiveInteger(value) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }

  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue <= 0) {
    return null;
  }

  return numericValue;
}

function assertPositiveIntegerField(value, fieldName, sourceKey) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return undefined;
  }

  const normalizedValue = normalizePositiveInteger(value);
  if (normalizedValue === null) {
    throw createSupplierSyncError(`supplier source ${sourceKey} ${fieldName} ต้องเป็นจำนวนเต็มมากกว่า 0`, 400);
  }

  return normalizedValue;
}

function isSupplierCredentialFieldName(fieldName) {
  const normalizedFieldName = String(fieldName || '').trim().toLowerCase();

  return EXACT_SENSITIVE_SUPPLIER_FIELD_NAMES.has(normalizedFieldName)
    || SUPPLIER_CREDENTIAL_FIELD_NAME_PATTERN.test(normalizedFieldName);
}

function findSupplierCredentialPath(value, path) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const nestedPath = findSupplierCredentialPath(value[index], `${path}[${index}]`);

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

    if (isSupplierCredentialFieldName(fieldName)) {
      return fieldPath;
    }

    const nestedPath = findSupplierCredentialPath(fieldValue, fieldPath);
    if (nestedPath) {
      return nestedPath;
    }
  }

  return null;
}

function assertNoSupplierCredentialFields(value, path, sourceKey) {
  const credentialPath = findSupplierCredentialPath(value, path);

  if (credentialPath) {
    throw createSupplierSyncError(
      `supplier source ${sourceKey} ${credentialPath} ไม่อนุญาตใน browser-managed supplier source; เก็บ secret ไว้ที่ server เท่านั้น`,
      400,
    );
  }
}

function findSupplierCredentialPathInEndpoint(endpoint, path = 'endpoint') {
  try {
    const url = new URL(String(endpoint || '').trim());

    if (String(url.username || '').trim()) {
      return `${path}.username`;
    }

    if (String(url.password || '').trim()) {
      return `${path}.password`;
    }

    const queryKeys = new Set(url.searchParams.keys());

    for (const queryKey of queryKeys) {
      if (isSupplierCredentialFieldName(queryKey)) {
        return `${path}.query.${queryKey}`;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function sanitizeSupplierRequestHeaders(headers, sourceKey) {
  assertNoSupplierCredentialFields(headers, 'request.headers', sourceKey);

  return Object.fromEntries(Object.entries(headers).map(([headerKey, headerValue]) => {
    const normalizedHeaderKey = String(headerKey || '').trim();

    if (!HTTP_HEADER_NAME_PATTERN.test(normalizedHeaderKey)) {
      throw createSupplierSyncError(`supplier source ${sourceKey} request.headers.${normalizedHeaderKey} ไม่ใช่ชื่อ header ที่ถูกต้อง`, 400);
    }

    if (RESERVED_SUPPLIER_REQUEST_HEADERS.has(normalizedHeaderKey.toLowerCase())) {
      throw createSupplierSyncError(`supplier source ${sourceKey} request.headers.${normalizedHeaderKey} ไม่อนุญาต`, 400);
    }

    return [normalizedHeaderKey, String(headerValue)];
  }));
}

function normalizeCategorySegment(value) {
  return String(value || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSupplierSourceKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function createSupplierSyncError(message, statusCode, cause) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (cause) {
    error.cause = cause;
  }

  return error;
}

function buildTaxonomy(document) {
  const categories = toArray(document.categories).map((value) => String(value || '').trim()).filter(Boolean);
  const internalCategories = toArray(document.internalCategories)
    .map((value) => normalizeCategorySegment(value))
    .filter(Boolean);
  const primaryPath = categories[0] || '';
  const pathSegments = primaryPath
    .split('/')
    .map((segment) => normalizeCategorySegment(segment))
    .filter(Boolean);

  return {
    l1: pathSegments[0] || internalCategories[0] || '',
    l2: pathSegments.slice(0, 2).join(' / ') || pathSegments[0] || internalCategories[0] || '',
    l3: pathSegments.join(' / ') || internalCategories.join(' / '),
    l4: internalCategories.join(' / '),
  };
}

function buildCategoryText(document) {
  const categories = toArray(document.categories).map((value) => String(value || '').toLowerCase());
  const internalCategories = toArray(document.internalCategories).map((value) => String(value || '').toLowerCase());
  return [...categories, ...internalCategories].join(' ');
}

function resolveSupplierSku(document) {
  return String(
    document.sku
    || document.productId
    || document.id
    || document.makroId
    || document.itemBarCode
    || '',
  ).trim();
}

function appendQueryParams(endpoint, query) {
  const url = new URL(endpoint);

  Object.entries(query || {}).forEach(([queryKey, queryValue]) => {
    const normalizedKey = String(queryKey || '').trim();
    const normalizedValue = String(queryValue || '').trim();

    if (!normalizedKey || !normalizedValue) {
      return;
    }

    url.searchParams.set(normalizedKey, normalizedValue);
  });

  return url.toString();
}

function resolveSourceResultLimit(source) {
  const explicitLimit = normalizePositiveInteger(source.filters?.maxItems);

  if (explicitLimit !== null) {
    return explicitLimit;
  }

  const requestPayloads = [source.request?.query, source.request?.body];

  for (const requestPayload of requestPayloads) {
    if (!isPlainObject(requestPayload)) {
      continue;
    }

    for (const fieldName of RESULT_LIMIT_FIELD_CANDIDATES) {
      const inferredLimit = normalizePositiveInteger(requestPayload[fieldName]);

      if (inferredLimit !== null) {
        return inferredLimit;
      }
    }
  }

  return null;
}

function assertAllowedEndpointPattern(endpoint, sourceKey) {
  let url;

  try {
    url = new URL(endpoint);
  } catch (error) {
    throw createSupplierSyncError(
      error instanceof Error ? error.message : 'Invalid URL',
      400,
      error instanceof Error ? error : undefined,
    );
  }

  const hostname = normalizeEndpointHostname(url.hostname);

  if (url.protocol !== 'https:') {
    throw createSupplierSyncError('supplier endpoint ต้องเป็น https เท่านั้น', 400);
  }

  const endpointCredentialPath = findSupplierCredentialPathInEndpoint(url.toString());
  if (endpointCredentialPath) {
    throw createSupplierSyncError(
      `supplier source ${sourceKey} ${endpointCredentialPath} ไม่อนุญาตใน browser-managed supplier source; เก็บ secret ไว้ที่ server เท่านั้น`,
      400,
    );
  }

  if (hasDisallowedHostname(hostname)) {
    throw createSupplierSyncError('supplier endpoint ต้องเป็น public hostname เท่านั้น', 400);
  }

  return url.toString();
}

async function resolvePinnedEndpointAddress(endpoint, lookupImpl = dnsLookup) {
  const url = new URL(endpoint);
  const hostname = normalizeEndpointHostname(url.hostname);

  if (isIpv4Hostname(hostname) || hostname.includes(':')) {
    return {
      endpoint,
      address: hostname,
      family: hostname.includes(':') ? 6 : 4,
    };
  }

  try {
    const lookupResults = await lookupImpl(hostname, { all: true, verbatim: true });
    const normalizedResults = Array.isArray(lookupResults) ? lookupResults : [lookupResults];

    if (normalizedResults.length === 0) {
      throw createSupplierSyncError('lookup returned no addresses', 400);
    }

    if (normalizedResults.some((result) => {
      const resolvedAddress = normalizeEndpointHostname(result?.address || '');
      return isPrivateIpv4Hostname(resolvedAddress) || isPrivateIpv6Hostname(resolvedAddress);
    })) {
      throw createSupplierSyncError('supplier endpoint hostname resolve ไปยัง private IP ไม่ได้', 400);
    }

    const [firstResolvedAddress] = normalizedResults;

    return {
      endpoint,
      address: String(firstResolvedAddress.address || '').trim(),
      family: Number(firstResolvedAddress.family || (String(firstResolvedAddress.address || '').includes(':') ? 6 : 4)),
    };
  } catch (error) {
    if (error instanceof Error && /private IP/i.test(error.message)) {
      throw error;
    }

    throw createSupplierSyncError(
      `supplier endpoint hostname resolve ไม่สำเร็จ: ${error instanceof Error ? error.message : 'lookup failed'}`,
      400,
      error instanceof Error ? error : undefined,
    );
  }
}

function createAbortError() {
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  return error;
}

async function requestSupplierEndpointWithPinnedAddress({
  body,
  headers,
  method,
  pinnedEndpoint,
  signal,
}) {
  const requestUrl = new URL(pinnedEndpoint.endpoint);
  const transportRequest = requestUrl.protocol === 'https:' ? httpsRequest : httpRequest;

  return new Promise((resolve, reject) => {
    const abortRequest = () => {
      clientRequest.destroy(createAbortError());
    };
    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', abortRequest);
      }
    };
    const clientRequest = transportRequest({
      protocol: requestUrl.protocol,
      hostname: requestUrl.hostname,
      port: requestUrl.port || undefined,
      path: `${requestUrl.pathname}${requestUrl.search}`,
      method,
      headers,
      servername: requestUrl.hostname,
      lookup: (_hostname, _options, callback) => {
        callback(null, pinnedEndpoint.address, pinnedEndpoint.family);
      },
    }, (response) => {
      const chunks = [];

      response.on('data', (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.on('end', () => {
        cleanup();

        const statusCode = Number(response.statusCode || 0);
        if (statusCode >= 300 && statusCode < 400 && response.headers.location) {
          reject(createSupplierSyncError('supplier endpoint redirect ไม่อนุญาต', 502));
          return;
        }

        const rawBody = Buffer.concat(chunks).toString('utf8').trim();
        if (!rawBody) {
          resolve({ ok: statusCode >= 200 && statusCode < 300, payload: {}, status: statusCode });
          return;
        }

        try {
          resolve({
            ok: statusCode >= 200 && statusCode < 300,
            payload: JSON.parse(rawBody),
            status: statusCode,
          });
        } catch {
          reject(createSupplierSyncError('supplier endpoint ตอบกลับไม่ใช่ JSON', 502));
        }
      });
      response.on('error', (error) => {
        cleanup();
        reject(error);
      });
    });

    clientRequest.on('error', (error) => {
      cleanup();
      reject(error);
    });

    if (signal) {
      if (signal.aborted) {
        abortRequest();
        return;
      }

      signal.addEventListener('abort', abortRequest, { once: true });
    }

    if (body) {
      clientRequest.write(body);
    }

    clientRequest.end();
  });
}

export function validateSupplierSyncSource(source) {
  if (!isPlainObject(source)) {
    throw createSupplierSyncError('supplier source config ต้องเป็น object', 400);
  }

  const key = normalizeSupplierSourceKey(source.key || '');
  const label = String(source.label || key || '').trim();
  const endpoint = String(source.endpoint || '').trim();

  if (!key) {
    throw createSupplierSyncError('supplier source config ต้องมี key', 400);
  }

  if (!label) {
    throw createSupplierSyncError(`supplier source ${key} ต้องมี label`, 400);
  }

  if (!endpoint) {
    throw createSupplierSyncError(`supplier source ${key} ต้องมี endpoint`, 400);
  }

  if (source.active !== undefined && typeof source.active !== 'boolean') {
    throw createSupplierSyncError(`supplier source ${key} active ต้องเป็น true หรือ false เท่านั้น`, 400);
  }

  const adapter = source.adapter || 'typesense_product_search_v1';

  if (adapter !== 'typesense_product_search_v1') {
    throw createSupplierSyncError(`supplier source ${key} ยังไม่รองรับ adapter ${adapter}`, 400);
  }

  const request = isPlainObject(source.request) ? source.request : {};
  const headers = isPlainObject(request.headers) ? request.headers : {};
  const query = isPlainObject(request.query) ? request.query : {};
  const body = isPlainObject(request.body) ? request.body : {};
  const filters = isPlainObject(source.filters) ? source.filters : {};
  const method = String(request.method || 'POST').toUpperCase();

  if (method !== 'GET' && method !== 'POST') {
    throw createSupplierSyncError(`supplier source ${key} รองรับเฉพาะ GET หรือ POST`, 400);
  }

  RESULT_LIMIT_FIELD_CANDIDATES.forEach((fieldName) => {
    assertPositiveIntegerField(query[fieldName], `request.query.${fieldName}`, key);
    assertPositiveIntegerField(body[fieldName], `request.body.${fieldName}`, key);
  });

  assertNoSupplierCredentialFields(source, 'config', key);
  assertNoSupplierCredentialFields(query, 'request.query', key);
  assertNoSupplierCredentialFields(body, 'request.body', key);

  return {
    key,
    label,
    endpoint: assertAllowedEndpointPattern(endpoint, key),
    adapter,
    active: source.active !== false,
    request: {
      method,
      headers: sanitizeSupplierRequestHeaders(headers, key),
      query: Object.fromEntries(
        Object.entries(query).map(([queryKey, queryValue]) => [queryKey, String(queryValue)]),
      ),
      body,
    },
    filters: {
      includeCategoryKeywords: toKeywordArray(filters.includeCategoryKeywords),
      excludeCategoryKeywords: toKeywordArray(filters.excludeCategoryKeywords),
      includeTitleKeywords: toKeywordArray(filters.includeTitleKeywords),
      excludeTitleKeywords: toKeywordArray(filters.excludeTitleKeywords),
      maxItems: assertPositiveIntegerField(filters.maxItems, 'filters.maxItems', key),
    },
  };
}

export function documentMatchesSupplierFilters(document, filters = {}) {
  const categoryText = buildCategoryText(document);
  const titleText = String(document.title || document.titleEn || '').toLowerCase();
  const includeCategoryKeywords = toKeywordArray(filters.includeCategoryKeywords);
  const excludeCategoryKeywords = toKeywordArray(filters.excludeCategoryKeywords);
  const includeTitleKeywords = toKeywordArray(filters.includeTitleKeywords);
  const excludeTitleKeywords = toKeywordArray(filters.excludeTitleKeywords);

  if (includeCategoryKeywords.length > 0 && !containsKeyword(categoryText, includeCategoryKeywords)) {
    return false;
  }

  if (excludeCategoryKeywords.length > 0 && containsKeyword(categoryText, excludeCategoryKeywords)) {
    return false;
  }

  if (includeTitleKeywords.length > 0 && !containsKeyword(titleText, includeTitleKeywords)) {
    return false;
  }

  if (excludeTitleKeywords.length > 0 && containsKeyword(titleText, excludeTitleKeywords)) {
    return false;
  }

  return true;
}

export function normalizeTypesenseProductHit(document, source) {
  const supplierSku = resolveSupplierSku(document);
  const name = String(document.title || document.titleEn || '').trim();

  if (!supplierSku || !name) {
    return null;
  }

  const unit = String(document.unitType || document.unitSize || document.packageSize || 'ea').trim();
  const apPrice = document.displayPrice ?? document.originalPrice ?? 0;

  return {
    ingredient_id: String(document.productId || document.id || supplierSku),
    supplier_sku: supplierSku,
    name,
    taxonomy: buildTaxonomy(document),
    unit,
    ap_price: apPrice,
    source_key: source.key,
    source_name: source.label,
  };
}

export function normalizeTypesenseProductSearchResponse(payload, source) {
  const documents = toArray(payload?.hits)
    .map((hit) => (isPlainObject(hit?.document) ? hit.document : hit))
    .filter((document) => isPlainObject(document));
  const filteredDocuments = documents.filter((document) => documentMatchesSupplierFilters(document, source.filters));
  const normalizedItems = filteredDocuments
    .map((document) => normalizeTypesenseProductHit(document, source))
    .filter(Boolean);
  const resultLimit = resolveSourceResultLimit(source);
  const items = resultLimit === null ? normalizedItems : normalizedItems.slice(0, resultLimit);
  const uniqueSkuCount = new Set(items.map((item) => item.supplier_sku)).size;

  return {
    items,
    audit: {
      key: source.key,
      label: source.label,
      found: Number(payload?.found || documents.length),
      pulled: items.length,
      pulledUnique: uniqueSkuCount,
    },
  };
}

async function fetchSupplierSource(source, fetchImpl, lookupImpl, signal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();

  try {
    if (signal) {
      if (signal.aborted) {
        throw createAbortError();
      }

      signal.addEventListener('abort', forwardAbort, { once: true });
    }

    const pinnedEndpoint = await resolvePinnedEndpointAddress(source.endpoint, lookupImpl);
    const method = source.request?.method || 'POST';
    const headers = {
      ...(source.request?.headers || {}),
    };
    const requestInit = {
      method,
      headers,
      signal: controller.signal,
      redirect: 'error',
    };
    let requestBody;

    if (method !== 'GET') {
      if (!Object.keys(headers).some((headerKey) => headerKey.toLowerCase() === 'content-type')) {
        requestInit.headers['Content-Type'] = 'application/json';
      }

      requestBody = JSON.stringify(source.request?.body || {});
      requestInit.body = requestBody;
    }

    const requestUrl = appendQueryParams(pinnedEndpoint.endpoint, source.request?.query);
    const response = fetchImpl === fetch
      ? await requestSupplierEndpointWithPinnedAddress({
        body: requestBody,
        headers: requestInit.headers,
        method,
        pinnedEndpoint: {
          ...pinnedEndpoint,
          endpoint: requestUrl,
        },
        signal: controller.signal,
      })
      : await fetchImpl(requestUrl, requestInit);
    const payload = fetchImpl === fetch
      ? response.payload
      : await response.json();
    const ok = fetchImpl === fetch ? response.ok : response.ok;
    const status = fetchImpl === fetch ? response.status : response.status;

    if (!ok) {
      throw createSupplierSyncError(payload?.error || payload?.message || `supplier endpoint returned ${status}`, 502);
    }

    return normalizeTypesenseProductSearchResponse(payload, source);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }

    if (error instanceof Error && typeof error.statusCode === 'number') {
      throw error;
    }

    throw createSupplierSyncError(
      error instanceof Error ? error.message : 'supplier source fetch failed',
      502,
      error instanceof Error ? error : undefined,
    );
  } finally {
    clearTimeout(timeout);
    if (signal) {
      signal.removeEventListener('abort', forwardAbort);
    }
  }
}

export async function syncSupplierSources({ sources, fetchImpl = fetch, lookupImpl = dnsLookup, signal = undefined }) {
  const validatedSources = Array.isArray(sources)
    ? sources.map((source) => validateSupplierSyncSource(source)).filter((source) => source.active !== false)
    : [];

  if (validatedSources.length === 0) {
    throw createSupplierSyncError('ไม่พบ supplier source สำหรับ sync', 400);
  }

  const sourceKeys = new Set();
  validatedSources.forEach((source) => {
    if (sourceKeys.has(source.key)) {
      throw createSupplierSyncError(`supplier source key ซ้ำกัน: ${source.key}`, 400);
    }

    sourceKeys.add(source.key);
  });

  const data = Object.create(null);
  const auditSources = [];
  const uniqueSkuSet = new Set();
  let totalFound = 0;
  let pulledTotal = 0;

  for (const source of validatedSources) {
    const { items, audit } = await fetchSupplierSource(source, fetchImpl, lookupImpl, signal);
    data[source.key] = items;
    auditSources.push(audit);
    totalFound += audit.found;
    pulledTotal += audit.pulled;
    items.forEach((item) => uniqueSkuSet.add(item.supplier_sku));
  }

  return {
    data,
    audit: {
      sourceCount: validatedSources.length,
      sourceLabels: validatedSources.map((source) => source.label),
      totalFound,
      pulledTotal,
      pulledUniqueSku: uniqueSkuSet.size,
      sources: auditSources,
    },
  };
}