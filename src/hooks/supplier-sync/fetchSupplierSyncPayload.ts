import type {
  ConfigRow,
  SupplierSyncAudit,
  SupplierSyncAuditSourceSummary,
  SupplierSyncItem,
  SupplierSyncResponse,
  SupplierSyncSourceConfig,
} from '../../types';
import { parseSupplierSyncSources } from './sourceConfigs';

type SupplierSyncPayload = {
  supplierItems: SupplierSyncItem[];
  audit: SupplierSyncAudit;
};

type FetchSupplierSyncPayloadArgs = {
  configRows: ConfigRow[];
  signal?: AbortSignal;
};

type FetchSupplierSyncPayloadFromSourcesArgs = {
  sources: SupplierSyncSourceConfig[];
  signal?: AbortSignal;
};

export async function fetchSupplierSyncPayloadFromSources({
  sources,
  signal,
}: FetchSupplierSyncPayloadFromSourcesArgs): Promise<SupplierSyncPayload> {
  if (sources.length === 0) {
    throw new Error('ยังไม่มี active supplier source ที่ใช้งานได้ กรุณาเปิดใช้งาน source หรือแก้ config ที่ parse ไม่ผ่านก่อน sync');
  }

  const response = await fetch('/supplier-api/api/sync-all', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sources }),
    signal,
  });
  const payload = await response.json() as SupplierSyncResponse;

  if (!response.ok || !payload?.success || !payload?.data) {
    throw new Error(
      payload?.error
      || payload?.message
      || 'ไม่สามารถดึงข้อมูลผู้จำหน่ายได้ กรุณาเปิด supplier sync server และตรวจ config source',
    );
  }

  const supplierItems = Object.values(payload.data).flat();
  const uniqueSkuCount = new Set(supplierItems.map((item) => (item.supplier_sku || '').trim()).filter(Boolean)).size;
  const auditSources: SupplierSyncAuditSourceSummary[] = Array.isArray(payload.audit?.sources)
    ? payload.audit.sources.map((source) => ({
      key: String(source.key || ''),
      label: String(source.label || source.key || ''),
      found: Number(source.found || 0),
      pulled: Number(source.pulled || 0),
      pulledUnique: Number(source.pulledUnique || 0),
    }))
    : sources.map((source) => ({
      key: source.key,
      label: source.label,
      found: 0,
      pulled: 0,
      pulledUnique: 0,
    }));
  const sourceLabels = payload.audit?.sourceLabels || auditSources.map((source) => source.label);

  return {
    supplierItems,
    audit: {
      sourceCount: Number(payload.audit?.sourceCount || sourceLabels.length),
      sourceLabels,
      totalFound: Number(payload.audit?.totalFound ?? payload.audit?.makroFoundTotal ?? supplierItems.length),
      pulled: Number(payload.audit?.pulledTotal || supplierItems.length),
      pulledUnique: Number(payload.audit?.pulledUniqueSku || uniqueSkuCount),
      sources: auditSources,
    },
  };
}

export async function fetchSupplierSyncPayload({
  configRows,
  signal,
}: FetchSupplierSyncPayloadArgs): Promise<SupplierSyncPayload> {
  return fetchSupplierSyncPayloadFromSources({
    sources: parseSupplierSyncSources(configRows),
    signal,
  });
}