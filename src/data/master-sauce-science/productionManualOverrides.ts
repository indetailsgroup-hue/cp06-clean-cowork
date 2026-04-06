import type {
  BranchMenuManual,
  ProductionManualModule,
  ProductionManualPrinciple,
} from './productionManualData';

export interface ProductionManualBundle {
  principles: ProductionManualPrinciple[];
  modules: ProductionManualModule[];
  branchMenus: BranchMenuManual[];
}

export const PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY = 'thai-curry-production-manual-overrides';

function cloneBundle(bundle: ProductionManualBundle): ProductionManualBundle {
  return JSON.parse(JSON.stringify(bundle)) as ProductionManualBundle;
}

function mergeById<T extends { id: string }>(fallbackItems: T[], overrideItems: T[] | undefined) {
  const overrideMap = new Map((overrideItems ?? []).map((item) => [item.id, item]));
  return fallbackItems.map((item) => ({
    ...item,
    ...(overrideMap.get(item.id) ?? {}),
  }));
}

function isBundleRecord(value: unknown): value is Record<string, ProductionManualBundle> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function loadProductionManualOverrideMap(): Record<string, ProductionManualBundle> {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const storedValue = window.localStorage.getItem(PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY);
    if (!storedValue) {
      return {};
    }

    const parsedValue = JSON.parse(storedValue) as unknown;
    return isBundleRecord(parsedValue) ? parsedValue : {};
  } catch {
    return {};
  }
}

export function loadProductionManualBundle(key: string, fallbackBundle: ProductionManualBundle): ProductionManualBundle {
  const overrideMap = loadProductionManualOverrideMap();
  const overrideBundle = overrideMap[key];

  if (!overrideBundle) {
    return cloneBundle(fallbackBundle);
  }

  return cloneBundle({
    principles: mergeById(fallbackBundle.principles, overrideBundle.principles),
    modules: mergeById(fallbackBundle.modules, overrideBundle.modules),
    branchMenus: mergeById(fallbackBundle.branchMenus, overrideBundle.branchMenus),
  });
}

export function persistProductionManualBundle(key: string, bundle: ProductionManualBundle) {
  if (typeof window === 'undefined') {
    return;
  }

  const overrideMap = loadProductionManualOverrideMap();
  overrideMap[key] = cloneBundle(bundle);
  window.localStorage.setItem(PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY, JSON.stringify(overrideMap));
}