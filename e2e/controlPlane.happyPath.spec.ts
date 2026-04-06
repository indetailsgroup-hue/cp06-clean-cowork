import { test } from '@playwright/test';
import {
  approveAndPromoteArtifact,
  buildRuntimeKey,
  governanceSiteCode,
  executeNextLiveStep,
  listMissingEnv,
  openControlPlane,
  runWithCleanup,
  signInLiveSession,
  startWorkflow,
} from './controlPlane.shared';

test.describe('AI control-plane live browser happy path', () => {
  test('starts a live prompt-package workflow and promotes package plus document artifacts', async ({ page }) => {
    const missingEnv = listMissingEnv();
    test.skip(missingEnv.length > 0, `Missing required env for live control-plane e2e: ${missingEnv.join(', ')}`);

    const runtimeKey = buildRuntimeKey();

    await runWithCleanup([runtimeKey], async () => {
      await openControlPlane(page);
      await signInLiveSession(page);

      const workflowCard = await startWorkflow(page, { runtimeKey, siteCode: governanceSiteCode });

      await executeNextLiveStep(workflowCard);
      await approveAndPromoteArtifact({
        workflowCard,
        artifactType: 'knowledge_package_candidate',
        reviewNotes: 'Playwright package promotion smoke approval',
        promotionButtonName: 'Promote to Knowledge Package Upsert',
        linkedEntityType: 'knowledge_package',
      });

      await executeNextLiveStep(workflowCard);
      await approveAndPromoteArtifact({
        workflowCard,
        artifactType: 'document_draft',
        reviewNotes: 'Playwright document promotion smoke approval',
        promotionButtonName: 'Promote to Knowledge Document Upsert',
        linkedEntityType: 'knowledge_document',
      });
    });
  });
});