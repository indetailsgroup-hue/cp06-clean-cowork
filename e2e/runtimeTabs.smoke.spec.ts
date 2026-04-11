import { expect, test, type Page } from '@playwright/test';

type SupplierSyncRequestSource = {
  key?: string;
  label?: string;
};

type SupplierSyncRequestBody = {
  sources?: SupplierSyncRequestSource[];
};

function getFirstRequestedSource(body: SupplierSyncRequestBody | null): Required<Pick<SupplierSyncRequestSource, 'key' | 'label'>> {
  const source = body?.sources?.[0];
  const key = typeof source?.key === 'string' && source.key.trim().length > 0
    ? source.key.trim()
    : 'mock_supplier_feed';
  const label = typeof source?.label === 'string' && source.label.trim().length > 0
    ? source.label.trim()
    : key;

  return { key, label };
}

function buildSupplierSyncPayload(sourceKey: string, sourceLabel: string) {
  const isConfigPreview = sourceKey === 'e2e_feed';
  const itemName = isConfigPreview ? 'E2E Preview Galangal' : 'E2E Sync Chicken Breast';
  const sku = isConfigPreview ? 'E2E-PREVIEW-001' : 'E2E-SYNC-001';

  return {
    success: true,
    data: {
      [sourceKey]: [
        {
          ingredient_id: isConfigPreview ? 'preview-1' : 'sync-1',
          supplier_sku: sku,
          name: itemName,
          unit: 'kg',
          ap_price: isConfigPreview ? 84 : 129,
          taxonomy: {
            l3: isConfigPreview ? 'Produce / Roots and Rhizomes' : 'Poultry / Fresh Poultry',
          },
          source_key: sourceKey,
          source_name: sourceLabel,
        },
      ],
    },
    audit: {
      sourceCount: 1,
      sourceLabels: [sourceLabel],
      totalFound: isConfigPreview ? 8 : 24,
      pulledTotal: 1,
      pulledUniqueSku: 1,
      sources: [
        {
          key: sourceKey,
          label: sourceLabel,
          found: isConfigPreview ? 8 : 24,
          pulled: 1,
          pulledUnique: 1,
        },
      ],
    },
  };
}

async function openTab(page: Page, tabLabel: string | RegExp, expectedHeading: string | RegExp) {
  await page.getByRole('button', { name: tabLabel }).click();
  await expect(page.getByRole('heading', { name: expectedHeading })).toBeVisible();
}

test.describe('Runtime tab browser smoke', () => {
  test('navigates special tabs and exercises supplier sync browser flows', async ({ page }) => {
    await page.route('**/supplier-api/api/sync-all', async (route) => {
      const postData = route.request().postData();
      const requestBody = postData ? JSON.parse(postData) as SupplierSyncRequestBody : null;
      const source = getFirstRequestedSource(requestBody);

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildSupplierSyncPayload(source.key, source.label)),
      });
    });

    await page.goto('/');

    await expect(page.getByRole('button', { name: /Supplier Compliance & COA/i })).toBeVisible();

    await openTab(page, /Supplier Compliance & COA/i, /Current governance guardrails/i);
    await openTab(page, /Digital Labels & QR/i, /Released labels \+ guarded status transitions/i);
    await openTab(page, /Environmental Checks/i, /Environmental checks \+ hygiene evidence/i);
    await openTab(page, /Cross-trigger CAPA Queue/i, /Cross-trigger CAPA queue/i);

    await page.getByRole('button', { name: 'ฐานข้อมูลวัตถุดิบ' }).click();
    await expect(page.getByRole('heading', { name: 'สถาปัตยกรรมข้อมูลและมาตรฐานอนุกรมวิธาน' })).toBeVisible();
    await page.getByRole('button', { name: /Sync ผู้จำหน่าย/i }).click();
    await expect(page.getByText(/Sync สำเร็จ:/i)).toBeVisible();
    await expect(page.getByText(/Taxonomy authority: Runtime source/i).first()).toBeVisible();

    await openTab(page, 'ตั้งค่าระบบ (Config)', /จัดการ supplier sync sources/i);
  await expect(page.getByText('Source editor')).toBeVisible();

    await page.getByLabel('Source key').fill('e2e_feed');
    await page.getByLabel('Display label').fill('E2E Feed');
    await page.getByLabel('Endpoint URL').fill('https://supplier.example.com/search');
    await page.getByLabel('Search query default').fill('ข่า');

    await page.getByRole('button', { name: 'ทดสอบ endpoint' }).click();
    await expect(page.getByText(/Sample normalized items/i)).toBeVisible();
    await expect(page.getByText('E2E Preview Galangal')).toBeVisible();
  });
});