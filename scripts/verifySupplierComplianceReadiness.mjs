import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

import {
  buildSupplierComplianceReadinessReport,
  renderSupplierComplianceReadinessSummary,
} from './lib/supplierComplianceReadiness.mjs';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const adminKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || null;

function readArgValue(flagName) {
  const exactIndex = process.argv.findIndex((argument) => argument === flagName);
  if (exactIndex >= 0) {
    return process.argv[exactIndex + 1]?.trim() || null;
  }

  const prefix = `${flagName}=`;
  const inlineArgument = process.argv.find((argument) => argument.startsWith(prefix));
  if (inlineArgument) {
    return inlineArgument.slice(prefix.length).trim() || null;
  }

  return null;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!projectUrl) {
  fail('Missing SUPABASE_PROJECT_URL or VITE_SUPABASE_URL in the environment.');
}

if (!adminKey) {
  fail('Missing SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in the environment.');
}

const evaluationWindowSize = Number(readArgValue('--window-size') || '12');
if (!Number.isFinite(evaluationWindowSize) || evaluationWindowSize <= 0) {
  fail('Window size must be a positive number.');
}

const shouldPrintJsonSummary = process.argv.includes('--report-json');
const supplierReadinessReportPath = readArgValue('--report-file')
  || process.env.PILOT_SUPPLIER_COMPLIANCE_EVIDENCE_PATH?.trim()
  || null;

function createAdminClient() {
  return createClient(projectUrl, adminKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

async function writeSupplierReadinessReport(report) {
  if (!supplierReadinessReportPath) {
    return null;
  }

  const resolvedPath = resolve(supplierReadinessReportPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

async function main() {
  const client = createAdminClient();

  const { data: sourceLots, error: sourceLotsError } = await client
    .from('source_lots')
    .select('id, internal_lot_code, supplier_code, supplier_lot_code, ingredient_key, received_at, expiry_at, coa_reference, incoming_qc_status, approved_vendor_id')
    .order('received_at', { ascending: false })
    .limit(evaluationWindowSize);

  if (sourceLotsError) {
    throw new Error(`source_lots readiness query: ${sourceLotsError.message}`);
  }

  const sourceLotIds = (sourceLots ?? []).map((sourceLot) => sourceLot.id);
  const approvedVendorIds = [...new Set((sourceLots ?? [])
    .map((sourceLot) => sourceLot.approved_vendor_id)
    .filter((vendorId) => typeof vendorId === 'string' && vendorId.trim().length > 0))];

  const [{ data: coas, error: coasError }, { data: vendors, error: vendorsError }] = await Promise.all([
    sourceLotIds.length > 0
      ? client
        .from('supplier_coa_records')
        .select('id, coa_code, source_lot_id, vendor_id, verification_status, updated_at, created_at, certificate_reference, document_uri')
        .in('source_lot_id', sourceLotIds)
      : Promise.resolve({ data: [], error: null }),
    approvedVendorIds.length > 0
      ? client
        .from('approved_vendors')
        .select('id, vendor_name, approval_status')
        .in('id', approvedVendorIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (coasError) {
    throw new Error(`supplier_coa_records readiness query: ${coasError.message}`);
  }

  if (vendorsError) {
    throw new Error(`approved_vendors readiness query: ${vendorsError.message}`);
  }

  const report = buildSupplierComplianceReadinessReport({
    sourceLots: sourceLots ?? [],
    coas: coas ?? [],
    vendors: vendors ?? [],
    evaluationWindowSize,
  });
  const reportPath = await writeSupplierReadinessReport(report);

  if (shouldPrintJsonSummary) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderSupplierComplianceReadinessSummary(report));
  }

  if (reportPath) {
    console.log(`Wrote supplier compliance readiness report to ${reportPath}`);
  }

  if (report.overallStatus !== 'passed') {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});