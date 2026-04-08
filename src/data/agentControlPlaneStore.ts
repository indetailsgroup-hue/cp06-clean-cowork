import {
  getAgentDefinitionByKey,
  getPromotionTargetEntityType,
  getPromotionTargetsForArtifactType,
  getWorkflowTemplateByType,
  inferAgentArtifactTypeFromOutput,
  type AgentArtifactPromotionTarget,
  type AgentArtifactStatus,
  type AgentArtifactType,
  type AgentHandoffStatus,
  type AgentRunStatus,
  type AgentWorkflowStatus,
  type AgentWorkflowTemplateType,
} from './agentOrchestration';
import { buildDs01SourceProvenanceSummary, type Ds01IntakeDraftBundle } from './ds01Intake';

export const AGENT_CONTROL_PLANE_STORAGE_KEY = 'thai-curry-agent-control-plane';

export interface AgentControlPlaneWorkflowRecord {
  id: string;
  workflowCode: string;
  workflowType: AgentWorkflowTemplateType;
  workflowStatus: AgentWorkflowStatus;
  title: string;
  requestedBy: string;
  siteCode: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  resultSummary: string | null;
}

export interface AgentControlPlaneRunRecord {
  id: string;
  workflowId: string;
  agentKey: string;
  runSequence: number;
  runStatus: AgentRunStatus;
  triggeredBy: string;
  objective: string;
  outputSummary: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface AgentControlPlaneHandoffRecord {
  id: string;
  workflowId: string;
  fromRunId: string;
  toAgentKey: string;
  handoffStatus: AgentHandoffStatus;
  handoffReason: string;
  createdAt: string;
}

export interface AgentControlPlaneArtifactRecord {
  id: string;
  workflowId: string;
  runId: string;
  artifactType: AgentArtifactType;
  artifactStatus: AgentArtifactStatus;
  title: string;
  payloadSummary: string;
  artifactPayload: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  promotedAt: string | null;
  promotionTarget: AgentArtifactPromotionTarget | null;
  linkedEntityType: string | null;
  linkedEntityId: string | null;
}

export interface AgentControlPlaneBusinessEntityRecord {
  id: string;
  workflowId: string;
  sourceArtifactId: string;
  entityType: string;
  entityCode: string;
  title: string;
  siteCode: string | null;
  status: string;
  createdBy: string;
  createdAt: string;
}

export interface AgentControlPlaneState {
  workflows: AgentControlPlaneWorkflowRecord[];
  runs: AgentControlPlaneRunRecord[];
  handoffs: AgentControlPlaneHandoffRecord[];
  artifacts: AgentControlPlaneArtifactRecord[];
  businessEntities: AgentControlPlaneBusinessEntityRecord[];
}

type StartWorkflowSimulationArgs = {
  workflowType: AgentWorkflowTemplateType;
  requestedBy: string;
  siteCode: string | null;
};

type SeedDs01IntakeWorkflowArgs = {
  bundle: Ds01IntakeDraftBundle;
  requestedBy: string;
  siteCode: string | null;
  sourceFileName?: string | null;
};

export type SeedDs01IntakeWorkflowResult = {
  state: AgentControlPlaneState;
  workflow: AgentControlPlaneWorkflowRecord;
  artifactCount: number;
};

function createRecordId(prefix: string): string {
  const randomPart = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(16).slice(2, 10);

  return `${prefix}-${randomPart}`;
}

function createWorkflowCode(): string {
  const now = new Date();
  const dateCode = now.toISOString().slice(0, 10).replace(/-/g, '');
  const timeCode = now.toISOString().slice(11, 19).replace(/:/g, '');

  return `AWF-${dateCode}-${timeCode}`;
}

function createEmptyState(): AgentControlPlaneState {
  return {
    workflows: [],
    runs: [],
    handoffs: [],
    artifacts: [],
    businessEntities: [],
  };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function normalizeState(value: unknown): AgentControlPlaneState {
  if (!isObjectRecord(value)) {
    return createEmptyState();
  }

  return {
    workflows: isArray(value.workflows) ? value.workflows as AgentControlPlaneWorkflowRecord[] : [],
    runs: isArray(value.runs) ? value.runs as AgentControlPlaneRunRecord[] : [],
    handoffs: isArray(value.handoffs) ? value.handoffs as AgentControlPlaneHandoffRecord[] : [],
    artifacts: isArray(value.artifacts)
      ? value.artifacts
        .filter(isObjectRecord)
        .map((artifact) => ({
          ...artifact,
          artifactPayload: isObjectRecord(artifact.artifactPayload) ? artifact.artifactPayload : {},
        })) as AgentControlPlaneArtifactRecord[]
      : [],
    businessEntities: isArray(value.businessEntities) ? value.businessEntities as AgentControlPlaneBusinessEntityRecord[] : [],
  };
}

function getBusinessEntityCodePrefix(target: AgentArtifactPromotionTarget): string {
  switch (target) {
    case 'knowledge_package_upsert':
      return 'PKG';
    case 'review_task_decision_submit':
      return 'RVT';
    case 'knowledge_document_upsert':
      return 'DOC';
    case 'release_projection_activation':
      return 'RLS';
    case 'operational_override_request_request':
      return 'OVR';
    case 'training_verification_record':
      return 'TRN';
    case 'dispatch_handover_event_record':
      return 'DHE';
  }
}

function getBusinessEntityDefaultStatus(target: AgentArtifactPromotionTarget): string {
  switch (target) {
    case 'knowledge_package_upsert':
      return 'human_edited';
    case 'review_task_decision_submit':
      return 'submitted';
    case 'knowledge_document_upsert':
      return 'upserted';
    case 'release_projection_activation':
      return 'active';
    case 'operational_override_request_request':
      return 'submitted';
    case 'training_verification_record':
      return 'pending';
    case 'dispatch_handover_event_record':
      return 'prepared';
  }
}

function buildDs01LocalPackageArtifactPayload(
  bundle: Ds01IntakeDraftBundle,
  sourceFileName: string | null,
): Record<string, unknown> {
  return {
    source: 'ds01_intake_tab_local_seed',
    artifact_lane: 'knowledge_package_candidate',
    source_file_name: sourceFileName,
    source_provenance: bundle.sourceProvenance,
    package_shell: {
      family_code: bundle.familyCode,
      package_version: bundle.packageVersion,
      package_title: bundle.packageTitle,
      domain_type: bundle.domainType,
      projection_scope: bundle.projectionScope,
      package_status: bundle.packageStatus,
      runtime_target_after_review: bundle.runtimeTarget,
    },
    knowledge_package_payload: bundle.knowledgePackagePayload,
    source_highlights: bundle.sourceHighlights,
    risky_claims: bundle.riskyClaims,
  };
}

function buildDs01LocalDocumentArtifactPayload(
  bundle: Ds01IntakeDraftBundle,
  sourceFileName: string | null,
  document: Ds01IntakeDraftBundle['documents'][number],
): Record<string, unknown> {
  return {
    source: 'ds01_intake_tab_local_seed',
    artifact_lane: 'document_draft',
    source_file_name: sourceFileName,
    source_provenance: bundle.sourceProvenance,
    package_version: bundle.packageVersion,
    family_code: bundle.familyCode,
    package_title: bundle.packageTitle,
    doc_code: document.docCode,
    section_key: document.sectionKey,
    knowledge_document_payload: document.payload,
  };
}

export function loadAgentControlPlaneState(): AgentControlPlaneState {
  if (typeof window === 'undefined') {
    return createEmptyState();
  }

  try {
    const storedValue = window.localStorage.getItem(AGENT_CONTROL_PLANE_STORAGE_KEY);
    if (!storedValue) {
      return createEmptyState();
    }

    return normalizeState(JSON.parse(storedValue) as unknown);
  } catch {
    return createEmptyState();
  }
}

export function persistAgentControlPlaneState(state: AgentControlPlaneState): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(AGENT_CONTROL_PLANE_STORAGE_KEY, JSON.stringify(state));
}

export function clearAgentControlPlaneState(): AgentControlPlaneState {
  return createEmptyState();
}

export function startWorkflowSimulation(
  state: AgentControlPlaneState,
  { workflowType, requestedBy, siteCode }: StartWorkflowSimulationArgs,
): AgentControlPlaneState {
  const template = getWorkflowTemplateByType(workflowType);
  if (!template) {
    return state;
  }

  const now = new Date().toISOString();
  const workflowRecord: AgentControlPlaneWorkflowRecord = {
    id: createRecordId('workflow'),
    workflowCode: createWorkflowCode(),
    workflowType,
    workflowStatus: 'queued',
    title: template.title,
    requestedBy,
    siteCode,
    createdAt: now,
    startedAt: null,
    completedAt: null,
    resultSummary: null,
  };

  return {
    ...state,
    workflows: [workflowRecord, ...state.workflows],
  };
}

export function seedDs01IntakeWorkflow(
  state: AgentControlPlaneState,
  { bundle, requestedBy, siteCode, sourceFileName = null }: SeedDs01IntakeWorkflowArgs,
): SeedDs01IntakeWorkflowResult {
  const template = getWorkflowTemplateByType('prompt_package_intake');
  const packageStep = template?.steps[0];
  const documentStep = template?.steps[1];
  const now = new Date().toISOString();
  const sourceProvenanceSummary = buildDs01SourceProvenanceSummary(bundle.sourceProvenance);
  const workflowRecord: AgentControlPlaneWorkflowRecord = {
    id: createRecordId('workflow'),
    workflowCode: createWorkflowCode(),
    workflowType: 'prompt_package_intake',
    workflowStatus: 'awaiting_review',
    title: `DS-01 Intake · ${bundle.packageTitle}`,
    requestedBy,
    siteCode,
    createdAt: now,
    startedAt: now,
    completedAt: null,
    resultSummary: [
      'Imported from DS-01 Intake Workspace',
      sourceProvenanceSummary.length > 0 ? `(${sourceProvenanceSummary.join(' | ')})` : null,
      `with ${bundle.documents.length + 1} artifacts awaiting review`,
    ].filter((part): part is string => Boolean(part)).join(' '),
  };

  const packageRunRecord: AgentControlPlaneRunRecord = {
    id: createRecordId('run'),
    workflowId: workflowRecord.id,
    agentKey: packageStep?.agentKey ?? 'knowledge_curator',
    runSequence: 1,
    runStatus: 'succeeded',
    triggeredBy: requestedBy,
    objective: packageStep?.objective ?? 'เปิด package shell จาก DS-01 Intake Workspace',
    outputSummary: packageStep?.output ?? 'knowledge_package_candidate',
    startedAt: now,
    finishedAt: now,
  };

  const documentRunRecord: AgentControlPlaneRunRecord = {
    id: createRecordId('run'),
    workflowId: workflowRecord.id,
    agentKey: documentStep?.agentKey ?? 'knowledge_curator',
    runSequence: 2,
    runStatus: 'succeeded',
    triggeredBy: requestedBy,
    objective: `${documentStep?.objective ?? 'เขียน draft document ชุดแรก'} (${bundle.documents.length} docs)`,
    outputSummary: documentStep?.output ?? 'document_draft',
    startedAt: now,
    finishedAt: now,
  };

  const packageArtifact: AgentControlPlaneArtifactRecord = {
    id: createRecordId('artifact'),
    workflowId: workflowRecord.id,
    runId: packageRunRecord.id,
    artifactType: 'knowledge_package_candidate',
    artifactStatus: 'attached',
    title: 'Knowledge Curator · knowledge_package_candidate',
    payloadSummary: [
      bundle.packageVersion,
      bundle.domainType,
      ...sourceProvenanceSummary,
    ].filter((part): part is string => Boolean(part)).join(' | '),
    artifactPayload: buildDs01LocalPackageArtifactPayload(bundle, sourceFileName),
    createdBy: requestedBy,
    createdAt: now,
    approvedBy: null,
    approvedAt: null,
    promotedAt: null,
    promotionTarget: null,
    linkedEntityType: null,
    linkedEntityId: null,
  };

  const documentArtifacts: AgentControlPlaneArtifactRecord[] = bundle.documents.map((document) => ({
    id: createRecordId('artifact'),
    workflowId: workflowRecord.id,
    runId: documentRunRecord.id,
    artifactType: 'document_draft',
    artifactStatus: 'attached',
    title: `Knowledge Curator · ${document.docCode} document_draft`,
    payloadSummary: [
      document.title,
      `${document.bullets.length} sections`,
      document.sectionKey,
      ...sourceProvenanceSummary,
    ].join(' | '),
    artifactPayload: buildDs01LocalDocumentArtifactPayload(bundle, sourceFileName, document),
    createdBy: requestedBy,
    createdAt: now,
    approvedBy: null,
    approvedAt: null,
    promotedAt: null,
    promotionTarget: null,
    linkedEntityType: null,
    linkedEntityId: null,
  }));

  const handoffRecord: AgentControlPlaneHandoffRecord = {
    id: createRecordId('handoff'),
    workflowId: workflowRecord.id,
    fromRunId: packageRunRecord.id,
    toAgentKey: documentRunRecord.agentKey,
    handoffStatus: 'accepted',
    handoffReason: 'ส่งต่อ package shell ไป document drafting lane ของ DS-01 Intake Workspace',
    createdAt: now,
  };

  return {
    state: {
      workflows: [workflowRecord, ...state.workflows],
      runs: [packageRunRecord, documentRunRecord, ...state.runs],
      handoffs: [handoffRecord, ...state.handoffs],
      artifacts: [packageArtifact, ...documentArtifacts, ...state.artifacts],
      businessEntities: state.businessEntities,
    },
    workflow: workflowRecord,
    artifactCount: 1 + documentArtifacts.length,
  };
}

export function simulateNextWorkflowStep(
  state: AgentControlPlaneState,
  workflowId: string,
  triggeredBy: string,
): AgentControlPlaneState {
  const workflow = state.workflows.find((item) => item.id === workflowId);
  if (!workflow) {
    return state;
  }

  const template = getWorkflowTemplateByType(workflow.workflowType);
  if (!template || workflow.workflowStatus === 'completed' || workflow.workflowStatus === 'failed' || workflow.workflowStatus === 'cancelled') {
    return state;
  }

  const workflowRuns = state.runs
    .filter((run) => run.workflowId === workflowId)
    .sort((left, right) => left.runSequence - right.runSequence);
  const completedStepCount = workflowRuns.filter((run) => run.runStatus === 'succeeded').length;
  const nextStep = template.steps[completedStepCount];

  if (!nextStep) {
    return {
      ...state,
      workflows: state.workflows.map((item) => item.id === workflowId
        ? { ...item, workflowStatus: 'completed', completedAt: item.completedAt ?? new Date().toISOString() }
        : item),
    };
  }

  const now = new Date().toISOString();
  const runRecord: AgentControlPlaneRunRecord = {
    id: createRecordId('run'),
    workflowId,
    agentKey: nextStep.agentKey,
    runSequence: workflowRuns.length + 1,
    runStatus: 'succeeded',
    triggeredBy,
    objective: nextStep.objective,
    outputSummary: nextStep.output,
    startedAt: now,
    finishedAt: now,
  };

  const artifactRecord: AgentControlPlaneArtifactRecord = {
    id: createRecordId('artifact'),
    workflowId,
    runId: runRecord.id,
    artifactType: inferAgentArtifactTypeFromOutput(nextStep.output),
    artifactStatus: 'attached',
    title: `${getAgentDefinitionByKey(nextStep.agentKey)?.displayName ?? nextStep.agentKey} · ${nextStep.output}`,
    payloadSummary: nextStep.objective,
    artifactPayload: {},
    createdBy: triggeredBy,
    createdAt: now,
    approvedBy: null,
    approvedAt: null,
    promotedAt: null,
    promotionTarget: null,
    linkedEntityType: null,
    linkedEntityId: null,
  };

  const previousRun = workflowRuns.at(-1);
  const handoffRecord: AgentControlPlaneHandoffRecord | null = previousRun
    ? {
      id: createRecordId('handoff'),
      workflowId,
      fromRunId: previousRun.id,
      toAgentKey: nextStep.agentKey,
      handoffStatus: 'accepted',
      handoffReason: `ส่งต่อจาก ${previousRun.agentKey} ไป ${nextStep.agentKey}`,
      createdAt: now,
    }
    : null;

  const isFinalStep = completedStepCount + 1 >= template.steps.length;

  return {
    workflows: state.workflows.map((item) => item.id === workflowId
      ? {
        ...item,
        workflowStatus: isFinalStep ? 'completed' : 'running',
        startedAt: item.startedAt ?? now,
        completedAt: isFinalStep ? now : item.completedAt,
        resultSummary: isFinalStep
          ? `${template.title} completed with ${template.steps.length} agent steps`
          : item.resultSummary,
      }
      : item),
    runs: [...state.runs, runRecord],
    handoffs: handoffRecord ? [...state.handoffs, handoffRecord] : state.handoffs,
    artifacts: [...state.artifacts, artifactRecord],
    businessEntities: state.businessEntities,
  };
}

export function approveArtifactSimulation(
  state: AgentControlPlaneState,
  artifactId: string,
  approvedBy: string,
): AgentControlPlaneState {
  const artifact = state.artifacts.find((item) => item.id === artifactId);
  if (!artifact || artifact.artifactStatus === 'approved' || artifact.artifactStatus === 'emitted') {
    return state;
  }

  if (artifact.artifactStatus === 'rejected' || artifact.artifactStatus === 'superseded') {
    return state;
  }

  const approvedAt = new Date().toISOString();

  return {
    ...state,
    artifacts: state.artifacts.map((item) => item.id === artifactId
      ? {
        ...item,
        artifactStatus: 'approved',
        approvedBy,
        approvedAt,
      }
      : item),
  };
}

export function promoteArtifactSimulation(
  state: AgentControlPlaneState,
  artifactId: string,
  promotionTarget: AgentArtifactPromotionTarget,
  promotedBy: string,
): AgentControlPlaneState {
  const artifact = state.artifacts.find((item) => item.id === artifactId);
  if (!artifact) {
    return state;
  }

  const eligibleTargets = getPromotionTargetsForArtifactType(artifact.artifactType);
  if (!eligibleTargets.includes(promotionTarget)) {
    return state;
  }

  const linkedEntityType = getPromotionTargetEntityType(promotionTarget);

  if (artifact.artifactStatus === 'emitted') {
    if (artifact.linkedEntityType === linkedEntityType && artifact.linkedEntityId !== null) {
      return state;
    }

    return state;
  }

  if (artifact.artifactStatus !== 'approved') {
    return state;
  }

  const workflow = state.workflows.find((item) => item.id === artifact.workflowId);
  if (!workflow) {
    return state;
  }

  const promotedAt = new Date().toISOString();
  const entityId = createRecordId('entity');
  const entityCode = `${getBusinessEntityCodePrefix(promotionTarget)}-${entityId.slice(-8).toUpperCase()}`;
  const businessEntity: AgentControlPlaneBusinessEntityRecord = {
    id: entityId,
    workflowId: workflow.id,
    sourceArtifactId: artifact.id,
    entityType: linkedEntityType,
    entityCode,
    title: artifact.title,
    siteCode: workflow.siteCode,
    status: getBusinessEntityDefaultStatus(promotionTarget),
    createdBy: promotedBy,
    createdAt: promotedAt,
  };

  return {
    ...state,
    artifacts: state.artifacts.map((item) => item.id === artifactId
      ? {
        ...item,
        artifactStatus: 'emitted',
        promotedAt,
        promotionTarget,
        linkedEntityType,
        linkedEntityId: entityId,
      }
      : item),
    businessEntities: [businessEntity, ...state.businessEntities],
  };
}

export function getWorkflowRuns(state: AgentControlPlaneState, workflowId: string): AgentControlPlaneRunRecord[] {
  return state.runs
    .filter((run) => run.workflowId === workflowId)
    .sort((left, right) => left.runSequence - right.runSequence);
}

export function getWorkflowHandoffs(state: AgentControlPlaneState, workflowId: string): AgentControlPlaneHandoffRecord[] {
  return state.handoffs.filter((handoff) => handoff.workflowId === workflowId);
}

export function getWorkflowArtifacts(state: AgentControlPlaneState, workflowId: string): AgentControlPlaneArtifactRecord[] {
  return state.artifacts.filter((artifact) => artifact.workflowId === workflowId);
}

export function getWorkflowBusinessEntities(state: AgentControlPlaneState, workflowId: string): AgentControlPlaneBusinessEntityRecord[] {
  return state.businessEntities.filter((entity) => entity.workflowId === workflowId);
}

export function getWorkflowProgress(state: AgentControlPlaneState, workflowId: string) {
  const workflow = state.workflows.find((item) => item.id === workflowId);
  const template = workflow ? getWorkflowTemplateByType(workflow.workflowType) : undefined;
  const totalSteps = template?.steps.length ?? 0;
  const completedSteps = getWorkflowRuns(state, workflowId).filter((run) => run.runStatus === 'succeeded').length;

  return {
    totalSteps,
    completedSteps,
    remainingSteps: Math.max(totalSteps - completedSteps, 0),
  };
}