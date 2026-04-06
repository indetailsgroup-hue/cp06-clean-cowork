import { describe, expect, it } from 'vitest';
import { CP_DATABASE } from './curryPasteData';
import {
  BRANCH_MENU_MANUALS,
  PRODUCTION_COMPONENT_REFERENCES,
  getBranchMenuManualsForPaste,
  getProductionComponentReference,
  getProductionManualModulesForPaste,
} from './productionManualData';

describe('productionManualData coverage', () => {
  it('provides explicit central modules for CP-01, CP-03, and CP-05 instead of the generic fallback module', () => {
    expect(getProductionManualModulesForPaste('CP-01')[0]).toMatchObject({ id: 'cp-01-standard-note', code: 'CP-01' });
    expect(getProductionManualModulesForPaste('CP-03')[0]).toMatchObject({ id: 'cp-03-standard-note', code: 'CP-03' });
    expect(getProductionManualModulesForPaste('CP-05')[0]).toMatchObject({ id: 'cp-05-standard-note', code: 'CP-05' });
  });

  it('provides rich central modules for CP-04 and CP-06 instead of skeletal standard notes', () => {
    expect(getProductionManualModulesForPaste('CP-04')[0]).toMatchObject({
      id: 'cp-04-standard-note',
      code: 'CP-04',
      subtitle: 'Warm-Spice Curry Module v3.1',
      ingredients: expect.arrayContaining([
        expect.objectContaining({ name: 'อบเชยจีน (Cassia)' }),
      ]),
      sopSteps: expect.arrayContaining([
        expect.objectContaining({ label: '1', temp: '110°C' }),
      ]),
      troubleshooting: expect.arrayContaining([
        expect.objectContaining({ issue: 'กลิ่นมัสมั่นแบนหรือหวานนำเกินไป' }),
      ]),
    });

    expect(getProductionManualModulesForPaste('CP-06')[0]).toMatchObject({
      id: 'cp-06-standard-note',
      code: 'CP-06',
      subtitle: 'Cold-Ground Green Curry Module v3.1',
      ingredients: expect.arrayContaining([
        expect.objectContaining({ name: 'พริกขี้หนูเขียวสด' }),
      ]),
      sopSteps: expect.arrayContaining([
        expect.objectContaining({ label: '1', temp: '<=10°C' }),
      ]),
      troubleshooting: expect.arrayContaining([
        expect.objectContaining({ issue: 'สีแกงเขียวหวานออกโอลีฟหรือคล้ำเร็ว' }),
      ]),
    });
  });

  it('provides explicit branch menu manuals for every paste currently used in branch mode', () => {
    expect(getBranchMenuManualsForPaste('CP-01')[0]).toMatchObject({ name: 'แกงส้มปลา', pasteId: 'CP-01' });
    expect(getBranchMenuManualsForPaste('CP-02').length).toBeGreaterThan(0);
    expect(getBranchMenuManualsForPaste('CP-03')[0]).toMatchObject({ name: 'แกงกะหรี่ไก่', pasteId: 'CP-03' });
    expect(getBranchMenuManualsForPaste('CP-04').length).toBeGreaterThan(0);
    expect(getBranchMenuManualsForPaste('CP-05')[0]).toMatchObject({ name: 'พะแนงไก่', pasteId: 'CP-05' });
    expect(getBranchMenuManualsForPaste('CP-06').length).toBeGreaterThan(0);
  });

  it('backs every branch component code with a structured reference and keeps explicit branch timelines', () => {
    expect(PRODUCTION_COMPONENT_REFERENCES.length).toBeGreaterThan(0);

    for (const menu of BRANCH_MENU_MANUALS) {
      expect(menu.timeline?.length ?? 0).toBeGreaterThan(0);

      for (const component of menu.components) {
        if (component.code.startsWith('CP-')) {
          expect(CP_DATABASE[component.code]).toBeDefined();
          continue;
        }

        expect(getProductionComponentReference(component.code)).not.toBeNull();
      }
    }
  });
});