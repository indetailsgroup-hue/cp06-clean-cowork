import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const backendMocks = vi.hoisted(() => ({
  loadBackendSnapshot: vi.fn(),
  loadLiveSnapshot: vi.fn(),
  signInSession: vi.fn(),
  signOutSession: vi.fn(),
  subscribeSessionChanges: vi.fn(),
  startLiveWorkflow: vi.fn(),
  advanceLiveWorkflow: vi.fn(),
  reviewLiveArtifact: vi.fn(),
  promoteLiveArtifact: vi.fn(),
  sessionChangeCallback: null as null | ((change: { event: string; actor: string | null; hasSession: boolean }) => void),
}));

vi.mock('../../data/agentControlPlaneBackend', async () => {
  const actual = await vi.importActual<typeof import('../../data/agentControlPlaneBackend')>('../../data/agentControlPlaneBackend');

  return {
    ...actual,
    loadAgentControlPlaneBackendSnapshot: backendMocks.loadBackendSnapshot,
    loadAgentControlPlaneLiveSnapshot: backendMocks.loadLiveSnapshot,
    signInAgentControlPlaneSession: backendMocks.signInSession,
    signOutAgentControlPlaneSession: backendMocks.signOutSession,
    subscribeToAgentControlPlaneSessionChanges: backendMocks.subscribeSessionChanges,
    startAgentControlPlaneLiveWorkflow: backendMocks.startLiveWorkflow,
    advanceAgentControlPlaneLiveWorkflow: backendMocks.advanceLiveWorkflow,
    reviewAgentControlPlaneLiveArtifact: backendMocks.reviewLiveArtifact,
    promoteAgentControlPlaneLiveArtifact: backendMocks.promoteLiveArtifact,
  };
});

import { AIAgentControlTab } from './AIAgentControlTab';

const authRequiredSnapshot = {
  mode: 'supabase-auth-required' as const,
  sourceLabel: 'Supabase configured',
  detail: 'พบ config แล้ว แต่ยังไม่มี session',
  actor: null,
  liveClaims: {
    roles: [],
    workspaceAudiences: [],
    siteCodes: [],
    capabilities: [],
    marketScopes: [],
    employeeCode: null,
  },
  liveWorkflowCount: null,
  liveArtifactCount: null,
  configured: true,
};

const readySnapshot = {
  mode: 'supabase-ready' as const,
  sourceLabel: 'Supabase live control plane',
  detail: 'authenticated session พร้อมใช้งาน',
  actor: 'governance@thai-curry.local',
  liveClaims: {
    roles: ['knowledge_curator'],
    workspaceAudiences: ['central'],
    siteCodes: [],
    capabilities: [],
    marketScopes: [],
    employeeCode: null,
  },
  liveWorkflowCount: 2,
  liveArtifactCount: 4,
  configured: true,
};

const branchReadySnapshot = {
  mode: 'supabase-ready' as const,
  sourceLabel: 'Supabase live control plane',
  detail: 'authenticated session พร้อมใช้งาน',
  actor: 'manager.silom@thai-curry.local',
  liveClaims: {
    roles: ['branch_manager'],
    workspaceAudiences: ['branch'],
    siteCodes: ['BKK-SILOM-01'],
    capabilities: [],
    marketScopes: [],
    employeeCode: null,
  },
  liveWorkflowCount: 1,
  liveArtifactCount: 0,
  configured: true,
};

const adminReadySnapshot = {
  mode: 'supabase-ready' as const,
  sourceLabel: 'Supabase live control plane',
  detail: 'authenticated session พร้อมใช้งาน',
  actor: 'admin.bkk-silom-01@example.com',
  liveClaims: {
    roles: ['admin'],
    workspaceAudiences: ['central'],
    siteCodes: ['BKK-SILOM-01'],
    capabilities: [],
    marketScopes: [],
    employeeCode: null,
  },
  liveWorkflowCount: 1,
  liveArtifactCount: 1,
  configured: true,
};

const ds01SourceProvenance = {
  sourceFileName: 'gaeng-massaman.pdf',
  sourceType: 'pdf',
  intakeMethod: 'file_import',
  recoveryFlow: 'ocr_recovery',
  ocrMethod: 'embedded_ocr',
  extractionQuality: 'review',
  ocrPageCount: 6,
  ocrAverageConfidence: 78.2,
  warnings: ['Verify allergen notes'],
  sourceReference: 'drive://gaeng-massaman.pdf',
} as const;

function createPackagePromotionWorkflow(artifactStatus: 'attached' | 'approved' | 'emitted') {
  const isReviewed = artifactStatus === 'approved' || artifactStatus === 'emitted';

  return {
    id: 'workflow-promo-1',
    workflowCode: 'AWF-LIVE-PROMO-CP02-1',
    workflowType: 'prompt_package_intake',
    workflowStatus: 'running',
    requestSummary: 'Package promotion review flow',
    requestedBy: 'admin.bkk-silom-01@example.com',
    siteCode: 'BKK-HQ-01',
    runtimeKey: 'cp-02',
    createdAt: '2026-04-05T10:00:00.000Z',
    artifactCount: 1,
    emittedArtifactCount: artifactStatus === 'emitted' ? 1 : 0,
    latestArtifactTypes: ['knowledge_package_candidate'],
    runs: [],
    handoffs: [],
    artifacts: [
      {
        id: 'artifact-123',
        runId: 'run-123',
        artifactType: 'knowledge_package_candidate',
        artifactTitle: 'Knowledge Curator · knowledge_package_candidate',
        artifactStatus,
        linkedEntityType: artifactStatus === 'emitted' ? 'knowledge_package' : null,
        linkedEntityId: artifactStatus === 'emitted' ? 'package-789' : null,
        artifactPayload: {
          agent_key: 'knowledge_curator',
          objective: 'เปิด package shell และ map prompt package เข้ากับ family/version ที่ถูกต้อง',
          requested_by: 'admin.bkk-silom-01@example.com',
          request_summary: 'Package promotion review flow',
          runtime_key: 'cp-02',
          step_order: 1,
          workflow_code: 'AWF-LIVE-PROMO-CP02-1',
          workflow_type: 'prompt_package_intake',
          output_summary: 'knowledge_package_candidate',
        },
        createdBy: 'admin.bkk-silom-01@example.com',
        reviewNotes: isReviewed ? 'Package looks ready' : null,
        reviewedBy: isReviewed ? 'admin.bkk-silom-01@example.com' : null,
        reviewedAt: isReviewed ? '2026-04-05T10:05:00.000Z' : null,
        createdAt: '2026-04-05T10:00:00.000Z',
      },
    ],
  };
}

function createDocumentPromotionWorkflow(artifactStatus: 'attached' | 'approved' | 'emitted') {
  const isReviewed = artifactStatus === 'approved' || artifactStatus === 'emitted';

  return {
    id: 'workflow-promo-2',
    workflowCode: 'AWF-LIVE-PROMO-CP02-2',
    workflowType: 'prompt_package_intake',
    workflowStatus: 'running',
    requestSummary: 'Document promotion review flow',
    requestedBy: 'admin.bkk-silom-01@example.com',
    siteCode: 'BKK-HQ-01',
    runtimeKey: 'cp-02',
    createdAt: '2026-04-05T10:10:00.000Z',
    artifactCount: 1,
    emittedArtifactCount: artifactStatus === 'emitted' ? 1 : 0,
    latestArtifactTypes: ['document_draft'],
    runs: [],
    handoffs: [],
    artifacts: [
      {
        id: 'artifact-456',
        runId: 'run-456',
        artifactType: 'document_draft',
        artifactTitle: 'Knowledge Curator · document_draft',
        artifactStatus,
        linkedEntityType: artifactStatus === 'emitted' ? 'knowledge_document' : null,
        linkedEntityId: artifactStatus === 'emitted' ? 'document-789' : null,
        artifactPayload: {
          agent_key: 'knowledge_curator',
          objective: 'เขียน draft document ชุดแรกสำหรับ governance/reference layer',
          requested_by: 'admin.bkk-silom-01@example.com',
          request_summary: 'Document promotion review flow',
          runtime_key: 'cp-02',
          step_order: 2,
          workflow_code: 'AWF-LIVE-PROMO-CP02-2',
          workflow_type: 'prompt_package_intake',
          output_summary: 'document_draft',
        },
        createdBy: 'admin.bkk-silom-01@example.com',
        reviewNotes: isReviewed ? 'Document looks ready' : null,
        reviewedBy: isReviewed ? 'admin.bkk-silom-01@example.com' : null,
        reviewedAt: isReviewed ? '2026-04-05T10:15:00.000Z' : null,
        createdAt: '2026-04-05T10:10:00.000Z',
      },
    ],
  };
}

function createDs01PackagePromotionWorkflow(artifactStatus: 'approved' | 'emitted' = 'approved') {
  return {
    id: 'workflow-ds01-package-1',
    workflowCode: 'AWF-DS01-PKG-0001',
    workflowType: 'prompt_package_intake',
    workflowStatus: 'running',
    requestSummary: 'DS-01 Intake · Gaeng Massaman Draft Knowledge Package',
    requestedBy: 'admin.bkk-silom-01@example.com',
    siteCode: 'BKK-HQ-01',
    runtimeKey: 'ds01-intake-live',
    createdAt: '2026-04-06T02:00:00.000Z',
    artifactCount: 1,
    emittedArtifactCount: artifactStatus === 'emitted' ? 1 : 0,
    latestArtifactTypes: ['knowledge_package_candidate'],
    runs: [],
    handoffs: [],
    artifacts: [
      {
        id: 'artifact-ds01-package',
        runId: 'run-ds01-package',
        artifactType: 'knowledge_package_candidate',
        artifactTitle: 'Knowledge Curator · knowledge_package_candidate',
        artifactStatus,
        linkedEntityType: artifactStatus === 'emitted' ? 'knowledge_package' : null,
        linkedEntityId: artifactStatus === 'emitted' ? 'package-ds01-789' : null,
        artifactPayload: {
          source: 'ds01_intake_tab_live_seed',
          runtime_key: 'ds01-intake-live',
          workflow_code: 'AWF-DS01-PKG-0001',
          request_summary: 'DS-01 Intake · Gaeng Massaman Draft Knowledge Package',
          source_provenance: ds01SourceProvenance,
          knowledge_package_payload: {
            family_code: 'PF-GAENG-MASSAMAN',
            domain_type: 'menu_family',
            package_version: 'KP-GAENG-MASSAMAN-2026.04-R1',
            package_title: 'Gaeng Massaman Draft Knowledge Package',
            objective: 'Convert DS-01 dossier into governed package scaffolds',
            open_review: true,
          },
        },
        createdBy: 'admin.bkk-silom-01@example.com',
        reviewNotes: artifactStatus === 'approved' || artifactStatus === 'emitted' ? 'Package looks ready' : null,
        reviewedBy: artifactStatus === 'approved' || artifactStatus === 'emitted' ? 'admin.bkk-silom-01@example.com' : null,
        reviewedAt: artifactStatus === 'approved' || artifactStatus === 'emitted' ? '2026-04-06T02:05:00.000Z' : null,
        createdAt: '2026-04-06T02:00:00.000Z',
      },
    ],
  };
}

function createDs01DocumentPromotionWorkflow(artifactStatus: 'approved' | 'emitted' = 'approved') {
  return {
    id: 'workflow-ds01-document-1',
    workflowCode: 'AWF-DS01-DOC-0001',
    workflowType: 'prompt_package_intake',
    workflowStatus: 'running',
    requestSummary: 'DS-01 Intake · Gaeng Massaman Draft Knowledge Package',
    requestedBy: 'admin.bkk-silom-01@example.com',
    siteCode: 'BKK-HQ-01',
    runtimeKey: 'ds01-intake-live',
    createdAt: '2026-04-06T02:10:00.000Z',
    artifactCount: 1,
    emittedArtifactCount: artifactStatus === 'emitted' ? 1 : 0,
    latestArtifactTypes: ['document_draft'],
    runs: [],
    handoffs: [],
    artifacts: [
      {
        id: 'artifact-ds01-document',
        runId: 'run-ds01-document',
        artifactType: 'document_draft',
        artifactTitle: 'Knowledge Curator · document_draft',
        artifactStatus,
        linkedEntityType: artifactStatus === 'emitted' ? 'knowledge_document' : null,
        linkedEntityId: artifactStatus === 'emitted' ? 'document-ds01-789' : null,
        artifactPayload: {
          source: 'ds01_intake_tab_live_seed',
          workflow_code: 'AWF-DS01-DOC-0001',
          request_summary: 'DS-01 Intake · Gaeng Massaman Draft Knowledge Package',
          doc_code: 'PK02',
          section_key: 'process_validation',
          source_provenance: ds01SourceProvenance,
          knowledge_document_payload: {
            family_code: 'PF-GAENG-MASSAMAN',
            package_version: 'KP-GAENG-MASSAMAN-2026.04-R1',
            doc_code: 'PK02',
            document_type: 'process',
            projection_scope: 'reference_only',
            title: 'Gaeng Massaman Process / Validation Draft',
            sections: [{
              section_key: 'process_validation_1',
              title: 'Process flow and thermal path',
              summary: 'Process flow and thermal path (draft section)',
            }],
          },
        },
        createdBy: 'admin.bkk-silom-01@example.com',
        reviewNotes: artifactStatus === 'approved' || artifactStatus === 'emitted' ? 'Document looks ready' : null,
        reviewedBy: artifactStatus === 'approved' || artifactStatus === 'emitted' ? 'admin.bkk-silom-01@example.com' : null,
        reviewedAt: artifactStatus === 'approved' || artifactStatus === 'emitted' ? '2026-04-06T02:15:00.000Z' : null,
        createdAt: '2026-04-06T02:10:00.000Z',
      },
    ],
  };
}

function createReviewTaskPromotionWorkflow(artifactStatus: 'attached' | 'approved' | 'emitted') {
  const isReviewed = artifactStatus === 'approved' || artifactStatus === 'emitted';

  return {
    id: 'workflow-promo-3',
    workflowCode: 'AWF-LIVE-PROMO-SCHEMA-1',
    workflowType: 'schema_change_request',
    workflowStatus: 'running',
    requestSummary: 'Review task promotion flow',
    requestedBy: 'admin.bkk-silom-01@example.com',
    siteCode: 'BKK-HQ-01',
    runtimeKey: 'schema-review-01',
    createdAt: '2026-04-05T10:20:00.000Z',
    artifactCount: 1,
    emittedArtifactCount: artifactStatus === 'emitted' ? 1 : 0,
    latestArtifactTypes: ['review_packet'],
    runs: [],
    handoffs: [],
    artifacts: [
      {
        id: 'artifact-789',
        runId: 'run-789',
        artifactType: 'review_packet',
        artifactTitle: 'Release QA Reviewer · review_packet',
        artifactStatus,
        linkedEntityType: artifactStatus === 'emitted' ? 'review_task' : null,
        linkedEntityId: artifactStatus === 'emitted' ? 'task-456' : null,
        artifactPayload: {
          agent_key: 'release_qa_reviewer',
          objective: 'ตรวจ regression และ policy drift',
          requested_by: 'admin.bkk-silom-01@example.com',
          request_summary: 'Review task promotion flow',
          runtime_key: 'schema-review-01',
          step_order: 3,
          workflow_code: 'AWF-LIVE-PROMO-SCHEMA-1',
          workflow_type: 'schema_change_request',
          output_summary: 'review_packet',
        },
        createdBy: 'admin.bkk-silom-01@example.com',
        reviewNotes: isReviewed ? 'Ready for board' : null,
        reviewedBy: isReviewed ? 'admin.bkk-silom-01@example.com' : null,
        reviewedAt: isReviewed ? '2026-04-05T10:25:00.000Z' : null,
        createdAt: '2026-04-05T10:20:00.000Z',
      },
    ],
  };
}

function createReleaseActivationPromotionWorkflow(
  artifactType: 'runtime_patch' | 'validation_report',
  artifactStatus: 'attached' | 'approved' | 'emitted',
) {
  const isReviewed = artifactStatus === 'approved' || artifactStatus === 'emitted';
  const isRuntimePatch = artifactType === 'runtime_patch';

  return {
    id: isRuntimePatch ? 'workflow-promo-4' : 'workflow-promo-5',
    workflowCode: isRuntimePatch ? 'AWF-LIVE-PROMO-REL-1' : 'AWF-LIVE-PROMO-REL-2',
    workflowType: 'prompt_package_intake',
    workflowStatus: 'running',
    requestSummary: 'Release activation promotion flow',
    requestedBy: 'admin.bkk-silom-01@example.com',
    siteCode: 'BKK-HQ-01',
    runtimeKey: 'cp-02',
    createdAt: isRuntimePatch ? '2026-04-05T10:30:00.000Z' : '2026-04-05T10:40:00.000Z',
    artifactCount: 1,
    emittedArtifactCount: artifactStatus === 'emitted' ? 1 : 0,
    latestArtifactTypes: [artifactType],
    runs: [],
    handoffs: [],
    artifacts: [
      {
        id: isRuntimePatch ? 'artifact-901' : 'artifact-902',
        runId: isRuntimePatch ? 'run-901' : 'run-902',
        artifactType,
        artifactTitle: isRuntimePatch ? 'Runtime Playbook Builder · runtime_patch' : 'Release QA Reviewer · validation_report',
        artifactStatus,
        linkedEntityType: artifactStatus === 'emitted' ? 'release_projection' : null,
        linkedEntityId: artifactStatus === 'emitted' ? 'projection-789' : null,
        artifactPayload: {
          agent_key: isRuntimePatch ? 'runtime_playbook_builder' : 'release_qa_reviewer',
          objective: isRuntimePatch ? 'แก้ reference/runtime layer ที่ low-risk' : 'ตรวจ targeted validation และ release readiness',
          requested_by: 'admin.bkk-silom-01@example.com',
          request_summary: 'Release activation promotion flow',
          runtime_key: 'cp-02',
          step_order: isRuntimePatch ? 4 : 5,
          workflow_code: isRuntimePatch ? 'AWF-LIVE-PROMO-REL-1' : 'AWF-LIVE-PROMO-REL-2',
          workflow_type: 'prompt_package_intake',
          output_summary: artifactType,
        },
        createdBy: 'admin.bkk-silom-01@example.com',
        reviewNotes: isReviewed ? 'Release artifact looks ready' : null,
        reviewedBy: isReviewed ? 'admin.bkk-silom-01@example.com' : null,
        reviewedAt: isReviewed ? '2026-04-05T10:45:00.000Z' : null,
        createdAt: isRuntimePatch ? '2026-04-05T10:30:00.000Z' : '2026-04-05T10:40:00.000Z',
      },
    ],
  };
}

describe('AIAgentControlTab auth controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    backendMocks.sessionChangeCallback = null;

    backendMocks.loadLiveSnapshot.mockResolvedValue({
      workflows: [],
      error: null,
      fetchedAt: null,
    });
    backendMocks.startLiveWorkflow.mockResolvedValue({
      ok: false,
      workflowId: null,
      workflowCode: null,
      message: 'not used in auth test',
    });
    backendMocks.advanceLiveWorkflow.mockResolvedValue({
      ok: false,
      workflowId: null,
      runId: null,
      handoffId: null,
      artifactId: null,
      message: 'not used in auth test',
    });
    backendMocks.reviewLiveArtifact.mockResolvedValue({
      ok: false,
      artifactId: null,
      artifactStatus: null,
      reviewedBy: null,
      reviewedAt: null,
      message: 'not used in auth test',
    });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: false,
      artifactId: null,
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'not used in auth test',
    });
    backendMocks.subscribeSessionChanges.mockImplementation(({ onChange }) => {
      backendMocks.sessionChangeCallback = onChange;

      return () => {
        backendMocks.sessionChangeCallback = null;
      };
    });
  });

  it('signs in from the in-app session controls and refreshes the backend snapshot', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot
      .mockResolvedValueOnce(authRequiredSnapshot)
      .mockResolvedValueOnce(readySnapshot);
    backendMocks.signInSession.mockResolvedValue({
      ok: true,
      actor: 'governance@thai-curry.local',
      message: 'Signed in as governance@thai-curry.local',
    });

    render(<AIAgentControlTab />);

    await screen.findByRole('button', { name: 'Sign In Live Session' });
    await user.type(screen.getByLabelText('Supabase Email'), 'governance@thai-curry.local');
    await user.type(screen.getByLabelText('Supabase Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Sign In Live Session' }));

    await waitFor(() => {
      expect(backendMocks.signInSession).toHaveBeenCalledWith({
        email: 'governance@thai-curry.local',
        password: 'secret-pass',
      });
    });

    expect(await screen.findByText('Signed in as governance@thai-curry.local')).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Sign Out Live Session' })).not.toBeNull();
  });

  it('signs out from the in-app session controls and refreshes back to auth-required mode', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot
      .mockResolvedValueOnce(readySnapshot)
      .mockResolvedValueOnce(authRequiredSnapshot);
    backendMocks.signOutSession.mockResolvedValue({
      ok: true,
      actor: null,
      message: 'Signed out from Supabase session',
    });

    render(<AIAgentControlTab />);

    await screen.findByRole('button', { name: 'Sign Out Live Session' });
    await user.click(screen.getByRole('button', { name: 'Sign Out Live Session' }));

    await waitFor(() => {
      expect(backendMocks.signOutSession).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText('Signed out from Supabase session')).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Sign In Live Session' })).not.toBeNull();
  });

  it('refreshes backend state when the live Supabase session changes externally', async () => {
    backendMocks.loadBackendSnapshot
      .mockResolvedValueOnce(authRequiredSnapshot)
      .mockResolvedValueOnce(readySnapshot);

    render(<AIAgentControlTab />);

    await screen.findByRole('button', { name: 'Sign In Live Session' });

    backendMocks.sessionChangeCallback?.({
      event: 'SIGNED_IN',
      actor: 'governance@thai-curry.local',
      hasSession: true,
    });

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(2);
    });

    expect(await screen.findByRole('button', { name: 'Sign Out Live Session' })).not.toBeNull();
  });

  it('announces when a manual backend refresh finds no visible changes', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot
      .mockResolvedValueOnce(readySnapshot)
      .mockResolvedValueOnce(readySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [],
        error: null,
        fetchedAt: '2026-04-06T01:24:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [],
        error: null,
        fetchedAt: '2026-04-06T01:25:00.000Z',
      });

    render(<AIAgentControlTab />);

    await screen.findByText('Snapshot ยังไม่พบ workflow ที่ session นี้มองเห็นได้');
    await user.click(await screen.findByRole('button', { name: 'Refresh Backend Status' }));

    expect(await screen.findByText('Refreshed successfully. No visible workflow or artifact changes detected.')).not.toBeNull();
  });

  it('offers bootstrap seed account shortcuts for live sign-in', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(authRequiredSnapshot);

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Seed Accounts')).not.toBeNull();
    expect(await screen.findByText('BKK-SILOM-01')).not.toBeNull();
    expect(await screen.findByText('SUPABASE_BOOTSTRAP_USER_PASSWORD')).not.toBeNull();

    await user.click(await screen.findByRole('button', { name: /Admin admin\.bkk-silom-01@example\.com/i }));

    expect((await screen.findByLabelText('Supabase Email')).getAttribute('value')).toBe('admin.bkk-silom-01@example.com');
  });

  it('defaults branch sessions to an allowed site and still blocks governance-only actions', async () => {
    backendMocks.loadBackendSnapshot.mockResolvedValue(branchReadySnapshot);
    backendMocks.loadLiveSnapshot.mockResolvedValue({
      workflows: [
        {
          id: 'workflow-1',
          workflowCode: 'AWF-LIVE-TEST-1',
          workflowType: 'prompt_package_intake',
          workflowStatus: 'queued',
          requestSummary: 'Branch-scoped live workflow',
          requestedBy: 'manager.silom@thai-curry.local',
          siteCode: 'BKK-SILOM-01',
          runtimeKey: 'cp-02',
          createdAt: '2026-04-05T10:00:00.000Z',
          artifactCount: 0,
          emittedArtifactCount: 0,
          latestArtifactTypes: [],
          runs: [],
          handoffs: [],
          artifacts: [],
        },
      ],
      error: null,
      fetchedAt: '2026-04-05T10:00:00.000Z',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('สิทธิ์จริงของ authenticated actor ตอนนี้')).not.toBeNull();
    expect(await screen.findByText('Simulation Actor (reference only)')).not.toBeNull();
    expect(await screen.findByDisplayValue('BKK-SILOM-01')).not.toBeNull();
    expect(await screen.findByText('Reference Site')).not.toBeNull();
    expect(await screen.findByText('session นี้ดู workflow ตาม RLS ได้ แต่การ execute next step, review, และ promote live artifacts ต้องใช้ governance role')).not.toBeNull();
    expect((await screen.findByRole('button', { name: 'Start Live Workflow' })).hasAttribute('disabled')).toBe(false);
    expect((await screen.findByRole('button', { name: 'Execute Next Live Step' })).hasAttribute('disabled')).toBe(true);
  });

  it('passes linked package and release projection ids from the live start form', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(readySnapshot);
    backendMocks.loadLiveSnapshot.mockResolvedValue({
      workflows: [],
      error: null,
      fetchedAt: '2026-04-06T10:50:00.000Z',
    });
    backendMocks.startLiveWorkflow.mockResolvedValue({
      ok: true,
      workflowId: 'workflow-linked-1',
      workflowCode: 'AWF-LIVE-LINKED-1',
      message: 'Started live workflow AWF-LIVE-LINKED-1',
    });

    render(<AIAgentControlTab />);

    await screen.findByRole('button', { name: 'Start Live Workflow' });
    await user.clear(screen.getByLabelText('Live Site Code'));
    await user.type(screen.getByLabelText('Live Site Code'), 'BKK-HQ-01');
    await user.clear(screen.getByLabelText('Live Runtime Key'));
    await user.type(screen.getByLabelText('Live Runtime Key'), 'linked-context-01');
    await user.type(screen.getByLabelText('Linked Package ID'), 'package-123');
    await user.type(screen.getByLabelText('Linked Release Projection ID'), 'projection-456');
    await user.click(screen.getByRole('button', { name: 'Start Live Workflow' }));

    await waitFor(() => {
      expect(backendMocks.startLiveWorkflow).toHaveBeenCalledWith({
        input: expect.objectContaining({
          workflowType: 'prompt_package_intake',
          siteCode: 'BKK-HQ-01',
          runtimeKey: 'linked-context-01',
          packageId: 'package-123',
          releaseProjectionId: 'projection-456',
        }),
      });
    });

    expect(await screen.findByText('Started live workflow AWF-LIVE-LINKED-1')).not.toBeNull();
  });

  it('reviews and promotes a live knowledge package artifact with refreshed success state', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(adminReadySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [createPackagePromotionWorkflow('attached')],
        error: null,
        fetchedAt: '2026-04-06T02:20:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createPackagePromotionWorkflow('approved')],
        error: null,
        fetchedAt: '2026-04-06T02:21:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createPackagePromotionWorkflow('emitted')],
        error: null,
        fetchedAt: '2026-04-06T02:22:00.000Z',
      });
    backendMocks.reviewLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-123',
      artifactStatus: 'approved',
      reviewedBy: 'admin.bkk-silom-01@example.com',
      reviewedAt: '2026-04-06T02:21:00.000Z',
      message: 'Approved artifact artifact-123',
    });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-123',
      promotedEntityType: 'knowledge_package',
      promotedEntityId: 'package-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to knowledge_package package-789',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Knowledge Curator · knowledge_package_candidate')).not.toBeNull();

    await user.type(await screen.findByLabelText('Review Notes'), 'Package looks ready');
    await user.click(await screen.findByRole('button', { name: 'Approve Live Artifact' }));

    await waitFor(() => {
      expect(backendMocks.reviewLiveArtifact).toHaveBeenCalledWith({
        input: {
          artifactId: 'artifact-123',
          reviewStatus: 'approved',
          reviewNotes: 'Package looks ready',
        },
      });
    });

    expect(await screen.findByText('Approved artifact artifact-123')).not.toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Promote to Knowledge Package Upsert' }).hasAttribute('disabled')).toBe(false);
    });

    await user.click(screen.getByRole('button', { name: 'Promote to Knowledge Package Upsert' }));

    await waitFor(() => {
      expect(backendMocks.promoteLiveArtifact).toHaveBeenCalledWith({
        input: expect.objectContaining({
          artifactId: 'artifact-123',
          promotionTarget: 'knowledge_package_upsert',
          targetPayload: expect.objectContaining({
            family_code: 'PF-CP-02',
            canonical_name: 'CP-02',
            domain_type: 'curry_paste',
            created_by: 'admin.bkk-silom-01@example.com',
            human_owner: 'admin.bkk-silom-01@example.com',
            open_review: false,
          }),
        }),
      });
    });

    expect(await screen.findByText('Promoted artifact to knowledge_package package-789')).not.toBeNull();
    expect(await screen.findByText('Linked to: knowledge_package (package-789)')).not.toBeNull();

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(3);
      expect(backendMocks.loadLiveSnapshot).toHaveBeenCalledTimes(3);
    });
  });

  it('reviews and promotes a live document draft artifact with refreshed success state', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(adminReadySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [createDocumentPromotionWorkflow('attached')],
        error: null,
        fetchedAt: '2026-04-06T02:23:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createDocumentPromotionWorkflow('approved')],
        error: null,
        fetchedAt: '2026-04-06T02:24:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createDocumentPromotionWorkflow('emitted')],
        error: null,
        fetchedAt: '2026-04-06T02:25:00.000Z',
      });
    backendMocks.reviewLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-456',
      artifactStatus: 'approved',
      reviewedBy: 'admin.bkk-silom-01@example.com',
      reviewedAt: '2026-04-06T02:24:00.000Z',
      message: 'Approved artifact artifact-456',
    });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-456',
      promotedEntityType: 'knowledge_document',
      promotedEntityId: 'document-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to knowledge_document document-789',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Knowledge Curator · document_draft')).not.toBeNull();

    await user.type(await screen.findByLabelText('Review Notes'), 'Document looks ready');
    await user.click(await screen.findByRole('button', { name: 'Approve Live Artifact' }));

    await waitFor(() => {
      expect(backendMocks.reviewLiveArtifact).toHaveBeenCalledWith({
        input: {
          artifactId: 'artifact-456',
          reviewStatus: 'approved',
          reviewNotes: 'Document looks ready',
        },
      });
    });

    expect(await screen.findByText('Approved artifact artifact-456')).not.toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Promote to Knowledge Document Upsert' }).hasAttribute('disabled')).toBe(false);
    });

    await user.click(screen.getByRole('button', { name: 'Promote to Knowledge Document Upsert' }));

    await waitFor(() => {
      expect(backendMocks.promoteLiveArtifact).toHaveBeenCalledWith({
        input: expect.objectContaining({
          artifactId: 'artifact-456',
          promotionTarget: 'knowledge_document_upsert',
          targetPayload: expect.objectContaining({
            doc_code: 'PK02',
            document_type: 'process',
            title: 'Document promotion review flow',
            section_key: 'step_02',
            section_heading: 'เขียน draft document ชุดแรกสำหรับ governance/reference layer',
          }),
        }),
      });
    });

    expect(await screen.findByText('Promoted artifact to knowledge_document document-789')).not.toBeNull();
    expect(await screen.findByText('Linked to: knowledge_document (document-789)')).not.toBeNull();

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(3);
      expect(backendMocks.loadLiveSnapshot).toHaveBeenCalledTimes(3);
    });
  });

  it('promotes a DS-01 package artifact with nested defaults when payload JSON is blank', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(adminReadySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [createDs01PackagePromotionWorkflow('approved')],
        error: null,
        fetchedAt: '2026-04-06T02:30:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createDs01PackagePromotionWorkflow('emitted')],
        error: null,
        fetchedAt: '2026-04-06T02:31:00.000Z',
      });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-ds01-package',
      promotedEntityType: 'knowledge_package',
      promotedEntityId: 'package-ds01-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to knowledge_package package-ds01-789',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Knowledge Curator · knowledge_package_candidate')).not.toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Promote to Knowledge Package Upsert' }).hasAttribute('disabled')).toBe(false);
    });

    await user.click(screen.getByRole('button', { name: 'Promote to Knowledge Package Upsert' }));

    await waitFor(() => {
      expect(backendMocks.promoteLiveArtifact).toHaveBeenCalledWith({
        input: expect.objectContaining({
          artifactId: 'artifact-ds01-package',
          promotionTarget: 'knowledge_package_upsert',
          targetPayload: expect.objectContaining({
            family_code: 'PF-GAENG-MASSAMAN',
            canonical_name: 'Gaeng Massaman',
            domain_type: 'menu_family',
            version_label: '2026.04-R1',
            title: 'Gaeng Massaman Draft Knowledge Package',
            open_review: true,
            change_summary: expect.stringContaining('embedded OCR 78.2%'),
          }),
        }),
      });
    });

    expect(await screen.findByText('Promoted artifact to knowledge_package package-ds01-789')).not.toBeNull();
    expect(await screen.findByText('Linked to: knowledge_package (package-ds01-789)')).not.toBeNull();

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(2);
      expect(backendMocks.loadLiveSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it('promotes a DS-01 document artifact with provenance metadata when payload JSON is blank', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(adminReadySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [createDs01DocumentPromotionWorkflow('approved')],
        error: null,
        fetchedAt: '2026-04-06T02:32:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createDs01DocumentPromotionWorkflow('emitted')],
        error: null,
        fetchedAt: '2026-04-06T02:33:00.000Z',
      });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-ds01-document',
      promotedEntityType: 'knowledge_document',
      promotedEntityId: 'document-ds01-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to knowledge_document document-ds01-789',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Knowledge Curator · document_draft')).not.toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Promote to Knowledge Document Upsert' }).hasAttribute('disabled')).toBe(false);
    });

    await user.click(screen.getByRole('button', { name: 'Promote to Knowledge Document Upsert' }));

    await waitFor(() => {
      expect(backendMocks.promoteLiveArtifact).toHaveBeenCalledWith({
        input: expect.objectContaining({
          artifactId: 'artifact-ds01-document',
          promotionTarget: 'knowledge_document_upsert',
          targetPayload: expect.objectContaining({
            doc_code: 'PK02',
            document_type: 'process',
            title: 'Gaeng Massaman Process / Validation Draft',
            section_key: 'process_validation',
            section_heading: 'Process flow and thermal path',
            source_uri: 'drive://gaeng-massaman.pdf',
            metadata: expect.objectContaining({
              family_code: 'PF-GAENG-MASSAMAN',
              package_version: 'KP-GAENG-MASSAMAN-2026.04-R1',
              projection_scope: 'reference_only',
              source_provenance: expect.objectContaining({
                sourceFileName: 'gaeng-massaman.pdf',
                ocrMethod: 'embedded_ocr',
              }),
            }),
          }),
        }),
      });
    });

    expect(await screen.findByText('Promoted artifact to knowledge_document document-ds01-789')).not.toBeNull();
    expect(await screen.findByText('Linked to: knowledge_document (document-ds01-789)')).not.toBeNull();

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(2);
      expect(backendMocks.loadLiveSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it('reviews and promotes a live review packet artifact with refreshed success state', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(adminReadySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [createReviewTaskPromotionWorkflow('attached')],
        error: null,
        fetchedAt: '2026-04-06T02:26:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createReviewTaskPromotionWorkflow('approved')],
        error: null,
        fetchedAt: '2026-04-06T02:27:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createReviewTaskPromotionWorkflow('emitted')],
        error: null,
        fetchedAt: '2026-04-06T02:28:00.000Z',
      });
    backendMocks.reviewLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-789',
      artifactStatus: 'approved',
      reviewedBy: 'admin.bkk-silom-01@example.com',
      reviewedAt: '2026-04-06T02:27:00.000Z',
      message: 'Approved artifact artifact-789',
    });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId: 'artifact-789',
      promotedEntityType: 'review_task',
      promotedEntityId: 'task-456',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to review_task decision task-456',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Release QA Reviewer · review_packet')).not.toBeNull();
    expect((await screen.findByRole('button', { name: 'Promote to Review Task Decision' })).hasAttribute('disabled')).toBe(true);

    await user.type(await screen.findByLabelText('Review Notes'), 'Ready for board');
    await user.click(await screen.findByRole('button', { name: 'Approve Live Artifact' }));

    await waitFor(() => {
      expect(backendMocks.reviewLiveArtifact).toHaveBeenCalledWith({
        input: {
          artifactId: 'artifact-789',
          reviewStatus: 'approved',
          reviewNotes: 'Ready for board',
        },
      });
    });

    expect(await screen.findByText('Approved artifact artifact-789')).not.toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Promote to Review Task Decision' }).hasAttribute('disabled')).toBe(false);
    });

    fireEvent.change(await screen.findByLabelText('Promotion Payload JSON'), {
      target: {
        value: '{"task_id":"task-456","decision":"approved","review_notes":"ready for board","blocking_issues":[]}',
      },
    });
    await user.click(screen.getByRole('button', { name: 'Promote to Review Task Decision' }));

    await waitFor(() => {
      expect(backendMocks.promoteLiveArtifact).toHaveBeenCalledWith({
        input: {
          artifactId: 'artifact-789',
          promotionTarget: 'review_task_decision_submit',
          targetPayload: {
            task_id: 'task-456',
            decision: 'approved',
            review_notes: 'ready for board',
            blocking_issues: [],
          },
        },
      });
    });

    expect(await screen.findByText('Promoted artifact to review_task decision task-456')).not.toBeNull();
    expect(await screen.findByText('Linked to: review_task (task-456)')).not.toBeNull();

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(3);
      expect(backendMocks.loadLiveSnapshot).toHaveBeenCalledTimes(3);
    });
  });

  it.each([
    {
      artifactType: 'runtime_patch' as const,
      artifactId: 'artifact-901',
    },
    {
      artifactType: 'validation_report' as const,
      artifactId: 'artifact-902',
    },
  ])('reviews and promotes a live $artifactType artifact into release activation with refreshed success state', async ({ artifactType, artifactId }) => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(adminReadySnapshot);
    backendMocks.loadLiveSnapshot
      .mockResolvedValueOnce({
        workflows: [createReleaseActivationPromotionWorkflow(artifactType, 'attached')],
        error: null,
        fetchedAt: '2026-04-06T02:29:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createReleaseActivationPromotionWorkflow(artifactType, 'approved')],
        error: null,
        fetchedAt: '2026-04-06T02:30:00.000Z',
      })
      .mockResolvedValueOnce({
        workflows: [createReleaseActivationPromotionWorkflow(artifactType, 'emitted')],
        error: null,
        fetchedAt: '2026-04-06T02:31:00.000Z',
      });
    backendMocks.reviewLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId,
      artifactStatus: 'approved',
      reviewedBy: 'admin.bkk-silom-01@example.com',
      reviewedAt: '2026-04-06T02:30:00.000Z',
      message: `Approved artifact ${artifactId}`,
    });
    backendMocks.promoteLiveArtifact.mockResolvedValue({
      ok: true,
      artifactId,
      promotedEntityType: 'release_projection',
      promotedEntityId: 'projection-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to active release_projection projection-789',
    });

    render(<AIAgentControlTab />);

    await user.type(await screen.findByLabelText('Review Notes'), 'Release artifact looks ready');
    await user.click(await screen.findByRole('button', { name: 'Approve Live Artifact' }));

    await waitFor(() => {
      expect(backendMocks.reviewLiveArtifact).toHaveBeenCalledWith({
        input: {
          artifactId,
          reviewStatus: 'approved',
          reviewNotes: 'Release artifact looks ready',
        },
      });
    });

    expect(await screen.findByText(`Approved artifact ${artifactId}`)).not.toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Promote to Release Projection Activation' }).hasAttribute('disabled')).toBe(false);
    });

    fireEvent.change(await screen.findByLabelText('Promotion Payload JSON'), {
      target: {
        value: '{"projection_id":"projection-789","allow_high_risk":false}',
      },
    });
    await user.click(screen.getByRole('button', { name: 'Promote to Release Projection Activation' }));

    await waitFor(() => {
      expect(backendMocks.promoteLiveArtifact).toHaveBeenCalledWith({
        input: {
          artifactId,
          promotionTarget: 'release_projection_activation',
          targetPayload: {
            projection_id: 'projection-789',
            allow_high_risk: false,
          },
        },
      });
    });

    expect(await screen.findByText('Promoted artifact to active release_projection projection-789')).not.toBeNull();
    expect(await screen.findByText('Linked to: release_projection (projection-789)')).not.toBeNull();

    await waitFor(() => {
      expect(backendMocks.loadBackendSnapshot).toHaveBeenCalledTimes(3);
      expect(backendMocks.loadLiveSnapshot).toHaveBeenCalledTimes(3);
    });
  });

  it('can hide smoke validation workflows from the live snapshot list', async () => {
    const user = userEvent.setup();

    backendMocks.loadBackendSnapshot.mockResolvedValue(readySnapshot);
    backendMocks.loadLiveSnapshot.mockResolvedValue({
      workflows: [
        {
          id: 'workflow-smoke',
          workflowCode: 'AWF-LIVE-SMOKE-1',
          workflowType: 'prompt_package_intake',
          workflowStatus: 'completed',
          requestSummary: 'Control plane smoke 2026-04-05T15:45:46.635Z',
          requestedBy: 'admin.bkk-silom-01@example.com',
          siteCode: 'BKK-HQ-01',
          runtimeKey: 'control-plane-smoke-admin-abc123',
          createdAt: '2026-04-05T15:45:46.635Z',
          artifactCount: 5,
          emittedArtifactCount: 0,
          latestArtifactTypes: ['validation_report'],
          runs: [],
          handoffs: [],
          artifacts: [],
        },
        {
          id: 'workflow-real',
          workflowCode: 'AWF-LIVE-REAL-1',
          workflowType: 'release_readiness_review',
          workflowStatus: 'queued',
          requestSummary: 'Release readiness review for active bundle',
          requestedBy: 'qa.release.bkk-silom-01@example.com',
          siteCode: 'BKK-HQ-01',
          runtimeKey: 'release-readiness-20260405',
          createdAt: '2026-04-05T15:55:46.635Z',
          artifactCount: 0,
          emittedArtifactCount: 0,
          latestArtifactTypes: [],
          runs: [],
          handoffs: [],
          artifacts: [],
        },
      ],
      error: null,
      fetchedAt: '2026-04-05T15:55:46.635Z',
    });

    render(<AIAgentControlTab />);

    expect(await screen.findByText('Status Refreshed')).not.toBeNull();
    expect(await screen.findByText('Snapshot Coverage')).not.toBeNull();
    expect(await screen.findByText(/Control plane smoke 2026-04-05T15:45:46\.635Z/)).not.toBeNull();
    expect(await screen.findByText(/Release readiness review for active bundle/)).not.toBeNull();
    expect(await screen.findByText('business 1 / smoke 1')).not.toBeNull();
    expect(await screen.findByText('business 0 / smoke 5')).not.toBeNull();

    await user.click(await screen.findByRole('button', { name: 'Hide Smoke Validation (1)' }));

    expect(screen.queryByText(/Control plane smoke 2026-04-05T15:45:46\.635Z/)).toBeNull();
    expect(await screen.findByText(/Release readiness review for active bundle/)).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Show Smoke Validation (1)' })).not.toBeNull();

    await user.click(await screen.findByRole('button', { name: 'AWF-LIVE-SMOKE-1' }));

    expect(await screen.findByText(/Control plane smoke 2026-04-05T15:45:46\.635Z/)).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Hide Smoke Validation (1)' })).not.toBeNull();
  });
});