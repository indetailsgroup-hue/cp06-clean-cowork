/**
 * Unit tests for CP_DATABASE_EXPERIMENTAL (CP-06 + citrate overlay).
 *
 * Validates that the overlay shipped to disk matches the CONDITIONAL-GO verdict
 * from /cp-recipe-review 2026-04-19:
 *  - Citrate 30 g (0.3% w/w of ~10 kg paste basis)
 *  - CCP-04 reinforcement step present (≤ 20 °C at citrate addition)
 *  - Salt offset 200 g → 175 g (mid-band of 10–15% reduction)
 */
import { describe, expect, it } from 'vitest';
import { CP_DATABASE_EXPERIMENTAL } from './curryPasteExperimental';
import { CP_DATABASE } from './curryPasteData';

describe('CP_DATABASE_EXPERIMENTAL["CP-06"]', () => {
  const overlay = CP_DATABASE_EXPERIMENTAL['CP-06'];
  const base = CP_DATABASE['CP-06'];

  it('11. contains citrate ingredient with exact weight 30 g', () => {
    expect(overlay).toBeDefined();
    const citrate = overlay.ingredients.find(
      (ing) => ing.name === 'ไตรโซเดียมซิเตรต (E331(iii))',
    );
    expect(citrate).toBeDefined();
    expect(citrate?.weight_g).toBe(30);
    expect(citrate?.note).toBe('Additive');
  });

  it('12. critical_steps contains PROCESSING-NOTE reinforcing CCP-04 (≤ 20 °C)', () => {
    const note = overlay.critical_steps.find((s) => s.type === 'PROCESSING-NOTE');
    expect(note).toBeDefined();
    // Must explicitly name the ≤ 20 °C guard — this is the CCP-04 hook.
    expect(note?.description).toMatch(/≤\s*20\s*°C/);
    expect(note?.limit).toMatch(/≤\s*20\s*°C/);
  });

  it('13. salt is reduced from base 200 g to mid-band 175 g (10–15% reduction)', () => {
    // Baseline confirmation — guards against silent drift in CP_DATABASE
    const baseSalt = base.ingredients.find((ing) => ing.name === 'เกลือ');
    expect(baseSalt?.weight_g).toBe(200);

    // Overlay: salt entry (renamed to disclose the Na⁺ offset rationale)
    const overlaySalt = overlay.ingredients.find((ing) =>
      ing.name.startsWith('เกลือ'),
    );
    expect(overlaySalt).toBeDefined();
    expect(overlaySalt?.weight_g).toBe(175);

    // And confirm 175 g sits inside the declared 10–15% reduction band.
    const reductionPct = 1 - overlaySalt!.weight_g / 200;
    expect(reductionPct).toBeGreaterThanOrEqual(0.1);
    expect(reductionPct).toBeLessThanOrEqual(0.15);
  });
});
