// src/features/channel-profitability/__tests__/edge/unknownSiteCodeRejection.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for unknown-site_code channel-input rejection (Req 1.2). PURE,
// in-memory (no DB). The authoritative existence check ("the Site_Code must be
// present in public.get_active_site_codes()") is enforced server-side in
// create_channel_input (20260609000003), which raises a check_violation
// ("unknown or inactive site_code") and is exercised by the env-gated DB suites.
// A15 owns NO site list — A1 is the single source of valid Site_Codes — so
// existence is necessarily a DB-side referential check against A1.
//
// At the pure-core / schema layer where it is representable we pin:
//   - channelInputSchema requires a non-empty site_code for a site-scoped input
//     and a well-formed UUID brand_scope (a malformed/missing reference can
//     never even reach the A1 active-site check);
//   - the rejection rule itself, modelled as set membership against the A1
//     Active_Site_Code set: a site_code absent from get_active_site_codes() is
//     rejected, NEVER persisted under a default/placeholder scope.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { channelInputSchema } from '../../schemas/channelInputSchema';

const MENU_ITEM_UUID = '11111111-1111-1111-1111-111111111111';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';
const KNOWN_SITE = 'BKK-SILOM-01';
const UNKNOWN_SITE = 'BKK-NOWHERE-99';

function siteInputWith(siteCode: unknown, brandScope: unknown = BRAND_UUID) {
  return {
    kind: 'channel_price' as const,
    menu_item_id: MENU_ITEM_UUID,
    base_sales_type: 'delivery' as const,
    sub_channel: 'grabfood' as const,
    scope: 'site' as const,
    site_code: siteCode,
    brand_scope: brandScope,
    value: 120,
    vat_handling: 'inclusive' as const,
    effective_date: '2026-01-01',
    effective_end: null,
  };
}

describe('unknown-site_code channel-input rejection — schema shape gate (Req 1.2)', () => {
  it('rejects an empty site_code on a site-scoped input before it could reach the A1 check', () => {
    const result = channelInputSchema.safeParse(siteInputWith(''));
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('site_code'))).toBe(true);
  });

  it('rejects a non-UUID brand_scope before it could reach the A1 check', () => {
    const result = channelInputSchema.safeParse(siteInputWith(KNOWN_SITE, 'not-a-uuid'));
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('brand_scope'))).toBe(true);
  });

  it('accepts a well-formed site_code at the shape layer (existence is then re-checked against A1)', () => {
    // A well-formed, non-empty site_code passes the shape gate; whether the
    // Site_Code is actually an Active_Site_Code in A1 is the DB-side referential
    // check create_channel_input enforces against get_active_site_codes().
    const result = channelInputSchema.safeParse(siteInputWith(UNKNOWN_SITE));
    expect(result.success).toBe(true);
  });
});

// =============================================================================
// Req 1.2 / 8.3 — DB-OWNED existence rejection, modelled as the A1 referential
// predicate. DB OWNER: create_channel_input (20260609000003) raising
// check_violation ("unknown or inactive site_code") when the site_code (with its
// brand company_id) is absent from public.get_active_site_codes(). End-to-end
// coverage is in the env-gated DB suites. We model only the boundary rule so it
// is documented and regression-guarded: a channel input keyed to a Site_Code
// absent from the A1 active-site source is rejected, never persisted under a
// default/placeholder scope, and A15 keeps no independent site list.
// =============================================================================

interface ActiveSite {
  site_code: string;
  company_id: string;
}

/** Pure model of the A1 active-site guard create_channel_input backstops. */
function siteCodeIsActiveInA1(
  activeSites: readonly ActiveSite[],
  siteCode: string,
  brandScope: string,
): boolean {
  return activeSites.some((s) => s.site_code === siteCode && s.company_id === brandScope);
}

describe('unknown-site_code channel-input rejection — A1 active-site rule (Req 1.2, 8.3 — DB-enforced)', () => {
  const activeSites: readonly ActiveSite[] = [{ site_code: KNOWN_SITE, company_id: BRAND_UUID }];

  it('accepts an input whose site_code is an Active_Site_Code for the brand', () => {
    expect(siteCodeIsActiveInA1(activeSites, KNOWN_SITE, BRAND_UUID)).toBe(true);
  });

  it('rejects an input whose site_code is absent from the A1 active-site source', () => {
    expect(siteCodeIsActiveInA1(activeSites, UNKNOWN_SITE, BRAND_UUID)).toBe(false);
  });

  it('rejects a known site_code paired with the wrong brand company_id', () => {
    // A1 validates the (site_code, company_id) pair — a site under a different
    // brand is not a valid scope for this brand.
    const otherBrand = '99999999-9999-9999-9999-999999999999';
    expect(siteCodeIsActiveInA1(activeSites, KNOWN_SITE, otherBrand)).toBe(false);
  });

  it('never substitutes a placeholder: an empty active-site source yields no membership', () => {
    // Membership is strictly boolean — there is no fallback path that would let
    // an unknown site be silently accepted under a default scope.
    expect(siteCodeIsActiveInA1([], KNOWN_SITE, BRAND_UUID)).toBe(false);
  });
});
