import {
  configData as initialConfigData,
  expenseData as initialExpenseData,
  inventoryData as initialInventoryData,
  masterSauceData as initialMasterSauceData,
  purchaseData as initialPurchaseData,
  salesRecordData as initialSalesRecordData,
} from './appConfig';
import {
  ingredientsData as initialIngredientsData,
  menuData as initialMenuData,
  recipeData as initialRecipeData,
} from './catalogData';
import {
  getIngredientTaxonomyRuntimeSource,
  getIngredientTaxonomyRuntimeSourceLabel,
} from './app-config/ingredientTaxonomyRuntime';
import type { AppDataCollections } from '../utils/appDataCrud';
import {
  alignIngredientRowsToRuntimeTaxonomy,
  normalizeLocalIngredient,
} from '../utils/ingredientCatalog';
import { sanitizeSupplierSyncSourceRows } from '../hooks/supplier-sync/sourceConfigs';

export const APP_COLLECTIONS_STORAGE_KEY = 'thai-curry-app-collections';
export const APP_COLLECTIONS_HISTORY_STORAGE_KEY = 'thai-curry-app-collections-history';
export const APP_COLLECTIONS_STORAGE_VERSION = 1;
export const APP_COLLECTIONS_HISTORY_LIMIT = 5;

type PersistedAppCollectionsState = {
  version: number;
  savedAt: string;
  collections: AppDataCollections;
  ingredientTaxonomyMetadata: AppCollectionsIngredientTaxonomyMetadata | null;
};

export type AppCollectionsSnapshot = PersistedAppCollectionsState;

export type AppCollectionsIngredientTaxonomyMetadata = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  runtimeSourceLabel: string;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export type AppCollectionsIngredientTaxonomyComparison = {
  tone: 'success' | 'warning' | 'info';
  summary: string;
  snapshotMetadata: AppCollectionsIngredientTaxonomyMetadata | null;
  currentMetadata: AppCollectionsIngredientTaxonomyMetadata;
};

export type AppCollectionsStorageSource = 'seed' | 'local-storage';

export type AppCollectionsStorageState = {
  source: AppCollectionsStorageSource;
  savedAt: string | null;
};

export type AppCollectionsHistoryEntrySource = 'manual' | 'pre-import' | 'pre-reset' | 'pre-restore';

export type AppCollectionsHistoryEntry = {
  id: string;
  label: string;
  source: AppCollectionsHistoryEntrySource;
  savedAt: string;
  snapshot: AppCollectionsSnapshot;
};

export type AppCollectionsHistorySaveResult = {
  entries: AppCollectionsHistoryEntry[];
  entry: AppCollectionsHistoryEntry | null;
  saved: boolean;
  reason: 'saved' | 'duplicate' | 'unavailable';
};

export type AppCollectionsHistoryRenameResult = {
  entries: AppCollectionsHistoryEntry[];
  entry: AppCollectionsHistoryEntry | null;
  renamed: boolean;
  reason: 'renamed' | 'unchanged' | 'invalid-label' | 'not-found' | 'unavailable';
};

export type AppCollectionsHistoryDeleteResult = {
  entries: AppCollectionsHistoryEntry[];
  entry: AppCollectionsHistoryEntry | null;
  deleted: boolean;
  reason: 'deleted' | 'not-found' | 'unavailable';
};

export type LoadedAppCollectionsState = AppCollectionsStorageState & {
  collections: AppDataCollections;
};

export type AppCollectionsKey = keyof AppDataCollections;

export type AppCollectionsDiffExample = {
  identifier: string;
  title: string;
  detail: string | null;
};

export type AppCollectionsDiffItem = {
  key: AppCollectionsKey;
  label: string;
  currentCount: number;
  incomingCount: number;
  added: number;
  removed: number;
  changed: number;
  unchanged: number;
  addedExamples: AppCollectionsDiffExample[];
  removedExamples: AppCollectionsDiffExample[];
  changedExamples: AppCollectionsDiffExample[];
};

export type AppCollectionsDiffSummary = {
  collections: AppCollectionsDiffItem[];
  changedCollectionCount: number;
  totalAdded: number;
  totalRemoved: number;
  totalChanged: number;
  hasChanges: boolean;
};

const APP_COLLECTION_LABELS: Record<AppCollectionsKey, string> = {
  ingredientRows: 'วัตถุดิบ',
  inventoryRows: 'สต็อก',
  purchaseRows: 'รายการสั่งซื้อ',
  menuRows: 'เมนู',
  recipeRows: 'สูตรอาหาร',
  masterSauceRows: 'ซอสแม่',
  salesRows: 'ยอดขาย',
  expenseRows: 'ค่าใช้จ่าย',
  configRows: 'การตั้งค่า',
};

const APP_COLLECTION_HISTORY_SOURCE_LABELS: Record<AppCollectionsHistoryEntrySource, string> = {
  manual: 'บันทึกเอง',
  'pre-import': 'ก่อนนำเข้า',
  'pre-reset': 'ก่อนคืนค่าเริ่มต้น',
  'pre-restore': 'ก่อนเรียกคืน',
};

const APP_COLLECTION_CHANGED_FIELD_LIMIT = 3;

const APP_COLLECTION_PREVIEW_FIELDS: Record<AppCollectionsKey, {
  titleFields: string[];
  detailFields: string[];
}> = {
  ingredientRows: {
    titleFields: ['name'],
    detailFields: ['id', 'category', 'supplierSku', 'useUnit'],
  },
  inventoryRows: {
    titleFields: ['name'],
    detailFields: ['id', 'qty', 'unit', 'status'],
  },
  purchaseRows: {
    titleFields: ['item'],
    detailFields: ['id', 'supplier', 'qty', 'unit', 'date'],
  },
  menuRows: {
    titleFields: ['name'],
    detailFields: ['id', 'category', 'price', 'cost'],
  },
  recipeRows: {
    titleFields: ['name'],
    detailFields: ['id', 'menu', 'totalCost'],
  },
  masterSauceRows: {
    titleFields: ['name'],
    detailFields: ['id', 'yield', 'costPerUnit'],
  },
  salesRows: {
    titleFields: ['menu'],
    detailFields: ['id', 'date', 'qty', 'payment'],
  },
  expenseRows: {
    titleFields: ['category', 'note'],
    detailFields: ['id', 'date', 'amount'],
  },
  configRows: {
    titleFields: ['category'],
    detailFields: ['value'],
  },
};

const APP_COLLECTION_FIELD_LABELS: Record<string, string> = {
  id: 'รหัส',
  name: 'ชื่อ',
  category: 'หมวด',
  buyUnit: 'หน่วยซื้อ',
  useUnit: 'หน่วยใช้',
  ratio: 'อัตราส่วน',
  costPerUse: 'ต้นทุนต่อหน่วยใช้',
  minAlert: 'จุดเตือน',
  supplierSku: 'SKU',
  storage: 'คลัง',
  mainCategory: 'หมวดหลัก',
  subCategory: 'หมวดย่อย',
  source: 'แหล่งที่มา',
  gpcBrickCode: 'GPC',
  defaultYieldPct: 'yield เริ่มต้น',
  refinedYieldPct: 'yield ปรับแล้ว',
  refinementCount: 'จำนวนครั้งที่ปรับ',
  cogsPerUse: 'COGS ต่อหน่วยใช้',
  ledgerCode: 'ledger',
  linkedRecipes: 'สูตรที่เชื่อม',
  qty: 'จำนวน',
  unit: 'หน่วย',
  min: 'ขั้นต่ำ',
  status: 'สถานะ',
  date: 'วันที่',
  supplier: 'ซัพพลายเออร์',
  item: 'รายการ',
  total: 'รวม',
  price: 'ราคา',
  cost: 'ต้นทุน',
  margin: 'มาร์จิน',
  ingredients: 'ส่วนผสม',
  totalCost: 'ต้นทุนรวม',
  menu: 'เมนู',
  yield: 'ผลผลิต',
  costPerUnit: 'ต้นทุนต่อหน่วย',
  payment: 'การชำระเงิน',
  note: 'หมายเหตุ',
  amount: 'มูลค่า',
  value: 'ค่า',
};

const APP_COLLECTION_IDENTIFIERS: Record<AppCollectionsKey, (row: unknown) => string> = {
  ingredientRows: (row) => String((row as { id?: string }).id ?? ''),
  inventoryRows: (row) => String((row as { id?: string }).id ?? ''),
  purchaseRows: (row) => String((row as { id?: string }).id ?? ''),
  menuRows: (row) => String((row as { id?: string }).id ?? ''),
  recipeRows: (row) => String((row as { id?: string }).id ?? ''),
  masterSauceRows: (row) => String((row as { id?: string }).id ?? ''),
  salesRows: (row) => String((row as { id?: string }).id ?? ''),
  expenseRows: (row) => String((row as { id?: string }).id ?? ''),
  configRows: (row) => String((row as { category?: string }).category ?? ''),
};

const APP_COLLECTION_KEYS = Object.keys(APP_COLLECTION_LABELS) as AppCollectionsKey[];

const cloneRows = <Row extends object>(rows: readonly Row[]): Row[] => rows.map((row) => ({ ...row }));

export function normalizeAppCollectionsConfigRows(configRows: AppDataCollections['configRows']): AppDataCollections['configRows'] {
  return sanitizeSupplierSyncSourceRows(cloneRows(configRows));
}

const normalizeCollections = (collections: AppDataCollections): AppDataCollections => ({
  ingredientRows: cloneRows(collections.ingredientRows),
  inventoryRows: cloneRows(collections.inventoryRows),
  purchaseRows: cloneRows(collections.purchaseRows),
  menuRows: cloneRows(collections.menuRows),
  recipeRows: cloneRows(collections.recipeRows),
  masterSauceRows: cloneRows(collections.masterSauceRows),
  salesRows: cloneRows(collections.salesRows),
  expenseRows: cloneRows(collections.expenseRows),
  configRows: normalizeAppCollectionsConfigRows(collections.configRows),
});

const repairCollectionsToCurrentRuntime = (collections: AppDataCollections): {
  collections: AppDataCollections;
  repaired: boolean;
} => {
  const normalizedCollections = normalizeCollections(collections);
  const repairedIngredientRows = alignIngredientRowsToRuntimeTaxonomy(
    normalizedCollections.ingredientRows,
    normalizedCollections.recipeRows,
  );

  if (repairedIngredientRows === normalizedCollections.ingredientRows) {
    return {
      collections: normalizedCollections,
      repaired: false,
    };
  }

  return {
    collections: {
      ...normalizedCollections,
      ingredientRows: repairedIngredientRows,
    },
    repaired: true,
  };
};

const isPlainObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
);

function createAppCollectionsIngredientTaxonomyMetadata(): AppCollectionsIngredientTaxonomyMetadata {
  const runtimeSource = getIngredientTaxonomyRuntimeSource();

  return {
    status: runtimeSource.status,
    runtimeSourceLabel: getIngredientTaxonomyRuntimeSourceLabel(runtimeSource),
    projectionId: runtimeSource.projectionId,
    releasedAt: runtimeSource.releasedAt,
    detail: runtimeSource.detail,
  };
}

function normalizeAppCollectionsIngredientTaxonomyMetadata(
  value: unknown,
): AppCollectionsIngredientTaxonomyMetadata | null {
  if (!isPlainObject(value)) {
    return null;
  }

  const status = value.status;
  const runtimeSourceLabel = value.runtimeSourceLabel;
  const projectionId = value.projectionId;
  const releasedAt = value.releasedAt;
  const detail = value.detail;

  if (
    status !== 'local-fallback'
    && status !== 'release-projection'
    && status !== 'supabase-error'
  ) {
    return null;
  }

  if (typeof runtimeSourceLabel !== 'string') {
    return null;
  }

  if (projectionId !== null && typeof projectionId !== 'string') {
    return null;
  }

  if (releasedAt !== null && typeof releasedAt !== 'string') {
    return null;
  }

  if (detail !== null && typeof detail !== 'string') {
    return null;
  }

  const normalizedStatus = status;
  const normalizedProjectionId = projectionId as string | null;
  const normalizedReleasedAt = releasedAt as string | null;
  const normalizedDetail = detail as string | null;

  return {
    status: normalizedStatus,
    runtimeSourceLabel,
    projectionId: normalizedProjectionId,
    releasedAt: normalizedReleasedAt,
    detail: normalizedDetail,
  };
}

const sortForComparison = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortForComparison);
  }

  if (!isPlainObject(value)) {
    return value;
  }

  return Object.keys(value)
    .sort()
    .reduce<Record<string, unknown>>((result, key) => {
      result[key] = sortForComparison(value[key]);
      return result;
    }, {});
};

const serializeCollections = (collections: AppDataCollections) => JSON.stringify(sortForComparison(collections));

const serializeRow = (row: unknown) => JSON.stringify(sortForComparison(row));

const serializeFieldValue = (value: unknown) => {
  const normalized = sortForComparison(value);
  return typeof normalized === 'undefined' ? 'undefined' : JSON.stringify(normalized);
};

const truncatePreviewText = (value: string, maxLength = 60) => (
  value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value
);

const formatPreviewValue = (value: unknown): string | null => {
  if (value === null || typeof value === 'undefined') {
    return null;
  }

  if (typeof value === 'string') {
    const normalized = value.trim();
    return normalized ? truncatePreviewText(normalized) : null;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (Array.isArray(value)) {
    const normalized = value
      .map((item) => formatPreviewValue(item))
      .filter((item): item is string => Boolean(item))
      .join(', ');

    return normalized ? truncatePreviewText(normalized) : null;
  }

  if (isPlainObject(value)) {
    return truncatePreviewText(JSON.stringify(sortForComparison(value)));
  }

  return truncatePreviewText(String(value));
};

const getFieldLabel = (field: string) => APP_COLLECTION_FIELD_LABELS[field] ?? field;

const getRowRecord = (row: unknown): Record<string, unknown> => (isPlainObject(row) ? row : {});

const getPreviewFieldOrder = (key: AppCollectionsKey, currentRow: unknown, incomingRow: unknown) => {
  const previewFields = APP_COLLECTION_PREVIEW_FIELDS[key];
  const allFields = [
    ...previewFields.titleFields,
    ...previewFields.detailFields,
    ...Object.keys({
      ...getRowRecord(currentRow),
      ...getRowRecord(incomingRow),
    }).sort(),
  ];

  return allFields.filter((field, index) => allFields.indexOf(field) === index);
};

const createRowPreviewExample = (
  key: AppCollectionsKey,
  row: unknown,
  identifier: string,
): AppCollectionsDiffExample => {
  const rowRecord = getRowRecord(row);
  const previewFields = APP_COLLECTION_PREVIEW_FIELDS[key];
  const titleEntries: Array<{ field: string; value: string }> = [];

  for (const field of previewFields.titleFields) {
    const value = formatPreviewValue(rowRecord[field]);
    if (!value) {
      continue;
    }

    titleEntries.push({ field, value });
    if (titleEntries.length >= 2) {
      break;
    }
  }

  const title = titleEntries.length > 0
    ? titleEntries.map((entry) => entry.value).join(' · ')
    : identifier || 'รายการไม่มีชื่อ';
  const usedFields = new Set(titleEntries.map((entry) => entry.field));
  const detailParts: string[] = [];

  for (const field of previewFields.detailFields) {
    if (usedFields.has(field)) {
      continue;
    }

    const value = formatPreviewValue(rowRecord[field]);
    if (!value) {
      continue;
    }

    detailParts.push(`${getFieldLabel(field)}: ${value}`);
    usedFields.add(field);
    if (detailParts.length >= 3) {
      break;
    }
  }

  if (detailParts.length === 0 && identifier && title !== identifier) {
    detailParts.push(`${getFieldLabel('id')}: ${truncatePreviewText(identifier)}`);
  }

  return {
    identifier,
    title,
    detail: detailParts.length > 0 ? detailParts.join(' · ') : null,
  };
};

const createChangedRowPreviewExample = (
  key: AppCollectionsKey,
  identifier: string,
  currentRow: unknown,
  incomingRow: unknown,
): AppCollectionsDiffExample => {
  const currentRecord = getRowRecord(currentRow);
  const incomingRecord = getRowRecord(incomingRow);
  const baseExample = createRowPreviewExample(key, incomingRow, identifier);
  const changedFields = getPreviewFieldOrder(key, currentRow, incomingRow)
    .filter((field) => serializeFieldValue(currentRecord[field]) !== serializeFieldValue(incomingRecord[field]));

  if (changedFields.length === 0) {
    return baseExample;
  }

  const detailParts = changedFields
    .slice(0, APP_COLLECTION_CHANGED_FIELD_LIMIT)
    .map((field) => {
      const currentValue = formatPreviewValue(currentRecord[field]) ?? 'ว่าง';
      const incomingValue = formatPreviewValue(incomingRecord[field]) ?? 'ว่าง';
      return `${getFieldLabel(field)}: ${currentValue} -> ${incomingValue}`;
    });

  if (changedFields.length > APP_COLLECTION_CHANGED_FIELD_LIMIT) {
    detailParts.push(`+${changedFields.length - APP_COLLECTION_CHANGED_FIELD_LIMIT} ฟิลด์`);
  }

  return {
    ...baseExample,
    detail: detailParts.join(' · '),
  };
};

const isCollectionsShape = (value: unknown): value is AppDataCollections => {
  if (!isPlainObject(value)) {
    return false;
  }

  return [
    'ingredientRows',
    'inventoryRows',
    'purchaseRows',
    'menuRows',
    'recipeRows',
    'masterSauceRows',
    'salesRows',
    'expenseRows',
    'configRows',
  ].every((key) => Array.isArray(value[key]));
};

const normalizePersistedState = (
  value: unknown,
  options?: { repairCollectionsToRuntime?: boolean },
): PersistedAppCollectionsState | null => {
  if (!isPlainObject(value)) {
    return null;
  }

  const version = value.version;
  const savedAt = value.savedAt;
  const collections = value.collections;
  const ingredientTaxonomyMetadata = normalizeAppCollectionsIngredientTaxonomyMetadata(value.ingredientTaxonomyMetadata);

  if (version !== APP_COLLECTIONS_STORAGE_VERSION || typeof savedAt !== 'string' || !isCollectionsShape(collections)) {
    return null;
  }

  const normalizedCollections = normalizeCollections(collections);
  const nextCollections = options?.repairCollectionsToRuntime
    ? repairCollectionsToCurrentRuntime(normalizedCollections).collections
    : normalizedCollections;

  return {
    version,
    savedAt,
    collections: nextCollections,
    ingredientTaxonomyMetadata,
  };
};

const isHistorySource = (value: string): value is AppCollectionsHistoryEntrySource => (
  value === 'manual' || value === 'pre-import' || value === 'pre-reset' || value === 'pre-restore'
);

const normalizeHistoryEntry = (value: unknown): AppCollectionsHistoryEntry | null => {
  if (!isPlainObject(value)) {
    return null;
  }

  const id = value.id;
  const label = value.label;
  const source = value.source;
  const savedAt = value.savedAt;
  const snapshot = normalizePersistedState(value.snapshot);

  if (typeof id !== 'string' || typeof label !== 'string' || typeof savedAt !== 'string' || typeof source !== 'string' || !isHistorySource(source) || !snapshot) {
    return null;
  }

  return {
    id,
    label,
    source,
    savedAt,
    snapshot,
  };
};

const persistAppCollectionsHistory = (entries: AppCollectionsHistoryEntry[]): AppCollectionsHistoryEntry[] => {
  const limitedEntries = entries.slice(0, APP_COLLECTIONS_HISTORY_LIMIT);

  if (typeof window !== 'undefined') {
    if (limitedEntries.length === 0) {
      window.localStorage.removeItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY);
    } else {
      window.localStorage.setItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY, JSON.stringify(limitedEntries));
    }
  }

  return limitedEntries;
};

const createAppCollectionsHistoryEntryId = (savedAt: string) => (
  `app-snapshot-${savedAt.replace(/[^0-9]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`
);

export function createSeedAppCollections(): AppDataCollections {
  return {
    ingredientRows: initialIngredientsData.map((row) => normalizeLocalIngredient(row, initialRecipeData, {
      forceRuntimeTaxonomy: true,
    })),
    inventoryRows: cloneRows(initialInventoryData),
    purchaseRows: cloneRows(initialPurchaseData),
    menuRows: cloneRows(initialMenuData),
    recipeRows: cloneRows(initialRecipeData),
    masterSauceRows: cloneRows(initialMasterSauceData),
    salesRows: cloneRows(initialSalesRecordData),
    expenseRows: cloneRows(initialExpenseData),
    configRows: cloneRows(initialConfigData),
  };
}

export function createAppCollectionsSnapshot(
  collections: AppDataCollections,
  savedAt = new Date().toISOString(),
): AppCollectionsSnapshot {
  return {
    version: APP_COLLECTIONS_STORAGE_VERSION,
    savedAt,
    collections: normalizeCollections(collections),
    ingredientTaxonomyMetadata: createAppCollectionsIngredientTaxonomyMetadata(),
  };
}

export function getCurrentAppCollectionsIngredientTaxonomyMetadata(): AppCollectionsIngredientTaxonomyMetadata {
  return createAppCollectionsIngredientTaxonomyMetadata();
}

export function compareAppCollectionsSnapshotIngredientTaxonomy(
  snapshot: AppCollectionsSnapshot,
): AppCollectionsIngredientTaxonomyComparison {
  const currentMetadata = createAppCollectionsIngredientTaxonomyMetadata();
  const snapshotMetadata = snapshot.ingredientTaxonomyMetadata;

  if (!snapshotMetadata) {
    return {
      tone: 'info',
      summary: 'snapshot นี้ไม่มี taxonomy runtime metadata จึงยืนยัน authority ที่ใช้ตอน export ไม่ได้',
      snapshotMetadata: null,
      currentMetadata,
    };
  }

  if (
    snapshotMetadata.status === currentMetadata.status
    && snapshotMetadata.projectionId === currentMetadata.projectionId
  ) {
    return {
      tone: 'success',
      summary: 'snapshot นี้สร้างจาก ingredient taxonomy runtime เดียวกับ session ปัจจุบัน',
      snapshotMetadata,
      currentMetadata,
    };
  }

  const snapshotProjectionLabel = snapshotMetadata.projectionId
    ? `${snapshotMetadata.runtimeSourceLabel} · Projection ${snapshotMetadata.projectionId}`
    : snapshotMetadata.runtimeSourceLabel;
  const currentProjectionLabel = currentMetadata.projectionId
    ? `${currentMetadata.runtimeSourceLabel} · Projection ${currentMetadata.projectionId}`
    : currentMetadata.runtimeSourceLabel;

  return {
    tone: 'warning',
    summary: `snapshot นี้สร้างจาก ${snapshotProjectionLabel} แต่ session ปัจจุบันใช้ ${currentProjectionLabel}`,
    snapshotMetadata,
    currentMetadata,
  };
}

export function serializeAppCollectionsSnapshot(
  collections: AppDataCollections,
  savedAt = new Date().toISOString(),
): string {
  return JSON.stringify(createAppCollectionsSnapshot(collections, savedAt), null, 2);
}

export function parseAppCollectionsSnapshot(serializedSnapshot: string): AppCollectionsSnapshot {
  let parsedValue: unknown;

  try {
    parsedValue = JSON.parse(serializedSnapshot) as unknown;
  } catch {
    throw new Error('ไฟล์ snapshot ไม่ใช่ JSON ที่ถูกต้อง');
  }

  const snapshot = normalizePersistedState(parsedValue);
  if (!snapshot) {
    throw new Error('ไฟล์ snapshot ไม่ตรงกับโครงสร้างข้อมูลของระบบ');
  }

  return snapshot;
}

export function getAppCollectionsSnapshotFileName(savedAt = new Date().toISOString()): string {
  const snapshotDate = new Date(savedAt);

  if (Number.isNaN(snapshotDate.valueOf())) {
    return 'thai-curry-app-collections-snapshot.json';
  }

  const yyyy = String(snapshotDate.getUTCFullYear());
  const mm = String(snapshotDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(snapshotDate.getUTCDate()).padStart(2, '0');
  const hh = String(snapshotDate.getUTCHours()).padStart(2, '0');
  const min = String(snapshotDate.getUTCMinutes()).padStart(2, '0');
  const ss = String(snapshotDate.getUTCSeconds()).padStart(2, '0');

  return `thai-curry-app-collections-${yyyy}${mm}${dd}-${hh}${min}${ss}.json`;
}

export function getAppCollectionsHistorySourceLabel(source: AppCollectionsHistoryEntrySource): string {
  return APP_COLLECTION_HISTORY_SOURCE_LABELS[source];
}

export function diffAppCollections(
  currentCollections: AppDataCollections,
  incomingCollections: AppDataCollections,
): AppCollectionsDiffSummary {
  const collections = APP_COLLECTION_KEYS.map((key) => {
    const getIdentifier = APP_COLLECTION_IDENTIFIERS[key];
    const currentRows = currentCollections[key];
    const incomingRows = incomingCollections[key];
    const currentMap = new Map<string, unknown>(currentRows.map((row) => [getIdentifier(row), row] as const));
    const incomingMap = new Map<string, unknown>(incomingRows.map((row) => [getIdentifier(row), row] as const));

    let added = 0;
    let removed = 0;
    let changed = 0;
    let unchanged = 0;
    const addedExamples: AppCollectionsDiffExample[] = [];
    const removedExamples: AppCollectionsDiffExample[] = [];
    const changedExamples: AppCollectionsDiffExample[] = [];

    for (const [identifier, incomingRow] of incomingMap.entries()) {
      const currentRow = currentMap.get(identifier);
      if (!currentRow) {
        added += 1;
        addedExamples.push(createRowPreviewExample(key, incomingRow, identifier));
        continue;
      }

      if (serializeRow(currentRow) === serializeRow(incomingRow)) {
        unchanged += 1;
      } else {
        changed += 1;
        changedExamples.push(createChangedRowPreviewExample(key, identifier, currentRow, incomingRow));
      }
    }

    for (const [identifier, currentRow] of currentMap.entries()) {
      if (!incomingMap.has(identifier)) {
        removed += 1;
        removedExamples.push(createRowPreviewExample(key, currentRow, identifier));
      }
    }

    return {
      key,
      label: APP_COLLECTION_LABELS[key],
      currentCount: currentRows.length,
      incomingCount: incomingRows.length,
      added,
      removed,
      changed,
      unchanged,
      addedExamples,
      removedExamples,
      changedExamples,
    } satisfies AppCollectionsDiffItem;
  });

  const changedCollections = collections.filter((item) => item.added > 0 || item.removed > 0 || item.changed > 0);

  return {
    collections,
    changedCollectionCount: changedCollections.length,
    totalAdded: changedCollections.reduce((total, item) => total + item.added, 0),
    totalRemoved: changedCollections.reduce((total, item) => total + item.removed, 0),
    totalChanged: changedCollections.reduce((total, item) => total + item.changed, 0),
    hasChanges: changedCollections.length > 0,
  };
}

export function formatAppCollectionsImportPreview(
  diffSummary: AppCollectionsDiffSummary,
  options?: { fileName?: string; savedAt?: string | null },
): string {
  const header = options?.fileName
    ? `นำเข้า snapshot ${options.fileName} ใช่หรือไม่`
    : 'นำเข้า snapshot นี้ใช่หรือไม่';
  const savedAtLine = options?.savedAt ? `บันทึกเมื่อ ${options.savedAt}` : null;

  if (!diffSummary.hasChanges) {
    return [
      header,
      savedAtLine,
      '',
      'snapshot นี้ตรงกับข้อมูลปัจจุบัน ไม่มีรายการที่ต้องอัปเดต',
    ].filter(Boolean).join('\n');
  }

  const changedCollectionLines = diffSummary.collections
    .filter((item) => item.added > 0 || item.removed > 0 || item.changed > 0)
    .map((item) => `- ${item.label}: เพิ่ม ${item.added}, ลบ ${item.removed}, แก้ไข ${item.changed}`);

  return [
    header,
    savedAtLine,
    '',
    'สรุปความต่างก่อนแทนข้อมูล:',
    ...changedCollectionLines,
    '',
    `รวม ${diffSummary.changedCollectionCount} ตาราง | เพิ่ม ${diffSummary.totalAdded} | ลบ ${diffSummary.totalRemoved} | แก้ไข ${diffSummary.totalChanged}`,
    '',
    'กด Cancel เพื่อยกเลิกการนำเข้า',
  ].filter(Boolean).join('\n');
}

export function clearPersistedAppCollections(): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.removeItem(APP_COLLECTIONS_STORAGE_KEY);
}

export function loadAppCollectionsHistory(): AppCollectionsHistoryEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const storedValue = window.localStorage.getItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY);
    if (!storedValue) {
      return [];
    }

    const parsedValue = JSON.parse(storedValue) as unknown;
    if (!Array.isArray(parsedValue)) {
      window.localStorage.removeItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY);
      return [];
    }

    const normalizedEntries = parsedValue
      .map((entry) => normalizeHistoryEntry(entry))
      .filter((entry): entry is AppCollectionsHistoryEntry => entry !== null)
      .slice(0, APP_COLLECTIONS_HISTORY_LIMIT);

    if (
      normalizedEntries.length !== parsedValue.length
      || JSON.stringify(parsedValue.slice(0, APP_COLLECTIONS_HISTORY_LIMIT)) !== JSON.stringify(normalizedEntries)
    ) {
      persistAppCollectionsHistory(normalizedEntries);
    }

    return normalizedEntries;
  } catch {
    window.localStorage.removeItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY);
    return [];
  }
}

export function saveAppCollectionsHistoryEntry(
  collections: AppDataCollections,
  options?: {
    label?: string;
    source?: AppCollectionsHistoryEntrySource;
    savedAt?: string;
  },
): AppCollectionsHistorySaveResult {
  if (typeof window === 'undefined') {
    return {
      entries: [],
      entry: null,
      saved: false,
      reason: 'unavailable',
    };
  }

  const savedAt = options?.savedAt ?? new Date().toISOString();
  const snapshot = createAppCollectionsSnapshot(collections, savedAt);
  const existingEntries = loadAppCollectionsHistory();
  const latestEntry = existingEntries[0] ?? null;

  if (latestEntry && serializeCollections(latestEntry.snapshot.collections) === serializeCollections(snapshot.collections)) {
    return {
      entries: existingEntries,
      entry: latestEntry,
      saved: false,
      reason: 'duplicate',
    };
  }

  const nextEntry: AppCollectionsHistoryEntry = {
    id: createAppCollectionsHistoryEntryId(savedAt),
    label: options?.label ?? 'Restore point',
    source: options?.source ?? 'manual',
    savedAt,
    snapshot,
  };

  const nextEntries = persistAppCollectionsHistory([nextEntry, ...existingEntries]);

  return {
    entries: nextEntries,
    entry: nextEntry,
    saved: true,
    reason: 'saved',
  };
}

export function renameAppCollectionsHistoryEntry(entryId: string, nextLabel: string): AppCollectionsHistoryRenameResult {
  const normalizedLabel = nextLabel.trim();
  const existingEntries = loadAppCollectionsHistory();

  if (typeof window === 'undefined') {
    return {
      entries: existingEntries,
      entry: null,
      renamed: false,
      reason: 'unavailable',
    };
  }

  const existingEntry = existingEntries.find((entry) => entry.id === entryId) ?? null;
  if (!existingEntry) {
    return {
      entries: existingEntries,
      entry: null,
      renamed: false,
      reason: 'not-found',
    };
  }

  if (!normalizedLabel) {
    return {
      entries: existingEntries,
      entry: existingEntry,
      renamed: false,
      reason: 'invalid-label',
    };
  }

  if (existingEntry.label === normalizedLabel) {
    return {
      entries: existingEntries,
      entry: existingEntry,
      renamed: false,
      reason: 'unchanged',
    };
  }

  const nextEntries = persistAppCollectionsHistory(existingEntries.map((entry) => (
    entry.id === entryId ? { ...entry, label: normalizedLabel } : entry
  )));
  const renamedEntry = nextEntries.find((entry) => entry.id === entryId) ?? null;

  return {
    entries: nextEntries,
    entry: renamedEntry,
    renamed: true,
    reason: 'renamed',
  };
}

export function deleteAppCollectionsHistoryEntry(entryId: string): AppCollectionsHistoryDeleteResult {
  const existingEntries = loadAppCollectionsHistory();

  if (typeof window === 'undefined') {
    return {
      entries: existingEntries,
      entry: null,
      deleted: false,
      reason: 'unavailable',
    };
  }

  const existingEntry = existingEntries.find((entry) => entry.id === entryId) ?? null;
  if (!existingEntry) {
    return {
      entries: existingEntries,
      entry: null,
      deleted: false,
      reason: 'not-found',
    };
  }

  const nextEntries = persistAppCollectionsHistory(existingEntries.filter((entry) => entry.id !== entryId));

  return {
    entries: nextEntries,
    entry: existingEntry,
    deleted: true,
    reason: 'deleted',
  };
}

export function loadAppCollectionsState(seedCollections = createSeedAppCollections()): LoadedAppCollectionsState {
  const normalizedSeedCollections = normalizeCollections(seedCollections);

  if (typeof window === 'undefined') {
    return {
      collections: normalizedSeedCollections,
      source: 'seed',
      savedAt: null,
    };
  }

  try {
    const storedValue = window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY);
    if (!storedValue) {
      return {
        collections: normalizedSeedCollections,
        source: 'seed',
        savedAt: null,
      };
    }

    const persistedState = normalizePersistedState(JSON.parse(storedValue) as unknown, {
      repairCollectionsToRuntime: true,
    });
    if (!persistedState) {
      clearPersistedAppCollections();
      return {
        collections: normalizedSeedCollections,
        source: 'seed',
        savedAt: null,
      };
    }

    if (JSON.stringify(persistedState) !== JSON.stringify(JSON.parse(storedValue) as unknown)) {
      window.localStorage.setItem(APP_COLLECTIONS_STORAGE_KEY, JSON.stringify(persistedState));
    }

    return {
      collections: persistedState.collections,
      source: 'local-storage',
      savedAt: persistedState.savedAt,
    };
  } catch {
    clearPersistedAppCollections();
    return {
      collections: normalizedSeedCollections,
      source: 'seed',
      savedAt: null,
    };
  }
}

export function syncAppCollectionsState(
  collections: AppDataCollections,
  seedCollections = createSeedAppCollections(),
): AppCollectionsStorageState {
  if (typeof window === 'undefined') {
    return {
      source: 'seed',
      savedAt: null,
    };
  }

  const normalizedCollections = normalizeCollections(collections);

  if (serializeCollections(normalizedCollections) === serializeCollections(seedCollections)) {
    clearPersistedAppCollections();
    return {
      source: 'seed',
      savedAt: null,
    };
  }

  const persistedState = createAppCollectionsSnapshot(normalizedCollections);

  window.localStorage.setItem(APP_COLLECTIONS_STORAGE_KEY, JSON.stringify(persistedState));

  return {
    source: 'local-storage',
    savedAt: persistedState.savedAt,
  };
}