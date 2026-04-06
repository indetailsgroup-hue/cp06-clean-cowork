import type { CurryPaste } from '../types/curryPaste';
import type {
  PricingApprovalStatus,
  PricingAuditAction,
  PricingAuditEntry,
  PricingScenario,
  PricingScenarioMap,
} from '../types/pricing';

export const PRICING_STORAGE_KEY = 'thai-curry-master-pdi-pricing-workbench';
export const PRICING_OPERATOR_STORAGE_KEY = 'thai-curry-master-pdi-pricing-operator';
export const DEFAULT_PRICING_ACTOR_NAME = 'ไม่ระบุผู้แก้ไข';

export interface PricingMetrics {
  rawWeightG: number;
  netYieldG: number;
  batchTrueCost: number | null;
  effectiveCostPerKg: number | null;
  portionCount: number | null;
  trueCostPerPortion: number | null;
  calculatedGp: number | null;
  completedFields: number;
  isReady: boolean;
}

export interface PricingExportRow {
  cpId: string;
  nameTh: string;
  targetGp: number;
  yieldIndex: number;
  rawCost: number | null;
  sellingPrice: number | null;
  portionSizeG: number | null;
  rawWeightG: number;
  netYieldG: number;
  batchTrueCost: number | null;
  effectiveCostPerKg: number | null;
  portionCount: number | null;
  trueCostPerPortion: number | null;
  calculatedGp: number | null;
  completedFields: number;
  isReady: boolean;
  approvalStatus: PricingApprovalStatus;
  reviewNote: string;
  reviewedAt: string | null;
  latestActivity: string | null;
  latestActivityAt: string | null;
  latestActivityActor: string | null;
  historyCount: number;
}

interface PricingExportPayload {
  exportedAt?: string;
  rows?: PricingExportRow[];
}

interface ImportedPricingRow {
  cpId?: string;
  rawCost?: string | number | null;
  sellingPrice?: string | number | null;
  portionSizeG?: string | number | null;
  approvalStatus?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  history?: PricingAuditEntry[] | null;
}

export function getApprovalStatusLabel(status: PricingApprovalStatus): string {
  if (status === 'review') {
    return 'รอตรวจทาน';
  }

  if (status === 'approved') {
    return 'อนุมัติแล้ว';
  }

  return 'ฉบับร่าง';
}

export function getApprovalStatusClass(status: PricingApprovalStatus): string {
  if (status === 'review') {
    return 'text-amber-700 bg-amber-50 border-amber-200';
  }

  if (status === 'approved') {
    return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  }

  return 'text-slate-700 bg-slate-50 border-slate-200';
}

function createAuditId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizePricingActorName(value: string | null | undefined): string {
  const normalized = value?.trim();
  return normalized && normalized.length > 0 ? normalized : DEFAULT_PRICING_ACTOR_NAME;
}

function normalizeAuditEntry(entry: Partial<PricingAuditEntry>): PricingAuditEntry {
  return {
    id: entry.id ?? createAuditId(),
    action: entry.action ?? 'created',
    message: entry.message ?? '',
    createdAt: entry.createdAt ?? new Date().toISOString(),
    actorName: normalizePricingActorName(entry.actorName),
  };
}

export function loadCurrentPricingActorName(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_PRICING_ACTOR_NAME;
  }

  return normalizePricingActorName(window.localStorage.getItem(PRICING_OPERATOR_STORAGE_KEY));
}

export function saveCurrentPricingActorName(actorName: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PRICING_OPERATOR_STORAGE_KEY, normalizePricingActorName(actorName));
  }
}

export function createAuditEntry(
  action: PricingAuditAction,
  message: string,
  actorName?: string,
): PricingAuditEntry {
  return {
    id: createAuditId(),
    action,
    message,
    createdAt: new Date().toISOString(),
    actorName: normalizePricingActorName(actorName),
  };
}

export function appendAuditEntry(scenario: PricingScenario, entry: PricingAuditEntry): PricingScenario {
  return {
    ...scenario,
    history: [entry, ...scenario.history].slice(0, 12),
  };
}

function normalizeApprovalStatus(value: string | null | undefined): PricingApprovalStatus {
  if (value === 'review' || value === 'approved') {
    return value;
  }

  return 'draft';
}

export function calculateGp(sellingPrice: number, trueCost: number): number {
  if (sellingPrice <= 0) {
    return 0;
  }

  return Math.round(((sellingPrice - trueCost) / sellingPrice) * 100);
}

export function formatCurrency(value: number, digits = 0): string {
  return `฿${value.toLocaleString('th-TH', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function createEmptyScenario(cpId: string, actorName?: string): PricingScenario {
  return {
    cpId,
    rawCost: null,
    sellingPrice: null,
    portionSizeG: null,
    approvalStatus: 'draft',
    reviewNote: '',
    reviewedAt: null,
    history: [createAuditEntry('created', 'สร้าง scenario ใหม่', actorName)],
  };
}

export function createDefaultScenarios(cpItems: CurryPaste[]): PricingScenarioMap {
  return cpItems.reduce<PricingScenarioMap>((result, cp) => {
    result[cp.id] = createEmptyScenario(cp.id);
    return result;
  }, {});
}

export function loadPricingScenarios(cpItems: CurryPaste[]): PricingScenarioMap {
  const defaults = createDefaultScenarios(cpItems);

  if (typeof window === 'undefined') {
    return defaults;
  }

  const storedValue = window.localStorage.getItem(PRICING_STORAGE_KEY);
  if (!storedValue) {
    return defaults;
  }

  try {
    const parsed = JSON.parse(storedValue) as Partial<PricingScenarioMap>;
    return cpItems.reduce<PricingScenarioMap>((result, cp) => {
      const storedScenario = parsed[cp.id];
      result[cp.id] = {
        cpId: cp.id,
        rawCost: storedScenario?.rawCost ?? null,
        sellingPrice: storedScenario?.sellingPrice ?? null,
        portionSizeG: storedScenario?.portionSizeG ?? null,
        approvalStatus: normalizeApprovalStatus(storedScenario?.approvalStatus),
        reviewNote: storedScenario?.reviewNote ?? '',
        reviewedAt: storedScenario?.reviewedAt ?? null,
        history: storedScenario?.history?.map((entry) => normalizeAuditEntry(entry)) ?? createEmptyScenario(cp.id).history,
      };
      return result;
    }, defaults);
  } catch {
    return defaults;
  }
}

export function savePricingScenarios(scenarios: PricingScenarioMap): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PRICING_STORAGE_KEY, JSON.stringify(scenarios));
  }
}

export function calculatePricingMetrics(cp: CurryPaste, scenario: PricingScenario): PricingMetrics {
  const rawWeightG = cp.ingredients.reduce((sum, ingredient) => sum + ingredient.weight_g, 0);
  const netYieldG = Math.round(rawWeightG * cp.yield_index);
  const batchTrueCost = scenario.rawCost !== null ? scenario.rawCost / cp.yield_index : null;
  const effectiveCostPerKg = scenario.rawCost !== null && netYieldG > 0
    ? scenario.rawCost / (netYieldG / 1000)
    : null;
  const portionCount = scenario.portionSizeG !== null && scenario.portionSizeG > 0
    ? netYieldG / scenario.portionSizeG
    : null;
  const trueCostPerPortion = scenario.rawCost !== null && portionCount !== null && portionCount > 0
    ? scenario.rawCost / portionCount
    : null;
  const calculatedGp = scenario.sellingPrice !== null && trueCostPerPortion !== null
    ? calculateGp(scenario.sellingPrice, trueCostPerPortion)
    : null;
  const completedFields = [scenario.rawCost, scenario.sellingPrice, scenario.portionSizeG].filter(
    (value) => value !== null,
  ).length;

  return {
    rawWeightG,
    netYieldG,
    batchTrueCost,
    effectiveCostPerKg,
    portionCount,
    trueCostPerPortion,
    calculatedGp,
    completedFields,
    isReady: completedFields === 3,
  };
}

export function buildPricingExportRows(cpItems: CurryPaste[], scenarios: PricingScenarioMap): PricingExportRow[] {
  return cpItems.map((cp) => {
    const scenario = scenarios[cp.id] ?? createEmptyScenario(cp.id);
    const metrics = calculatePricingMetrics(cp, scenario);

    return {
      cpId: cp.id,
      nameTh: cp.name_th,
      targetGp: cp.target_gp,
      yieldIndex: cp.yield_index,
      rawCost: scenario.rawCost,
      sellingPrice: scenario.sellingPrice,
      portionSizeG: scenario.portionSizeG,
      rawWeightG: metrics.rawWeightG,
      netYieldG: metrics.netYieldG,
      batchTrueCost: metrics.batchTrueCost,
      effectiveCostPerKg: metrics.effectiveCostPerKg,
      portionCount: metrics.portionCount,
      trueCostPerPortion: metrics.trueCostPerPortion,
      calculatedGp: metrics.calculatedGp,
      completedFields: metrics.completedFields,
      isReady: metrics.isReady,
      approvalStatus: scenario.approvalStatus,
      reviewNote: scenario.reviewNote,
      reviewedAt: scenario.reviewedAt,
      latestActivity: scenario.history[0]?.message ?? null,
      latestActivityAt: scenario.history[0]?.createdAt ?? null,
      latestActivityActor: scenario.history[0]?.actorName ?? null,
      historyCount: scenario.history.length,
    };
  });
}

export function createPricingExportFileName(extension: 'json' | 'csv'): string {
  const timestamp = new Date().toISOString().replace(/[:]/g, '-').slice(0, 19);
  return `pricing-scenarios-${timestamp}.${extension}`;
}

export function createPricingCsv(rows: PricingExportRow[]): string {
  const headers = [
    'cpId',
    'nameTh',
    'targetGp',
    'yieldIndex',
    'rawCost',
    'sellingPrice',
    'portionSizeG',
    'rawWeightG',
    'netYieldG',
    'batchTrueCost',
    'effectiveCostPerKg',
    'portionCount',
    'trueCostPerPortion',
    'calculatedGp',
    'completedFields',
    'isReady',
    'approvalStatus',
    'reviewNote',
    'reviewedAt',
    'latestActivity',
    'latestActivityAt',
    'latestActivityActor',
    'historyCount',
  ];

  const escapeCsvValue = (value: string | number | boolean | null): string => {
    if (value === null) {
      return '';
    }

    const stringValue = String(value);
    if (/[",\n]/.test(stringValue)) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }

    return stringValue;
  };

  const lines = rows.map((row) => headers.map((header) => escapeCsvValue(row[header as keyof PricingExportRow])).join(','));
  return [headers.join(','), ...lines].join('\n');
}

export function downloadTextFile(content: string, fileName: string, mimeType: string): void {
  if (typeof window === 'undefined') {
    return;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.URL.revokeObjectURL(url);
}

export function getLatestAuditEntry(scenario: PricingScenario): PricingAuditEntry | null {
  return scenario.history[0] ?? null;
}

export function mergeAuditEntries(
  currentEntries: PricingAuditEntry[],
  importedEntries: PricingAuditEntry[],
): PricingAuditEntry[] {
  const seenIds = new Set<string>();

  return [...currentEntries, ...importedEntries]
    .map((entry) => normalizeAuditEntry(entry))
    .filter((entry) => {
      if (seenIds.has(entry.id)) {
        return false;
      }

      seenIds.add(entry.id);
      return true;
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 50);
}

function parseNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeImportedScenario(cpId: string, source: ImportedPricingRow): PricingScenario {
  return {
    cpId,
    rawCost: parseNullableNumber(source.rawCost),
    sellingPrice: parseNullableNumber(source.sellingPrice),
    portionSizeG: parseNullableNumber(source.portionSizeG),
    approvalStatus: normalizeApprovalStatus(source.approvalStatus),
    reviewNote: source.reviewNote ?? '',
    reviewedAt: source.reviewedAt ?? null,
    history: source.history?.map((entry) => normalizeAuditEntry(entry)) ?? createEmptyScenario(cpId).history,
  };
}

function splitCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = '';
  let insideQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    const nextCharacter = line[index + 1];

    if (character === '"') {
      if (insideQuotes && nextCharacter === '"') {
        current += '"';
        index += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (character === ',' && !insideQuotes) {
      values.push(current);
      current = '';
    } else {
      current += character;
    }
  }

  values.push(current);
  return values;
}

function parsePricingCsv(content: string): ImportedPricingRow[] {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return [];
  }

  const headers = splitCsvLine(lines[0]);

  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row: Record<string, string> = {};

    headers.forEach((header, index) => {
      row[header] = values[index] ?? '';
    });

    return {
      cpId: row.cpId,
      rawCost: row.rawCost,
      sellingPrice: row.sellingPrice,
      portionSizeG: row.portionSizeG,
      approvalStatus: row.approvalStatus,
      reviewNote: row.reviewNote,
      reviewedAt: row.reviewedAt,
      history: null,
    };
  });
}

export function importPricingScenarios(
  content: string,
  fileName: string,
  cpItems: CurryPaste[],
): PricingScenarioMap {
  const defaults = createDefaultScenarios(cpItems);
  const fileNameLower = fileName.toLowerCase();

  let importedRows: ImportedPricingRow[] = [];

  if (fileNameLower.endsWith('.json')) {
    const parsed = JSON.parse(content) as PricingExportPayload | PricingExportRow[];
    importedRows = Array.isArray(parsed) ? parsed : parsed.rows ?? [];
  } else if (fileNameLower.endsWith('.csv')) {
    importedRows = parsePricingCsv(content);
  } else {
    throw new Error('รองรับเฉพาะไฟล์ .json และ .csv');
  }

  return importedRows.reduce<PricingScenarioMap>((result, row) => {
    if (!row.cpId || !(row.cpId in defaults)) {
      return result;
    }

    result[row.cpId] = normalizeImportedScenario(row.cpId, row);
    return result;
  }, defaults);
}