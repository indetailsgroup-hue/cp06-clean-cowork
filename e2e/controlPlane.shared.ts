import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { expect, type Locator, type Page } from '@playwright/test';

loadEnv();

export const supabaseUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || '';
export const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || process.env.VITE_SUPABASE_ANON_KEY?.trim()
  || '';
export const serviceRoleKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || '';
export const bootstrapPassword = process.env.SUPABASE_BOOTSTRAP_USER_PASSWORD?.trim() || '';
export const siteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || 'BKK-SILOM-01';
export const governanceSiteCode = process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim() || 'BKK-HQ-01';
export const adminEmail = process.env.SUPABASE_SMOKE_ADMIN_EMAIL?.trim() || `admin.${normalizeSiteSlug(siteCode)}@example.com`;
export const actionTimeout = 120_000;
const smokeReleaseBundleType = 'ai_sop_runtime_bundle';

export type WorkflowRow = {
  id: string;
  workflow_code: string;
  request_summary: string;
  runtime_key: string | null;
};

export type ArtifactRow = {
  id: string;
  artifact_type: string;
  artifact_title: string;
  artifact_payload: Record<string, unknown> | null;
  created_by: string;
  created_at: string;
};

export type KnowledgePackageRow = {
  id: string;
  package_status: string;
  family_id: string;
};

export type ReviewTaskRow = {
  id: string;
  review_role: string;
  decision: string | null;
};

export type ReleaseProjectionRow = {
  id: string;
  release_status: string;
};

function normalizeSiteSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function buildRuntimeKey(): string {
  return `control-plane-smoke-e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildFamilyCode(runtimeKey: string): string {
  return `PF-${runtimeKey.toUpperCase()}`;
}

export function listMissingEnv(): string[] {
  const missing: string[] = [];

  if (!supabaseUrl) {
    missing.push('SUPABASE_PROJECT_URL|VITE_SUPABASE_URL');
  }
  if (!serviceRoleKey) {
    missing.push('SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY');
  }
  if (!publicKey) {
    missing.push('VITE_SUPABASE_PUBLISHABLE_KEY|VITE_SUPABASE_ANON_KEY');
  }
  if (!bootstrapPassword) {
    missing.push('SUPABASE_BOOTSTRAP_USER_PASSWORD');
  }

  return missing;
}

function createAdminClient() {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

async function createAuthenticatedAdminClient() {
  const client = createClient(supabaseUrl, publicKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const { error } = await client.auth.signInWithPassword({
    email: adminEmail,
    password: bootstrapPassword,
  });

  if (error) {
    throw new Error(`Failed to sign in admin helper client: ${error.message}`);
  }

  return client;
}

export async function cleanupLiveArtifacts(runtimeKeys: string[]) {
  const adminClient = createAdminClient();
  const familyCodes = runtimeKeys.map((runtimeKey) => buildFamilyCode(runtimeKey));

  const { data: families, error: familyLookupError } = await adminClient
    .from('package_families')
    .select('id')
    .in('family_code', familyCodes);

  if (familyLookupError) {
    throw new Error(`Failed to look up smoke package families: ${familyLookupError.message}`);
  }

  const familyIds = (families ?? []).map((family) => family.id);
  let packageIds: string[] = [];
  let releaseProjectionIds: string[] = [];

  if (familyIds.length > 0) {
    const { data: packages, error: packageLookupError } = await adminClient
      .from('knowledge_packages')
      .select('id')
      .in('family_id', familyIds);

    if (packageLookupError) {
      throw new Error(`Failed to look up smoke knowledge packages: ${packageLookupError.message}`);
    }

    packageIds = (packages ?? []).map((pkg) => pkg.id);
  }

  if (runtimeKeys.length > 0) {
    const { data: releaseProjections, error: projectionLookupError } = await adminClient
      .from('release_projections')
      .select('id')
      .in('runtime_key', runtimeKeys);

    if (projectionLookupError) {
      throw new Error(`Failed to look up smoke release projections: ${projectionLookupError.message}`);
    }

    releaseProjectionIds = (releaseProjections ?? []).map((projection) => projection.id);

    const { error: qualitySpecDeleteError } = await adminClient
      .from('quality_specs')
      .delete()
      .in('runtime_key', runtimeKeys);

    if (qualitySpecDeleteError) {
      throw new Error(`Failed to delete smoke quality specs: ${qualitySpecDeleteError.message}`);
    }
  }

  if (releaseProjectionIds.length > 0) {
    const { error: allergenDeleteError } = await adminClient
      .from('allergen_matrix')
      .delete()
      .in('release_projection_id', releaseProjectionIds);

    if (allergenDeleteError) {
      throw new Error(`Failed to delete smoke allergen matrix rows: ${allergenDeleteError.message}`);
    }

    const { error: deliveryProfileDeleteError } = await adminClient
      .from('delivery_profiles')
      .delete()
      .in('release_projection_id', releaseProjectionIds);

    if (deliveryProfileDeleteError) {
      throw new Error(`Failed to delete smoke delivery profiles: ${deliveryProfileDeleteError.message}`);
    }

    const { error: projectionAuditDeleteError } = await adminClient
      .from('audit_events')
      .delete()
      .eq('entity_type', 'release_projection')
      .in('entity_id', releaseProjectionIds);

    if (projectionAuditDeleteError) {
      throw new Error(`Failed to delete smoke release projection audit events: ${projectionAuditDeleteError.message}`);
    }
  }

  if (packageIds.length > 0) {
    const { error: packageAuditDeleteError } = await adminClient
      .from('audit_events')
      .delete()
      .eq('entity_type', 'knowledge_package')
      .in('entity_id', packageIds);

    if (packageAuditDeleteError) {
      throw new Error(`Failed to delete smoke knowledge package audit events: ${packageAuditDeleteError.message}`);
    }
  }

  if (familyIds.length > 0) {
    const { error: packageDeleteError } = await adminClient
      .from('knowledge_packages')
      .delete()
      .in('family_id', familyIds);

    if (packageDeleteError) {
      throw new Error(`Failed to delete smoke knowledge packages: ${packageDeleteError.message}`);
    }

    const { error: familyDeleteError } = await adminClient
      .from('package_families')
      .delete()
      .in('id', familyIds);

    if (familyDeleteError) {
      throw new Error(`Failed to delete smoke package families: ${familyDeleteError.message}`);
    }
  }

  const { error: workflowDeleteError } = await adminClient
    .from('agent_workflows')
    .delete()
    .in('runtime_key', runtimeKeys);

  if (workflowDeleteError) {
    throw new Error(`Failed to delete smoke workflows: ${workflowDeleteError.message}`);
  }
}

async function loadWorkflowByRuntimeKey(runtimeKey: string): Promise<WorkflowRow | null> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from('agent_workflows')
    .select('id, workflow_code, request_summary, runtime_key')
    .eq('runtime_key', runtimeKey)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load workflow for ${runtimeKey}: ${error.message}`);
  }

  return data;
}

export async function waitForWorkflowByRuntimeKey(runtimeKey: string) {
  let workflow: WorkflowRow | null = null;

  await expect.poll(async () => {
    workflow = await loadWorkflowByRuntimeKey(runtimeKey);
    return workflow?.id ?? null;
  }, { timeout: actionTimeout }).not.toBeNull();

  return workflow!;
}

async function loadArtifactByType(workflowId: string, artifactType: string): Promise<ArtifactRow | null> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from('agent_artifacts')
    .select('id, artifact_type, artifact_title, artifact_payload, created_by, created_at')
    .eq('workflow_id', workflowId)
    .eq('artifact_type', artifactType)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load artifact ${artifactType} for workflow ${workflowId}: ${error.message}`);
  }

  return data;
}

export async function waitForArtifactByType(runtimeKey: string, artifactType: string) {
  const workflow = await waitForWorkflowByRuntimeKey(runtimeKey);
  let artifact: ArtifactRow | null = null;

  await expect.poll(async () => {
    artifact = await loadArtifactByType(workflow.id, artifactType);
    return artifact?.id ?? null;
  }, { timeout: actionTimeout }).not.toBeNull();

  return {
    workflow,
    artifact: artifact!,
  };
}

async function loadKnowledgePackageByFamilyCode(familyCode: string): Promise<KnowledgePackageRow | null> {
  const adminClient = createAdminClient();
  const { data: family, error: familyError } = await adminClient
    .from('package_families')
    .select('id')
    .eq('family_code', familyCode)
    .maybeSingle();

  if (familyError) {
    throw new Error(`Failed to load package family ${familyCode}: ${familyError.message}`);
  }

  if (!family) {
    return null;
  }

  const { data: pkg, error: packageError } = await adminClient
    .from('knowledge_packages')
    .select('id, package_status, family_id')
    .eq('family_id', family.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (packageError) {
    throw new Error(`Failed to load knowledge package for ${familyCode}: ${packageError.message}`);
  }

  return pkg;
}

export async function waitForKnowledgePackageByFamilyCode(familyCode: string) {
  let knowledgePackage: KnowledgePackageRow | null = null;

  await expect.poll(async () => {
    knowledgePackage = await loadKnowledgePackageByFamilyCode(familyCode);
    return knowledgePackage?.id ?? null;
  }, { timeout: actionTimeout }).not.toBeNull();

  return knowledgePackage!;
}

export async function waitForPackageStatus(packageId: string, expectedStatus: string) {
  const adminClient = createAdminClient();

  await expect.poll(async () => {
    const { data, error } = await adminClient
      .from('knowledge_packages')
      .select('package_status')
      .eq('id', packageId)
      .single();

    if (error) {
      throw new Error(`Failed to load package ${packageId}: ${error.message}`);
    }

    return data.package_status;
  }, { timeout: actionTimeout }).toBe(expectedStatus);
}

export async function listReviewTasks(packageId: string) {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from('review_tasks')
    .select('id, review_role, decision')
    .eq('package_id', packageId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Failed to load review tasks for package ${packageId}: ${error.message}`);
  }

  return (data ?? []) as ReviewTaskRow[];
}

export async function submitReviewTaskDecision(taskId: string, decision: 'approved' | 'pending' | 'changes_requested' | 'rejected', reviewNotes: string) {
  const reviewClient = await createAuthenticatedAdminClient();
  const { error } = await reviewClient.rpc('submit_review_task_decision', {
    p_task_id: taskId,
    p_decision: decision,
    p_review_notes: reviewNotes,
    p_blocking_issues: [],
  });

  if (error) {
    throw new Error(`Failed to submit review task decision for ${taskId}: ${error.message}`);
  }
}

export async function waitForReviewTaskDecision(taskId: string, expectedDecision: string) {
  const adminClient = createAdminClient();

  await expect.poll(async () => {
    const { data, error } = await adminClient
      .from('review_tasks')
      .select('decision')
      .eq('id', taskId)
      .single();

    if (error) {
      throw new Error(`Failed to load review task ${taskId}: ${error.message}`);
    }

    return data.decision;
  }, { timeout: actionTimeout }).toBe(expectedDecision);
}

export async function seedReleaseProjection(packageId: string, runtimeKey: string) {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from('release_projections')
    .insert({
      package_id: packageId,
      runtime_key: runtimeKey,
      bundle_type: smokeReleaseBundleType,
      bundle_snapshot: {
        source: 'playwright_control_plane_spec',
        runtime_key: runtimeKey,
        package_id: packageId,
      },
      release_status: 'pending_release',
    })
    .select('id, release_status')
    .single();

  if (error) {
    throw new Error(`Failed to seed release projection for ${packageId}: ${error.message}`);
  }

  return data as ReleaseProjectionRow;
}

export async function waitForReleaseProjectionStatus(projectionId: string, expectedStatus: string) {
  const adminClient = createAdminClient();

  await expect.poll(async () => {
    const { data, error } = await adminClient
      .from('release_projections')
      .select('release_status')
      .eq('id', projectionId)
      .single();

    if (error) {
      throw new Error(`Failed to load release projection ${projectionId}: ${error.message}`);
    }

    return data.release_status;
  }, { timeout: actionTimeout }).toBe(expectedStatus);
}

export async function openControlPlane(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'AI Agents & Control Plane' }).click();
  await expect(page.getByText('Start workflow ผ่าน RPC จริง')).toBeVisible();
}

export async function signInLiveSession(page: Page) {
  await page.getByLabel('Supabase Email').fill(adminEmail);
  await page.getByLabel('Supabase Password').fill(bootstrapPassword);
  await page.getByRole('button', { name: 'Sign In Live Session' }).click();
  await expect(page.getByText(`Signed in as ${adminEmail}`)).toBeVisible({ timeout: actionTimeout });
}

export async function startWorkflow(page: Page, options: {
  runtimeKey: string;
  siteCode?: string;
  workflowTitle?: string;
  packageId?: string | null;
  releaseProjectionId?: string | null;
}) {
  if (options.workflowTitle) {
    await page.getByRole('button', { name: options.workflowTitle }).click();
  }

  await page.getByLabel('Live Site Code').fill(options.siteCode ?? governanceSiteCode);
  await page.getByLabel('Live Runtime Key').fill(options.runtimeKey);
  await page.getByLabel('Linked Package ID').fill(options.packageId ?? '');
  await page.getByLabel('Linked Release Projection ID').fill(options.releaseProjectionId ?? '');
  await page.getByRole('button', { name: 'Start Live Workflow' }).click();

  const workflowCard = page.locator(`[data-runtime-key="${options.runtimeKey}"]`).first();
  await expect(workflowCard).toBeVisible({ timeout: actionTimeout });
  return workflowCard;
}

export async function executeNextLiveStep(workflowCard: Locator) {
  await expect(workflowCard.getByRole('button', { name: /Execute (Next|Final) Live Step/ })).toBeEnabled({ timeout: actionTimeout });
  await workflowCard.scrollIntoViewIfNeeded();
  await workflowCard.getByRole('button', { name: /Execute (Next|Final) Live Step/ }).click();
}

export async function approveAndPromoteArtifact(options: {
  workflowCard: Locator;
  artifactType: string;
  reviewNotes: string;
  promotionButtonName: string;
  linkedEntityType: string;
  promotionPayload?: Record<string, unknown>;
  expectedLinkedEntityId?: string;
}) {
  const artifactCard = options.workflowCard.locator(`[data-artifact-type="${options.artifactType}"]`).first();

  await expect(artifactCard).toBeVisible({ timeout: actionTimeout });
  await artifactCard.scrollIntoViewIfNeeded();
  await artifactCard.getByLabel('Review Notes').fill(options.reviewNotes);
  await artifactCard.getByRole('button', { name: 'Approve Live Artifact' }).click();
  await expect(artifactCard.getByRole('button', { name: options.promotionButtonName })).toBeEnabled({ timeout: actionTimeout });
  if (options.promotionPayload) {
    await artifactCard.getByLabel('Promotion Payload JSON').fill(JSON.stringify(options.promotionPayload));
  }
  await artifactCard.getByRole('button', { name: options.promotionButtonName }).click();
  if (options.expectedLinkedEntityId) {
    await expect(artifactCard.getByText(`Linked to: ${options.linkedEntityType} (${options.expectedLinkedEntityId})`)).toBeVisible({ timeout: actionTimeout });
  } else {
    await expect(artifactCard.getByText(new RegExp(`Linked to: ${options.linkedEntityType} \\(`))).toBeVisible({ timeout: actionTimeout });
  }
}

export async function runWithCleanup(runtimeKeys: string[], action: () => Promise<void>) {
  let testFailed = false;

  try {
    await action();
  } catch (error) {
    testFailed = true;
    throw error;
  } finally {
    try {
      await cleanupLiveArtifacts(runtimeKeys);
    } catch (cleanupError) {
      if (testFailed) {
        console.error(cleanupError);
      } else {
        throw cleanupError;
      }
    }
  }
}