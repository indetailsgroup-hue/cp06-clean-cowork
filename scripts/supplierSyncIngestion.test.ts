import { describe, expect, it, vi } from 'vitest';
import {
  normalizeTypesenseProductSearchResponse,
  syncSupplierSources,
  validateSupplierSyncSource,
} from './lib/supplierSyncIngestion.mjs';

function createFetchResponse(payload: unknown, ok = true) {
  return {
    ok,
    status: ok ? 200 : 500,
    json: vi.fn().mockResolvedValue(payload),
  };
}

function createPublicLookupResult(address = '93.184.216.34') {
  return [{ address, family: 4 }];
}

describe('supplierSyncIngestion', () => {
  it('normalizes a typesense response and filters non-food categories out', () => {
    const source = validateSupplierSyncSource({
      key: 'makro_search_api',
      label: 'Makro Search API',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      filters: {
        includeCategoryKeywords: ['fish', 'grocery'],
        excludeCategoryKeywords: ['office'],
      },
    });

    const result = normalizeTypesenseProductSearchResponse({
      found: 3,
      hits: [
        {
          document: {
            id: '1',
            productId: '1',
            sku: 'SKU-SALMON',
            title: 'ปลาแซลมอนสด',
            categories: ['fish-seafood/fish/fresh'],
            internalCategories: ['seafood', 'fresh-fish'],
            displayPrice: 100,
            unitType: 'kg',
          },
        },
        {
          document: {
            id: '2',
            productId: '2',
            sku: 'SKU-RICE',
            title: 'ข้าวหอมมะลิ',
            categories: ['dry-grocery/grains-rice-cereal/fragrant-rice'],
            internalCategories: ['dry-grocery-and-staples', 'rice'],
            displayPrice: 50,
            unitType: 'kg',
          },
        },
        {
          document: {
            id: '3',
            productId: '3',
            sku: 'SKU-PEN',
            title: 'ปากกา',
            categories: ['office-supplies/writing-instruments'],
            internalCategories: ['office-supplies'],
            displayPrice: 10,
            unitType: 'ea',
          },
        },
      ],
    }, source);

    expect(result.audit).toEqual({
      key: 'makro_search_api',
      label: 'Makro Search API',
      found: 3,
      pulled: 2,
      pulledUnique: 2,
    });
    expect(result.items).toEqual([
      expect.objectContaining({
        supplier_sku: 'SKU-SALMON',
        source_name: 'Makro Search API',
      }),
      expect.objectContaining({
        supplier_sku: 'SKU-RICE',
        source_name: 'Makro Search API',
      }),
    ]);
  });

  it('aggregates multiple sources into one sync payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createFetchResponse({
      found: 2,
      hits: [
        {
          document: {
            id: '1',
            productId: '1',
            sku: 'SKU-SALMON',
            title: 'ปลาแซลมอนสด',
            categories: ['fish-seafood/fish/fresh'],
            internalCategories: ['seafood', 'fresh-fish'],
            displayPrice: 100,
            unitType: 'kg',
          },
        },
        {
          document: {
            id: '2',
            productId: '2',
            sku: 'SKU-RICE',
            title: 'ข้าวหอมมะลิ',
            categories: ['dry-grocery/grains-rice-cereal/fragrant-rice'],
            internalCategories: ['dry-grocery-and-staples', 'rice'],
            displayPrice: 50,
            unitType: 'kg',
          },
        },
      ],
    }));

    const result = await syncSupplierSources({
      sources: [
        {
          key: 'makro_search_api',
          label: 'Makro Search API',
          endpoint: 'https://supplier.example.com/search',
          adapter: 'typesense_product_search_v1',
          filters: {
            includeCategoryKeywords: ['fish', 'grocery'],
          },
        },
      ],
      fetchImpl: fetchMock,
      lookupImpl: vi.fn().mockResolvedValue(createPublicLookupResult()),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.audit).toEqual({
      sourceCount: 1,
      sourceLabels: ['Makro Search API'],
      totalFound: 2,
      pulledTotal: 2,
      pulledUniqueSku: 2,
      sources: [
        {
          key: 'makro_search_api',
          label: 'Makro Search API',
          found: 2,
          pulled: 2,
          pulledUnique: 2,
        },
      ],
    });
    expect(result.data.makro_search_api).toHaveLength(2);
  });

  it('caps normalized items to the configured request limit when the upstream API ignores page size', () => {
    const source = validateSupplierSyncSource({
      key: 'makro_search_api',
      label: 'Makro Search API',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        body: {
          q: 'ปลา',
          per_page: 1,
        },
      },
      filters: {
        includeCategoryKeywords: ['fish'],
      },
    });

    const result = normalizeTypesenseProductSearchResponse({
      found: 3,
      hits: [
        {
          document: {
            id: '1',
            productId: '1',
            sku: 'SKU-SALMON',
            title: 'ปลาแซลมอนสด',
            categories: ['fish-seafood/fish/fresh'],
            internalCategories: ['seafood', 'fresh-fish'],
            displayPrice: 100,
            unitType: 'kg',
          },
        },
        {
          document: {
            id: '2',
            productId: '2',
            sku: 'SKU-MACKEREL',
            title: 'ปลาแมคเคอเรล',
            categories: ['fish-seafood/fish/fresh'],
            internalCategories: ['seafood', 'fresh-fish'],
            displayPrice: 90,
            unitType: 'kg',
          },
        },
      ],
    }, source);

    expect(result.audit).toEqual({
      key: 'makro_search_api',
      label: 'Makro Search API',
      found: 3,
      pulled: 1,
      pulledUnique: 1,
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual(expect.objectContaining({
      supplier_sku: 'SKU-SALMON',
    }));
  });

  it('passes configured query params through to the supplier endpoint URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createFetchResponse({
      found: 0,
      hits: [],
    }));

    await syncSupplierSources({
      sources: [
        {
          key: 'vendor_query_source',
          label: 'Vendor Query Source',
          endpoint: 'https://supplier.example.com/search',
          adapter: 'typesense_product_search_v1',
          request: {
            method: 'GET',
            query: {
              q: 'fish',
              limit: 10,
            },
          },
        },
      ],
      fetchImpl: fetchMock,
      lookupImpl: vi.fn().mockResolvedValue(createPublicLookupResult()),
    });

    const requestUrl = new URL(String(fetchMock.mock.calls[0]?.[0] || ''));
    expect(requestUrl.searchParams.get('q')).toBe('fish');
    expect(requestUrl.searchParams.get('limit')).toBe('10');
    expect(fetchMock.mock.calls[0]?.[1]).toEqual(expect.objectContaining({
      method: 'GET',
    }));
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeUndefined();
  });

  it('rejects local or private endpoints for the proxy server', () => {
    expect(() => validateSupplierSyncSource({
      key: 'local_dev',
      label: 'Local Dev',
      endpoint: 'http://localhost:9200/search',
      adapter: 'typesense_product_search_v1',
    })).toThrow(/https|public hostname/i);
  });

  it('rejects trailing-dot internal hostnames for the proxy server', () => {
    expect(() => validateSupplierSyncSource({
      key: 'local_dev_dot',
      label: 'Local Dev Dot',
      endpoint: 'https://localhost./search',
      adapter: 'typesense_product_search_v1',
    })).toThrow(/public hostname/i);
  });

  it('classifies malformed endpoint URLs as config errors', () => {
    try {
      validateSupplierSyncSource({
        key: 'broken_url',
        label: 'Broken URL',
        endpoint: 'not a url',
        adapter: 'typesense_product_search_v1',
      });
      throw new Error('Expected validateSupplierSyncSource to throw');
    } catch (error) {
      expect(error).toMatchObject({
        message: 'Invalid URL',
        statusCode: 400,
      });
    }
  });

  it('rejects endpoint query secrets at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_endpoint_query',
      label: 'Vendor Secret Endpoint Query',
      endpoint: 'https://supplier.example.com/search?api_key=secret',
      adapter: 'typesense_product_search_v1',
    })).toThrow(/endpoint\.query\.api_key/i);
  });

  it('rejects endpoint userinfo secrets at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_endpoint_userinfo',
      label: 'Vendor Secret Endpoint Userinfo',
      endpoint: 'https://user:secret@supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
    })).toThrow(/endpoint\.username|endpoint\.password/i);
  });

  it('rejects decimal runtime limits instead of silently flooring them', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_decimal_limit',
      label: 'Vendor Decimal Limit',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        body: {
          per_page: 0.5,
        },
      },
      filters: {
        maxItems: 1.5,
      },
    })).toThrow(/จำนวนเต็ม/);
  });

  it('rejects reserved upstream-routing headers instead of forwarding them upstream', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_reserved_header',
      label: 'Vendor Reserved Header',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        headers: {
          Host: 'internal.example.local',
        },
      },
    })).toThrow(/request\.headers\.Host/i);
  });

  it('rejects malformed request header names instead of misclassifying them as upstream failures', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_bad_header',
      label: 'Vendor Bad Header',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        headers: {
          'Bad Header': 'value',
        },
      },
    })).toThrow(/header ที่ถูกต้อง/i);
  });

  it('rejects credential-bearing request headers at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_header',
      label: 'Vendor Secret Header',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        headers: {
          'x-api-key': 'secret',
        },
      },
    })).toThrow(/request\.headers\.x-api-key/i);
  });

  it('rejects credential-bearing request query params at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_query',
      label: 'Vendor Secret Query',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        method: 'GET',
        query: {
          access_token: 'secret',
        },
      },
    })).toThrow(/request\.query\.access_token/i);
  });

  it('rejects credential-bearing request body params at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_body',
      label: 'Vendor Secret Body',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        body: {
          api_key: 'secret',
        },
      },
    })).toThrow(/request\.body\.api_key/i);
  });

  it('rejects top-level credential fields at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_top_level',
      label: 'Vendor Secret Top Level',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      api_key: 'secret',
    })).toThrow(/config\.api_key/i);
  });

  it('rejects password-shaped fields at the ingestion boundary', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_secret_password',
      label: 'Vendor Secret Password',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        body: {
          password: 'secret',
        },
      },
    })).toThrow(/request\.body\.password/i);
  });

  it('rejects malformed active values instead of treating them as enabled', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_bad_active',
      label: 'Vendor Bad Active',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      active: 'false',
    })).toThrow(/true หรือ false/i);
  });

  it('rejects unsupported HTTP verbs for the proxy server', () => {
    expect(() => validateSupplierSyncSource({
      key: 'vendor_delete',
      label: 'Vendor Delete',
      endpoint: 'https://supplier.example.com/search',
      adapter: 'typesense_product_search_v1',
      request: {
        method: 'DELETE',
      },
    })).toThrow(/GET|POST/i);
  });

  it('rejects source hostnames that resolve to private addresses before fetching upstream data', async () => {
    await expect(syncSupplierSources({
      sources: [
        {
          key: 'vendor_private_dns',
          label: 'Vendor Private DNS',
          endpoint: 'https://supplier.example.com/search',
          adapter: 'typesense_product_search_v1',
        },
      ],
      fetchImpl: vi.fn(),
      lookupImpl: vi.fn().mockResolvedValue([
        { address: 'fd00::1', family: 6 },
      ]),
    })).rejects.toThrow(/private IP/i);
  });

  it('rejects duplicate normalized source keys before aggregating sync results', async () => {
    await expect(syncSupplierSources({
      sources: [
        {
          key: 'Vendor A',
          label: 'Vendor A',
          endpoint: 'https://supplier-a.example.com/search',
          adapter: 'typesense_product_search_v1',
        },
        {
          key: 'vendor_a',
          label: 'Vendor A Duplicate',
          endpoint: 'https://supplier-b.example.com/search',
          adapter: 'typesense_product_search_v1',
        },
      ],
      fetchImpl: vi.fn(),
      lookupImpl: vi.fn().mockResolvedValue(createPublicLookupResult()),
    })).rejects.toThrow(/key ซ้ำ/i);
  });

  it('tags upstream supplier error payloads as 502 even when the message mentions parse or config words', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: vi.fn().mockResolvedValue({
        message: 'upstream parse error from supplier',
      }),
    });

    await expect(syncSupplierSources({
      sources: [
        {
          key: 'vendor_error_payload',
          label: 'Vendor Error Payload',
          endpoint: 'https://supplier.example.com/search',
          adapter: 'typesense_product_search_v1',
        },
      ],
      fetchImpl: fetchMock,
      lookupImpl: vi.fn().mockResolvedValue(createPublicLookupResult()),
    })).rejects.toMatchObject({
      message: 'upstream parse error from supplier',
      statusCode: 502,
    });
  });
});