import { describe, expect, it } from 'vitest';
import type { SupplierSyncSourceRowState } from '../../../hooks/supplier-sync/sourceConfigs';
import {
  createSupplierSyncSourceDraftFromRow,
  serializeSupplierSyncSourceDraft,
  validateSupplierSyncSourceDraft,
} from './supplierSyncSourcesManagerState';

describe('supplierSyncSourcesManagerState', () => {
  it('serializes managed draft fields into a config row while preserving advanced overrides', () => {
    const result = serializeSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'GET',
      searchQuery: 'ไก่',
      pageSize: '25',
      maxItems: '20',
      includeTitleKeywords: 'ไก่, ปลา',
      includeCategoryKeywords: 'meat, seafood',
      excludeCategoryKeywords: 'office',
      advancedJson: JSON.stringify({
        request: {
          headers: {
            'accept-language': 'th-TH',
          },
          query: {
            page: 1,
          },
        },
        filters: {
          excludeTitleKeywords: ['โปรโมชั่น'],
        },
      }),
      isActive: false,
    });

    expect(result.originalCategory).toBeNull();
    expect(result.nextRow.category).toBe('supplier_sync_source:acme_feed');
    expect(JSON.parse(result.nextRow.value)).toEqual({
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      active: false,
      request: {
        headers: {
          'accept-language': 'th-TH',
        },
        query: {
          page: 1,
          q: 'ไก่',
          limit: 25,
        },
        method: 'GET',
      },
      filters: {
        excludeTitleKeywords: ['โปรโมชั่น'],
        includeTitleKeywords: ['ไก่', 'ปลา'],
        includeCategoryKeywords: ['meat', 'seafood'],
        excludeCategoryKeywords: ['office'],
        maxItems: 20,
      },
    });
  });

  it('builds an editable draft from a saved supplier source row', () => {
    const rowState: SupplierSyncSourceRowState = {
      row: {
        category: 'supplier_sync_source:acme_feed',
        value: JSON.stringify({
          label: 'Acme Feed',
          endpoint: 'https://supplier.example.com/search',
          active: true,
          request: {
            method: 'POST',
            body: {
              q: 'ไก่',
              per_page: 10,
            },
            headers: {
              'accept-language': 'th-TH',
            },
          },
          filters: {
            includeTitleKeywords: ['ไก่'],
            maxItems: 8,
            excludeTitleKeywords: ['โปรโมชั่น'],
          },
        }),
      },
      source: {
        key: 'acme_feed',
        label: 'Acme Feed',
        endpoint: 'https://supplier.example.com/search',
        adapter: 'typesense_product_search_v1',
        active: true,
        request: {
          method: 'POST',
          body: {
            q: 'ไก่',
            per_page: 10,
          },
          headers: {
            'x-api-key': 'secret',
          },
        },
        filters: {
          includeTitleKeywords: ['ไก่'],
          maxItems: 8,
          excludeTitleKeywords: ['โปรโมชั่น'],
        },
      },
      error: null,
    };

    const draft = createSupplierSyncSourceDraftFromRow(rowState);

    expect(draft.originalCategory).toBe('supplier_sync_source:acme_feed');
    expect(draft.sourceKey).toBe('acme_feed');
    expect(draft.searchQuery).toBe('ไก่');
    expect(draft.pageSize).toBe('10');
    expect(draft.maxItems).toBe('8');
    expect(draft.includeTitleKeywords).toBe('ไก่');
    expect(draft.advancedJson).toContain('accept-language');
    expect(draft.advancedJson).toContain('excludeTitleKeywords');
    expect(draft.advancedJson).not.toContain('Acme Feed');
  });

  it('drops stale request bodies when serializing a GET draft', () => {
    const result = serializeSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'GET',
      searchQuery: 'ปลา',
      pageSize: '15',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          body: {
            stale: true,
          },
          query: {
            page: 2,
          },
        },
      }),
      isActive: true,
    });

    expect(JSON.parse(result.nextRow.value)).toEqual({
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      active: true,
      request: {
        method: 'GET',
        query: {
          page: 2,
          q: 'ปลา',
          limit: 15,
        },
      },
    });
  });

  it('strips top-level key overrides from advanced JSON before saving', () => {
    const result = serializeSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        key: '__proto__',
        request: {
          headers: {
            'accept-language': 'th-TH',
          },
        },
      }),
      isActive: true,
    });

    expect(JSON.parse(result.nextRow.value)).toEqual({
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      active: true,
      request: {
        method: 'POST',
        headers: {
          'accept-language': 'th-TH',
        },
      },
    });
  });

  it('does not preserve a stale GET request body inside advanced JSON when editing saved rows', () => {
    const rowState: SupplierSyncSourceRowState = {
      row: {
        category: 'supplier_sync_source:acme_feed',
        value: JSON.stringify({
          label: 'Acme Feed',
          endpoint: 'https://supplier.example.com/search',
          request: {
            method: 'GET',
            query: {
              q: 'ปลา',
              limit: 10,
              page: 2,
            },
            body: {
              q: 'legacy',
              per_page: 8,
              stale: true,
            },
          },
        }),
      },
      source: {
        key: 'acme_feed',
        label: 'Acme Feed',
        endpoint: 'https://supplier.example.com/search',
        adapter: 'typesense_product_search_v1',
        active: true,
        request: {
          method: 'GET',
          query: {
            q: 'ปลา',
            limit: 10,
            page: 2,
          },
        },
      },
      error: null,
    };

    const draft = createSupplierSyncSourceDraftFromRow(rowState);

    expect(draft.advancedJson).toContain('page');
    expect(draft.advancedJson).not.toContain('stale');
    expect(draft.advancedJson).not.toContain('per_page');
  });

  it('preserves raw JSON details when loading a duplicate invalid row for repair', () => {
    const rowState: SupplierSyncSourceRowState = {
      row: {
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A Duplicate',
          endpoint: 'https://supplier.example.com/search',
          request: {
            method: 'GET',
            query: {
              q: 'ปลา',
              limit: 12,
            },
          },
        }),
      },
      source: null,
      error: 'supplier source key ซ้ำกัน: vendor_a',
    };

    const draft = createSupplierSyncSourceDraftFromRow(rowState);

    expect(draft.label).toBe('Vendor A Duplicate');
    expect(draft.endpoint).toBe('https://supplier.example.com/search');
    expect(draft.method).toBe('GET');
    expect(draft.searchQuery).toBe('ปลา');
    expect(draft.pageSize).toBe('12');
    expect(draft.isActive).toBe(true);
    expect(draft.advancedJson).toContain('Vendor A Duplicate');
    expect(draft.advancedJson).toContain('https://supplier.example.com/search');
  });

  it('preserves a disabled raw state when loading an invalid row for repair', () => {
    const rowState: SupplierSyncSourceRowState = {
      row: {
        category: 'supplier_sync_source:vendor_disabled',
        value: JSON.stringify({
          label: 'Disabled Vendor',
          endpoint: 'https://supplier.example.com/search',
          active: false,
        }),
      },
      source: null,
      error: 'supplier source key ซ้ำกัน: vendor_disabled',
    };

    const draft = createSupplierSyncSourceDraftFromRow(rowState);

    expect(draft.isActive).toBe(false);
    expect(JSON.parse(draft.advancedJson)).toEqual(expect.objectContaining({ active: false }));
  });

  it('normalizes the editable source key when loading a legacy row with leading whitespace', () => {
    const rowState: SupplierSyncSourceRowState = {
      row: {
        category: '  supplier_sync_source:Vendor A',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
        }),
      },
      source: null,
      error: 'supplier source key ซ้ำกัน: vendor_a',
    };

    const draft = createSupplierSyncSourceDraftFromRow(rowState);

    expect(draft.sourceKey).toBe('vendor_a');
  });

  it('rejects decimal page size and max items values before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '0.1',
      maxItems: '1.5',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: '',
      isActive: true,
    })).toMatch(/จำนวนเต็ม/);
  });

  it('rejects decimal limit aliases from advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'GET',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          query: {
            pageSize: 0.5,
          },
        },
      }),
      isActive: true,
    })).toMatch(/จำนวนเต็ม/);
  });

  it('rejects reserved upstream-routing headers in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          headers: {
            Host: 'internal.example.local',
          },
        },
      }),
      isActive: true,
    })).toMatch(/request\.headers\.Host/i);
  });

  it('rejects malformed request header names in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          headers: {
            'Bad Header': 'value',
          },
        },
      }),
      isActive: true,
    })).toMatch(/header ที่ถูกต้อง/i);
  });

  it('rejects credential-bearing request headers in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          headers: {
            'x-api-key': 'secret',
          },
        },
      }),
      isActive: true,
    })).toMatch(/request\.headers\.x-api-key/i);
  });

  it('rejects credential-bearing request query params in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'GET',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          query: {
            access_token: 'secret',
          },
        },
      }),
      isActive: true,
    })).toMatch(/request\.query\.access_token/i);
  });

  it('rejects top-level credential fields in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        api_key: 'secret',
      }),
      isActive: true,
    })).toMatch(/config\.api_key/i);
  });

  it('rejects password-shaped fields in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          body: {
            password: 'secret',
          },
        },
      }),
      isActive: true,
    })).toMatch(/request\.body\.password/i);
  });

  it('rejects unsupported adapters in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        adapter: 'csv_feed_v1',
      }),
      isActive: true,
    })).toMatch(/adapter/i);
  });

  it('rejects malformed active values in advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        active: 'false',
      }),
      isActive: true,
    })).toMatch(/true หรือ false/i);
  });

  it('keeps the basic page size authoritative over stale advanced limit aliases', () => {
    const result = serializeSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: 'ไก่',
      pageSize: '12',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: JSON.stringify({
        request: {
          query: {
            page: 2,
            pageSize: 99,
          },
          body: {
            perPage: 44,
            size: 33,
          },
        },
      }),
      isActive: true,
    });

    expect(JSON.parse(result.nextRow.value)).toEqual({
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      active: true,
      request: {
        method: 'POST',
        query: {
          page: 2,
        },
        body: {
          q: 'ไก่',
          per_page: 12,
        },
      },
    });
  });

  it('validates malformed advanced JSON before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: '{invalid',
      isActive: true,
    })).toMatch(/JSON/);
  });

  it('rejects insecure http endpoints before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'http://supplier.example.com/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: '',
      isActive: true,
    })).toMatch(/https:\/\//);
  });

  it('rejects private-host endpoints before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://catalog.internal.local/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: '',
      isActive: true,
    })).toMatch(/public hostname/i);
  });

  it('rejects private IPv6 endpoints before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://[fd00::1]/search',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: '',
      isActive: true,
    })).toMatch(/public hostname/i);
  });

  it('rejects endpoint query secrets before save', () => {
    expect(validateSupplierSyncSourceDraft({
      originalCategory: null,
      sourceKey: 'acme_feed',
      label: 'Acme Feed',
      endpoint: 'https://supplier.example.com/search?api_key=secret',
      method: 'POST',
      searchQuery: '',
      pageSize: '',
      maxItems: '',
      includeTitleKeywords: '',
      includeCategoryKeywords: '',
      excludeCategoryKeywords: '',
      advancedJson: '',
      isActive: true,
    })).toMatch(/endpoint\.query\.api_key/i);
  });
});