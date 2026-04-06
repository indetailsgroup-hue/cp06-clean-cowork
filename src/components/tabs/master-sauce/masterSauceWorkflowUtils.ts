import type { CurryPaste, MasterSauceRow } from '../../../types';

const KEYWORD_FALLBACKS: Array<{ pasteId: string; keywords: string[] }> = [
  { pasteId: 'CP-02', keywords: ['แกงส้มภาคใต้', 'แกงเหลือง', 'แกงส้ม ใต้', 'พริกแกง ใต้', 'พริกใต้'] },
  { pasteId: 'CP-04', keywords: ['มัสมั่น'] },
  { pasteId: 'CP-05', keywords: ['พะแนง'] },
  { pasteId: 'CP-06', keywords: ['เขียวหวาน'] },
  { pasteId: 'CP-03', keywords: ['กะหรี่'] },
  { pasteId: 'CP-01', keywords: ['แกงส้มภาคกลาง'] },
];

function normalizeText(value: string) {
  return value.trim().toLowerCase();
}

function getPasteBaseName(paste: CurryPaste) {
  return paste.name_th.split(' (')[0] ?? paste.name_th;
}

function formatPasteWeight(weight: number) {
  return Number.isInteger(weight) ? String(weight) : String(weight);
}

function formatPasteIngredients(paste: CurryPaste) {
  return paste.ingredients
    .map((ingredient) => `${ingredient.name} ${formatPasteWeight(ingredient.weight_g)}g`)
    .join(', ');
}

function getPasteNetYield(paste: CurryPaste) {
  const totalRaw = paste.ingredients.reduce((sum, ingredient) => sum + ingredient.weight_g, 0);
  return Math.round(totalRaw * paste.yield_index);
}

export function resolveMasterSaucePaste(row: MasterSauceRow, cpDatabase: Record<string, CurryPaste>) {
  const rowText = normalizeText(`${row.name} ${row.ingredients}`);

  const directMatch = Object.values(cpDatabase).find((paste) => {
    const candidates = [
      paste.name_th,
      paste.name_th.split(' (')[0] ?? paste.name_th,
      ...paste.use_with,
    ].map(normalizeText);

    return candidates.some((candidate) => rowText.includes(candidate) || candidate.includes(normalizeText(row.name)));
  });

  if (directMatch) {
    return directMatch;
  }

  const keywordMatch = KEYWORD_FALLBACKS.find(({ keywords }) => keywords.some((keyword) => rowText.includes(normalizeText(keyword))));
  return keywordMatch ? cpDatabase[keywordMatch.pasteId] ?? null : null;
}

export function isDirectMasterSaucePasteRow(row: MasterSauceRow, paste: CurryPaste | null) {
  if (!paste) {
    return false;
  }

  const rowName = normalizeText(row.name);
  const fullName = normalizeText(paste.name_th);
  const baseName = normalizeText(getPasteBaseName(paste));

  return rowName === fullName
    || rowName === baseName
    || fullName.includes(rowName)
    || rowName.includes(baseName);
}

export function getUnifiedMasterSauceRow(row: MasterSauceRow, paste: CurryPaste | null): MasterSauceRow {
  if (!isDirectMasterSaucePasteRow(row, paste) || !paste) {
    return row;
  }

  return {
    ...row,
    name: paste.name_th,
    ingredients: formatPasteIngredients(paste),
    yield: `${getPasteNetYield(paste).toLocaleString()} g`,
  };
}

export function getMasterSauceManualKey(row: MasterSauceRow, paste: CurryPaste | null) {
  return paste?.id ?? `row:${row.id}`;
}