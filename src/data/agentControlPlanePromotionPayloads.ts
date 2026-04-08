import type { AgentArtifactPromotionTarget, AgentArtifactType } from './agentOrchestration';
import { buildDs01SourceProvenanceSummary, type Ds01IntakeSourceProvenance } from './ds01Intake';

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

function normalizeObjectRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function pickFirstText(...values: unknown[]): string | null {
  for (const value of values) {
    const normalizedValue = normalizeText(value);
    if (normalizedValue !== null) {
      return normalizedValue;
    }
  }

  return null;
}

function normalizeDs01SourceProvenance(value: unknown): Ds01IntakeSourceProvenance | null {
  const normalizedRecord = normalizeObjectRecord(value);
  return normalizedRecord ? (normalizedRecord as Ds01IntakeSourceProvenance) : null;
}

function buildSourceProvenanceSummaryText(value: unknown): string | null {
  const summary = buildDs01SourceProvenanceSummary(normalizeDs01SourceProvenance(value));
  return summary.length > 0 ? summary.join(', ') : null;
}

function extractVersionLabelFromPackageVersion(packageVersion: string | null): string | null {
  if (!packageVersion) {
    return null;
  }

  const matchedVersionLabel = packageVersion.match(/-(\d{4}\.\d{2}-[A-Z0-9.-]+)$/i);
  return matchedVersionLabel?.[1]?.toUpperCase() ?? null;
}

function deriveCanonicalNameFromTitle(title: string | null): string | null {
  if (!title) {
    return null;
  }

  const normalizedTitle = title
    .replace(/\s+Draft Knowledge Package$/i, '')
    .replace(/\s+Knowledge Package$/i, '')
    .trim();

  return normalizedTitle || title;
}

function extractFirstSection(documentPayload: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!documentPayload || !Array.isArray(documentPayload.sections)) {
    return null;
  }

  for (const section of documentPayload.sections) {
    const normalizedSection = normalizeObjectRecord(section);
    if (normalizedSection) {
      return normalizedSection;
    }
  }

  return null;
}

function mergeMetadata(
  baseMetadata: Record<string, unknown> | null,
  additions: Record<string, unknown>,
): Record<string, unknown> | null {
  const mergedMetadata = compactRecord({
    ...additions,
    ...(baseMetadata ?? {}),
  });

  return Object.keys(mergedMetadata).length > 0 ? mergedMetadata : null;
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
  const packagePayload = normalizeObjectRecord(payload.knowledge_package_payload);
  const packageShell = normalizeObjectRecord(payload.package_shell);
  const documentPayload = normalizeObjectRecord(payload.knowledge_document_payload);
  const firstDocumentSection = extractFirstSection(documentPayload);
  const sourceProvenance = normalizeDs01SourceProvenance(payload.source_provenance);
  const sourceProvenanceSummary = buildSourceProvenanceSummaryText(sourceProvenance);
  const workflowCode = pickFirstText(payload.workflow_code, context.workflowCode);
  const workflowRequestSummary = pickFirstText(payload.request_summary, context.workflowRequestSummary);
  const runtimeKey = normalizeRuntimeKey(pickFirstText(payload.runtime_key, context.workflowRuntimeKey));
  const requestedBy = pickFirstText(payload.requested_by, payload.created_by, context.createdBy) ?? context.createdBy;

  if (context.promotionTarget === 'knowledge_package_upsert') {
    const nestedPackageTitle = pickFirstText(packagePayload?.package_title, packageShell?.package_title);
    const title = pickFirstText(payload.title, nestedPackageTitle, workflowRequestSummary, context.artifactTitle);
    const packageVersion = pickFirstText(payload.package_version, packagePayload?.package_version, packageShell?.package_version);
    const changeSummary = pickFirstText(payload.change_summary)
      ?? [
        `Promoted from ${workflowCode ?? 'agent workflow'}`,
        sourceProvenanceSummary ? `source ${sourceProvenanceSummary}` : null,
      ].filter((part): part is string => Boolean(part)).join(' | ');

    return compactRecord({
      family_code: pickFirstText(payload.family_code, packagePayload?.family_code, packageShell?.family_code, runtimeKey ? `PF-${runtimeKey}` : null),
      canonical_name: pickFirstText(
        payload.canonical_name,
        packagePayload?.canonical_name,
        nestedPackageTitle ? deriveCanonicalNameFromTitle(nestedPackageTitle) : null,
        runtimeKey,
        deriveCanonicalNameFromTitle(title),
        title,
      ),
      domain_type: pickFirstText(payload.domain_type, packagePayload?.domain_type, packageShell?.domain_type, inferDomainType(runtimeKey)),
      version_label: pickFirstText(
        payload.version_label,
        extractVersionLabelFromPackageVersion(packageVersion),
        buildVersionLabel(context.createdAt, workflowCode),
      ),
      title,
      objective: pickFirstText(
        payload.objective,
        packagePayload?.objective,
        packageShell?.package_objective,
        workflowRequestSummary,
        'Generated from agent workflow',
      ),
      source_channel: pickFirstText(payload.source_channel, 'ai_generated'),
      risk_level: pickFirstText(payload.risk_level, 'low'),
      change_summary: changeSummary,
      created_by: requestedBy,
      human_owner: pickFirstText(payload.human_owner, requestedBy),
      open_review: normalizeBoolean(payload.open_review) ?? normalizeBoolean(packagePayload?.open_review) ?? false,
    });
  }

  if (context.promotionTarget === 'knowledge_document_upsert') {
    const stepOrder = normalizeInteger(payload.step_order) ?? normalizeInteger(documentPayload?.step_order);
    const sectionNumber = stepOrder === null ? null : String(stepOrder).padStart(2, '0');
    const derivedMetadata = mergeMetadata(
      normalizeObjectRecord(payload.metadata) ?? normalizeObjectRecord(documentPayload?.metadata),
      compactRecord({
        family_code: pickFirstText(documentPayload?.family_code, payload.family_code),
        package_version: pickFirstText(documentPayload?.package_version, payload.package_version),
        projection_scope: pickFirstText(documentPayload?.projection_scope),
        source_provenance: sourceProvenance,
      }),
    );

    return compactRecord({
      package_id: pickFirstText(payload.package_id, documentPayload?.package_id),
      doc_code: pickFirstText(payload.doc_code, documentPayload?.doc_code, sectionNumber ? `PK${sectionNumber}` : 'PK01'),
      document_type: pickFirstText(
        payload.document_type,
        documentPayload?.document_type,
        inferDocumentType(pickFirstText(payload.agent_key, documentPayload?.agent_key)),
      ),
      title: pickFirstText(payload.title, documentPayload?.title, workflowRequestSummary, context.artifactTitle),
      section_key: pickFirstText(
        payload.section_key,
        documentPayload?.section_key,
        firstDocumentSection?.section_key,
        sectionNumber ? `step_${sectionNumber}` : 'step_01',
      ),
      section_heading: pickFirstText(
        payload.section_heading,
        firstDocumentSection?.title,
        firstDocumentSection?.summary,
        payload.objective,
        workflowRequestSummary,
      ),
      source_uri: pickFirstText(payload.source_uri, sourceProvenance?.sourceReference),
      metadata: derivedMetadata,
    });
  }

  return {};
}