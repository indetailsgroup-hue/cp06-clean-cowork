import { describe, expect, it } from 'vitest';

import {
  buildChiliOntologyValidationReport,
  loadChiliOntologyValidationInputs,
} from './lib/chiliOntologyValidation.mjs';

describe('chiliOntologyValidation', () => {
  it('passes all gates for the bundled frozen-release package', async () => {
    const loaded = await loadChiliOntologyValidationInputs();
    expect(loaded.loadErrors).toEqual([]);

    const report = buildChiliOntologyValidationReport(loaded.data, loaded.schemas, {
      loadErrors: loaded.loadErrors,
    });

    expect(report.overallStatus).toBe('passed');
    expect(report.summary.failedGateCount).toBe(0);
    expect(report.summary.assembledNodeCount).toBeGreaterThanOrEqual(1);
  });

  it('fails reference integrity when an assembly link points to a missing qc rule', async () => {
    const loaded = await loadChiliOntologyValidationInputs();
    const mutatedData = structuredClone(loaded.data);
    mutatedData.integrationTemplate.assembly_candidates[0].qc_rule_ids.push('QC-MISSING-999');

    const report = buildChiliOntologyValidationReport(mutatedData, loaded.schemas, {
      loadErrors: [],
    });

    expect(report.overallStatus).toBe('failed');
    const referenceGate = report.gates.find((gate) => gate.key === 'reference_integrity');
    expect(referenceGate?.status).toBe('failed');
    expect(referenceGate?.errors.some((error) => error.includes('QC-MISSING-999'))).toBe(true);
  });

  it('fails scientific discipline when sample records are attached to broad market nodes', async () => {
    const loaded = await loadChiliOntologyValidationInputs();
    const mutatedData = structuredClone(loaded.data);
    mutatedData.analyticalRecords.sample_records[0].node_id = 'L2_BIRD_CHILI';

    const report = buildChiliOntologyValidationReport(mutatedData, loaded.schemas, {
      loadErrors: [],
    });

    expect(report.overallStatus).toBe('failed');
    const scientificGate = report.gates.find((gate) => gate.key === 'scientific_discipline');
    expect(scientificGate?.status).toBe('failed');
    expect(scientificGate?.errors.some((error) => error.includes('L2_BIRD_CHILI'))).toBe(true);
  });
});
