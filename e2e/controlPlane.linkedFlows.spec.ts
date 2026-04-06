import { test } from '@playwright/test';
import { buildDefaultAgentPromotionPayload } from '../src/data/agentControlPlanePromotionPayloads';
import {
  approveAndPromoteArtifact,
  buildFamilyCode,
  buildRuntimeKey,
  executeNextLiveStep,
  governanceSiteCode,
  listMissingEnv,
  listReviewTasks,
  openControlPlane,
  runWithCleanup,
  seedReleaseProjection,
  signInLiveSession,
  startWorkflow,
  submitReviewTaskDecision,
  waitForArtifactByType,
  waitForKnowledgePackageByFamilyCode,
  waitForPackageStatus,
  waitForReleaseProjectionStatus,
  waitForReviewTaskDecision,
} from './controlPlane.shared';

test.describe('AI control-plane linked review and release flows', () => {
  test('promotes review packet and activates release projections from linked live workflows', async ({ page }) => {
    const missingEnv = listMissingEnv();
    test.skip(missingEnv.length > 0, `Missing required env for live control-plane e2e: ${missingEnv.join(', ')}`);

    const promptRuntimeKey = buildRuntimeKey();
    const schemaRuntimeKey = `${promptRuntimeKey}-schema`;
    const promptFamilyCode = buildFamilyCode(promptRuntimeKey);

    await runWithCleanup([promptRuntimeKey, schemaRuntimeKey], async () => {
      await openControlPlane(page);
      await signInLiveSession(page);

      const promptWorkflowCard = await startWorkflow(page, {
        runtimeKey: promptRuntimeKey,
        siteCode: governanceSiteCode,
      });

      await executeNextLiveStep(promptWorkflowCard);

      const { workflow: promptWorkflow, artifact: packageArtifact } = await waitForArtifactByType(promptRuntimeKey, 'knowledge_package_candidate');
      const packagePromotionPayload = {
        ...buildDefaultAgentPromotionPayload({
          promotionTarget: 'knowledge_package_upsert',
          artifactType: packageArtifact.artifact_type,
          artifactTitle: packageArtifact.artifact_title,
          artifactPayload: packageArtifact.artifact_payload ?? {},
          createdBy: packageArtifact.created_by,
          createdAt: packageArtifact.created_at,
          workflowCode: promptWorkflow.workflow_code,
          workflowRequestSummary: promptWorkflow.request_summary,
          workflowRuntimeKey: promptWorkflow.runtime_key,
        }),
        open_review: true,
        review_tasks: [
          { stage: 'science', review_role: 'food_science', checklist_json: {} },
          { stage: 'operations', review_role: 'operations', checklist_json: {} },
          { stage: 'finance', review_role: 'finance', checklist_json: {} },
          { stage: 'release', review_role: 'qa_release', checklist_json: {} },
        ],
      };

      await approveAndPromoteArtifact({
        workflowCard: promptWorkflowCard,
        artifactType: 'knowledge_package_candidate',
        reviewNotes: 'Playwright linked workflow package approval',
        promotionButtonName: 'Promote to Knowledge Package Upsert',
        linkedEntityType: 'knowledge_package',
        promotionPayload: packagePromotionPayload,
      });

      const knowledgePackage = await waitForKnowledgePackageByFamilyCode(promptFamilyCode);
      const seededReviewTasks = await listReviewTasks(knowledgePackage.id);

      for (const reviewRole of ['food_science', 'operations', 'finance'] as const) {
        const reviewTask = seededReviewTasks.find((candidate) => candidate.review_role === reviewRole);
        if (!reviewTask) {
          throw new Error(`Missing seeded review task for ${reviewRole}`);
        }

        await submitReviewTaskDecision(reviewTask.id, 'approved', `Playwright approved ${reviewRole} review`);
      }

      await waitForPackageStatus(knowledgePackage.id, 'approved');
      const qaReleaseReviewTask = (await listReviewTasks(knowledgePackage.id)).find((candidate) => candidate.review_role === 'qa_release');
      if (!qaReleaseReviewTask) {
        throw new Error('Missing seeded qa_release review task');
      }

      const schemaWorkflowCard = await startWorkflow(page, {
        workflowTitle: 'Schema Change Request',
        runtimeKey: schemaRuntimeKey,
        siteCode: governanceSiteCode,
        packageId: knowledgePackage.id,
      });

      await executeNextLiveStep(schemaWorkflowCard);
      await executeNextLiveStep(schemaWorkflowCard);
      await executeNextLiveStep(schemaWorkflowCard);

      await approveAndPromoteArtifact({
        workflowCard: schemaWorkflowCard,
        artifactType: 'review_packet',
        reviewNotes: 'Playwright review packet approval',
        promotionButtonName: 'Promote to Review Task Decision',
        linkedEntityType: 'review_task',
        promotionPayload: {
          task_id: qaReleaseReviewTask.id,
          decision: 'approved',
          review_notes: 'Playwright approved qa release review task',
          blocking_issues: [],
        },
        expectedLinkedEntityId: qaReleaseReviewTask.id,
      });

      await waitForReviewTaskDecision(qaReleaseReviewTask.id, 'approved');

      const releaseProjection = await seedReleaseProjection(knowledgePackage.id, promptRuntimeKey);

      await executeNextLiveStep(promptWorkflowCard);
      await executeNextLiveStep(promptWorkflowCard);
      await executeNextLiveStep(promptWorkflowCard);

      await approveAndPromoteArtifact({
        workflowCard: promptWorkflowCard,
        artifactType: 'runtime_patch',
        reviewNotes: 'Playwright runtime patch approval',
        promotionButtonName: 'Promote to Release Projection Activation',
        linkedEntityType: 'release_projection',
        promotionPayload: {
          projection_id: releaseProjection.id,
          allow_high_risk: false,
        },
        expectedLinkedEntityId: releaseProjection.id,
      });

      await waitForReleaseProjectionStatus(releaseProjection.id, 'active');

      await executeNextLiveStep(promptWorkflowCard);

      await approveAndPromoteArtifact({
        workflowCard: promptWorkflowCard,
        artifactType: 'validation_report',
        reviewNotes: 'Playwright validation report approval',
        promotionButtonName: 'Promote to Release Projection Activation',
        linkedEntityType: 'release_projection',
        promotionPayload: {
          projection_id: releaseProjection.id,
          allow_high_risk: false,
        },
        expectedLinkedEntityId: releaseProjection.id,
      });

      await waitForReleaseProjectionStatus(releaseProjection.id, 'active');
      await waitForPackageStatus(knowledgePackage.id, 'released');
    });
  });
});