// src/features/ai-assistant-autonomy-ladder/__tests__/unit/schemas.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the AI Assistant Autonomy Ladder Zod schemas.
// In-memory, no DB. Covers:
//   - actionTypeSchema: non-low => ceiling <= L1 refine, r02_bound => high refine
//     (Req 1.6, 2.1)
//   - policySchema: scope / scope_ref shape (Req 2.1)
//   - executeActionSchema: site_code {CITY}-{AREA}-{SEQ} regex + payload (Req 4.1)
//   - reverseSchema: action_log_id uuid (Req 7.2)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { actionTypeSchema } from '../../schemas/actionTypeSchema';
import { policySchema } from '../../schemas/policySchema';
import { executeActionSchema } from '../../schemas/executeActionSchema';
import { reverseSchema } from '../../schemas/reverseSchema';

const UUID = '11111111-1111-1111-1111-111111111111';

describe('actionTypeSchema — valid registrations', () => {
  it('accepts a low-risk action with an L3 ceiling', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'submit_purchase_order',
      risk_class: 'low',
      max_allowed_tier: 'L3_auto_with_notify',
      r02_bound: false,
      description: 'Submit a within-par purchase order',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a high + r02_bound action capped at L1_propose', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'release_recipe',
      risk_class: 'high',
      max_allowed_tier: 'L1_propose',
      r02_bound: true,
      description: 'Release a recipe version through the R-02 gate',
    });
    expect(result.success).toBe(true);
  });

  it('defaults r02_bound to false when omitted', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'adjust_par',
      risk_class: 'low',
      max_allowed_tier: 'L2_auto_within_guardrail',
      description: 'Adjust a par level',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.r02_bound).toBe(false);
    }
  });
});

describe('actionTypeSchema — non-low ceiling refine (Req 1.3, 1.4, 1.6; P2)', () => {
  it.each(['medium', 'high'] as const)(
    'rejects a %s-risk action with an L2 ceiling',
    (risk) => {
      const result = actionTypeSchema.safeParse({
        action_type: 'x',
        risk_class: risk,
        max_allowed_tier: 'L2_auto_within_guardrail',
        r02_bound: false,
        description: 'desc',
      });
      expect(result.success).toBe(false);
    },
  );

  it('rejects a high-risk action with an L3 ceiling', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'x',
      risk_class: 'high',
      max_allowed_tier: 'L3_auto_with_notify',
      r02_bound: false,
      description: 'desc',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a medium-risk action at the L1 boundary', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'x',
      risk_class: 'medium',
      max_allowed_tier: 'L1_propose',
      r02_bound: false,
      description: 'desc',
    });
    expect(result.success).toBe(true);
  });
});

describe('actionTypeSchema — r02_bound implies high refine (Req 1.2; P2)', () => {
  it.each(['low', 'medium'] as const)(
    'rejects an r02_bound action with risk_class %s',
    (risk) => {
      const result = actionTypeSchema.safeParse({
        action_type: 'x',
        risk_class: risk,
        max_allowed_tier: 'L1_propose',
        r02_bound: true,
        description: 'desc',
      });
      expect(result.success).toBe(false);
    },
  );

  it('accepts an r02_bound action when risk_class is high', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'x',
      risk_class: 'high',
      max_allowed_tier: 'L0_advisory',
      r02_bound: true,
      description: 'desc',
    });
    expect(result.success).toBe(true);
  });
});

describe('actionTypeSchema — basic field validation', () => {
  it('rejects an empty action_type', () => {
    const result = actionTypeSchema.safeParse({
      action_type: '',
      risk_class: 'low',
      max_allowed_tier: 'L0_advisory',
      description: 'desc',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty description', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'x',
      risk_class: 'low',
      max_allowed_tier: 'L0_advisory',
      description: '',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown risk_class', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'x',
      risk_class: 'critical',
      max_allowed_tier: 'L0_advisory',
      description: 'desc',
    });
    expect(result.success).toBe(false);
  });
});

describe('policySchema — scope / scope_ref shape (Req 2.1)', () => {
  it('accepts a global policy with no scope_ref', () => {
    const result = policySchema.safeParse({
      action_type: 'submit_purchase_order',
      scope: 'global',
      tier: 'L1_propose',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a global policy that carries a scope_ref', () => {
    const result = policySchema.safeParse({
      action_type: 'submit_purchase_order',
      scope: 'global',
      scope_ref: 'BKK-SILOM-01',
      tier: 'L1_propose',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a site policy with a scope_ref', () => {
    const result = policySchema.safeParse({
      action_type: 'submit_purchase_order',
      scope: 'site',
      scope_ref: 'BKK-SILOM-01',
      tier: 'L2_auto_within_guardrail',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a role policy with a scope_ref', () => {
    const result = policySchema.safeParse({
      action_type: 'submit_purchase_order',
      scope: 'role',
      scope_ref: 'branch_manager',
      tier: 'L1_propose',
    });
    expect(result.success).toBe(true);
  });

  it.each(['role', 'site'] as const)(
    'rejects a %s policy missing its scope_ref',
    (scope) => {
      const result = policySchema.safeParse({
        action_type: 'submit_purchase_order',
        scope,
        tier: 'L1_propose',
      });
      expect(result.success).toBe(false);
    },
  );

  it('accepts an effective window of ISO datetimes', () => {
    const result = policySchema.safeParse({
      action_type: 'submit_purchase_order',
      scope: 'global',
      tier: 'L1_propose',
      effective_from: '2026-06-06T00:00:00.000Z',
      effective_to: '2026-07-06T00:00:00.000Z',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-ISO effective_from', () => {
    const result = policySchema.safeParse({
      action_type: 'submit_purchase_order',
      scope: 'global',
      tier: 'L1_propose',
      effective_from: '2026-06-06',
    });
    expect(result.success).toBe(false);
  });
});

describe('executeActionSchema — site_code regex + payload (Req 4.1)', () => {
  it.each(['BKK-SILOM-01', 'CNX-NIMMAN-02', 'BKK-A1-99'])(
    'accepts canonical site_code %s',
    (site_code) => {
      const result = executeActionSchema.safeParse({
        action_type: 'submit_purchase_order',
        payload: { qty: 5 },
        site_code,
      });
      expect(result.success).toBe(true);
    },
  );

  it.each([
    ['lowercase city', 'bkk-silom-01'],
    ['missing sequence', 'BKK-SILOM'],
    ['one-digit sequence', 'BKK-SILOM-1'],
    ['two-letter city', 'BK-SILOM-01'],
    ['empty', ''],
  ])('rejects malformed site_code: %s', (_label, site_code) => {
    const result = executeActionSchema.safeParse({
      action_type: 'submit_purchase_order',
      payload: {},
      site_code,
    });
    expect(result.success).toBe(false);
  });

  it('accepts an empty payload object', () => {
    const result = executeActionSchema.safeParse({
      action_type: 'submit_purchase_order',
      payload: {},
      site_code: 'BKK-SILOM-01',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-object payload', () => {
    const result = executeActionSchema.safeParse({
      action_type: 'submit_purchase_order',
      payload: 'not-an-object',
      site_code: 'BKK-SILOM-01',
    });
    expect(result.success).toBe(false);
  });

  it('accepts an optional agent_run_id when it is a valid uuid', () => {
    const result = executeActionSchema.safeParse({
      action_type: 'submit_purchase_order',
      payload: { qty: 1 },
      site_code: 'BKK-SILOM-01',
      agent_run_id: UUID,
    });
    expect(result.success).toBe(true);
  });

  it('rejects an agent_run_id that is not a uuid', () => {
    const result = executeActionSchema.safeParse({
      action_type: 'submit_purchase_order',
      payload: { qty: 1 },
      site_code: 'BKK-SILOM-01',
      agent_run_id: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty action_type', () => {
    const result = executeActionSchema.safeParse({
      action_type: '',
      payload: {},
      site_code: 'BKK-SILOM-01',
    });
    expect(result.success).toBe(false);
  });
});

describe('reverseSchema — action_log_id uuid (Req 7.2)', () => {
  it('accepts a valid uuid', () => {
    const result = reverseSchema.safeParse({ action_log_id: UUID });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid uuid', () => {
    const result = reverseSchema.safeParse({ action_log_id: 'nope' });
    expect(result.success).toBe(false);
  });

  it('rejects a missing action_log_id', () => {
    const result = reverseSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});
