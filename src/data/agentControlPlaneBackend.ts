import type {
  AgentArtifactPromotionTarget,
  AgentArtifactStatus,
  AgentArtifactType,
  AgentHandoffStatus,
  AgentRunStatus,
  AgentWorkflowStatus,
  AgentWorkflowTemplateType,
} from './agentOrchestration';
import {
  extractAccessClaimsFromJwtPayload,
  normalizeAppAccessClaims,
  type AppAccessClaims,
} from './accessControl';
import { buildDs01SourceProvenanceSummary, type Ds01IntakeDraftBundle } from './ds01Intake';
import {
  getAgentDefinitionByKey,
  getWorkflowTemplateByType,
  inferAgentArtifactTypeFromOutput,
} from './agentOrchestration';
import { getSupabaseClient, resolveSupabaseRuntimeConfig, type SupabaseRuntimeConfig } from '../lib/supabaseClient';

export type AgentControlPlaneBackendMode = 'local-only' | 'supabase-auth-required' | 'supabase-ready' | 'supabase-error';

export interface AgentControlPlaneBackendSnapshot {
  mode: AgentControlPlaneBackendMode;
  sourceLabel: string;
  detail: string;
  actor: string | null;
  liveClaims: AppAccessClaims;
  liveWorkflowCount: number | null;
  liveArtifactCount: number | null;
  configured: boolean;
}

export interface AgentControlPlaneLiveWorkflowSummary {
  id: string;
  workflowCode: string;
  workflowType: string;
  workflowStatus: string;
  requestSummary: string;
  requestedBy: string;
  siteCode: string | null;
  runtimeKey: string | null;
  createdAt: string;
  artifactCount: number;
  emittedArtifactCount: number;
  latestArtifactTypes: string[];
  runs: AgentControlPlaneLiveRunSummary[];
  handoffs: AgentControlPlaneLiveHandoffSummary[];
  artifacts: AgentControlPlaneLiveArtifactSummary[];
}

export interface AgentControlPlaneLiveSnapshot {
  workflows: AgentControlPlaneLiveWorkflowSummary[];
  error: string | null;
  fetchedAt: string | null;
}

export interface AgentControlPlaneLiveStartInput {
  workflowType: string;
  requestSummary: string;
  requestPayload?: Record<string, unknown>;
  siteCode?: string | null;
  runtimeKey?: string | null;
  packageId?: string | null;
  releaseProjectionId?: string | null;
  owningRole?: string | null;
}

export interface AgentControlPlaneLiveActionResult {
  ok: boolean;
  workflowId: string | null;
  workflowCode: string | null;
  message: string;
}

export interface SeedDs01IntakeLiveWorkflowInput {
  bundle: Ds01IntakeDraftBundle;
  siteCode?: string | null;
  runtimeKey?: string | null;
  sourceFileName?: string | null;
}

export interface SeedDs01IntakeLiveWorkflowResult extends AgentControlPlaneLiveActionResult {
  artifactCount: number;
  packageArtifactId: string | null;
  documentArtifactIds: string[];
  handoffId: string | null;
}

export interface AgentControlPlaneLiveRunSummary {
  id: string;
  agentKey: string;
  runSequence: number;
  runStatus: AgentRunStatus | string;
  triggeredBy: string;
  inputSummary: string;
  outputSummary: string | null;
  errorSummary: string | null;
  createdAt: string;
}

export interface AgentControlPlaneLiveHandoffSummary {
  id: string;
  fromRunId: string;
  toAgentKey: string;
  handoffReason: string;
  handoffStatus: AgentHandoffStatus | string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AgentControlPlaneLiveArtifactSummary {
  id: string;
  runId: string | null;
  artifactType: AgentArtifactType | string;
  artifactTitle: string;
  artifactStatus: AgentArtifactStatus | string;
  linkedEntityType: string | null;
  linkedEntityId: string | null;
  artifactPayload: Record<string, unknown>;
  createdBy: string;
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AgentControlPlaneLiveReviewInput {
  artifactId: string;
  reviewStatus: Extract<AgentArtifactStatus, 'approved' | 'rejected'>;
  reviewNotes?: string | null;
}

export interface AgentControlPlaneLiveReviewResult {
  ok: boolean;
  artifactId: string | null;
  artifactStatus: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  message: string;
}

export interface AgentControlPlaneLiveAdvancePlan {
  stepOrder: number;
  totalSteps: number;
  nextAgentKey: string;
  nextAgentDisplayName: string;
  objective: string;
  outputSummary: string;
  isFinalStep: boolean;
}

export interface AgentControlPlaneLiveAdvanceResult {
  ok: boolean;
  workflowId: string | null;
  runId: string | null;
  handoffId: string | null;
  artifactId: string | null;
  message: string;
}

export interface AgentControlPlaneAuthActionResult {
  ok: boolean;
  actor: string | null;
  message: string;
}

export interface AgentControlPlaneSessionChange {
  event: string;
  actor: string | null;
  hasSession: boolean;
}

export interface AgentControlPlaneLivePromotionInput {
  artifactId: string;
  promotionTarget: AgentArtifactPromotionTarget;
  targetPayload?: Record<string, unknown>;
}

export interface AgentControlPlaneLivePromotionResult {
  ok: boolean;
  artifactId: string | null;
  promotedEntityType: string | null;
  promotedEntityId: string | null;
  artifactStatus: string | null;
  message: string;
}

type MinimalAuthUser = {
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
} | null;

type MinimalSession = {
  user?: MinimalAuthUser;
} | null;

type MinimalUser = MinimalAuthUser;

type MinimalError = {
  message?: string;
} | null;

type CountQueryResponse = {
  count: number | null;
  error: MinimalError;
};

type LiveWorkflowRow = {
  id: string;
  workflow_code: string;
  workflow_type: string;
  workflow_status: string;
  request_summary: string;
  requested_by: string;
  site_code: string | null;
  runtime_key: string | null;
  created_at: string;
};

type LiveArtifactRow = {
  id: string;
  workflow_id: string;
  run_id: string | null;
  artifact_type: AgentArtifactType;
  artifact_title: string;
  artifact_status: AgentArtifactStatus;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  artifact_payload: Record<string, unknown> | null;
  created_by: string;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

type LiveRunRow = {
  id: string;
  workflow_id: string;
  agent_key: string;
  run_sequence: number;
  run_status: AgentRunStatus;
  triggered_by: string;
  input_summary: string;
  output_summary: string | null;
  error_summary: string | null;
  created_at: string;
};

type LiveHandoffRow = {
  id: string;
  workflow_id: string;
  from_run_id: string;
  to_agent_key: string;
  handoff_reason: string;
  handoff_status: AgentHandoffStatus;
  resolved_at: string | null;
  created_at: string;
};

type LivePromotionRpcRow = {
  artifact_id: string;
  promoted_entity_type: string;
  promoted_entity_id: string | null;
  artifact_status: string | null;
};

type LiveKnowledgePackagePromotionRpcRow = {
  artifact_id: string;
  family_id: string;
  package_id: string;
  package_status: string | null;
  artifact_status: string | null;
};

type LiveReviewTaskPromotionRpcRow = {
  artifact_id: string;
  task_id: string;
  package_id: string | null;
  review_decision: string | null;
  artifact_status: string | null;
};

type LiveKnowledgeDocumentPromotionRpcRow = {
  artifact_id: string;
  document_id: string;
  section_id: string | null;
  package_id: string | null;
  artifact_status: string | null;
};

type LiveReleaseProjectionPromotionRpcRow = {
  artifact_id: string;
  projection_id: string;
  runtime_key: string | null;
  release_status: string | null;
  artifact_status: string | null;
};

type LiveReviewRpcRow = {
  artifact_id: string;
  artifact_status: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
};

type RowsQueryResponse<T> = {
  data: T[] | null;
  error: MinimalError;
};

type RpcQueryResponse<T> = {
  data: T | null;
  error: MinimalError;
};

export interface AgentControlPlaneProbeClient {
  auth: {
    getSession: () => Promise<{
      data: { session: MinimalSession };
      error: MinimalError;
    }>;
  };
  from: (table: 'agent_workflows' | 'agent_artifacts') => {
    select: (columns: string, options: { count: 'exact'; head: true }) => Promise<CountQueryResponse>;
  };
}

export interface AgentControlPlaneAuthClient {
  auth: {
    signInWithPassword: (credentials: { email: string; password: string }) => Promise<{
      data: {
        session: MinimalSession;
        user: MinimalUser;
      };
      error: MinimalError;
    }>;
    signOut: () => Promise<{
      error: MinimalError;
    }>;
  };
}

export interface AgentControlPlaneAuthSubscriptionClient {
  auth: {
    onAuthStateChange: (
      callback: (event: string, session: MinimalSession) => void,
    ) => {
      data: {
        subscription: {
          unsubscribe: () => void;
        };
      };
    };
  };
}

export interface AgentControlPlaneLiveQueries {
  fetchWorkflows: (limit: number) => Promise<RowsQueryResponse<LiveWorkflowRow>>;
  fetchRuns: (workflowIds: string[]) => Promise<RowsQueryResponse<LiveRunRow>>;
  fetchHandoffs: (workflowIds: string[]) => Promise<RowsQueryResponse<LiveHandoffRow>>;
  fetchArtifacts: (workflowIds: string[]) => Promise<RowsQueryResponse<LiveArtifactRow>>;
}

export interface AgentControlPlaneRpcClient {
  rpc: (
    fn:
      | 'start_agent_workflow'
      | 'queue_agent_run'
      | 'resolve_agent_handoff'
      | 'complete_agent_run'
      | 'register_agent_artifact'
      | 'review_agent_artifact'
      | 'promote_agent_artifact_to_knowledge_package'
      | 'promote_agent_artifact_to_review_task_decision'
      | 'promote_agent_artifact_to_knowledge_document'
      | 'promote_agent_artifact_to_release_projection_activation'
      | 'promote_agent_artifact_to_business_entity',
    params: Record<string, unknown>,
  ) => Promise<RpcQueryResponse<unknown>>;
}

type AgentControlPlaneRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

function buildBackendSnapshot(snapshot: AgentControlPlaneBackendSnapshot): AgentControlPlaneBackendSnapshot {
  return snapshot;
}

function createAgentControlPlaneRpcClient(client: AgentControlPlaneRuntimeClient): AgentControlPlaneRpcClient {
  return {
    async rpc(fn, params) {
      const response = await client.rpc(fn, params);

      return {
        data: (response.data as unknown) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

function resolveAgentControlPlaneRpcClient(client?: AgentControlPlaneRpcClient | null): AgentControlPlaneRpcClient | null {
  if (client) {
    return client;
  }

  const runtimeClient = getSupabaseClient();
  return runtimeClient ? createAgentControlPlaneRpcClient(runtimeClient) : null;
}

function createEmptyAccessClaims(): AppAccessClaims {
  return normalizeAppAccessClaims();
}

function normalizeNullableText(value: string | null | undefined): string | null {
  const normalizedValue = value?.trim() ?? '';
  return normalizedValue.length > 0 ? normalizedValue : null;
}

function normalizeRpcUuid(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function normalizeObjectRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function normalizePromotionRpcRow(value: unknown): LivePromotionRpcRow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<LivePromotionRpcRow>;
  if (typeof candidate.artifact_id !== 'string' || typeof candidate.promoted_entity_type !== 'string') {
    return null;
  }

  return {
    artifact_id: candidate.artifact_id,
    promoted_entity_type: candidate.promoted_entity_type,
    promoted_entity_id: typeof candidate.promoted_entity_id === 'string' ? candidate.promoted_entity_id : null,
    artifact_status: typeof candidate.artifact_status === 'string' ? candidate.artifact_status : null,
  };
}

function normalizeReviewRpcRow(value: unknown): LiveReviewRpcRow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<LiveReviewRpcRow>;
  if (typeof candidate.artifact_id !== 'string') {
    return null;
  }

  return {
    artifact_id: candidate.artifact_id,
    artifact_status: typeof candidate.artifact_status === 'string' ? candidate.artifact_status : null,
    reviewed_by: typeof candidate.reviewed_by === 'string' ? candidate.reviewed_by : null,
    reviewed_at: typeof candidate.reviewed_at === 'string' ? candidate.reviewed_at : null,
  };
}

function normalizeKnowledgePackagePromotionRpcRow(value: unknown): LiveKnowledgePackagePromotionRpcRow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<LiveKnowledgePackagePromotionRpcRow>;
  if (typeof candidate.artifact_id !== 'string' || typeof candidate.family_id !== 'string' || typeof candidate.package_id !== 'string') {
    return null;
  }

  return {
    artifact_id: candidate.artifact_id,
    family_id: candidate.family_id,
    package_id: candidate.package_id,
    package_status: typeof candidate.package_status === 'string' ? candidate.package_status : null,
    artifact_status: typeof candidate.artifact_status === 'string' ? candidate.artifact_status : null,
  };
}

function normalizeReviewTaskPromotionRpcRow(value: unknown): LiveReviewTaskPromotionRpcRow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<LiveReviewTaskPromotionRpcRow>;
  if (typeof candidate.artifact_id !== 'string' || typeof candidate.task_id !== 'string') {
    return null;
  }

  return {
    artifact_id: candidate.artifact_id,
    task_id: candidate.task_id,
    package_id: typeof candidate.package_id === 'string' ? candidate.package_id : null,
    review_decision: typeof candidate.review_decision === 'string' ? candidate.review_decision : null,
    artifact_status: typeof candidate.artifact_status === 'string' ? candidate.artifact_status : null,
  };
}

function normalizeKnowledgeDocumentPromotionRpcRow(value: unknown): LiveKnowledgeDocumentPromotionRpcRow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<LiveKnowledgeDocumentPromotionRpcRow>;
  if (typeof candidate.artifact_id !== 'string' || typeof candidate.document_id !== 'string') {
    return null;
  }

  return {
    artifact_id: candidate.artifact_id,
    document_id: candidate.document_id,
    section_id: typeof candidate.section_id === 'string' ? candidate.section_id : null,
    package_id: typeof candidate.package_id === 'string' ? candidate.package_id : null,
    artifact_status: typeof candidate.artifact_status === 'string' ? candidate.artifact_status : null,
  };
}

function normalizeReleaseProjectionPromotionRpcRow(value: unknown): LiveReleaseProjectionPromotionRpcRow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<LiveReleaseProjectionPromotionRpcRow>;
  if (typeof candidate.artifact_id !== 'string' || typeof candidate.projection_id !== 'string') {
    return null;
  }

  return {
    artifact_id: candidate.artifact_id,
    projection_id: candidate.projection_id,
    runtime_key: typeof candidate.runtime_key === 'string' ? candidate.runtime_key : null,
    release_status: typeof candidate.release_status === 'string' ? candidate.release_status : null,
    artifact_status: typeof candidate.artifact_status === 'string' ? candidate.artifact_status : null,
  };
}

function createLiveWorkflowCode(workflowType: string): string {
  const workflowTypeCode = workflowType
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18)
    .toUpperCase();
  const timestampCode = Date.now().toString(36).toUpperCase();

  return `AWF-LIVE-${workflowTypeCode || 'WORKFLOW'}-${timestampCode}`;
}

function createLiveRunnerPayload(
  workflow: AgentControlPlaneLiveWorkflowSummary,
  plan: AgentControlPlaneLiveAdvancePlan,
): Record<string, unknown> {
  return {
    source: 'ai_agents_tab_live_runner',
    workflow_id: workflow.id,
    workflow_code: workflow.workflowCode,
    workflow_type: workflow.workflowType,
    request_summary: workflow.requestSummary,
    step_order: plan.stepOrder,
    total_steps: plan.totalSteps,
    agent_key: plan.nextAgentKey,
    objective: plan.objective,
    output_summary: plan.outputSummary,
    requested_by: workflow.requestedBy,
    site_code: workflow.siteCode,
    runtime_key: workflow.runtimeKey,
  };
}

function buildDs01LiveWorkflowRequestPayload(
  bundle: Ds01IntakeDraftBundle,
  sourceFileName: string | null,
): Record<string, unknown> {
  return {
    source: 'ds01_intake_tab_live_seed',
    intake_kind: 'ds01_intake_scaffold',
    source_file_name: sourceFileName,
    source_provenance: bundle.sourceProvenance,
    package_shell: {
      family_code: bundle.familyCode,
      package_version: bundle.packageVersion,
      package_title: bundle.packageTitle,
      domain_type: bundle.domainType,
      projection_scope: bundle.projectionScope,
      package_status: bundle.packageStatus,
      package_objective: bundle.packageObjective,
      runtime_target_after_review: bundle.runtimeTarget,
      source_highlights: bundle.sourceHighlights,
      risky_claims: bundle.riskyClaims,
    },
    knowledge_package_payload: bundle.knowledgePackagePayload,
    knowledge_document_payloads: bundle.documents.map((document) => document.payload),
  };
}

function buildDs01LivePackageArtifactPayload(
  bundle: Ds01IntakeDraftBundle,
  sourceFileName: string | null,
): Record<string, unknown> {
  return {
    source: 'ds01_intake_tab_live_seed',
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

function buildDs01LiveDocumentRunPayload(
  bundle: Ds01IntakeDraftBundle,
  sourceFileName: string | null,
): Record<string, unknown> {
  return {
    source: 'ds01_intake_tab_live_seed',
    artifact_lane: 'document_draft_batch',
    source_file_name: sourceFileName,
    source_provenance: bundle.sourceProvenance,
    package_version: bundle.packageVersion,
    family_code: bundle.familyCode,
    documents: bundle.documents.map((document) => ({
      doc_code: document.docCode,
      title: document.title,
      section_key: document.sectionKey,
      payload: document.payload,
    })),
  };
}

function buildDs01LiveDocumentArtifactPayload(
  bundle: Ds01IntakeDraftBundle,
  sourceFileName: string | null,
  document: Ds01IntakeDraftBundle['documents'][number],
): Record<string, unknown> {
  return {
    source: 'ds01_intake_tab_live_seed',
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

async function queueAndCompleteLiveRun(
  client: AgentControlPlaneRpcClient,
  options: {
    workflowId: string;
    parentRunId?: string | null;
    agentKey: string;
    inputSummary: string;
    outputSummary: string;
    outputPayload: Record<string, unknown>;
    markWorkflowStatus?: AgentWorkflowStatus | null;
    resultSummary?: string | null;
  },
): Promise<
  | { ok: true; runId: string }
  | { ok: false; message: string }
> {
  const queueResponse = await client.rpc('queue_agent_run', {
    p_workflow_id: options.workflowId,
    p_agent_key: options.agentKey,
    p_input_summary: options.inputSummary,
    p_input_payload: options.outputPayload,
    p_parent_run_id: options.parentRunId ?? null,
    p_model_name: null,
  });

  if (queueResponse.error) {
    return {
      ok: false,
      message: `queue_agent_run failed: ${normalizeAgentControlPlaneBackendError(queueResponse.error)}`,
    };
  }

  const queuedRunId = normalizeRpcUuid(queueResponse.data);
  if (queuedRunId === null) {
    return {
      ok: false,
      message: 'RPC queue_agent_run ไม่ส่ง run id กลับมา',
    };
  }

  const completeResponse = await client.rpc('complete_agent_run', {
    p_run_id: queuedRunId,
    p_run_status: 'succeeded',
    p_output_summary: options.outputSummary,
    p_output_payload: options.outputPayload,
    p_error_summary: null,
    p_mark_workflow_status: options.markWorkflowStatus ?? null,
    p_result_summary: options.resultSummary ?? null,
  });

  if (completeResponse.error) {
    return {
      ok: false,
      message: `complete_agent_run failed: ${normalizeAgentControlPlaneBackendError(completeResponse.error)}`,
    };
  }

  const completedRunId = normalizeRpcUuid(completeResponse.data);
  if (completedRunId === null) {
    return {
      ok: false,
      message: 'RPC complete_agent_run ไม่ส่ง run id กลับมา',
    };
  }

  return {
    ok: true,
    runId: completedRunId,
  };
}

async function registerLiveArtifact(
  client: AgentControlPlaneRpcClient,
  options: {
    workflowId: string;
    runId: string;
    artifactType: AgentArtifactType;
    artifactTitle: string;
    artifactPayload: Record<string, unknown>;
  },
): Promise<
  | { ok: true; artifactId: string }
  | { ok: false; message: string }
> {
  const registerResponse = await client.rpc('register_agent_artifact', {
    p_workflow_id: options.workflowId,
    p_run_id: options.runId,
    p_artifact_type: options.artifactType,
    p_artifact_title: options.artifactTitle,
    p_artifact_payload: options.artifactPayload,
    p_linked_entity_type: null,
    p_linked_entity_id: null,
    p_artifact_uri: null,
    p_artifact_status: 'attached',
  });

  if (registerResponse.error) {
    return {
      ok: false,
      message: `register_agent_artifact failed: ${normalizeAgentControlPlaneBackendError(registerResponse.error)}`,
    };
  }

  const artifactId = normalizeRpcUuid(registerResponse.data);
  if (artifactId === null) {
    return {
      ok: false,
      message: 'RPC register_agent_artifact ไม่ส่ง artifact id กลับมา',
    };
  }

  return {
    ok: true,
    artifactId,
  };
}

export function createLocalOnlyBackendSnapshot(): AgentControlPlaneBackendSnapshot {
  return buildBackendSnapshot({
    mode: 'local-only',
    sourceLabel: 'Local simulator only',
    detail: 'ยังไม่มี Supabase client config ใน runtime นี้ จึงใช้ local control-plane simulator ต่อได้ทันที',
    actor: null,
    liveClaims: createEmptyAccessClaims(),
    liveWorkflowCount: null,
    liveArtifactCount: null,
    configured: false,
  });
}

export function getAgentControlPlaneLiveAdvancePlan(
  workflow: Pick<AgentControlPlaneLiveWorkflowSummary, 'workflowType' | 'workflowStatus' | 'runs'>,
): AgentControlPlaneLiveAdvancePlan | null {
  if (['completed', 'failed', 'cancelled', 'archived'].includes(workflow.workflowStatus)) {
    return null;
  }

  const template = getWorkflowTemplateByType(workflow.workflowType as AgentWorkflowTemplateType);
  if (!template) {
    return null;
  }

  const completedStepCount = [...workflow.runs]
    .filter((run) => run.runStatus === 'succeeded')
    .sort((left, right) => left.runSequence - right.runSequence)
    .length;
  const nextStep = template.steps[completedStepCount];

  if (!nextStep) {
    return null;
  }

  return {
    stepOrder: nextStep.order,
    totalSteps: template.steps.length,
    nextAgentKey: nextStep.agentKey,
    nextAgentDisplayName: getAgentDefinitionByKey(nextStep.agentKey)?.displayName ?? nextStep.agentKey,
    objective: nextStep.objective,
    outputSummary: nextStep.output,
    isFinalStep: completedStepCount + 1 >= template.steps.length,
  };
}

export function createEmptyAgentControlPlaneLiveSnapshot(): AgentControlPlaneLiveSnapshot {
  return {
    workflows: [],
    error: null,
    fetchedAt: null,
  };
}

export function normalizeAgentControlPlaneBackendError(error: MinimalError | string | Error | null | undefined): string {
  if (!error) {
    return 'unknown Supabase error';
  }

  if (typeof error === 'string') {
    return error;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return error.message ?? 'unknown Supabase error';
}

export async function signInAgentControlPlaneSession(
  options: {
    client?: AgentControlPlaneAuthClient | null;
    email: string;
    password: string;
  },
): Promise<AgentControlPlaneAuthActionResult> {
  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return {
      ok: false,
      actor: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับการ sign in',
    };
  }

  const email = options.email.trim();
  const password = options.password;
  if (email.length === 0 || password.trim().length === 0) {
    return {
      ok: false,
      actor: null,
      message: 'ต้องกรอก email และ password ก่อน sign in',
    };
  }

  const response = await client.auth.signInWithPassword({ email, password });
  if (response.error) {
    return {
      ok: false,
      actor: null,
      message: normalizeAgentControlPlaneBackendError(response.error),
    };
  }

  const actor = response.data.session?.user?.email ?? response.data.user?.email ?? email;
  return {
    ok: true,
    actor,
    message: `Signed in as ${actor}`,
  };
}

export async function signOutAgentControlPlaneSession(
  options: {
    client?: AgentControlPlaneAuthClient | null;
  } = {},
): Promise<AgentControlPlaneAuthActionResult> {
  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return {
      ok: false,
      actor: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับการ sign out',
    };
  }

  const response = await client.auth.signOut();
  if (response.error) {
    return {
      ok: false,
      actor: null,
      message: normalizeAgentControlPlaneBackendError(response.error),
    };
  }

  return {
    ok: true,
    actor: null,
    message: 'Signed out from Supabase session',
  };
}

export function subscribeToAgentControlPlaneSessionChanges(
  options: {
    client?: AgentControlPlaneAuthSubscriptionClient | null;
    onChange: (change: AgentControlPlaneSessionChange) => void;
  },
): () => void {
  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return () => {};
  }

  const authListener = client.auth.onAuthStateChange((event, session) => {
    options.onChange({
      event,
      actor: normalizeNullableText(session?.user?.email),
      hasSession: session !== null,
    });
  });

  return () => {
    authListener.data.subscription.unsubscribe();
  };
}

export function createAgentControlPlaneLiveQueries(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
): AgentControlPlaneLiveQueries {
  return {
    async fetchWorkflows(limit) {
      const response = await client
        .from('agent_workflows')
        .select('id, workflow_code, workflow_type, workflow_status, request_summary, requested_by, site_code, runtime_key, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      return {
        data: (response.data as LiveWorkflowRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchRuns(workflowIds) {
      if (workflowIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('agent_runs')
        .select('id, workflow_id, agent_key, run_sequence, run_status, triggered_by, input_summary, output_summary, error_summary, created_at')
        .in('workflow_id', workflowIds)
        .order('created_at', { ascending: false })
        .limit(Math.max(workflowIds.length * 12, 12));

      return {
        data: (response.data as LiveRunRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchHandoffs(workflowIds) {
      if (workflowIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('agent_handoffs')
        .select('id, workflow_id, from_run_id, to_agent_key, handoff_reason, handoff_status, resolved_at, created_at')
        .in('workflow_id', workflowIds)
        .order('created_at', { ascending: false })
        .limit(Math.max(workflowIds.length * 10, 10));

      return {
        data: (response.data as LiveHandoffRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
    async fetchArtifacts(workflowIds) {
      if (workflowIds.length === 0) {
        return {
          data: [],
          error: null,
        };
      }

      const response = await client
        .from('agent_artifacts')
        .select('id, workflow_id, run_id, artifact_type, artifact_title, artifact_status, linked_entity_type, linked_entity_id, artifact_payload, created_by, review_notes, reviewed_by, reviewed_at, created_at')
        .in('workflow_id', workflowIds)
        .order('created_at', { ascending: false })
        .limit(Math.max(workflowIds.length * 16, 16));

      return {
        data: (response.data as LiveArtifactRow[] | null) ?? null,
        error: response.error ? { message: response.error.message } : null,
      };
    },
  };
}

export async function loadAgentControlPlaneLiveSnapshot(
  options: {
    limit?: number;
    queries?: AgentControlPlaneLiveQueries | null;
    client?: NonNullable<ReturnType<typeof getSupabaseClient>> | null;
  } = {},
): Promise<AgentControlPlaneLiveSnapshot> {
  const limit = options.limit ?? 6;
  const queries = options.queries ?? (options.client ? createAgentControlPlaneLiveQueries(options.client) : null);
  const resolvedQueries = queries ?? (() => {
    const client = getSupabaseClient();
    return client ? createAgentControlPlaneLiveQueries(client) : null;
  })();

  if (resolvedQueries === null) {
    return createEmptyAgentControlPlaneLiveSnapshot();
  }

  const workflowsResult = await resolvedQueries.fetchWorkflows(limit);
  if (workflowsResult.error) {
    return {
      workflows: [],
      error: normalizeAgentControlPlaneBackendError(workflowsResult.error),
      fetchedAt: new Date().toISOString(),
    };
  }

  const workflowRows = workflowsResult.data ?? [];
  if (workflowRows.length === 0) {
    return {
      workflows: [],
      error: null,
      fetchedAt: new Date().toISOString(),
    };
  }

  const workflowIds = workflowRows.map((workflow) => workflow.id);
  const [runsResult, handoffsResult, artifactsResult] = await Promise.all([
    resolvedQueries.fetchRuns(workflowIds),
    resolvedQueries.fetchHandoffs(workflowIds),
    resolvedQueries.fetchArtifacts(workflowIds),
  ]);

  const detailError = runsResult.error ?? handoffsResult.error ?? artifactsResult.error;
  if (detailError) {
    return {
      workflows: [],
      error: normalizeAgentControlPlaneBackendError(detailError),
      fetchedAt: new Date().toISOString(),
    };
  }

  const runsByWorkflowId = new Map<string, LiveRunRow[]>();
  for (const run of runsResult.data ?? []) {
    const existingRuns = runsByWorkflowId.get(run.workflow_id) ?? [];
    existingRuns.push(run);
    runsByWorkflowId.set(run.workflow_id, existingRuns);
  }

  const handoffsByWorkflowId = new Map<string, LiveHandoffRow[]>();
  for (const handoff of handoffsResult.data ?? []) {
    const existingHandoffs = handoffsByWorkflowId.get(handoff.workflow_id) ?? [];
    existingHandoffs.push(handoff);
    handoffsByWorkflowId.set(handoff.workflow_id, existingHandoffs);
  }

  const artifactsByWorkflowId = new Map<string, LiveArtifactRow[]>();
  for (const artifact of artifactsResult.data ?? []) {
    const existingArtifacts = artifactsByWorkflowId.get(artifact.workflow_id) ?? [];
    existingArtifacts.push(artifact);
    artifactsByWorkflowId.set(artifact.workflow_id, existingArtifacts);
  }

  return {
    workflows: workflowRows.map((workflow) => {
      const workflowRuns = (runsByWorkflowId.get(workflow.id) ?? []).map((run) => ({
        id: run.id,
        agentKey: run.agent_key,
        runSequence: run.run_sequence,
        runStatus: run.run_status,
        triggeredBy: run.triggered_by,
        inputSummary: run.input_summary,
        outputSummary: run.output_summary,
        errorSummary: run.error_summary,
        createdAt: run.created_at,
      }));
      const workflowHandoffs = (handoffsByWorkflowId.get(workflow.id) ?? []).map((handoff) => ({
        id: handoff.id,
        fromRunId: handoff.from_run_id,
        toAgentKey: handoff.to_agent_key,
        handoffReason: handoff.handoff_reason,
        handoffStatus: handoff.handoff_status,
        resolvedAt: handoff.resolved_at,
        createdAt: handoff.created_at,
      }));
      const workflowArtifacts = artifactsByWorkflowId.get(workflow.id) ?? [];
      const artifactSummaries = workflowArtifacts.map((artifact) => ({
        id: artifact.id,
        runId: artifact.run_id,
        artifactType: artifact.artifact_type,
        artifactTitle: artifact.artifact_title,
        artifactStatus: artifact.artifact_status,
        linkedEntityType: artifact.linked_entity_type,
        linkedEntityId: artifact.linked_entity_id,
        artifactPayload: normalizeObjectRecord(artifact.artifact_payload),
        createdBy: artifact.created_by,
        reviewNotes: normalizeNullableText(artifact.review_notes),
        reviewedBy: normalizeNullableText(artifact.reviewed_by),
        reviewedAt: artifact.reviewed_at,
        createdAt: artifact.created_at,
      }));

      return {
        id: workflow.id,
        workflowCode: workflow.workflow_code,
        workflowType: workflow.workflow_type,
        workflowStatus: workflow.workflow_status,
        requestSummary: workflow.request_summary,
        requestedBy: workflow.requested_by,
        siteCode: workflow.site_code,
        runtimeKey: workflow.runtime_key,
        createdAt: workflow.created_at,
        artifactCount: workflowArtifacts.length,
        emittedArtifactCount: workflowArtifacts.filter((artifact) => artifact.artifact_status === 'emitted').length,
        latestArtifactTypes: [...new Set(workflowArtifacts.map((artifact) => artifact.artifact_type))].slice(0, 3),
        runs: workflowRuns,
        handoffs: workflowHandoffs,
        artifacts: artifactSummaries,
      };
    }),
    error: null,
    fetchedAt: new Date().toISOString(),
  };
}

export async function loadAgentControlPlaneBackendSnapshot(
  options: {
    config?: SupabaseRuntimeConfig;
    client?: AgentControlPlaneProbeClient | null;
  } = {},
): Promise<AgentControlPlaneBackendSnapshot> {
  const config = options.config ?? resolveSupabaseRuntimeConfig();
  if (!config.configured) {
    return createLocalOnlyBackendSnapshot();
  }

  const client = options.client ?? getSupabaseClient();
  if (client === null) {
    return createLocalOnlyBackendSnapshot();
  }

  const sessionResult = await client.auth.getSession();
  if (sessionResult.error) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeAgentControlPlaneBackendError(sessionResult.error),
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveWorkflowCount: null,
      liveArtifactCount: null,
      configured: true,
    });
  }

  const session = sessionResult.data.session;
  if (!session) {
    return buildBackendSnapshot({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'พบ VITE_SUPABASE_URL และ public key ของ Supabase แล้ว แต่ยังไม่มี authenticated session จึงยังใช้ local simulator เป็นหลัก',
      actor: null,
      liveClaims: createEmptyAccessClaims(),
      liveWorkflowCount: null,
      liveArtifactCount: null,
      configured: true,
    });
  }

  const liveClaims = extractAccessClaimsFromJwtPayload(session.user ?? null);

  const [workflowCountResult, artifactCountResult] = await Promise.all([
    client.from('agent_workflows').select('*', { count: 'exact', head: true }),
    client.from('agent_artifacts').select('*', { count: 'exact', head: true }),
  ]);

  const countError = workflowCountResult.error ?? artifactCountResult.error;
  if (countError) {
    return buildBackendSnapshot({
      mode: 'supabase-error',
      sourceLabel: 'Supabase error',
      detail: normalizeAgentControlPlaneBackendError(countError),
      actor: session.user?.email ?? null,
      liveClaims,
      liveWorkflowCount: null,
      liveArtifactCount: null,
      configured: true,
    });
  }

  return buildBackendSnapshot({
    mode: 'supabase-ready',
    sourceLabel: 'Supabase live control plane',
    detail: 'มี authenticated session แล้ว และ query live workflow/artifact counts ได้ผ่าน RLS',
    actor: session.user?.email ?? null,
    liveClaims,
    liveWorkflowCount: workflowCountResult.count ?? 0,
    liveArtifactCount: artifactCountResult.count ?? 0,
    configured: true,
  });
}

export async function startAgentControlPlaneLiveWorkflow(
  options: {
    client?: AgentControlPlaneRpcClient | null;
    input: AgentControlPlaneLiveStartInput;
  },
): Promise<AgentControlPlaneLiveActionResult> {
  const client = resolveAgentControlPlaneRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      workflowId: null,
      workflowCode: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live workflow action',
    };
  }

  const workflowCode = createLiveWorkflowCode(options.input.workflowType);
  const requestPayload = normalizeObjectRecord(options.input.requestPayload);

  const response = await client.rpc('start_agent_workflow', {
    p_workflow_code: workflowCode,
    p_workflow_type: options.input.workflowType,
    p_request_summary: options.input.requestSummary.trim(),
    p_request_payload: requestPayload,
    p_site_code: normalizeNullableText(options.input.siteCode),
    p_runtime_key: normalizeNullableText(options.input.runtimeKey),
    p_package_id: normalizeNullableText(options.input.packageId),
    p_release_projection_id: normalizeNullableText(options.input.releaseProjectionId),
    p_owning_role: normalizeNullableText(options.input.owningRole),
  });

  if (response.error) {
    return {
      ok: false,
      workflowId: null,
      workflowCode,
      message: normalizeAgentControlPlaneBackendError(response.error),
    };
  }

  const workflowId = normalizeRpcUuid(response.data);
  if (workflowId === null) {
    return {
      ok: false,
      workflowId: null,
      workflowCode,
      message: 'RPC start_agent_workflow ไม่ส่ง workflow id กลับมา',
    };
  }

  return {
    ok: true,
    workflowId,
    workflowCode,
    message: `Started live workflow ${workflowCode}`,
  };
}

export async function seedDs01IntakeLiveWorkflow(
  options: {
    client?: AgentControlPlaneRpcClient | null;
    input: SeedDs01IntakeLiveWorkflowInput;
  },
): Promise<SeedDs01IntakeLiveWorkflowResult> {
  const client = resolveAgentControlPlaneRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      workflowId: null,
      workflowCode: null,
      artifactCount: 0,
      packageArtifactId: null,
      documentArtifactIds: [],
      handoffId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live DS-01 intake handoff',
    };
  }

  const template = getWorkflowTemplateByType('prompt_package_intake');
  const packageStep = template?.steps[0];
  const documentStep = template?.steps[1];

  if (!template || !packageStep || !documentStep) {
    return {
      ok: false,
      workflowId: null,
      workflowCode: null,
      artifactCount: 0,
      packageArtifactId: null,
      documentArtifactIds: [],
      handoffId: null,
      message: 'prompt_package_intake template ยังไม่พร้อมสำหรับ DS-01 live handoff',
    };
  }

  const bundle = options.input.bundle;
  const sourceFileName = normalizeNullableText(options.input.sourceFileName);
  const requestSummary = `DS-01 Intake · ${bundle.packageTitle}`;
  const sourceProvenanceSummary = buildDs01SourceProvenanceSummary(bundle.sourceProvenance);
  const workflowResult = await startAgentControlPlaneLiveWorkflow({
    client,
    input: {
      workflowType: 'prompt_package_intake',
      requestSummary,
      requestPayload: buildDs01LiveWorkflowRequestPayload(bundle, sourceFileName),
      siteCode: normalizeNullableText(options.input.siteCode) ?? 'BKK-HQ-01',
      runtimeKey: normalizeNullableText(options.input.runtimeKey) ?? 'ds01-intake-live',
    },
  });

  if (!workflowResult.ok || workflowResult.workflowId === null || workflowResult.workflowCode === null) {
    return {
      ok: false,
      workflowId: workflowResult.workflowId,
      workflowCode: workflowResult.workflowCode,
      artifactCount: 0,
      packageArtifactId: null,
      documentArtifactIds: [],
      handoffId: null,
      message: workflowResult.message,
    };
  }

  const packageAgentDisplayName = getAgentDefinitionByKey(packageStep.agentKey)?.displayName ?? packageStep.agentKey;
  const documentAgentDisplayName = getAgentDefinitionByKey(documentStep.agentKey)?.displayName ?? documentStep.agentKey;
  const resultSummary = [
    'Imported from DS-01 Intake Workspace',
    sourceProvenanceSummary.length > 0 ? `(${sourceProvenanceSummary.join(' | ')})` : null,
    `with ${bundle.documents.length + 1} artifacts awaiting review`,
  ].filter((part): part is string => Boolean(part)).join(' ');

  const packageRunPayload = buildDs01LivePackageArtifactPayload(bundle, sourceFileName);
  const packageRunResult = await queueAndCompleteLiveRun(client, {
    workflowId: workflowResult.workflowId,
    agentKey: packageStep.agentKey,
    inputSummary: packageStep.objective,
    outputSummary: packageStep.output,
    outputPayload: packageRunPayload,
  });

  if (packageRunResult.ok === false) {
    return {
      ok: false,
      workflowId: workflowResult.workflowId,
      workflowCode: workflowResult.workflowCode,
      artifactCount: 0,
      packageArtifactId: null,
      documentArtifactIds: [],
      handoffId: null,
      message: `Started live workflow ${workflowResult.workflowCode} but ${packageRunResult.message}`,
    };
  }

  const packageArtifactResult = await registerLiveArtifact(client, {
    workflowId: workflowResult.workflowId,
    runId: packageRunResult.runId,
    artifactType: 'knowledge_package_candidate',
    artifactTitle: `${packageAgentDisplayName} · knowledge_package_candidate`,
    artifactPayload: packageRunPayload,
  });

  if (packageArtifactResult.ok === false) {
    return {
      ok: false,
      workflowId: workflowResult.workflowId,
      workflowCode: workflowResult.workflowCode,
      artifactCount: 0,
      packageArtifactId: null,
      documentArtifactIds: [],
      handoffId: null,
      message: `Started live workflow ${workflowResult.workflowCode} but ${packageArtifactResult.message}`,
    };
  }

  const documentRunPayload = buildDs01LiveDocumentRunPayload(bundle, sourceFileName);
  const documentRunResult = await queueAndCompleteLiveRun(client, {
    workflowId: workflowResult.workflowId,
    parentRunId: packageRunResult.runId,
    agentKey: documentStep.agentKey,
    inputSummary: `${documentStep.objective} (${bundle.documents.length} docs)`,
    outputSummary: documentStep.output,
    outputPayload: documentRunPayload,
    markWorkflowStatus: 'awaiting_review',
    resultSummary,
  });

  if (documentRunResult.ok === false) {
    return {
      ok: false,
      workflowId: workflowResult.workflowId,
      workflowCode: workflowResult.workflowCode,
      artifactCount: 1,
      packageArtifactId: packageArtifactResult.artifactId,
      documentArtifactIds: [],
      handoffId: null,
      message: `Seeded package lane for ${workflowResult.workflowCode} but ${documentRunResult.message}`,
    };
  }

  const documentArtifactIds: string[] = [];
  for (const document of bundle.documents) {
    const documentArtifactResult = await registerLiveArtifact(client, {
      workflowId: workflowResult.workflowId,
      runId: documentRunResult.runId,
      artifactType: 'document_draft',
      artifactTitle: `${documentAgentDisplayName} · ${document.docCode} document_draft`,
      artifactPayload: buildDs01LiveDocumentArtifactPayload(bundle, sourceFileName, document),
    });

    if (documentArtifactResult.ok === false) {
      return {
        ok: false,
        workflowId: workflowResult.workflowId,
        workflowCode: workflowResult.workflowCode,
        artifactCount: 1 + documentArtifactIds.length,
        packageArtifactId: packageArtifactResult.artifactId,
        documentArtifactIds,
        handoffId: null,
        message: `Seeded workflow ${workflowResult.workflowCode} partially but ${documentArtifactResult.message}`,
      };
    }

    documentArtifactIds.push(documentArtifactResult.artifactId);
  }

  let handoffId: string | null = null;
  let handoffWarning = '';
  const handoffResponse = await client.rpc('resolve_agent_handoff', {
    p_workflow_id: workflowResult.workflowId,
    p_from_run_id: packageRunResult.runId,
    p_to_agent_key: documentStep.agentKey,
    p_handoff_reason: 'ส่งต่อ package shell ไป document drafting lane ของ DS-01 Intake Workspace',
    p_handoff_payload: documentRunPayload,
    p_handoff_status: 'accepted',
    p_accepted_run_id: documentRunResult.runId,
  });

  if (handoffResponse.error) {
    handoffWarning = ` handoff log skipped: ${normalizeAgentControlPlaneBackendError(handoffResponse.error)}`;
  } else {
    handoffId = normalizeRpcUuid(handoffResponse.data);
    if (handoffId === null) {
      handoffWarning = ' handoff log skipped: RPC resolve_agent_handoff ไม่ส่ง handoff id กลับมา';
    }
  }

  return {
    ok: true,
    workflowId: workflowResult.workflowId,
    workflowCode: workflowResult.workflowCode,
    artifactCount: 1 + documentArtifactIds.length,
    packageArtifactId: packageArtifactResult.artifactId,
    documentArtifactIds,
    handoffId,
    message: `Seeded live DS-01 workflow ${workflowResult.workflowCode} with ${1 + documentArtifactIds.length} artifacts awaiting review${handoffWarning}`,
  };
}

export async function advanceAgentControlPlaneLiveWorkflow(
  options: {
    client?: AgentControlPlaneRpcClient | null;
    workflow: AgentControlPlaneLiveWorkflowSummary;
  },
): Promise<AgentControlPlaneLiveAdvanceResult> {
  const client = resolveAgentControlPlaneRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      workflowId: null,
      runId: null,
      handoffId: null,
      artifactId: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live workflow execution',
    };
  }

  const plan = getAgentControlPlaneLiveAdvancePlan(options.workflow);
  if (plan === null) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId: null,
      handoffId: null,
      artifactId: null,
      message: 'workflow นี้ไม่มี next step ที่ execute ได้แล้ว',
    };
  }

  const runnerPayload = createLiveRunnerPayload(options.workflow, plan);
  const previousRun = [...options.workflow.runs]
    .sort((left, right) => left.runSequence - right.runSequence)
    .at(-1) ?? null;

  const queueResponse = await client.rpc('queue_agent_run', {
    p_workflow_id: options.workflow.id,
    p_agent_key: plan.nextAgentKey,
    p_input_summary: plan.objective,
    p_input_payload: runnerPayload,
    p_parent_run_id: previousRun?.id ?? null,
    p_model_name: null,
  });

  if (queueResponse.error) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId: null,
      handoffId: null,
      artifactId: null,
      message: normalizeAgentControlPlaneBackendError(queueResponse.error),
    };
  }

  const runId = normalizeRpcUuid(queueResponse.data);
  if (runId === null) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId: null,
      handoffId: null,
      artifactId: null,
      message: 'RPC queue_agent_run ไม่ส่ง run id กลับมา',
    };
  }

  const completeResponse = await client.rpc('complete_agent_run', {
    p_run_id: runId,
    p_run_status: 'succeeded',
    p_output_summary: plan.outputSummary,
    p_output_payload: runnerPayload,
    p_error_summary: null,
    p_mark_workflow_status: plan.isFinalStep ? 'completed' : null,
    p_result_summary: plan.isFinalStep ? `${options.workflow.requestSummary} completed via live runner` : null,
  });

  if (completeResponse.error) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId,
      handoffId: null,
      artifactId: null,
      message: `queue_agent_run succeeded but complete_agent_run failed: ${normalizeAgentControlPlaneBackendError(completeResponse.error)}`,
    };
  }

  const completedRunId = normalizeRpcUuid(completeResponse.data);
  if (completedRunId === null) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId,
      handoffId: null,
      artifactId: null,
      message: 'RPC complete_agent_run ไม่ส่ง run id กลับมา',
    };
  }

  const registerResponse = await client.rpc('register_agent_artifact', {
    p_workflow_id: options.workflow.id,
    p_run_id: completedRunId,
    p_artifact_type: inferAgentArtifactTypeFromOutput(plan.outputSummary),
    p_artifact_title: `${plan.nextAgentDisplayName} · ${plan.outputSummary}`,
    p_artifact_payload: runnerPayload,
    p_linked_entity_type: null,
    p_linked_entity_id: null,
    p_artifact_uri: null,
    p_artifact_status: 'attached',
  });

  if (registerResponse.error) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId: completedRunId,
      handoffId: null,
      artifactId: null,
      message: `complete_agent_run succeeded but register_agent_artifact failed: ${normalizeAgentControlPlaneBackendError(registerResponse.error)}`,
    };
  }

  const artifactId = normalizeRpcUuid(registerResponse.data);
  if (artifactId === null) {
    return {
      ok: false,
      workflowId: options.workflow.id,
      runId: completedRunId,
      handoffId: null,
      artifactId: null,
      message: 'RPC register_agent_artifact ไม่ส่ง artifact id กลับมา',
    };
  }

  let handoffId: string | null = null;
  let handoffWarning = '';

  if (previousRun !== null) {
    const handoffResponse = await client.rpc('resolve_agent_handoff', {
      p_workflow_id: options.workflow.id,
      p_from_run_id: previousRun.id,
      p_to_agent_key: plan.nextAgentKey,
      p_handoff_reason: `ส่งต่อจาก ${previousRun.agentKey} ไป ${plan.nextAgentKey}`,
      p_handoff_payload: runnerPayload,
      p_handoff_status: 'accepted',
      p_accepted_run_id: completedRunId,
    });

    if (handoffResponse.error) {
      handoffWarning = ` handoff log skipped: ${normalizeAgentControlPlaneBackendError(handoffResponse.error)}`;
    } else {
      handoffId = normalizeRpcUuid(handoffResponse.data);
      if (handoffId === null) {
        handoffWarning = ' handoff log skipped: RPC resolve_agent_handoff ไม่ส่ง handoff id กลับมา';
      }
    }
  }

  const progressMessage = plan.isFinalStep
    ? `Completed live workflow ${options.workflow.workflowCode}`
    : `Advanced live workflow ${options.workflow.workflowCode} to step ${plan.stepOrder}/${plan.totalSteps}`;

  return {
    ok: true,
    workflowId: options.workflow.id,
    runId: completedRunId,
    handoffId,
    artifactId,
    message: `${progressMessage}${handoffWarning}`,
  };
}

export async function reviewAgentControlPlaneLiveArtifact(
  options: {
    client?: AgentControlPlaneRpcClient | null;
    input: AgentControlPlaneLiveReviewInput;
  },
): Promise<AgentControlPlaneLiveReviewResult> {
  const client = resolveAgentControlPlaneRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      artifactId: null,
      artifactStatus: null,
      reviewedBy: null,
      reviewedAt: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live artifact review',
    };
  }

  const response = await client.rpc('review_agent_artifact', {
    p_artifact_id: options.input.artifactId,
    p_review_status: options.input.reviewStatus,
    p_review_notes: normalizeNullableText(options.input.reviewNotes),
  });

  if (response.error) {
    return {
      ok: false,
      artifactId: options.input.artifactId,
      artifactStatus: null,
      reviewedBy: null,
      reviewedAt: null,
      message: normalizeAgentControlPlaneBackendError(response.error),
    };
  }

  const resultRow = normalizeReviewRpcRow(Array.isArray(response.data) ? response.data[0] : response.data);
  if (resultRow === null) {
    return {
      ok: false,
      artifactId: options.input.artifactId,
      artifactStatus: null,
      reviewedBy: null,
      reviewedAt: null,
      message: 'RPC review_agent_artifact ไม่ส่ง row ผลลัพธ์กลับมา',
    };
  }

  return {
    ok: true,
    artifactId: resultRow.artifact_id,
    artifactStatus: resultRow.artifact_status,
    reviewedBy: resultRow.reviewed_by,
    reviewedAt: resultRow.reviewed_at,
    message: `${options.input.reviewStatus === 'approved' ? 'Approved' : 'Rejected'} artifact ${resultRow.artifact_id}`,
  };
}

export async function promoteAgentControlPlaneLiveArtifact(
  options: {
    client?: AgentControlPlaneRpcClient | null;
    input: AgentControlPlaneLivePromotionInput;
  },
): Promise<AgentControlPlaneLivePromotionResult> {
  const client = resolveAgentControlPlaneRpcClient(options.client);
  if (client === null) {
    return {
      ok: false,
      artifactId: null,
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'Supabase client ยังไม่พร้อมสำหรับ live artifact promotion',
    };
  }

  const targetPayload = normalizeObjectRecord(options.input.targetPayload);
  const response = options.input.promotionTarget === 'knowledge_package_upsert'
    ? await client.rpc('promote_agent_artifact_to_knowledge_package', {
      p_artifact_id: options.input.artifactId,
      p_target_payload: targetPayload,
    })
    : options.input.promotionTarget === 'review_task_decision_submit'
    ? await client.rpc('promote_agent_artifact_to_review_task_decision', {
      p_artifact_id: options.input.artifactId,
      p_task_id: targetPayload.task_id,
      p_decision: targetPayload.decision,
      p_review_notes: targetPayload.review_notes,
      p_blocking_issues: Array.isArray(targetPayload.blocking_issues) ? targetPayload.blocking_issues : undefined,
    })
    : options.input.promotionTarget === 'knowledge_document_upsert'
      ? await client.rpc('promote_agent_artifact_to_knowledge_document', {
        p_artifact_id: options.input.artifactId,
        p_target_payload: targetPayload,
      })
    : options.input.promotionTarget === 'release_projection_activation'
      ? await client.rpc('promote_agent_artifact_to_release_projection_activation', {
        p_artifact_id: options.input.artifactId,
        p_projection_id: targetPayload.projection_id,
        p_allow_high_risk: targetPayload.allow_high_risk === true,
      })
    : await client.rpc('promote_agent_artifact_to_business_entity', {
      p_artifact_id: options.input.artifactId,
      p_promotion_target: options.input.promotionTarget,
      p_target_payload: targetPayload,
    });

  if (response.error) {
    return {
      ok: false,
      artifactId: options.input.artifactId,
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: normalizeAgentControlPlaneBackendError(response.error),
    };
  }

  if (options.input.promotionTarget === 'review_task_decision_submit') {
    const resultRow = normalizeReviewTaskPromotionRpcRow(Array.isArray(response.data) ? response.data[0] : response.data);
    if (resultRow === null) {
      return {
        ok: false,
        artifactId: options.input.artifactId,
        promotedEntityType: null,
        promotedEntityId: null,
        artifactStatus: null,
        message: 'RPC promote_agent_artifact_to_review_task_decision ไม่ส่ง row ผลลัพธ์กลับมา',
      };
    }

    return {
      ok: true,
      artifactId: resultRow.artifact_id,
      promotedEntityType: 'review_task',
      promotedEntityId: resultRow.task_id,
      artifactStatus: resultRow.artifact_status,
      message: `Promoted artifact to review_task decision ${resultRow.task_id}`,
    };
  }

  if (options.input.promotionTarget === 'knowledge_package_upsert') {
    const resultRow = normalizeKnowledgePackagePromotionRpcRow(Array.isArray(response.data) ? response.data[0] : response.data);
    if (resultRow === null) {
      return {
        ok: false,
        artifactId: options.input.artifactId,
        promotedEntityType: null,
        promotedEntityId: null,
        artifactStatus: null,
        message: 'RPC promote_agent_artifact_to_knowledge_package ไม่ส่ง row ผลลัพธ์กลับมา',
      };
    }

    return {
      ok: true,
      artifactId: resultRow.artifact_id,
      promotedEntityType: 'knowledge_package',
      promotedEntityId: resultRow.package_id,
      artifactStatus: resultRow.artifact_status,
      message: `Promoted artifact to knowledge_package ${resultRow.package_id}`,
    };
  }

  if (options.input.promotionTarget === 'knowledge_document_upsert') {
    const resultRow = normalizeKnowledgeDocumentPromotionRpcRow(Array.isArray(response.data) ? response.data[0] : response.data);
    if (resultRow === null) {
      return {
        ok: false,
        artifactId: options.input.artifactId,
        promotedEntityType: null,
        promotedEntityId: null,
        artifactStatus: null,
        message: 'RPC promote_agent_artifact_to_knowledge_document ไม่ส่ง row ผลลัพธ์กลับมา',
      };
    }

    return {
      ok: true,
      artifactId: resultRow.artifact_id,
      promotedEntityType: 'knowledge_document',
      promotedEntityId: resultRow.document_id,
      artifactStatus: resultRow.artifact_status,
      message: `Promoted artifact to knowledge_document ${resultRow.document_id}`,
    };
  }

  if (options.input.promotionTarget === 'release_projection_activation') {
    const resultRow = normalizeReleaseProjectionPromotionRpcRow(Array.isArray(response.data) ? response.data[0] : response.data);
    if (resultRow === null) {
      return {
        ok: false,
        artifactId: options.input.artifactId,
        promotedEntityType: null,
        promotedEntityId: null,
        artifactStatus: null,
        message: 'RPC promote_agent_artifact_to_release_projection_activation ไม่ส่ง row ผลลัพธ์กลับมา',
      };
    }

    return {
      ok: true,
      artifactId: resultRow.artifact_id,
      promotedEntityType: 'release_projection',
      promotedEntityId: resultRow.projection_id,
      artifactStatus: resultRow.artifact_status,
      message: `Promoted artifact to active release_projection ${resultRow.projection_id}`,
    };
  }

  const resultRow = normalizePromotionRpcRow(Array.isArray(response.data) ? response.data[0] : response.data);
  if (resultRow === null) {
    return {
      ok: false,
      artifactId: options.input.artifactId,
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'RPC promote_agent_artifact_to_business_entity ไม่ส่ง row ผลลัพธ์กลับมา',
    };
  }

  return {
    ok: true,
    artifactId: resultRow.artifact_id,
    promotedEntityType: resultRow.promoted_entity_type,
    promotedEntityId: resultRow.promoted_entity_id,
    artifactStatus: resultRow.artifact_status,
    message: `Promoted artifact to ${resultRow.promoted_entity_type}`,
  };
}