import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SupplierSyncSourcesManager } from './SupplierSyncSourcesManager';

describe('SupplierSyncSourcesManager', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the fallback notice when no supplier sources are saved', () => {
    render(
      <SupplierSyncSourcesManager
        configRows={[]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    expect(screen.getByText('ยังไม่มี saved supplier source')).not.toBeNull();
    expect(screen.getByText(/fallback ไปใช้ Makro Search API/i)).not.toBeNull();
  });

  it('loads the first saved supplier source into the editor automatically', () => {
    render(
      <SupplierSyncSourcesManager
        configRows={[
          {
            category: 'supplier_sync_source:makro_search_api',
            value: JSON.stringify({
              label: 'Makro Search API',
              endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
              request: {
                method: 'POST',
                body: {
                  q: 'ไก่',
                  per_page: 50,
                },
              },
            }),
          },
        ]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    expect(screen.getByDisplayValue('makro_search_api')).not.toBeNull();
    expect(screen.getByDisplayValue('Makro Search API')).not.toBeNull();
    expect(screen.getByDisplayValue('https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search')).not.toBeNull();
    expect(screen.getByText(/โหลด Makro Search API เข้าฟอร์มแล้ว/i)).not.toBeNull();
  });

  it('auto-loads the first saved source when rows appear after the initial empty render', async () => {
    const { rerender } = render(
      <SupplierSyncSourcesManager
        configRows={[]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    rerender(
      <SupplierSyncSourcesManager
        configRows={[
          {
            category: 'supplier_sync_source:makro_search_api',
            value: JSON.stringify({
              label: 'Makro Search API',
              endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
            }),
          },
        ]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    expect(await screen.findByDisplayValue('makro_search_api')).not.toBeNull();
    expect(screen.getByText(/โหลด Makro Search API เข้าฟอร์มแล้ว/i)).not.toBeNull();
  });

  it('stays in explicit add-new mode after reset instead of auto-reloading the saved source', async () => {
    const user = userEvent.setup();

    render(
      <SupplierSyncSourcesManager
        configRows={[
          {
            category: 'supplier_sync_source:makro_search_api',
            value: JSON.stringify({
              label: 'Makro Search API',
              endpoint: 'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
            }),
          },
        ]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ล้างฟอร์ม' }));

    expect(screen.getByText(/ช่องที่เห็นจะเป็นเพียงตัวอย่าง placeholder/i)).not.toBeNull();
    expect(screen.queryByText(/โหลด Makro Search API เข้าฟอร์มแล้ว/i)).toBeNull();
  });

  it('submits a new supplier source through the editor form', async () => {
    const user = userEvent.setup();
    const onUpsertSupplierSyncSource = vi.fn();

    render(
      <SupplierSyncSourcesManager
        configRows={[]}
        onUpsertSupplierSyncSource={onUpsertSupplierSyncSource}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Source key'), 'acme feed');
    await user.type(screen.getByLabelText('Display label'), 'Acme Feed');
    await user.type(screen.getByLabelText('Endpoint URL'), 'https://supplier.example.com/search');
    await user.type(screen.getByLabelText('Search query default'), 'ไก่');
    await user.type(screen.getByLabelText('Page size / limit'), '12');
    await user.type(screen.getByLabelText('Max normalized items'), '10');
    await user.type(screen.getByLabelText('Include title keywords'), 'ไก่, ปลา');
    await user.click(screen.getByRole('button', { name: 'เพิ่ม supplier source' }));

    expect(onUpsertSupplierSyncSource).toHaveBeenCalledTimes(1);
    expect(onUpsertSupplierSyncSource).toHaveBeenCalledWith({
      originalCategory: null,
      nextRow: {
        category: 'supplier_sync_source:acme_feed',
        value: JSON.stringify({
          label: 'Acme Feed',
          endpoint: 'https://supplier.example.com/search',
          active: true,
          request: {
            method: 'POST',
            body: {
              q: 'ไก่',
              per_page: 12,
            },
          },
          filters: {
            includeTitleKeywords: ['ไก่', 'ปลา'],
            maxItems: 10,
          },
        }),
      },
    });
    expect(screen.getByText('เพิ่ม supplier source แล้ว')).not.toBeNull();
  });

  it('previews normalized supplier items from the current draft before save', async () => {
    const user = userEvent.setup();

    fetchMock.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          acme_feed: [
            {
              ingredient_id: '1',
              supplier_sku: 'ACME-001',
              name: 'อกไก่สด',
              unit: 'kg',
              ap_price: 129,
              taxonomy: {
                l3: 'Poultry / Fresh Poultry',
              },
              source_key: 'acme_feed',
              source_name: 'Acme Feed',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Acme Feed'],
          totalFound: 24,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'acme_feed',
              label: 'Acme Feed',
              found: 24,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }),
    });

    render(
      <SupplierSyncSourcesManager
        configRows={[]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Source key'), 'acme feed');
    await user.type(screen.getByLabelText('Display label'), 'Acme Feed');
    await user.type(screen.getByLabelText('Endpoint URL'), 'https://supplier.example.com/search');
    await user.type(screen.getByLabelText('Search query default'), 'ไก่');
    await user.type(screen.getByLabelText('Page size / limit'), '8');
    await user.click(screen.getByRole('button', { name: 'ทดสอบ endpoint' }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/supplier-api/api/sync-all', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }));
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      sources: [
        expect.objectContaining({
          key: 'acme_feed',
          label: 'Acme Feed',
          active: true,
          request: expect.objectContaining({
            method: 'POST',
            body: expect.objectContaining({
              q: 'ไก่',
              per_page: 8,
            }),
          }),
        }),
      ],
    });
    expect(screen.getByText('Sample normalized items')).not.toBeNull();
    expect(screen.getByText('อกไก่สด')).not.toBeNull();
    expect(screen.getByText(/SKU ACME-001/i)).not.toBeNull();
    expect(screen.getByText('24')).not.toBeNull();
  });

  it('tests a saved supplier source directly from the registry list', async () => {
    const user = userEvent.setup();

    fetchMock.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          makro_feed: [
            {
              ingredient_id: '1',
              supplier_sku: 'MK-001',
              name: 'หมูสันนอก',
              unit: 'kg',
              ap_price: 189,
              taxonomy: {
                l3: 'Meat / Pork',
              },
              source_key: 'makro_feed',
              source_name: 'Makro Feed',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Makro Feed'],
          totalFound: 10,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'makro_feed',
              label: 'Makro Feed',
              found: 10,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }),
    });

    render(
      <SupplierSyncSourcesManager
        configRows={[
          {
            category: 'supplier_sync_source:makro_feed',
            value: JSON.stringify({
              label: 'Makro Feed',
              endpoint: 'https://supplier.example.com/search',
              active: false,
            }),
          },
        ]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ทดสอบ source' }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      sources: [
        expect.objectContaining({
          key: 'makro_feed',
          label: 'Makro Feed',
          active: true,
        }),
      ],
    });
    expect(screen.getByText('Preview ล่าสุดจาก Makro Feed')).not.toBeNull();
    expect(screen.getByText('หมูสันนอก')).not.toBeNull();
  });

  it('keeps the newest preview result when an earlier preview resolves later', async () => {
    const user = userEvent.setup();

    let resolveFirstPreview: ((value: unknown) => void) | null = null;
    let resolveSecondPreview: ((value: unknown) => void) | null = null;

    fetchMock
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveFirstPreview = resolve;
      }))
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveSecondPreview = resolve;
      }));

    render(
      <SupplierSyncSourcesManager
        configRows={[]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Source key'), 'acme feed');
    await user.type(screen.getByLabelText('Display label'), 'Acme Feed');
    await user.type(screen.getByLabelText('Endpoint URL'), 'https://supplier.example.com/search');
    await user.type(screen.getByLabelText('Search query default'), 'ปลา');
    await user.click(screen.getByRole('button', { name: 'ทดสอบ endpoint' }));

    const firstSignal = fetchMock.mock.calls[0]?.[1]?.signal as AbortSignal;

    await user.clear(screen.getByLabelText('Search query default'));
    await user.type(screen.getByLabelText('Search query default'), 'หมู');
    await user.click(screen.getByRole('button', { name: 'ทดสอบ endpoint' }));

    expect(firstSignal.aborted).toBe(true);

    resolveSecondPreview?.({
      ok: true,
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          acme_feed: [
            {
              ingredient_id: '2',
              supplier_sku: 'ACME-002',
              name: 'หมูสันนอก',
              unit: 'kg',
              ap_price: 189,
              taxonomy: {
                l3: 'Meat / Pork',
              },
              source_key: 'acme_feed',
              source_name: 'Acme Feed',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Acme Feed'],
          totalFound: 8,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'acme_feed',
              label: 'Acme Feed',
              found: 8,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }),
    });

    expect(await screen.findByText('หมูสันนอก')).not.toBeNull();

    resolveFirstPreview?.({
      ok: true,
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          acme_feed: [
            {
              ingredient_id: '1',
              supplier_sku: 'ACME-001',
              name: 'ปลาแซลมอนสด',
              unit: 'kg',
              ap_price: 259,
              taxonomy: {
                l3: 'Seafood / Fish',
              },
              source_key: 'acme_feed',
              source_name: 'Acme Feed',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Acme Feed'],
          totalFound: 12,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'acme_feed',
              label: 'Acme Feed',
              found: 12,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }),
    });

    expect(screen.getByText('หมูสันนอก')).not.toBeNull();
    expect(screen.queryByText('ปลาแซลมอนสด')).toBeNull();
  });

  it('clears stale preview results before showing an invalid preview attempt', async () => {
    const user = userEvent.setup();

    fetchMock.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          makro_feed: [
            {
              ingredient_id: '1',
              supplier_sku: 'MK-001',
              name: 'หมูสันนอก',
              unit: 'kg',
              ap_price: 189,
              taxonomy: {
                l3: 'Meat / Pork',
              },
              source_key: 'makro_feed',
              source_name: 'Makro Feed',
            },
          ],
        },
        audit: {
          sourceCount: 1,
          sourceLabels: ['Makro Feed'],
          totalFound: 10,
          pulledTotal: 1,
          pulledUniqueSku: 1,
          sources: [
            {
              key: 'makro_feed',
              label: 'Makro Feed',
              found: 10,
              pulled: 1,
              pulledUnique: 1,
            },
          ],
        },
      }),
    });

    render(
      <SupplierSyncSourcesManager
        configRows={[
          {
            category: 'supplier_sync_source:makro_feed',
            value: JSON.stringify({
              label: 'Makro Feed',
              endpoint: 'https://supplier.example.com/search',
            }),
          },
          {
            category: 'supplier_sync_source:broken_row',
            value: '{invalid',
          },
        ]}
        onUpsertSupplierSyncSource={vi.fn()}
        onDeleteSupplierSyncSource={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ทดสอบ source' }));

    expect(await screen.findByText('หมูสันนอก')).not.toBeNull();

    await user.click(screen.getAllByRole('button', { name: 'แก้ไข source' })[1]!);
    await user.click(screen.getByRole('button', { name: 'ทดสอบ endpoint' }));

    expect(screen.queryByText('หมูสันนอก')).toBeNull();
    expect(screen.getAllByText(/endpoint ต้องเป็น URL ที่ถูกต้องและขึ้นต้นด้วย https:\/\//i).length).toBeGreaterThan(0);
  });
});