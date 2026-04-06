import { describe, expect, it } from 'vitest';
import { CP_DATABASE } from '../../../data/masterSauceScience';
import type { MasterSauceRow } from '../../../types';
import {
  getMasterSauceManualKey,
  getUnifiedMasterSauceRow,
  isDirectMasterSaucePasteRow,
  resolveMasterSaucePaste,
} from './masterSauceWorkflowUtils';

describe('masterSauceWorkflowUtils', () => {
  it('maps a master sauce row to the closest curry paste by name instead of relying on conflicting row ids', () => {
    const southernPasteRow: MasterSauceRow = {
      id: 'CP-48',
      name: 'เครื่องแกงส้มภาคใต้',
      ingredients: 'พริกแดงจินดาแห้ง, ขมิ้นสด, กะปิ',
      yield: '1,000 g',
      totalCost: 0,
      costPerUnit: 0,
    };

    const resolvedPaste = resolveMasterSaucePaste(southernPasteRow, CP_DATABASE);

    expect(resolvedPaste?.id).toBe('CP-02');
    expect(getMasterSauceManualKey(southernPasteRow, resolvedPaste ?? null)).toBe('CP-02');
  });

  it('builds a unified direct-paste row from the linked CP data for display and popup hydration', () => {
    const southernPasteRow: MasterSauceRow = {
      id: 'CP-48',
      name: 'เครื่องแกงส้มภาคใต้',
      ingredients: 'มะเขือพวง 5g',
      yield: '1,000 g',
      totalCost: 0,
      costPerUnit: 0,
    };

    const resolvedPaste = resolveMasterSaucePaste(southernPasteRow, CP_DATABASE);
    const unifiedRow = getUnifiedMasterSauceRow(southernPasteRow, resolvedPaste);

    expect(isDirectMasterSaucePasteRow(southernPasteRow, resolvedPaste)).toBe(true);
    expect(unifiedRow.name).toBe('เครื่องแกงส้มภาคใต้ (แกงเหลือง)');
    expect(unifiedRow.yield).toBe('8,800 g');
    expect(unifiedRow.ingredients).toContain('พริกขี้หนูแห้ง (ยอดสน) 4000g');
    expect(unifiedRow.ingredients).toContain('กะปิแกงใต้ 1800g');
  });

  it('falls back to a row-scoped manual key when no curry paste is matched', () => {
    const unmatchedRow: MasterSauceRow = {
      id: 'CP-31',
      name: 'ซอสเนื้อตุ๋น',
      ingredients: 'น้ำสต๊อกเนื้อ, ซีอิ๊วดำ',
      yield: '1,000 g',
      totalCost: 0,
      costPerUnit: 0,
    };

    const resolvedPaste = resolveMasterSaucePaste(unmatchedRow, CP_DATABASE);

    expect(resolvedPaste).toBeNull();
    expect(getMasterSauceManualKey(unmatchedRow, resolvedPaste)).toBe('row:CP-31');
  });
});