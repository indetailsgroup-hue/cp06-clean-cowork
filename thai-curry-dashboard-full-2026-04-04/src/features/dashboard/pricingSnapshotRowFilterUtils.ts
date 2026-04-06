import { getApprovalStatusLabel } from '../../lib/pricing';
import type { PricingExportRow } from '../../lib/pricing';
import type { SnapshotFilter } from './pricingSnapshotPresetTypes';

export function filterPricingSnapshotRows({
  filter,
  query,
  rows,
}: {
  filter: SnapshotFilter;
  query: string;
  rows: PricingExportRow[];
}): PricingExportRow[] {
  const normalizedQuery = query.trim().toLowerCase();

  return rows.filter((row) => {
    const matchesQuery =
      normalizedQuery.length === 0
      || row.cpId.toLowerCase().includes(normalizedQuery)
      || row.nameTh.toLowerCase().includes(normalizedQuery)
      || (row.latestActivity ?? '').toLowerCase().includes(normalizedQuery)
      || getApprovalStatusLabel(row.approvalStatus).toLowerCase().includes(normalizedQuery);

    if (filter === 'ready') {
      return row.isReady && matchesQuery;
    }

    if (filter === 'missing') {
      return !row.isReady && matchesQuery;
    }

    if (filter === 'risk') {
      return row.calculatedGp !== null && row.calculatedGp < 62 && matchesQuery;
    }

    return matchesQuery;
  });
}