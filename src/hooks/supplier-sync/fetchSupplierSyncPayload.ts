import type { SupplierSyncAudit, SupplierSyncItem, SupplierSyncResponse } from '../../types';

type SupplierSyncPayload = {
  supplierItems: SupplierSyncItem[];
  audit: SupplierSyncAudit;
};

export async function fetchSupplierSyncPayload(): Promise<SupplierSyncPayload> {
  const response = await fetch('/supplier-api/api/sync-all', { method: 'POST' });
  const payload = await response.json() as SupplierSyncResponse;

  if (!response.ok || !payload?.success || !payload?.data) {
    throw new Error(payload?.error || payload?.message || 'ไม่สามารถดึงข้อมูลผู้จำหน่ายได้');
  }

  const supplierItems = Object.values(payload.data).flat();
  const uniqueSkuCount = new Set(supplierItems.map((item) => (item.supplier_sku || '').trim()).filter(Boolean)).size;

  return {
    supplierItems,
    audit: {
      makroFound: Number(payload.audit?.makroFoundTotal || supplierItems.length),
      pulled: Number(payload.audit?.pulledTotal || supplierItems.length),
      pulledUnique: Number(payload.audit?.pulledUniqueSku || uniqueSkuCount),
    },
  };
}