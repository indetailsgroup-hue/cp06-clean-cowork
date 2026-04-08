import assert from 'node:assert/strict';
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  advanceAgentControlPlaneLiveWorkflow,
  type AgentControlPlaneProbeClient,
  type AgentControlPlaneRpcClient,
  getAgentControlPlaneLiveAdvancePlan,
  loadAgentControlPlaneBackendSnapshot,
  loadAgentControlPlaneLiveSnapshot,
  promoteAgentControlPlaneLiveArtifact,
  reviewAgentControlPlaneLiveArtifact,
  startAgentControlPlaneLiveWorkflow,
} from '../src/data/agentControlPlaneBackend';
import { buildDefaultAgentPromotionPayload } from '../src/data/agentControlPlanePromotionPayloads';
import { getWorkflowTemplateByType } from '../src/data/agentOrchestration';
import {
  DEFAULT_BRANCH_SITE_CODE,
  DEFAULT_GOVERNANCE_SITE_CODE,
  DEFAULT_MARKET_SCOPE,
  findPilotAuthPersona,
} from './lib/pilotAuthPersonas.mjs';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || process.env.VITE_SUPABASE_ANON_KEY?.trim()
  || null;
const adminKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || null;
const bootstrapPassword = process.env.SUPABASE_BOOTSTRAP_USER_PASSWORD?.trim() || null;
const siteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || DEFAULT_BRANCH_SITE_CODE;
const governanceSiteCode = process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim() || DEFAULT_GOVERNANCE_SITE_CODE;
const marketScope = process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || DEFAULT_MARKET_SCOPE;
const workflowType = 'prompt_package_intake' as const;
const schemaWorkflowType = 'schema_change_request' as const;
const smokeRunCode = Date.now().toString(36);
const smokeTimestamp = new Date().toISOString();
const governanceRuntimeKey = `control-plane-smoke-admin-${smokeRunCode}`;
const governanceRequestSummary = `Control plane smoke ${smokeTimestamp}`;
const schemaRuntimeKey = `control-plane-smoke-review-${smokeRunCode}`;
const schemaRequestSummary = `Control plane review packet smoke ${smokeTimestamp}`;
const branchRuntimeKey = `control-plane-smoke-branch-${smokeRunCode}`;
const branchRequestSummary = `Branch control plane smoke ${smokeTimestamp}`;
const liveSnapshotLimit = 30;
const smokeReleaseBundleType = 'ai_sop_runtime_bundle';

function fail(message: string): never {
  throw new Error(message);
}

if (!projectUrl) {
  fail('Missing SUPABASE_PROJECT_URL or VITE_SUPABASE_URL in the environment.');
}

if (!publicKey) {
  fail('Missing VITE_SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_ANON_KEY in the environment.');
}

if (!adminKey) {
  fail('Missing SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in the environment. Extended control-plane smoke coverage seeds release_projections for activation checks.');
}

if (!bootstrapPassword) {
  fail('Missing SUPABASE_BOOTSTRAP_USER_PASSWORD in the environment.');
}

const adminPersona = findPilotAuthPersona('admin', {
  branchSiteCode: siteCode,
  governanceSiteCode,
  marketScope,
});
const branchManagerPersona = findPilotAuthPersona('branch_manager', {
  branchSiteCode: siteCode,
  governanceSiteCode,
  marketScope,
});

if (!adminPersona || !branchManagerPersona) {
  fail('Missing required admin or branch_manager persona in the shared pilot auth manifest.');
}

const adminEmail = process.env.SUPABASE_SMOKE_ADMIN_EMAIL?.trim() || adminPersona.email;
const branchManagerEmail = process.env.SUPABASE_SMOKE_BRANCH_MANAGER_EMAIL?.trim() || branchManagerPersona.email;

const template = getWorkflowTemplateByType(workflowType);
if (!template) {
  fail(`Missing workflow template for ${workflowType}.`);
}

const schemaTemplate = getWorkflowTemplateByType(schemaWorkflowType);
if (!schemaTemplate) {
  fail(`Missing workflow template for ${schemaWorkflowType}.`);
}

const client = createClient(projectUrl, publicKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

const adminClient = createClient(projectUrl, adminKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

const runtimeConfig = {
  url: projectUrl,
  anonKey: publicKey,
  configured: true,
} as const;

const probeClient: AgentControlPlaneProbeClient = {
  auth: {
    async getSession() {
      return client.auth.getSession();
    },
  },
  from(table) {
    return {
      async select(columns, options) {
        const response = await client.from(table).select(columns, options);
        return {
          count: response.count ?? null,
          error: response.error ? { message: response.error.message } : null,
        };
      },
    };
  },
};

const rpcClient: AgentControlPlaneRpcClient = {
  async rpc(fn, params) {
    const response = await client.rpc(fn, params);
    return {
      data: (response.data as unknown) ?? null,
      error: response.error ? { message: response.error.message } : null,
    };
  },
};

function getWorkflowOrFail(snapshot: Awaited<ReturnType<typeof loadAgentControlPlaneLiveSnapshot>>, workflowId: string) {
  const workflow = snapshot.workflows.find((candidate) => candidate.id === workflowId);
  assert.ok(workflow, `Expected workflow ${workflowId} to be visible in live snapshot.`);
  return workflow;
}

function getArtifactOrFail(
  workflow: ReturnType<typeof getWorkflowOrFail>,
  artifactType: string,
) {
  const artifact = workflow.artifacts.find((candidate) => candidate.artifactType === artifactType) ?? null;
  assert.ok(artifact, `Expected workflow ${workflow.workflowCode} to contain artifact type ${artifactType}.`);
  return artifact;
}

function getReviewTaskByRoleOrFail(
  reviewTasks: Array<{ id: string; review_role: string; decision: string | null }>,
  reviewRole: string,
) {
  const reviewTask = reviewTasks.find((candidate) => candidate.review_role === reviewRole) ?? null;
  assert.ok(reviewTask, `Expected review task list to include role ${reviewRole}.`);
  return reviewTask;
}

async function loadWorkflowSnapshotOrFail(workflowId: string) {
  const liveSnapshot = await loadAgentControlPlaneLiveSnapshot({ client, limit: liveSnapshotLimit });
  const workflow = getWorkflowOrFail(liveSnapshot, workflowId);
  return { liveSnapshot, workflow };
}

async function advanceWorkflowToCompletionOrFail(
  workflowId: string,
  expectedTemplate: NonNullable<ReturnType<typeof getWorkflowTemplateByType>>,
) {
  let { liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(workflowId);

  for (let stepIndex = 0; stepIndex < expectedTemplate.steps.length; stepIndex += 1) {
    const plan = getAgentControlPlaneLiveAdvancePlan(workflow);
    assert.ok(plan, `Expected workflow ${workflow.workflowCode} to have an executable step at index ${stepIndex}.`);

    const advanceResult = await advanceAgentControlPlaneLiveWorkflow({
      client: rpcClient,
      workflow,
    });

    assert.equal(advanceResult.ok, true, `Expected live workflow advance to succeed, received: ${advanceResult.message}`);
    console.log(advanceResult.message);

    ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(workflowId));
  }

  assert.equal(workflow.workflowStatus, 'completed', `Expected workflow ${workflow.workflowCode} to complete after all template steps.`);
  assert.equal(workflow.runs.length, expectedTemplate.steps.length, 'Expected one run per workflow template step.');
  assert.equal(workflow.artifactCount, expectedTemplate.steps.length, 'Expected one artifact per completed workflow step.');

  return { liveSnapshot, workflow };
}

async function loadReviewTasksForPackageOrFail(packageId: string) {
  const { data, error } = await client
    .from('review_tasks')
    .select('id, review_role, decision')
    .eq('package_id', packageId)
    .order('created_at', { ascending: true });

  if (error) {
    fail(`Failed to load review tasks for package ${packageId}: ${error.message}`);
  }

  const reviewTasks = data ?? [];
  assert.ok(reviewTasks.length > 0, `Expected package ${packageId} to have at least one review task.`);
  return reviewTasks;
}

async function submitReviewTaskDecisionOrFail(taskId: string, decision: 'approved' | 'pending' | 'changes_requested' | 'rejected', reviewNotes: string) {
  const { data, error } = await client.rpc('submit_review_task_decision', {
    p_task_id: taskId,
    p_decision: decision,
    p_review_notes: reviewNotes,
    p_blocking_issues: [],
  });

  if (error) {
    fail(`submit_review_task_decision failed for task ${taskId}: ${error.message}`);
  }

  assert.equal(data, taskId, `Expected submit_review_task_decision to return task ${taskId}.`);
}

async function loadKnowledgePackageOrFail(packageId: string) {
  const { data, error } = await client
    .from('knowledge_packages')
    .select('id, package_status, risk_level, family_id')
    .eq('id', packageId)
    .single();

  if (error) {
    fail(`Failed to load knowledge package ${packageId}: ${error.message}`);
  }

  return data;
}

async function seedReleaseProjectionOrFail(packageId: string, runtimeKey: string) {
  const { data, error } = await adminClient
    .from('release_projections')
    .insert({
      package_id: packageId,
      runtime_key: runtimeKey,
      bundle_type: smokeReleaseBundleType,
      bundle_snapshot: {
        source: 'supabase_control_plane_smoke',
        runtime_key: runtimeKey,
        package_id: packageId,
      },
      release_status: 'pending_release',
    })
    .select('id, runtime_key, release_status')
    .single();

  if (error) {
    fail(`Failed to seed release projection for package ${packageId}: ${error.message}`);
  }

  return data;
}

async function loadReleaseProjectionOrFail(projectionId: string) {
  const { data, error } = await client
    .from('release_projections')
    .select('id, runtime_key, release_status, released_by')
    .eq('id', projectionId)
    .single();

  if (error) {
    fail(`Failed to load release projection ${projectionId}: ${error.message}`);
  }

  return data;
}

async function signInOrFail(email: string) {
  const signInResult = await client.auth.signInWithPassword({
    email,
    password: bootstrapPassword,
  });

  if (signInResult.error) {
    fail(`signInWithPassword failed for ${email}: ${signInResult.error.message}`);
  }
}

async function signOutOrFail() {
  const signOutResult = await client.auth.signOut();
  if (signOutResult.error) {
    fail(`signOut failed: ${signOutResult.error.message}`);
  }
}

async function main() {
  console.log(`Running Supabase control-plane smoke checks against ${projectUrl}`);
  console.log(`Signing in as ${adminEmail}`);

  await signInOrFail(adminEmail);

  const backendBefore = await loadAgentControlPlaneBackendSnapshot({
    config: runtimeConfig,
    client: probeClient,
  });
  assert.equal(backendBefore.mode, 'supabase-ready', 'Expected live backend snapshot to be ready after sign-in.');
  assert.equal(backendBefore.actor, adminEmail, 'Expected signed-in admin actor in backend snapshot.');

  const startResult = await startAgentControlPlaneLiveWorkflow({
    client: rpcClient,
    input: {
      workflowType,
      requestSummary: governanceRequestSummary,
      requestPayload: {
        source: 'supabase_control_plane_smoke',
        purpose: 'validate live control-plane RPC path for governance actor',
      },
      siteCode: governanceSiteCode,
      runtimeKey: governanceRuntimeKey,
      owningRole: 'admin',
    },
  });

  assert.equal(startResult.ok, true, `Expected start_agent_workflow to succeed, received: ${startResult.message}`);
  assert.ok(startResult.workflowId, 'Expected start_agent_workflow to return a workflow id.');
  console.log(`Started workflow ${startResult.workflowCode} (${startResult.workflowId})`);

  let { liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!);
  assert.equal(workflow.workflowStatus, 'queued', 'Expected new workflow to start in queued status.');

  ({ liveSnapshot, workflow } = await advanceWorkflowToCompletionOrFail(startResult.workflowId!, template));
  assert.equal(workflow.handoffs.length, Math.max(template.steps.length - 1, 0), 'Expected one handoff between completed runs.');

  const packageArtifact = getArtifactOrFail(workflow, 'knowledge_package_candidate');
  const documentArtifact = getArtifactOrFail(workflow, 'document_draft');
  const factDriftArtifact = getArtifactOrFail(workflow, 'fact_drift_report');
  const runtimePatchArtifact = getArtifactOrFail(workflow, 'runtime_patch');
  const validationReportArtifact = getArtifactOrFail(workflow, 'validation_report');

  const packageReviewResult = await reviewAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: packageArtifact.id,
      reviewStatus: 'approved',
      reviewNotes: 'Approved package candidate by automated control-plane smoke test.',
    },
  });

  assert.equal(packageReviewResult.ok, true, `Expected package artifact review to succeed, received: ${packageReviewResult.message}`);
  console.log(packageReviewResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const approvedPackageArtifact = getArtifactOrFail(workflow, 'knowledge_package_candidate');
  assert.equal(approvedPackageArtifact.artifactStatus, 'approved', 'Expected package artifact to be approved before promotion.');

  const packagePromotionResult = await promoteAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: approvedPackageArtifact.id,
      promotionTarget: 'knowledge_package_upsert',
      targetPayload: {
        ...buildDefaultAgentPromotionPayload({
          promotionTarget: 'knowledge_package_upsert',
          artifactType: approvedPackageArtifact.artifactType,
          artifactTitle: approvedPackageArtifact.artifactTitle,
          artifactPayload: approvedPackageArtifact.artifactPayload,
          createdBy: approvedPackageArtifact.createdBy,
          createdAt: approvedPackageArtifact.createdAt,
          workflowCode: workflow.workflowCode,
          workflowRequestSummary: workflow.requestSummary,
          workflowRuntimeKey: workflow.runtimeKey,
        }),
        open_review: true,
        review_tasks: [
          { stage: 'science', review_role: 'food_science', checklist_json: {} },
          { stage: 'operations', review_role: 'operations', checklist_json: {} },
          { stage: 'finance', review_role: 'finance', checklist_json: {} },
          { stage: 'release', review_role: 'qa_release', checklist_json: {} },
        ],
      },
    },
  });

  assert.equal(packagePromotionResult.ok, true, `Expected package artifact promotion to succeed, received: ${packagePromotionResult.message}`);
  assert.equal(packagePromotionResult.promotedEntityType, 'knowledge_package', 'Expected package promotion to create/link a knowledge_package.');
  assert.ok(packagePromotionResult.promotedEntityId, 'Expected package promotion to return a knowledge package id.');
  console.log(packagePromotionResult.message);

  const packageId = packagePromotionResult.promotedEntityId!;

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const emittedPackageArtifact = getArtifactOrFail(workflow, 'knowledge_package_candidate');
  assert.equal(emittedPackageArtifact.artifactStatus, 'emitted', 'Expected package artifact to become emitted after promotion.');
  assert.equal(emittedPackageArtifact.linkedEntityType, 'knowledge_package', 'Expected package artifact to link to a knowledge package after promotion.');
  assert.equal(emittedPackageArtifact.linkedEntityId, packagePromotionResult.promotedEntityId, 'Expected package artifact linked entity id to match promotion result.');

  const seededReviewTasks = await loadReviewTasksForPackageOrFail(packageId);
  assert.equal(seededReviewTasks.length, 4, 'Expected package promotion to seed four review tasks for smoke coverage.');

  for (const reviewRole of ['food_science', 'operations', 'finance'] as const) {
    const reviewTask = getReviewTaskByRoleOrFail(seededReviewTasks, reviewRole);
    await submitReviewTaskDecisionOrFail(reviewTask.id, 'approved', `Approved ${reviewRole} review by automated control-plane smoke test.`);
  }

  const qaReleaseReviewTask = getReviewTaskByRoleOrFail(await loadReviewTasksForPackageOrFail(packageId), 'qa_release');
  assert.equal(qaReleaseReviewTask.decision, 'pending', 'Expected qa_release review task to remain pending before review_packet promotion.');

  let knowledgePackage = await loadKnowledgePackageOrFail(packageId);
  assert.equal(knowledgePackage.package_status, 'approved', 'Expected package to become approved after the required review tasks are approved.');

  const documentReviewResult = await reviewAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: documentArtifact.id,
      reviewStatus: 'approved',
      reviewNotes: 'Approved document draft by automated control-plane smoke test.',
    },
  });

  assert.equal(documentReviewResult.ok, true, `Expected document artifact review to succeed, received: ${documentReviewResult.message}`);
  console.log(documentReviewResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const approvedDocumentArtifact = getArtifactOrFail(workflow, 'document_draft');
  assert.equal(approvedDocumentArtifact.artifactStatus, 'approved', 'Expected document artifact to be approved before promotion.');

  const documentPromotionResult = await promoteAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: approvedDocumentArtifact.id,
      promotionTarget: 'knowledge_document_upsert',
      targetPayload: buildDefaultAgentPromotionPayload({
        promotionTarget: 'knowledge_document_upsert',
        artifactType: approvedDocumentArtifact.artifactType,
        artifactTitle: approvedDocumentArtifact.artifactTitle,
        artifactPayload: approvedDocumentArtifact.artifactPayload,
        createdBy: approvedDocumentArtifact.createdBy,
        createdAt: approvedDocumentArtifact.createdAt,
        workflowCode: workflow.workflowCode,
        workflowRequestSummary: workflow.requestSummary,
        workflowRuntimeKey: workflow.runtimeKey,
      }),
    },
  });

  assert.equal(documentPromotionResult.ok, true, `Expected document artifact promotion to succeed, received: ${documentPromotionResult.message}`);
  assert.equal(documentPromotionResult.promotedEntityType, 'knowledge_document', 'Expected document promotion to create/link a knowledge_document.');
  assert.ok(documentPromotionResult.promotedEntityId, 'Expected document promotion to return a knowledge document id.');
  console.log(documentPromotionResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const emittedDocumentArtifact = getArtifactOrFail(workflow, 'document_draft');
  assert.equal(emittedDocumentArtifact.artifactStatus, 'emitted', 'Expected document artifact to become emitted after promotion.');
  assert.equal(emittedDocumentArtifact.linkedEntityType, 'knowledge_document', 'Expected document artifact to link to a knowledge document after promotion.');
  assert.equal(emittedDocumentArtifact.linkedEntityId, documentPromotionResult.promotedEntityId, 'Expected document artifact linked entity id to match promotion result.');

  const schemaStartResult = await startAgentControlPlaneLiveWorkflow({
    client: rpcClient,
    input: {
      workflowType: schemaWorkflowType,
      requestSummary: schemaRequestSummary,
      requestPayload: {
        source: 'supabase_control_plane_smoke',
        purpose: 'validate review_packet promotion path for governance actor',
      },
      siteCode: governanceSiteCode,
      runtimeKey: schemaRuntimeKey,
      packageId,
      owningRole: 'admin',
    },
  });

  assert.equal(schemaStartResult.ok, true, `Expected schema_change_request workflow to start, received: ${schemaStartResult.message}`);
  assert.ok(schemaStartResult.workflowId, 'Expected schema_change_request smoke workflow to return a workflow id.');
  console.log(`Started schema workflow ${schemaStartResult.workflowCode} (${schemaStartResult.workflowId})`);

  ({ liveSnapshot, workflow: workflow } = await advanceWorkflowToCompletionOrFail(schemaStartResult.workflowId!, schemaTemplate));

  const reviewPacketArtifact = getArtifactOrFail(workflow, 'review_packet');
  const reviewPacketReviewResult = await reviewAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: reviewPacketArtifact.id,
      reviewStatus: 'approved',
      reviewNotes: 'Approved review packet by automated control-plane smoke test.',
    },
  });

  assert.equal(reviewPacketReviewResult.ok, true, `Expected review_packet artifact review to succeed, received: ${reviewPacketReviewResult.message}`);
  console.log(reviewPacketReviewResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(schemaStartResult.workflowId!));
  const approvedReviewPacketArtifact = getArtifactOrFail(workflow, 'review_packet');
  assert.equal(approvedReviewPacketArtifact.artifactStatus, 'approved', 'Expected review_packet artifact to be approved before promotion.');

  const reviewPacketPromotionResult = await promoteAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: approvedReviewPacketArtifact.id,
      promotionTarget: 'review_task_decision_submit',
      targetPayload: {
        task_id: qaReleaseReviewTask.id,
        decision: 'approved',
        review_notes: 'Approved qa_release sign-off by automated control-plane smoke test.',
        blocking_issues: [],
      },
    },
  });

  assert.equal(reviewPacketPromotionResult.ok, true, `Expected review_packet promotion to succeed, received: ${reviewPacketPromotionResult.message}`);
  assert.equal(reviewPacketPromotionResult.promotedEntityType, 'review_task', 'Expected review_packet promotion to link to a review_task.');
  assert.equal(reviewPacketPromotionResult.promotedEntityId, qaReleaseReviewTask.id, 'Expected review_packet promotion to target the qa_release review task.');
  console.log(reviewPacketPromotionResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(schemaStartResult.workflowId!));
  const emittedReviewPacketArtifact = getArtifactOrFail(workflow, 'review_packet');
  assert.equal(emittedReviewPacketArtifact.artifactStatus, 'emitted', 'Expected review_packet artifact to become emitted after promotion.');
  assert.equal(emittedReviewPacketArtifact.linkedEntityType, 'review_task', 'Expected review_packet artifact to link to a review task after promotion.');
  assert.equal(emittedReviewPacketArtifact.linkedEntityId, qaReleaseReviewTask.id, 'Expected review_packet linked entity id to match qa_release review task id.');

  const qaReleaseReviewTaskAfterPromotion = getReviewTaskByRoleOrFail(await loadReviewTasksForPackageOrFail(packageId), 'qa_release');
  assert.equal(qaReleaseReviewTaskAfterPromotion.decision, 'approved', 'Expected qa_release review task to become approved after review_packet promotion.');

  knowledgePackage = await loadKnowledgePackageOrFail(packageId);
  assert.equal(knowledgePackage.package_status, 'approved', 'Expected package to remain approved after review_packet promotion.');

  const seededReleaseProjection = await seedReleaseProjectionOrFail(packageId, governanceRuntimeKey);
  assert.equal(seededReleaseProjection.release_status, 'pending_release', 'Expected seeded release projection to start in pending_release status.');

  const runtimePatchReviewResult = await reviewAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: runtimePatchArtifact.id,
      reviewStatus: 'approved',
      reviewNotes: 'Approved runtime patch by automated control-plane smoke test.',
    },
  });

  assert.equal(runtimePatchReviewResult.ok, true, `Expected runtime_patch artifact review to succeed, received: ${runtimePatchReviewResult.message}`);
  console.log(runtimePatchReviewResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const approvedRuntimePatchArtifact = getArtifactOrFail(workflow, 'runtime_patch');
  assert.equal(approvedRuntimePatchArtifact.artifactStatus, 'approved', 'Expected runtime_patch artifact to be approved before promotion.');

  const runtimePatchPromotionResult = await promoteAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: approvedRuntimePatchArtifact.id,
      promotionTarget: 'release_projection_activation',
      targetPayload: {
        projection_id: seededReleaseProjection.id,
        allow_high_risk: false,
      },
    },
  });

  assert.equal(runtimePatchPromotionResult.ok, true, `Expected runtime_patch promotion to succeed, received: ${runtimePatchPromotionResult.message}`);
  assert.equal(runtimePatchPromotionResult.promotedEntityType, 'release_projection', 'Expected runtime_patch promotion to link to a release projection.');
  assert.equal(runtimePatchPromotionResult.promotedEntityId, seededReleaseProjection.id, 'Expected runtime_patch promotion to target the seeded release projection.');
  console.log(runtimePatchPromotionResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const emittedRuntimePatchArtifact = getArtifactOrFail(workflow, 'runtime_patch');
  assert.equal(emittedRuntimePatchArtifact.artifactStatus, 'emitted', 'Expected runtime_patch artifact to become emitted after promotion.');
  assert.equal(emittedRuntimePatchArtifact.linkedEntityType, 'release_projection', 'Expected runtime_patch artifact to link to a release projection after promotion.');
  assert.equal(emittedRuntimePatchArtifact.linkedEntityId, seededReleaseProjection.id, 'Expected runtime_patch linked entity id to match seeded release projection id.');

  const activeReleaseProjection = await loadReleaseProjectionOrFail(seededReleaseProjection.id);
  assert.equal(activeReleaseProjection.release_status, 'active', 'Expected runtime_patch promotion to activate the target release projection.');

  knowledgePackage = await loadKnowledgePackageOrFail(packageId);
  assert.equal(knowledgePackage.package_status, 'released', 'Expected package to become released after release projection activation.');

  const validationReviewResult = await reviewAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: validationReportArtifact.id,
      reviewStatus: 'approved',
      reviewNotes: 'Approved validation report by automated control-plane smoke test.',
    },
  });

  assert.equal(validationReviewResult.ok, true, `Expected validation_report artifact review to succeed, received: ${validationReviewResult.message}`);
  console.log(validationReviewResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const approvedValidationReportArtifact = getArtifactOrFail(workflow, 'validation_report');
  assert.equal(approvedValidationReportArtifact.artifactStatus, 'approved', 'Expected validation_report artifact to be approved before promotion.');

  const validationPromotionResult = await promoteAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: approvedValidationReportArtifact.id,
      promotionTarget: 'release_projection_activation',
      targetPayload: {
        projection_id: seededReleaseProjection.id,
        allow_high_risk: false,
      },
    },
  });

  assert.equal(validationPromotionResult.ok, true, `Expected validation_report promotion to succeed, received: ${validationPromotionResult.message}`);
  assert.equal(validationPromotionResult.promotedEntityType, 'release_projection', 'Expected validation_report promotion to link to a release projection.');
  assert.equal(validationPromotionResult.promotedEntityId, seededReleaseProjection.id, 'Expected validation_report promotion to target the seeded release projection.');
  console.log(validationPromotionResult.message);

  ({ liveSnapshot, workflow } = await loadWorkflowSnapshotOrFail(startResult.workflowId!));
  const emittedValidationReportArtifact = getArtifactOrFail(workflow, 'validation_report');
  assert.equal(emittedValidationReportArtifact.artifactStatus, 'emitted', 'Expected validation_report artifact to become emitted after promotion.');
  assert.equal(emittedValidationReportArtifact.linkedEntityType, 'release_projection', 'Expected validation_report artifact to link to a release projection after promotion.');
  assert.equal(emittedValidationReportArtifact.linkedEntityId, seededReleaseProjection.id, 'Expected validation_report linked entity id to match seeded release projection id.');

  const releaseProjectionAfterValidation = await loadReleaseProjectionOrFail(seededReleaseProjection.id);
  assert.equal(releaseProjectionAfterValidation.release_status, 'active', 'Expected release projection to remain active after validation_report promotion.');

  const backendAfter = await loadAgentControlPlaneBackendSnapshot({
    config: runtimeConfig,
    client: probeClient,
  });
  assert.ok((backendAfter.liveWorkflowCount ?? 0) >= 1, 'Expected at least one live workflow after smoke test.');
  assert.ok((backendAfter.liveArtifactCount ?? 0) >= (template.steps.length + schemaTemplate.steps.length), 'Expected live artifacts to be visible after smoke test.');

  await signOutOrFail();

  console.log(`Signing in as ${branchManagerEmail}`);
  await signInOrFail(branchManagerEmail);

  const branchBackend = await loadAgentControlPlaneBackendSnapshot({
    config: runtimeConfig,
    client: probeClient,
  });
  assert.equal(branchBackend.mode, 'supabase-ready', 'Expected branch manager backend snapshot to be ready after sign-in.');
  assert.equal(branchBackend.actor, branchManagerEmail, 'Expected signed-in branch manager actor in backend snapshot.');
  assert.deepEqual(branchBackend.liveClaims.roles, ['branch_manager'], 'Expected branch manager live claims to be parsed from session metadata.');
  assert.deepEqual(branchBackend.liveClaims.siteCodes, [siteCode], 'Expected branch manager site scope in backend snapshot.');

  const branchStartResult = await startAgentControlPlaneLiveWorkflow({
    client: rpcClient,
    input: {
      workflowType,
      requestSummary: branchRequestSummary,
      requestPayload: {
        source: 'supabase_control_plane_smoke',
        purpose: 'validate site-scoped start permission for branch manager',
      },
      siteCode,
      runtimeKey: branchRuntimeKey,
      owningRole: 'branch_manager',
    },
  });

  assert.equal(branchStartResult.ok, true, `Expected branch manager to start workflow for home site, received: ${branchStartResult.message}`);
  assert.ok(branchStartResult.workflowId, 'Expected branch manager workflow start to return a workflow id.');
  console.log(`Started branch-scoped workflow ${branchStartResult.workflowCode} (${branchStartResult.workflowId})`);

  const forbiddenStartResult = await startAgentControlPlaneLiveWorkflow({
    client: rpcClient,
    input: {
      workflowType,
      requestSummary: `${branchRequestSummary} forbidden`,
      requestPayload: {
        source: 'supabase_control_plane_smoke',
        purpose: 'validate cross-site start rejection for branch manager',
      },
      siteCode: governanceSiteCode,
      runtimeKey: `${branchRuntimeKey}-forbidden`,
      owningRole: 'branch_manager',
    },
  });

  assert.equal(forbiddenStartResult.ok, false, 'Expected branch manager cross-site workflow start to fail.');
  assert.match(forbiddenStartResult.message, /not allowed/i, 'Expected cross-site start failure to mention permission denial.');

  liveSnapshot = await loadAgentControlPlaneLiveSnapshot({ client, limit: liveSnapshotLimit });
  const branchWorkflow = getWorkflowOrFail(liveSnapshot, branchStartResult.workflowId!);
  assert.equal(branchWorkflow.workflowStatus, 'queued', 'Expected branch workflow to remain queued before governance execution.');
  assert.equal(branchWorkflow.siteCode, siteCode, 'Expected branch workflow to retain the requested site scope.');
  assert.equal(
    liveSnapshot.workflows.some((candidate) => candidate.id === startResult.workflowId),
    false,
    'Expected branch manager snapshot to hide governance workflow for other sites.',
  );

  const branchAdvanceResult = await advanceAgentControlPlaneLiveWorkflow({
    client: rpcClient,
    workflow: branchWorkflow,
  });
  assert.equal(branchAdvanceResult.ok, false, 'Expected branch manager live advance attempt to fail.');
  assert.match(branchAdvanceResult.message, /not allowed/i, 'Expected live advance rejection to mention permission denial.');

  const branchReviewResult = await reviewAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: factDriftArtifact.id,
      reviewStatus: 'approved',
      reviewNotes: 'This should be rejected for non-governance roles.',
    },
  });
  assert.equal(branchReviewResult.ok, false, 'Expected branch manager artifact review attempt to fail.');
  assert.match(branchReviewResult.message, /not allowed/i, 'Expected artifact review rejection to mention permission denial.');

  const branchPromotionResult = await promoteAgentControlPlaneLiveArtifact({
    client: rpcClient,
    input: {
      artifactId: approvedPackageArtifact.id,
      promotionTarget: 'knowledge_package_upsert',
      targetPayload: {
        family_code: 'PF-BRANCH-DENIED',
        version_label: '2026.04-DENIED',
      },
    },
  });
  assert.equal(branchPromotionResult.ok, false, 'Expected branch manager artifact promotion attempt to fail.');
  assert.match(branchPromotionResult.message, /not allowed/i, 'Expected artifact promotion rejection to mention permission denial.');

  await signOutOrFail();

  const backendSignedOut = await loadAgentControlPlaneBackendSnapshot({
    config: runtimeConfig,
    client: probeClient,
  });
  assert.equal(backendSignedOut.mode, 'supabase-auth-required', 'Expected backend snapshot to require auth after sign-out.');

  console.log(`Finished Supabase control-plane smoke checks for workflows ${startResult.workflowCode} and ${branchStartResult.workflowCode}.`);
}

main().catch((error) => {
  console.error('Supabase control-plane smoke checks failed.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});