import { config as loadEnv } from 'dotenv';

import {
  buildPilotAuthManifestPacket,
  DEFAULT_BRANCH_SITE_CODE,
  DEFAULT_GOVERNANCE_SITE_CODE,
  DEFAULT_MARKET_SCOPE,
} from './lib/pilotAuthPersonas.mjs';

loadEnv();

const branchSiteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || DEFAULT_BRANCH_SITE_CODE;
const governanceSiteCode = process.env.SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE?.trim()
  || process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim()
  || DEFAULT_GOVERNANCE_SITE_CODE;
const marketScope = process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || DEFAULT_MARKET_SCOPE;
const isCompact = process.argv.includes('--compact');

const packet = buildPilotAuthManifestPacket({
  branchSiteCode,
  governanceSiteCode,
  marketScope,
});

console.log(JSON.stringify(packet, null, isCompact ? 0 : 2));