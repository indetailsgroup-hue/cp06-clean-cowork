import type { AgentArtifactPromotionTarget, AgentArtifactType } from './agentOrchestration';

type PromotionPayloadContext = {
  promotionTarget: AgentArtifactPromotionTarget;
  artifactType: AgentArtifactType | string;
  artifactTitle: string;
  artifactPayload: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
  workflowCode?: string | null;
  workflowRequestSummary?: string | null;
  workflowRuntimeKey?: string | null;
};

function normalizeText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function normalizeBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const normalizedValue = value.trim().toLowerCase();
    if (normalizedValue === 'true') {
      return true;
    }

    if (normalizedValue === 'false') {
      return false;
    }
  }

  return null;
}

function normalizeInteger(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    const parsedValue = Number.parseInt(value, 10);
    return Number.isNaN(parsedValue) ? null : parsedValue;
  }

  return null;
}

function compactRecord(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== null && value !== undefined && value !== ''),
  );
}

function normalizeRuntimeKey(runtimeKey: string | null): string | null {
  return runtimeKey ? runtimeKey.toUpperCase() : null;
}

function inferDomainType(runtimeKey: string | null): string {
  if (!runtimeKey) {
    return 'knowledge_domain';
  }

  if (runtimeKey.startsWith('CP-')) {
    return 'curry_paste';
  }

  if (runtimeKey.startsWith('MS-')) {
    return 'master_sauce';
  }

  return 'knowledge_domain';
}

function inferDocumentType(agentKey: string | null): 'science' | 'process' | 'qa' {
  if (agentKey === 'food_science_reviewer') {
    return 'science';
  }

  if (agentKey === 'release_qa_reviewer') {
    return 'qa';
  }

  return 'process';
}

function buildVersionLabel(createdAt: string, workflowCode: string | null): string {
  const createdDate = new Date(createdAt);
  const year = Number.isNaN(createdDate.getTime()) ? '2026' : String(createdDate.getUTCFullYear());
  const month = Number.isNaN(createdDate.getTime())
    ? '04'
    : String(createdDate.getUTCMonth() + 1).padStart(2, '0');
  const workflowSuffix = (workflowCode ?? 'AI0001').replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase() || 'AI0001';

  return `${year}.${month}-${workflowSuffix}`;
}

export function buildDefaultAgentPromotionPayload(context: PromotionPayloadContext): Record<string, unknown> {
  const payload = context.artifactPayload;
  const workflowCode = normalizeText(payload.workflow_code) ?? normalizeText(context.workflowCode);
  const workflowRequestSummary = normalizeText(payload.request_summary) ?? normalizeText(context.workflowRequestSummary);
  const runtimeKey = normalizeRuntimeKey(
    normalizeText(payload.runtime_key) ?? normalizeText(context.workflowRuntimeKey),
  );
  const requestedBy = normalizeText(payload.requested_by) ?? normalizeText(payload.created_by) ?? context.createdBy;

  if (context.promotionTarget === 'knowledge_package_upsert') {
    const title = normalizeText(payload.title) ?? workflowRequestSummary ?? context.artifactTitle;

    return compactRecord({
      family_code: normalizeText(payload.family_code) ?? (runtimeKey ? `PF-${runtimeKey}` : null),
      canonical_name: normalizeText(payload.canonical_name) ?? runtimeKey ?? title,
      domain_type: normalizeText(payload.domain_type) ?? inferDomainType(runtimeKey),
      version_label: normalizeText(payload.version_label) ?? buildVersionLabel(context.createdAt, workflowCode),
      title,
      objective: normalizeText(payload.objective) ?? workflowRequestSummary ?? 'Generated from agent workflow',
      source_channel: normalizeText(payload.source_channel) ?? 'ai_generated',
      risk_level: normalizeText(payload.risk_level) ?? 'low',
      change_summary: normalizeText(payload.change_summary) ?? `Promoted from ${workflowCode ?? 'agent workflow'}`,
      created_by: requestedBy,
      human_owner: normalizeText(payload.human_owner) ?? requestedBy,
      open_review: normalizeBoolean(payload.open_review) ?? false,
    });
  }

  if (context.promotionTarget === 'knowledge_document_upsert') {
    const stepOrder = normalizeInteger(payload.step_order);
    const sectionNumber = stepOrder === null ? null : String(stepOrder).padStart(2, '0');

    return compactRecord({
      doc_code: normalizeText(payload.doc_code) ?? (sectionNumber ? `PK${sectionNumber}` : 'PK01'),
      document_type: normalizeText(payload.document_type) ?? inferDocumentType(normalizeText(payload.agent_key)),
      title: normalizeText(payload.title) ?? workflowRequestSummary ?? context.artifactTitle,
      section_key: normalizeText(payload.section_key) ?? (sectionNumber ? `step_${sectionNumber}` : 'step_01'),
      section_heading: normalizeText(payload.section_heading) ?? normalizeText(payload.objective) ?? workflowRequestSummary,
    });
  }

  return {};
}