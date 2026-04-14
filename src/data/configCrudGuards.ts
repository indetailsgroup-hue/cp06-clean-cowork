import type { ConfigRow } from '../types';
import { isSupplierSyncSourceCategory } from '../hooks/supplier-sync/sourceConfigs';

export const SUPPLIER_SYNC_SOURCE_CONFIG_GUARD_MESSAGE = 'supplier sync source rows ต้องจัดการผ่าน Supplier Sync Sources manager เท่านั้น';

export function getConfigCrudConstraint(category: unknown): string | null {
  const normalizedCategory = String(category || '').trim();

  if (!normalizedCategory) {
    return null;
  }

  return isSupplierSyncSourceCategory(normalizedCategory)
    ? SUPPLIER_SYNC_SOURCE_CONFIG_GUARD_MESSAGE
    : null;
}

export function filterGenericConfigRows(configRows: ConfigRow[]): ConfigRow[] {
  return configRows.filter((row) => getConfigCrudConstraint(row.category) === null);
}