import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  coaVerificationStatuses,
  vendorApprovalStatuses,
  type CoaVerificationStatus,
  type VendorApprovalStatus,
} from '../../../data/supplierCompliance';

export type SupplierComplianceReferenceCard = {
  title: string;
  emphasis: string;
  detail: string;
  tone: 'neutral' | 'warning' | 'success';
};

export type SupplierComplianceStage<TStatus extends string> = {
  status: TStatus;
  label: string;
  description: string;
};

export type SupplierComplianceRuntimeBundle = {
  headline: string;
  summary: string;
  referenceCards: SupplierComplianceReferenceCard[];
  governanceChecklist: string[];
  operatorNotes: string[];
  vendorApprovalStages: SupplierComplianceStage<VendorApprovalStatus>[];
  coaVerificationStages: SupplierComplianceStage<CoaVerificationStatus>[];
};

export type SupplierComplianceReleaseRow = {
  id: string;
  released_at: string | null;
  bundle_snapshot: unknown;
};

type SupplierComplianceReleaseQuery = {
  select(columns: string): SupplierComplianceReleaseQuery;
  eq(column: string, value: string): SupplierComplianceReleaseQuery;
  maybeSingle(): Promise<{ data: SupplierComplianceReleaseRow | null; error: { message: string } | null }>;
};

export interface SupplierComplianceReleaseClient {
  from(table: 'release_projections'): SupplierComplianceReleaseQuery;
}

export type SupplierComplianceReleaseSource = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error' | 'invalid-release-projection';
  bundle: SupplierComplianceRuntimeBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export const SUPPLIER_COMPLIANCE_RUNTIME_KEY = 'supplier_compliance_reference_layer';
export const SUPPLIER_COMPLIANCE_BUNDLE_TYPE = 'supplier_compliance_runtime_bundle';

const FALLBACK_SUPPLIER_COMPLIANCE_BUNDLE: SupplierComplianceRuntimeBundle = {
  headline: 'Supplier Compliance Runtime',
  summary: 'หน้าจอนี้แยก release-backed guidance ออกจาก live governance actions เพื่อไม่ให้ vendor truth, COA evidence, และ branch-safe read path drift กันเอง',
  referenceCards: [
    {
      title: 'Approval authority',
      emphasis: 'food_science, finance, qa_release, executive_owner, admin',
      detail: 'สถานะ vendor เปลี่ยนผ่าน RPC เท่านั้น และ revoked เป็น terminal state ตาม phase-2b contract',
      tone: 'success',
    },
    {
      title: 'COA intake gate',
      emphasis: 'approved vendor + existing source lot',
      detail: 'record_supplier_coa(...) รับได้เฉพาะ vendor ที่ approved หรือ conditionally approved และ lot ที่มีอยู่จริง',
      tone: 'warning',
    },
    {
      title: 'Branch-safe boundary',
      emphasis: 'site roles see COA only after lot-to-batch linkage',
      detail: 'approved_vendors ยังเป็น governance-only read จึงไม่ควรอ้างว่ามี branch-wide vendor browsing บน current main',
      tone: 'neutral',
    },
  ],
  governanceChecklist: [
    'ยืนยันว่า vendor status และ risk state มาจาก RPC ไม่ใช่ local draft collection',
    'บังคับ marker results เป็น JSON object และ sampling window ต้องไม่ย้อนเวลา',
    'แยกการบันทึก COA ออกจากการ verify COA เป็นคนละ action เพื่อรักษา audit trail',
    'รักษาขอบเขต branch read ให้เห็นเฉพาะ lot ที่โยงกลับ site ตัวเองได้จริง',
  ],
  operatorNotes: [
    'current main ยังไม่รองรับ vendor master creation/editing ผ่าน runtime UI',
    'recent source lot cards ใช้ prefill approved vendor และ certificate reference ได้เมื่อ lot มี governance link อยู่แล้ว แต่ current main ยังไม่ auto-link source lot ให้จากหน้า runtime นี้',
    'recent source lot intake จะดัน lots ที่ยังไม่มี visible COA หรือยัง pending verification ขึ้นก่อน เพื่อช่วย HQ ปิด must-do supplier COA queue ของ pilot',
    'ถ้าต้องการผูก release projection กับ COA ให้ระบุ release projection id ตอนบันทึก COA โดยตรง',
    'accepted_with_deviation และ rejected ต้องมี deviation summary ตาม contract',
    'สถานะ superseded เป็น historical-only ใน current main; runtime verify path ยังไม่เปิดจนกว่าจะมี replacement-link contract ที่พิสูจน์ผู้แทน COA ได้',
  ],
  vendorApprovalStages: [
    {
      status: 'pending_review',
      label: 'Pending review',
      description: 'รอ HQ qualification decision ก่อนเปิดให้ใช้ใน COA workflow',
    },
    {
      status: 'approved',
      label: 'Approved',
      description: 'ผ่าน qualification เต็มรูปแบบและใช้กับ COA intake ได้',
    },
    {
      status: 'conditionally_approved',
      label: 'Conditionally approved',
      description: 'ใช้ได้ภายใต้ guardrail หรือ follow-up เฉพาะที่ต้องติดตามต่อ',
    },
    {
      status: 'suspended',
      label: 'Suspended',
      description: 'พักการใช้ชั่วคราวและต้องบันทึก suspension reason ทุกครั้ง',
    },
    {
      status: 'revoked',
      label: 'Revoked',
      description: 'ยกเลิกถาวรและไม่สามารถย้อนกลับไป pending_review ได้',
    },
  ],
  coaVerificationStages: [
    {
      status: 'pending',
      label: 'Pending',
      description: 'เพิ่งบันทึกเข้าระบบและยังไม่มี verification decision',
    },
    {
      status: 'accepted',
      label: 'Accepted',
      description: 'ผ่าน objective QC ตามเกณฑ์ที่กำหนดโดยไม่พบ deviation สำคัญ',
    },
    {
      status: 'accepted_with_deviation',
      label: 'Accepted with deviation',
      description: 'ผ่านแบบมีเงื่อนไข และต้องแนบ deviation summary เสมอ',
    },
    {
      status: 'rejected',
      label: 'Rejected',
      description: 'ไม่ผ่านเกณฑ์และต้องระบุ deviation summary เพื่อใช้กับ CAPA หรือ follow-up',
    },
    {
      status: 'superseded',
      label: 'Superseded',
      description: 'ใช้สำหรับ historical lifecycle เท่านั้น; current main ยังไม่เปิด runtime verify path นี้จนกว่าจะมี replacement-link contract',
    },
  ],
};

function cloneStage<TStatus extends string>(stage: SupplierComplianceStage<TStatus>): SupplierComplianceStage<TStatus> {
  return {
    status: stage.status,
    label: stage.label,
    description: stage.description,
  };
}

function cloneReferenceCard(card: SupplierComplianceReferenceCard): SupplierComplianceReferenceCard {
  return {
    title: card.title,
    emphasis: card.emphasis,
    detail: card.detail,
    tone: card.tone,
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isReferenceCard(value: unknown): value is SupplierComplianceReferenceCard {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Partial<SupplierComplianceReferenceCard>;
  return typeof candidate.title === 'string'
    && typeof candidate.emphasis === 'string'
    && typeof candidate.detail === 'string'
    && (candidate.tone === 'neutral' || candidate.tone === 'warning' || candidate.tone === 'success');
}

function isVendorApprovalStatus(value: unknown): value is VendorApprovalStatus {
  return typeof value === 'string' && vendorApprovalStatuses.includes(value as VendorApprovalStatus);
}

function isCoaVerificationStatus(value: unknown): value is CoaVerificationStatus {
  return typeof value === 'string' && coaVerificationStatuses.includes(value as CoaVerificationStatus);
}

function isStage<TStatus extends string>(
  value: unknown,
  statusGuard: (status: unknown) => status is TStatus,
): value is SupplierComplianceStage<TStatus> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Partial<SupplierComplianceStage<TStatus>>;
  return statusGuard(candidate.status)
    && typeof candidate.label === 'string'
    && typeof candidate.description === 'string';
}

function hasExactStageCoverage<TStatus extends string>(
  stages: SupplierComplianceStage<TStatus>[],
  expectedStatuses: readonly TStatus[],
): boolean {
  if (stages.length !== expectedStatuses.length) {
    return false;
  }

  const seenStatuses = new Set<TStatus>();

  for (const stage of stages) {
    if (seenStatuses.has(stage.status)) {
      return false;
    }

    seenStatuses.add(stage.status);
  }

  return expectedStatuses.every((status) => seenStatuses.has(status));
}

function isSupplierComplianceRuntimeBundle(value: unknown): value is SupplierComplianceRuntimeBundle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Partial<SupplierComplianceRuntimeBundle>;
  return typeof candidate.headline === 'string'
    && typeof candidate.summary === 'string'
    && Array.isArray(candidate.referenceCards)
    && candidate.referenceCards.every(isReferenceCard)
    && isStringArray(candidate.governanceChecklist)
    && isStringArray(candidate.operatorNotes)
    && Array.isArray(candidate.vendorApprovalStages)
    && candidate.vendorApprovalStages.every((stage) => isStage(stage, isVendorApprovalStatus))
    && hasExactStageCoverage(candidate.vendorApprovalStages, vendorApprovalStatuses)
    && Array.isArray(candidate.coaVerificationStages)
    && candidate.coaVerificationStages.every((stage) => isStage(stage, isCoaVerificationStatus))
    && hasExactStageCoverage(candidate.coaVerificationStages, coaVerificationStatuses);
}

function cloneSupplierComplianceBundle(bundle: SupplierComplianceRuntimeBundle): SupplierComplianceRuntimeBundle {
  return {
    headline: bundle.headline,
    summary: bundle.summary,
    referenceCards: bundle.referenceCards.map(cloneReferenceCard),
    governanceChecklist: [...bundle.governanceChecklist],
    operatorNotes: [...bundle.operatorNotes],
    vendorApprovalStages: bundle.vendorApprovalStages.map(cloneStage),
    coaVerificationStages: bundle.coaVerificationStages.map(cloneStage),
  };
}

export function buildFallbackSupplierComplianceBundle(): SupplierComplianceRuntimeBundle {
  return cloneSupplierComplianceBundle(FALLBACK_SUPPLIER_COMPLIANCE_BUNDLE);
}

export async function loadSupplierComplianceReleaseSource(
  client: SupplierComplianceReleaseClient | null = getSupabaseClient() as unknown as SupplierComplianceReleaseClient | null,
): Promise<SupplierComplianceReleaseSource> {
  const fallbackBundle = buildFallbackSupplierComplianceBundle();

  if (!client) {
    return {
      status: 'local-fallback',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'supabase-unconfigured',
    };
  }

  try {
    const { data, error } = await client
      .from('release_projections')
      .select('id, bundle_snapshot, released_at')
      .eq('runtime_key', SUPPLIER_COMPLIANCE_RUNTIME_KEY)
      .eq('bundle_type', SUPPLIER_COMPLIANCE_BUNDLE_TYPE)
      .eq('release_status', 'active')
      .maybeSingle();

    if (error) {
      return {
        status: 'supabase-error',
        bundle: fallbackBundle,
        projectionId: null,
        releasedAt: null,
        detail: error.message,
      };
    }

    if (!data) {
      return {
        status: 'local-fallback',
        bundle: fallbackBundle,
        projectionId: null,
        releasedAt: null,
        detail: 'no-active-release',
      };
    }

    if (!isSupplierComplianceRuntimeBundle(data.bundle_snapshot)) {
      return {
        status: 'invalid-release-projection',
        bundle: fallbackBundle,
        projectionId: data.id,
        releasedAt: data.released_at,
        detail: 'invalid-bundle-snapshot',
      };
    }

    return {
      status: 'release-projection',
      bundle: cloneSupplierComplianceBundle(data.bundle_snapshot),
      projectionId: data.id,
      releasedAt: data.released_at,
      detail: 'active-release-found',
    };
  } catch (error) {
    return {
      status: 'supabase-error',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}