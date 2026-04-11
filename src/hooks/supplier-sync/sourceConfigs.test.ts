import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SUPPLIER_SYNC_SOURCES,
  REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE,
  getSupplierSyncSourceRestoreConstraint,
  getSupplierSyncSourceRows,
  parseSupplierSyncSources,
  upsertSupplierSyncSourceRows,
} from './sourceConfigs';

describe('supplier sync source configs', () => {
  it('falls back to the default Makro source when no config rows are provided', () => {
    expect(parseSupplierSyncSources([])).toEqual(DEFAULT_SUPPLIER_SYNC_SOURCES);
    expect(DEFAULT_SUPPLIER_SYNC_SOURCES[0]).toEqual(expect.objectContaining({
      key: 'makro_search_api',
      label: 'Makro Search API',
    }));
  });

  it('builds a default typesense config from a plain URL row', () => {
    const result = parseSupplierSyncSources([
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://supplier.example.com/search',
      },
    ]);

    expect(result).toEqual([
      expect.objectContaining({
        key: 'vendor_a',
        label: 'Vendor A',
        endpoint: 'https://supplier.example.com/search',
        adapter: 'typesense_product_search_v1',
      }),
    ]);
    expect(result[0]?.request?.body).toEqual({ q: '', per_page: 100 });
    expect(result[0]?.filters).toBeUndefined();
  });

  it('merges JSON overrides on top of the default source config', () => {
    const result = parseSupplierSyncSources([
      {
        category: 'supplier_sync_source:makro_search_api',
        value: JSON.stringify({
          label: 'Makro Search API',
          endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
          request: {
            query: {
              page: 1,
            },
            body: {
              q: 'ไก่',
              per_page: 50,
            },
          },
          filters: {
            includeTitleKeywords: ['ไก่'],
            maxItems: 25,
          },
        }),
      },
    ]);

    expect(result).toEqual([
      expect.objectContaining({
        key: 'makro_search_api',
        label: 'Makro Search API',
      }),
    ]);
    expect(result[0]?.request?.query).toEqual({ page: 1 });
    expect(result[0]?.request?.body).toEqual({ q: 'ไก่', per_page: 50 });
    expect(result[0]?.filters?.includeTitleKeywords).toEqual(['ไก่']);
    expect(result[0]?.filters?.maxItems).toBe(25);
  });

  it('does not inherit the default POST body when a saved source uses GET', () => {
    const result = parseSupplierSyncSources([
      {
        category: 'supplier_sync_source:vendor_get',
        value: JSON.stringify({
          label: 'Vendor GET',
          endpoint: 'https://supplier.example.com/search',
          request: {
            method: 'GET',
            query: {
              q: 'ปลา',
              limit: 10,
            },
          },
        }),
      },
    ]);

    expect(result[0]?.request).toEqual({
      method: 'GET',
      query: {
        q: 'ปลา',
        limit: 10,
      },
    });
  });

  it('keeps the row category key authoritative when saved JSON tries to override it', () => {
    const result = parseSupplierSyncSources([
      {
        category: 'supplier_sync_source:vendor_safe',
        value: JSON.stringify({
          key: '__proto__',
          label: 'Vendor Safe',
          endpoint: 'https://supplier.example.com/search',
        }),
      },
    ]);

    expect(result[0]?.key).toBe('vendor_safe');
  });

  it('marks duplicate normalized source keys invalid before runtime sync', () => {
    const rowStates = getSupplierSyncSourceRows([
      {
        category: 'supplier_sync_source:Vendor A',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier-a.example.com/search',
        }),
      },
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A Duplicate',
          endpoint: 'https://supplier-b.example.com/search',
        }),
      },
    ]);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[1]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/key ซ้ำ/i);
    expect(parseSupplierSyncSources(rowStates.map((rowState) => rowState.row))).toEqual([]);
  });

  it('fails closed when a broken legacy row shares a normalized key with a valid source', () => {
    const rowStates = getSupplierSyncSourceRows([
      {
        category: 'supplier_sync_source:Vendor A',
        value: '{invalid',
      },
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
        }),
      },
    ]);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[1]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/key ซ้ำ/i);
    expect(rowStates[1]?.error).toMatch(/key ซ้ำ/i);
    expect(parseSupplierSyncSources(rowStates.map((rowState) => rowState.row))).toEqual([]);
  });

  it('treats leading whitespace categories as the same normalized source key', () => {
    const rowStates = getSupplierSyncSourceRows([
      {
        category: '  supplier_sync_source:Vendor A',
        value: JSON.stringify({
          label: 'Vendor A Legacy',
          endpoint: 'https://supplier-a.example.com/search',
        }),
      },
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A Current',
          endpoint: 'https://supplier-b.example.com/search',
        }),
      },
    ]);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[1]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/key ซ้ำ/i);
    expect(rowStates[1]?.error).toMatch(/key ซ้ำ/i);
  });

  it('rejects save-time category collisions instead of replacing another source row', () => {
    expect(() => upsertSupplierSyncSourceRows([
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://supplier-a.example.com/search',
      },
      {
        category: 'supplier_sync_source:vendor_b',
        value: 'https://supplier-b.example.com/search',
      },
    ], {
      originalCategory: 'supplier_sync_source:vendor_a',
      nextRow: {
        category: 'supplier_sync_source:vendor_b',
        value: 'https://supplier-a.example.com/search',
      },
    })).toThrow(/key ซ้ำ/i);
  });

  it('rejects save-time collisions against legacy categories with the same normalized key', () => {
    expect(() => upsertSupplierSyncSourceRows([
      {
        category: 'supplier_sync_source:Vendor A',
        value: 'https://supplier-a.example.com/search',
      },
    ], {
      originalCategory: null,
      nextRow: {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://supplier-b.example.com/search',
      },
    })).toThrow(/key ซ้ำ/i);
  });

  it('marks insecure http endpoints invalid and fails closed when saved rows are unusable', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'http://supplier.example.com/search',
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/https:\/\//);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('rejects endpoint query secrets and redacts saved URL rows before reuse', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://supplier.example.com/search?api_key=super-secret',
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.row.value).toContain(encodeURIComponent(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE));
    expect(rowStates[0]?.row.value).not.toContain('super-secret');
    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/endpoint\.query\.api_key/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('rejects endpoint userinfo secrets in saved JSON rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://user:super-secret@supplier.example.com/search',
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.row.value).toContain(encodeURIComponent(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE));
    expect(rowStates[0]?.row.value).not.toContain('super-secret');
    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/endpoint\.username|endpoint\.password/i);
  });

  it('redacts endpoint secrets from malformed saved JSON rows before surfacing them back to the browser', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: '{"endpoint":"https://user:super-secret@supplier.example.com/search?api_key=secret",}',
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.row.value).toContain(encodeURIComponent(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE));
    expect(rowStates[0]?.row.value).not.toContain('super-secret');
    expect(rowStates[0]?.row.value).not.toContain('api_key=secret');
    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/parse ไม่ได้/i);
  });

  it('marks unsupported request methods invalid instead of coercing them to POST', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            method: 'DELETE',
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/GET หรือ POST/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks decimal request limits invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            body: {
              per_page: 0.5,
            },
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/จำนวนเต็ม/);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks reserved upstream-routing headers invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            headers: {
              Host: 'internal.example.local',
            },
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/request\.headers\.Host/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks malformed request header names invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            headers: {
              'Bad Header': 'value',
            },
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/header ที่ถูกต้อง/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks credential-bearing request headers invalid in saved rows and redacts persisted secrets', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            headers: {
              'x-api-key': 'super-secret',
            },
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.row.value).toContain(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
    expect(rowStates[0]?.row.value).not.toContain('super-secret');
    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/request\.headers\.x-api-key/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks credential-bearing request params invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            body: {
              api_key: 'super-secret',
            },
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/request\.body\.api_key/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks top-level credential fields invalid in saved rows and redacts persisted secrets', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          api_key: 'super-secret',
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.row.value).toContain(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
    expect(rowStates[0]?.row.value).not.toContain('super-secret');
    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/config\.api_key/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks password-shaped fields invalid in saved rows and redacts persisted secrets', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            body: {
              password: 'super-secret',
            },
          },
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.row.value).toContain(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
    expect(rowStates[0]?.row.value).not.toContain('super-secret');
    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/request\.body\.password/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks trailing-dot internal hostnames invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://localhost./search',
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/public hostname/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks unsupported adapters invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          adapter: 'csv_feed_v1',
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/adapter/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks malformed active values invalid in saved rows', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          active: 'false',
        }),
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/true หรือ false/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks private-host https endpoints invalid and fails closed when saved rows are unusable', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://localhost:7700/search',
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/public hostname/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('marks private IPv6 endpoints invalid and fails closed when saved rows are unusable', () => {
    const configRows = [
      {
        category: 'supplier_sync_source:vendor_a',
        value: 'https://[fd00::1]/search',
      },
    ];

    const rowStates = getSupplierSyncSourceRows(configRows);

    expect(rowStates[0]?.source).toBeNull();
    expect(rowStates[0]?.error).toMatch(/public hostname/i);
    expect(parseSupplierSyncSources(configRows)).toEqual([]);
  });

  it('returns no runtime sources when procurement has disabled every saved source', () => {
    expect(parseSupplierSyncSources([
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          active: false,
        }),
      },
    ])).toEqual([]);
  });

  it('blocks bulk restore when supplier source rows do not pass manager validation', () => {
    expect(getSupplierSyncSourceRestoreConstraint([
      {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            headers: {
              'x-api-key': 'super-secret',
            },
          },
        }),
      },
    ])).toMatch(/ไม่สามารถนำเข้า\/เรียกคืน supplier source ได้/i);
  });
});