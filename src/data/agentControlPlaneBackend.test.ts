import { describe, expect, it } from 'vitest';
import { buildDs01IntakeDraftBundle, createDefaultDs01IntakeInput } from './ds01Intake';
import {
  advanceAgentControlPlaneLiveWorkflow,
  createEmptyAgentControlPlaneLiveSnapshot,
  createLocalOnlyBackendSnapshot,
  getAgentControlPlaneLiveAdvancePlan,
  loadAgentControlPlaneBackendSnapshot,
  loadAgentControlPlaneLiveSnapshot,
  normalizeAgentControlPlaneBackendError,
  promoteAgentControlPlaneLiveArtifact,
  reviewAgentControlPlaneLiveArtifact,
  seedDs01IntakeLiveWorkflow,
  signInAgentControlPlaneSession,
  signOutAgentControlPlaneSession,
  subscribeToAgentControlPlaneSessionChanges,
  startAgentControlPlaneLiveWorkflow,
  type AgentControlPlaneAuthClient,
  type AgentControlPlaneAuthSubscriptionClient,
  type AgentControlPlaneLiveQueries,
  type AgentControlPlaneProbeClient,
  type AgentControlPlaneRpcClient,
} from './agentControlPlaneBackend';

function createProbeClient(options: {
  hasSession?: boolean;
  sessionError?: string | null;
  workflowCount?: number;
  artifactCount?: number;
  queryError?: string | null;
  appMetadata?: Record<string, unknown> | null;
} = {}): AgentControlPlaneProbeClient {
  return {
    auth: {
      async getSession() {
        return {
          data: {
            session: options.hasSession === false
              ? null
              : {
                user: {
                  email: 'curator@thai-curry.local',
                  app_metadata: options.appMetadata ?? null,
                },
              },
          },
          error: options.sessionError ? { message: options.sessionError } : null,
        };
      },
    },
    from(table) {
      return {
        async select() {
          if (options.queryError) {
            return {
              count: null,
              error: { message: options.queryError },
            };
          }

          return {
            count: table === 'agent_workflows' ? (options.workflowCount ?? 4) : (options.artifactCount ?? 9),
            error: null,
          };
        },
      };
    },
  };
}

function createLiveQueries(options: {
  workflows?: NonNullable<Awaited<ReturnType<AgentControlPlaneLiveQueries['fetchWorkflows']>>['data']>;
  artifacts?: NonNullable<Awaited<ReturnType<AgentControlPlaneLiveQueries['fetchArtifacts']>>['data']>;
  runs?: NonNullable<Awaited<ReturnType<AgentControlPlaneLiveQueries['fetchRuns']>>['data']>;
  handoffs?: NonNullable<Awaited<ReturnType<AgentControlPlaneLiveQueries['fetchHandoffs']>>['data']>;
  workflowError?: string | null;
  runError?: string | null;
  handoffError?: string | null;
  artifactError?: string | null;
} = {}): AgentControlPlaneLiveQueries {
  return {
    async fetchWorkflows() {
      return {
        data: options.workflows ?? [],
        error: options.workflowError ? { message: options.workflowError } : null,
      };
    },
    async fetchRuns() {
      return {
        data: options.runs ?? [],
        error: options.runError ? { message: options.runError } : null,
      };
    },
    async fetchHandoffs() {
      return {
        data: options.handoffs ?? [],
        error: options.handoffError ? { message: options.handoffError } : null,
      };
    },
    async fetchArtifacts() {
      return {
        data: options.artifacts ?? [],
        error: options.artifactError ? { message: options.artifactError } : null,
      };
    },
  };
}

function createRpcClient(options: {
  workflowId?: string | null;
  startError?: string | null;
  reviewRows?: Array<{
    artifact_id: string;
    artifact_status: string | null;
    reviewed_by: string | null;
    reviewed_at: string | null;
  }>;
  reviewError?: string | null;
  knowledgePackagePromotionRows?: Array<{
    artifact_id: string;
    family_id: string;
    package_id: string;
    package_status: string | null;
    artifact_status: string | null;
  }>;
  knowledgePackagePromotionError?: string | null;
  promotionRows?: Array<{
    artifact_id: string;
    promoted_entity_type: string;
    promoted_entity_id: string | null;
    artifact_status: string | null;
  }>;
  promotionError?: string | null;
  reviewTaskPromotionRows?: Array<{
    artifact_id: string;
    task_id: string;
    package_id: string | null;
    review_decision: string | null;
    artifact_status: string | null;
  }>;
  reviewTaskPromotionError?: string | null;
  knowledgeDocumentPromotionRows?: Array<{
    artifact_id: string;
    document_id: string;
    section_id: string | null;
    package_id: string | null;
    artifact_status: string | null;
  }>;
  knowledgeDocumentPromotionError?: string | null;
  releaseProjectionPromotionRows?: Array<{
    artifact_id: string;
    projection_id: string;
    runtime_key: string | null;
    release_status: string | null;
    artifact_status: string | null;
  }>;
  releaseProjectionPromotionError?: string | null;
} = {}): AgentControlPlaneRpcClient {
  return {
    async rpc(fn, params) {
      if (fn === 'review_agent_artifact') {
        if (options.reviewError) {
          return {
            data: null,
            error: { message: options.reviewError },
          };
        }

        return {
          data: options.reviewRows ?? [{
            artifact_id: String(params.p_artifact_id),
            artifact_status: String(params.p_review_status),
            reviewed_by: 'curator@thai-curry.local',
            reviewed_at: '2026-04-05T00:00:00.000Z',
          }],
          error: null,
        };
      }

      if (fn === 'promote_agent_artifact_to_knowledge_package') {
        if (options.knowledgePackagePromotionError) {
          return {
            data: null,
            error: { message: options.knowledgePackagePromotionError },
          };
        }

        return {
          data: options.knowledgePackagePromotionRows ?? [{
            artifact_id: String(params.p_artifact_id),
            family_id: 'family-123',
            package_id: 'package-123',
            package_status: 'in_review',
            artifact_status: 'emitted',
          }],
          error: null,
        };
      }

      if (fn === 'promote_agent_artifact_to_review_task_decision') {
        if (options.reviewTaskPromotionError) {
          return {
            data: null,
            error: { message: options.reviewTaskPromotionError },
          };
        }

        return {
          data: options.reviewTaskPromotionRows ?? [{
            artifact_id: String(params.p_artifact_id),
            task_id: String(params.p_task_id),
            package_id: 'package-123',
            review_decision: String(params.p_decision),
            artifact_status: 'emitted',
          }],
          error: null,
        };
      }

      if (fn === 'promote_agent_artifact_to_knowledge_document') {
        if (options.knowledgeDocumentPromotionError) {
          return {
            data: null,
            error: { message: options.knowledgeDocumentPromotionError },
          };
        }

        return {
          data: options.knowledgeDocumentPromotionRows ?? [{
            artifact_id: String(params.p_artifact_id),
            document_id: 'document-123',
            section_id: 'section-456',
            package_id: 'package-123',
            artifact_status: 'emitted',
          }],
          error: null,
        };
      }

      if (fn === 'promote_agent_artifact_to_release_projection_activation') {
        if (options.releaseProjectionPromotionError) {
          return {
            data: null,
            error: { message: options.releaseProjectionPromotionError },
          };
        }

        return {
          data: options.releaseProjectionPromotionRows ?? [{
            artifact_id: String(params.p_artifact_id),
            projection_id: String(params.p_projection_id ?? 'projection-123'),
            runtime_key: 'cp-02',
            release_status: 'active',
            artifact_status: 'emitted',
          }],
          error: null,
        };
      }

      if (fn === 'promote_agent_artifact_to_business_entity') {
        if (options.promotionError) {
          return {
            data: null,
            error: { message: options.promotionError },
          };
        }

        return {
          data: options.promotionRows ?? [{
            artifact_id: String(params.p_artifact_id),
            promoted_entity_type: 'operational_override_request',
            promoted_entity_id: 'override-123',
            artifact_status: 'emitted',
          }],
          error: null,
        };
      }

      if (options.startError) {
        return {
          data: null,
          error: { message: options.startError },
        };
      }

      return {
        data: options.workflowId ?? `workflow-for-${String(params.p_workflow_code)}`,
        error: null,
      };
    },
  };
}

function createAuthClient(options: {
  email?: string;
  signInError?: string | null;
  signOutError?: string | null;
} = {}): AgentControlPlaneAuthClient {
  return {
    auth: {
      async signInWithPassword(credentials) {
        if (options.signInError) {
          return {
            data: { session: null, user: null },
            error: { message: options.signInError },
          };
        }

        return {
          data: {
            session: {
              user: {
                email: options.email ?? credentials.email,
              },
            },
            user: {
              email: options.email ?? credentials.email,
            },
          },
          error: null,
        };
      },
      async signOut() {
        return {
          error: options.signOutError ? { message: options.signOutError } : null,
        };
      },
    },
  };
}

function createAuthSubscriptionHarness() {
  let callback: ((event: string, session: { user?: { email?: string | null } | null } | null) => void) | null = null;
  let unsubscribed = false;

  const client: AgentControlPlaneAuthSubscriptionClient = {
    auth: {
      onAuthStateChange(listener) {
        callback = listener;

        return {
          data: {
            subscription: {
              unsubscribe() {
                unsubscribed = true;
              },
            },
          },
        };
      },
    },
  };

  return {
    client,
    emit(event: string, email?: string | null) {
      callback?.(event, email ? { user: { email } } : null);
    },
    wasUnsubscribed() {
      return unsubscribed;
    },
  };
}

describe('agentControlPlaneBackend', () => {
  it('returns the local-only snapshot when Supabase env is not configured', async () => {
    expect(await loadAgentControlPlaneBackendSnapshot({
      config: { url: null, anonKey: null, configured: false },
    })).toEqual(createLocalOnlyBackendSnapshot());
  });

  it('reports auth-required when Supabase env exists but there is no session', async () => {
    const snapshot = await loadAgentControlPlaneBackendSnapshot({
      config: { url: 'https://example.supabase.co', anonKey: 'anon', configured: true },
      client: createProbeClient({ hasSession: false }),
    });

    expect(snapshot).toMatchObject({
      mode: 'supabase-auth-required',
      configured: true,
      actor: null,
    });
  });

  it('reports live counts when Supabase config and session are both ready', async () => {
    const snapshot = await loadAgentControlPlaneBackendSnapshot({
      config: { url: 'https://example.supabase.co', anonKey: 'anon', configured: true },
      client: createProbeClient({
        workflowCount: 7,
        artifactCount: 11,
        appMetadata: {
          roles: ['knowledge_curator'],
          workspace_audiences: ['central'],
        },
      }),
    });

    expect(snapshot).toMatchObject({
      mode: 'supabase-ready',
      actor: 'curator@thai-curry.local',
      liveClaims: {
        roles: ['knowledge_curator'],
        workspaceAudiences: ['central'],
      },
      liveWorkflowCount: 7,
      liveArtifactCount: 11,
      configured: true,
    });
  });

  it('normalizes backend errors into readable text', () => {
    expect(normalizeAgentControlPlaneBackendError({ message: 'permission denied' })).toBe('permission denied');
    expect(normalizeAgentControlPlaneBackendError(new Error('boom'))).toBe('boom');
  });

  it('builds live workflow summaries from workflow and artifact rows', async () => {
    const liveSnapshot = await loadAgentControlPlaneLiveSnapshot({
      queries: createLiveQueries({
        workflows: [
          {
            id: 'workflow-1',
            workflow_code: 'AWF-20260404-000001',
            workflow_type: 'site_incident_triage',
            workflow_status: 'running',
            request_summary: 'Investigate sealed-pack dispatch deviation',
            requested_by: 'manager.silom@thai-curry.local',
            site_code: 'BKK-SILOM-01',
            runtime_key: 'cp-02',
            created_at: '2026-04-04T10:00:00.000Z',
          },
        ],
        runs: [
          {
            id: 'run-1',
            workflow_id: 'workflow-1',
            agent_key: 'system_orchestrator',
            run_sequence: 1,
            run_status: 'succeeded',
            triggered_by: 'manager.silom@thai-curry.local',
            input_summary: 'Classify site incident',
            output_summary: 'Routed into override packet lane',
            error_summary: null,
            created_at: '2026-04-04T10:02:00.000Z',
          },
        ],
        handoffs: [
          {
            id: 'handoff-1',
            workflow_id: 'workflow-1',
            from_run_id: 'run-1',
            to_agent_key: 'franchise_execution_designer',
            handoff_reason: 'Need override packet for sealed-pack deviation',
            handoff_status: 'accepted',
            resolved_at: '2026-04-04T10:03:00.000Z',
            created_at: '2026-04-04T10:02:30.000Z',
          },
        ],
        artifacts: [
          {
            id: 'artifact-1',
            workflow_id: 'workflow-1',
            run_id: 'run-1',
            artifact_type: 'override_packet',
            artifact_title: 'Silom override packet',
            artifact_status: 'approved',
            linked_entity_type: null,
            linked_entity_id: null,
            artifact_payload: { request_type: 'agent_override' },
            created_by: 'franchise.execution@thai-curry.local',
            review_notes: 'reviewed and ready for promotion',
            reviewed_by: 'qa@thai-curry.local',
            reviewed_at: '2026-04-04T10:05:30.000Z',
            created_at: '2026-04-04T10:05:00.000Z',
          },
          {
            id: 'artifact-2',
            workflow_id: 'workflow-1',
            run_id: 'run-1',
            artifact_type: 'validation_report',
            artifact_title: 'Dispatch validation',
            artifact_status: 'emitted',
            linked_entity_type: 'dispatch_handover_event',
            linked_entity_id: 'dispatch-123',
            artifact_payload: { notes: 'ready to emit' },
            created_by: 'qa@thai-curry.local',
            review_notes: null,
            reviewed_by: null,
            reviewed_at: null,
            created_at: '2026-04-04T10:06:00.000Z',
          },
        ],
      }),
    });

    expect(liveSnapshot.workflows).toEqual([
      expect.objectContaining({
        workflowCode: 'AWF-20260404-000001',
        workflowType: 'site_incident_triage',
        artifactCount: 2,
        emittedArtifactCount: 1,
        latestArtifactTypes: ['override_packet', 'validation_report'],
        runs: expect.arrayContaining([
          expect.objectContaining({ agentKey: 'system_orchestrator', runSequence: 1 }),
        ]),
        handoffs: expect.arrayContaining([
          expect.objectContaining({ toAgentKey: 'franchise_execution_designer', handoffStatus: 'accepted' }),
        ]),
        artifacts: expect.arrayContaining([
          expect.objectContaining({
            artifactTitle: 'Silom override packet',
            createdBy: 'franchise.execution@thai-curry.local',
            reviewedBy: 'qa@thai-curry.local',
            reviewNotes: 'reviewed and ready for promotion',
          }),
        ]),
      }),
    ]);
    expect(liveSnapshot.error).toBeNull();
    expect(liveSnapshot.fetchedAt).not.toBeNull();
  });

  it('returns an empty live snapshot when no live client or queries are available', async () => {
    const liveSnapshot = await loadAgentControlPlaneLiveSnapshot({
      queries: createLiveQueries(),
    });

    expect(liveSnapshot.workflows).toEqual(createEmptyAgentControlPlaneLiveSnapshot().workflows);
    expect(liveSnapshot.error).toBe(createEmptyAgentControlPlaneLiveSnapshot().error);
    expect(liveSnapshot.fetchedAt).not.toBeNull();
  });

  it('surfaces live query errors as readable text', async () => {
    const liveSnapshot = await loadAgentControlPlaneLiveSnapshot({
      queries: createLiveQueries({ workflowError: 'rls denied' }),
    });

    expect(liveSnapshot).toMatchObject({
      workflows: [],
      error: 'rls denied',
    });
  });

  it('builds the next live advance plan from workflow summary data', () => {
    const plan = getAgentControlPlaneLiveAdvancePlan({
      workflowType: 'site_incident_triage',
      workflowStatus: 'running',
      runs: [
        {
          id: 'run-1',
          agentKey: 'system_orchestrator',
          runSequence: 1,
          runStatus: 'succeeded',
          triggeredBy: 'manager.silom@thai-curry.local',
          inputSummary: 'Classify incident',
          outputSummary: 'routing_plan',
          errorSummary: null,
          createdAt: '2026-04-04T10:02:00.000Z',
        },
      ],
    });

    expect(plan).toEqual({
      stepOrder: 2,
      totalSteps: 3,
      nextAgentKey: 'franchise_execution_designer',
      nextAgentDisplayName: 'Franchise Execution Designer',
      objective: 'สรุป control action สำหรับ site',
      outputSummary: 'override_packet',
      isFinalStep: false,
    });
  });

  it('starts prompt package intake with a knowledge package candidate step before document drafting', () => {
    const plan = getAgentControlPlaneLiveAdvancePlan({
      workflowType: 'prompt_package_intake',
      workflowStatus: 'queued',
      runs: [],
    });

    expect(plan).toEqual({
      stepOrder: 1,
      totalSteps: 5,
      nextAgentKey: 'knowledge_curator',
      nextAgentDisplayName: 'Knowledge Curator',
      objective: 'เปิด package shell และ map prompt package เข้ากับ family/version ที่ถูกต้อง',
      outputSummary: 'knowledge_package_candidate',
      isFinalStep: false,
    });
  });

  it('signs in to the live control plane session with email and password', async () => {
    const result = await signInAgentControlPlaneSession({
      client: createAuthClient({ email: 'governance@thai-curry.local' }),
      email: ' governance@thai-curry.local ',
      password: 'secret-pass',
    });

    expect(result).toEqual({
      ok: true,
      actor: 'governance@thai-curry.local',
      message: 'Signed in as governance@thai-curry.local',
    });
  });

  it('surfaces sign-in validation and backend failures for the live session UX', async () => {
    await expect(signInAgentControlPlaneSession({
      client: createAuthClient(),
      email: '   ',
      password: '   ',
    })).resolves.toEqual({
      ok: false,
      actor: null,
      message: 'ต้องกรอก email และ password ก่อน sign in',
    });

    await expect(signInAgentControlPlaneSession({
      client: createAuthClient({ signInError: 'invalid login credentials' }),
      email: 'governance@thai-curry.local',
      password: 'bad-pass',
    })).resolves.toEqual({
      ok: false,
      actor: null,
      message: 'invalid login credentials',
    });
  });

  it('signs out from the live control plane session', async () => {
    const result = await signOutAgentControlPlaneSession({
      client: createAuthClient(),
    });

    expect(result).toEqual({
      ok: true,
      actor: null,
      message: 'Signed out from Supabase session',
    });
  });

  it('surfaces sign-out failures for the live session UX', async () => {
    const result = await signOutAgentControlPlaneSession({
      client: createAuthClient({ signOutError: 'session revoke failed' }),
    });

    expect(result).toEqual({
      ok: false,
      actor: null,
      message: 'session revoke failed',
    });
  });

  it('subscribes to auth-state changes and normalizes actor/session payloads', () => {
    const harness = createAuthSubscriptionHarness();
    const receivedChanges: Array<{ event: string; actor: string | null; hasSession: boolean }> = [];

    const unsubscribe = subscribeToAgentControlPlaneSessionChanges({
      client: harness.client,
      onChange(change) {
        receivedChanges.push(change);
      },
    });

    harness.emit('SIGNED_IN', 'governance@thai-curry.local');
    harness.emit('SIGNED_OUT');
    unsubscribe();

    expect(receivedChanges).toEqual([
      {
        event: 'SIGNED_IN',
        actor: 'governance@thai-curry.local',
        hasSession: true,
      },
      {
        event: 'SIGNED_OUT',
        actor: null,
        hasSession: false,
      },
    ]);
    expect(harness.wasUnsubscribed()).toBe(true);
  });

  it('starts a live workflow through the RPC client and returns the created id', async () => {
    const result = await startAgentControlPlaneLiveWorkflow({
      client: createRpcClient({ workflowId: 'workflow-123' }),
      input: {
        workflowType: 'schema_change_request',
        requestSummary: 'Route schema change into live control plane',
        requestPayload: { source: 'test' },
        siteCode: 'BKK-HQ-01',
        runtimeKey: 'cp-02',
      },
    });

    expect(result).toMatchObject({
      ok: true,
      workflowId: 'workflow-123',
    });
    expect(result.workflowCode).toMatch(/^AWF-LIVE-/);
  });

  it('passes optional package and release projection context into the start workflow RPC', async () => {
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const client: AgentControlPlaneRpcClient = {
      async rpc(fn, params) {
        rpcCalls.push({ fn, params });
        return { data: 'workflow-ctx-123', error: null };
      },
    };

    const result = await startAgentControlPlaneLiveWorkflow({
      client,
      input: {
        workflowType: 'release_readiness_review',
        requestSummary: 'Start workflow with linked package and projection context',
        packageId: 'package-123',
        releaseProjectionId: 'projection-456',
      },
    });

    expect(result).toMatchObject({
      ok: true,
      workflowId: 'workflow-ctx-123',
    });
    expect(rpcCalls).toEqual([
      {
        fn: 'start_agent_workflow',
        params: expect.objectContaining({
          p_package_id: 'package-123',
          p_release_projection_id: 'projection-456',
        }),
      },
    ]);
  });

  it('surfaces RPC errors when starting a live workflow fails', async () => {
    const result = await startAgentControlPlaneLiveWorkflow({
      client: createRpcClient({ startError: 'permission denied' }),
      input: {
        workflowType: 'prompt_package_intake',
        requestSummary: 'Test failed live start',
      },
    });

    expect(result).toEqual({
      ok: false,
      workflowId: null,
      workflowCode: expect.stringMatching(/^AWF-LIVE-/),
      message: 'permission denied',
    });
  });

  it('seeds a DS-01 intake bundle into the live control plane with package and document artifacts', async () => {
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    let queuedRunCount = 0;
    let registeredArtifactCount = 0;

    const client: AgentControlPlaneRpcClient = {
      async rpc(fn, params) {
        rpcCalls.push({ fn, params });

        switch (fn) {
          case 'start_agent_workflow':
            return { data: 'workflow-live-123', error: null };
          case 'queue_agent_run':
            queuedRunCount += 1;
            return { data: `run-${queuedRunCount}`, error: null };
          case 'complete_agent_run':
            return { data: String(params.p_run_id), error: null };
          case 'register_agent_artifact':
            registeredArtifactCount += 1;
            return { data: `artifact-${registeredArtifactCount}`, error: null };
          case 'resolve_agent_handoff':
            return { data: 'handoff-1', error: null };
          default:
            return { data: null, error: { message: `unexpected rpc ${fn}` } };
        }
      },
    };

    const bundle = buildDs01IntakeDraftBundle({
      ...createDefaultDs01IntakeInput(),
      workingTitle: 'Mu Hong Phuket',
      sourceLabel: 'Imported from mu-hong.docx',
      sourceReference: 'user upload',
      riskyClaims: 'Vacuum shelf life 21 days',
    }, {
      sourceProvenance: {
        sourceFileName: 'massaman-photo.png',
        sourceType: 'image',
        intakeMethod: 'file_import',
        recoveryFlow: 'ocr_recovery',
        ocrMethod: 'embedded_ocr',
        extractionQuality: 'review',
        ocrPageCount: 1,
        ocrAverageConfidence: 78.2,
        warnings: ['Parser scaffold รอบนี้สร้างจาก embedded OCR'],
        sourceReference: 'Imported from massaman-photo.png via embedded OCR text',
      },
    });

    const result = await seedDs01IntakeLiveWorkflow({
      client,
      input: {
        bundle,
        siteCode: 'BKK-HQ-01',
        sourceFileName: 'mu-hong.docx',
      },
    });

    expect(result).toMatchObject({
      ok: true,
      workflowId: 'workflow-live-123',
      artifactCount: 4,
      packageArtifactId: 'artifact-1',
      documentArtifactIds: ['artifact-2', 'artifact-3', 'artifact-4'],
      handoffId: 'handoff-1',
    });
    expect(result.workflowCode).toMatch(/^AWF-LIVE-/);
    expect(result.message).toContain('4 artifacts awaiting review');
    expect(rpcCalls.map((call) => call.fn)).toEqual([
      'start_agent_workflow',
      'queue_agent_run',
      'complete_agent_run',
      'register_agent_artifact',
      'queue_agent_run',
      'complete_agent_run',
      'register_agent_artifact',
      'register_agent_artifact',
      'register_agent_artifact',
      'resolve_agent_handoff',
    ]);
    expect(rpcCalls[0]?.params).toMatchObject({
      p_workflow_type: 'prompt_package_intake',
      p_request_summary: 'DS-01 Intake · Mu Hong Phuket Draft Knowledge Package',
      p_site_code: 'BKK-HQ-01',
      p_request_payload: expect.objectContaining({
        source: 'ds01_intake_tab_live_seed',
        source_file_name: 'mu-hong.docx',
        source_provenance: expect.objectContaining({
          sourceType: 'image',
          ocrMethod: 'embedded_ocr',
          ocrAverageConfidence: 78.2,
        }),
      }),
    });
    expect(rpcCalls[1]?.params).toMatchObject({
      p_agent_key: 'knowledge_curator',
      p_input_summary: 'เปิด package shell และ map prompt package เข้ากับ family/version ที่ถูกต้อง',
    });
    expect(rpcCalls[5]?.params).toMatchObject({
      p_mark_workflow_status: 'awaiting_review',
    });
    expect(rpcCalls[6]?.params).toMatchObject({
      p_artifact_type: 'document_draft',
      p_artifact_title: 'Knowledge Curator · PK01 document_draft',
      p_artifact_payload: expect.objectContaining({
        source_provenance: expect.objectContaining({
          sourceType: 'image',
          ocrMethod: 'embedded_ocr',
        }),
      }),
    });
    expect(rpcCalls[9]?.params).toMatchObject({
      p_from_run_id: 'run-1',
      p_to_agent_key: 'knowledge_curator',
      p_accepted_run_id: 'run-2',
    });
  });

  it('returns a partial-state error when DS-01 live seeding fails after the package lane', async () => {
    const client: AgentControlPlaneRpcClient = {
      async rpc(fn, params) {
        switch (fn) {
          case 'start_agent_workflow':
            return { data: 'workflow-live-123', error: null };
          case 'queue_agent_run':
            if (String(params.p_parent_run_id ?? '') === 'run-1') {
              return { data: null, error: { message: 'document lane blocked' } };
            }
            return { data: 'run-1', error: null };
          case 'complete_agent_run':
            return { data: String(params.p_run_id), error: null };
          case 'register_agent_artifact':
            return { data: 'artifact-1', error: null };
          default:
            return { data: null, error: { message: `unexpected rpc ${fn}` } };
        }
      },
    };

    const bundle = buildDs01IntakeDraftBundle({
      ...createDefaultDs01IntakeInput(),
      workingTitle: 'Mu Hong Phuket',
    });

    const result = await seedDs01IntakeLiveWorkflow({
      client,
      input: {
        bundle,
      },
    });

    expect(result).toEqual({
      ok: false,
      workflowId: 'workflow-live-123',
      workflowCode: expect.stringMatching(/^AWF-LIVE-/),
      artifactCount: 1,
      packageArtifactId: 'artifact-1',
      documentArtifactIds: [],
      handoffId: null,
      message: expect.stringContaining('document lane blocked'),
    });
  });

  it('advances a live workflow by queueing, completing, registering, and logging handoff data', async () => {
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const client: AgentControlPlaneRpcClient = {
      async rpc(fn, params) {
        rpcCalls.push({ fn, params });

        switch (fn) {
          case 'queue_agent_run':
            return { data: 'run-2', error: null };
          case 'complete_agent_run':
            return { data: 'run-2', error: null };
          case 'register_agent_artifact':
            return { data: 'artifact-2', error: null };
          case 'resolve_agent_handoff':
            return { data: 'handoff-2', error: null };
          default:
            return { data: null, error: { message: `unexpected rpc ${fn}` } };
        }
      },
    };

    const result = await advanceAgentControlPlaneLiveWorkflow({
      client,
      workflow: {
        id: 'workflow-1',
        workflowCode: 'AWF-20260404-000001',
        workflowType: 'site_incident_triage',
        workflowStatus: 'running',
        requestSummary: 'Investigate sealed-pack dispatch deviation',
        requestedBy: 'manager.silom@thai-curry.local',
        siteCode: 'BKK-SILOM-01',
        runtimeKey: 'cp-02',
        createdAt: '2026-04-04T10:00:00.000Z',
        artifactCount: 1,
        emittedArtifactCount: 0,
        latestArtifactTypes: ['review_packet'],
        runs: [
          {
            id: 'run-1',
            agentKey: 'system_orchestrator',
            runSequence: 1,
            runStatus: 'succeeded',
            triggeredBy: 'manager.silom@thai-curry.local',
            inputSummary: 'Classify incident',
            outputSummary: 'routing_plan',
            errorSummary: null,
            createdAt: '2026-04-04T10:02:00.000Z',
          },
        ],
        handoffs: [],
        artifacts: [],
      },
    });

    expect(result).toEqual({
      ok: true,
      workflowId: 'workflow-1',
      runId: 'run-2',
      handoffId: 'handoff-2',
      artifactId: 'artifact-2',
      message: 'Advanced live workflow AWF-20260404-000001 to step 2/3',
    });
    expect(rpcCalls.map((call) => call.fn)).toEqual([
      'queue_agent_run',
      'complete_agent_run',
      'register_agent_artifact',
      'resolve_agent_handoff',
    ]);
    expect(rpcCalls[0]?.params).toMatchObject({
      p_workflow_id: 'workflow-1',
      p_agent_key: 'franchise_execution_designer',
      p_parent_run_id: 'run-1',
    });
    expect(rpcCalls[2]?.params).toMatchObject({
      p_artifact_type: 'override_packet',
      p_artifact_status: 'attached',
      p_artifact_payload: expect.objectContaining({
        request_summary: 'Investigate sealed-pack dispatch deviation',
      }),
    });
    expect(rpcCalls[3]?.params).toMatchObject({
      p_from_run_id: 'run-1',
      p_to_agent_key: 'franchise_execution_designer',
      p_accepted_run_id: 'run-2',
    });
  });

  it('reviews a live artifact through the review RPC', async () => {
    const result = await reviewAgentControlPlaneLiveArtifact({
      client: createRpcClient({
        reviewRows: [{
          artifact_id: 'artifact-123',
          artifact_status: 'approved',
          reviewed_by: 'qa@thai-curry.local',
          reviewed_at: '2026-04-05T00:00:00.000Z',
        }],
      }),
      input: {
        artifactId: 'artifact-123',
        reviewStatus: 'approved',
        reviewNotes: 'ready to promote',
      },
    });

    expect(result).toEqual({
      ok: true,
      artifactId: 'artifact-123',
      artifactStatus: 'approved',
      reviewedBy: 'qa@thai-curry.local',
      reviewedAt: '2026-04-05T00:00:00.000Z',
      message: 'Approved artifact artifact-123',
    });
  });

  it('surfaces RPC errors when live artifact review fails', async () => {
    const result = await reviewAgentControlPlaneLiveArtifact({
      client: createRpcClient({ reviewError: 'artifact cannot transition from emitted' }),
      input: {
        artifactId: 'artifact-999',
        reviewStatus: 'rejected',
      },
    });

    expect(result).toEqual({
      ok: false,
      artifactId: 'artifact-999',
      artifactStatus: null,
      reviewedBy: null,
      reviewedAt: null,
      message: 'artifact cannot transition from emitted',
    });
  });

  it('promotes an approved live artifact through the dispatcher RPC', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({
        promotionRows: [{
          artifact_id: 'artifact-123',
          promoted_entity_type: 'operational_override_request',
          promoted_entity_id: 'override-456',
          artifact_status: 'emitted',
        }],
      }),
      input: {
        artifactId: 'artifact-123',
        promotionTarget: 'operational_override_request_request',
        targetPayload: { target_key: 'dispatch-window' },
      },
    });

    expect(result).toEqual({
      ok: true,
      artifactId: 'artifact-123',
      promotedEntityType: 'operational_override_request',
      promotedEntityId: 'override-456',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to operational_override_request',
    });
  });

  it('promotes an approved review packet into a review task decision through the dedicated RPC', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({
        reviewTaskPromotionRows: [{
          artifact_id: 'artifact-789',
          task_id: 'task-456',
          package_id: 'package-123',
          review_decision: 'approved',
          artifact_status: 'emitted',
        }],
      }),
      input: {
        artifactId: 'artifact-789',
        promotionTarget: 'review_task_decision_submit',
        targetPayload: {
          task_id: 'task-456',
          decision: 'approved',
          review_notes: 'ready for review board',
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      artifactId: 'artifact-789',
      promotedEntityType: 'review_task',
      promotedEntityId: 'task-456',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to review_task decision task-456',
    });
  });

  it('promotes an approved knowledge package candidate into a knowledge package through the dedicated RPC', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({
        knowledgePackagePromotionRows: [{
          artifact_id: 'artifact-444',
          family_id: 'family-789',
          package_id: 'package-789',
          package_status: 'in_review',
          artifact_status: 'emitted',
        }],
      }),
      input: {
        artifactId: 'artifact-444',
        promotionTarget: 'knowledge_package_upsert',
        targetPayload: {
          family_code: 'PF-CP-02',
          version_label: '2026.04-R2',
          open_review: true,
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      artifactId: 'artifact-444',
      promotedEntityType: 'knowledge_package',
      promotedEntityId: 'package-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to knowledge_package package-789',
    });
  });

  it('promotes an approved document draft into a knowledge document through the dedicated RPC', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({
        knowledgeDocumentPromotionRows: [{
          artifact_id: 'artifact-333',
          document_id: 'document-789',
          section_id: 'section-001',
          package_id: 'package-123',
          artifact_status: 'emitted',
        }],
      }),
      input: {
        artifactId: 'artifact-333',
        promotionTarget: 'knowledge_document_upsert',
        targetPayload: {
          doc_code: 'ai-sop-reference',
          document_type: 'process',
          title: 'AI SOP Reference Layer',
          section_key: 'overview',
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      artifactId: 'artifact-333',
      promotedEntityType: 'knowledge_document',
      promotedEntityId: 'document-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to knowledge_document document-789',
    });
  });

  it('promotes an approved runtime patch into active release projection through the dedicated RPC', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({
        releaseProjectionPromotionRows: [{
          artifact_id: 'artifact-555',
          projection_id: 'projection-789',
          runtime_key: 'cp-02',
          release_status: 'active',
          artifact_status: 'emitted',
        }],
      }),
      input: {
        artifactId: 'artifact-555',
        promotionTarget: 'release_projection_activation',
        targetPayload: {
          projection_id: 'projection-789',
          allow_high_risk: false,
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      artifactId: 'artifact-555',
      promotedEntityType: 'release_projection',
      promotedEntityId: 'projection-789',
      artifactStatus: 'emitted',
      message: 'Promoted artifact to active release_projection projection-789',
    });
  });

  it('surfaces RPC errors when live artifact promotion fails', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({ promotionError: 'artifact must be approved first' }),
      input: {
        artifactId: 'artifact-999',
        promotionTarget: 'operational_override_request_request',
      },
    });

    expect(result).toEqual({
      ok: false,
      artifactId: 'artifact-999',
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'artifact must be approved first',
    });
  });

  it('surfaces RPC errors when review-packet promotion fails', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({ reviewTaskPromotionError: 'review task not found' }),
      input: {
        artifactId: 'artifact-999',
        promotionTarget: 'review_task_decision_submit',
        targetPayload: {
          task_id: 'task-missing',
          decision: 'rejected',
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      artifactId: 'artifact-999',
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'review task not found',
    });
  });

  it('surfaces RPC errors when knowledge-package promotion fails', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({ knowledgePackagePromotionError: 'package promotion blocked by governance gate' }),
      input: {
        artifactId: 'artifact-998',
        promotionTarget: 'knowledge_package_upsert',
        targetPayload: {
          family_code: 'PF-CP-02',
          version_label: '2026.04-R2',
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      artifactId: 'artifact-998',
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'package promotion blocked by governance gate',
    });
  });

  it('surfaces RPC errors when knowledge-document promotion fails', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({ knowledgeDocumentPromotionError: 'knowledge document promotion requires doc_code' }),
      input: {
        artifactId: 'artifact-222',
        promotionTarget: 'knowledge_document_upsert',
        targetPayload: {
          document_type: 'process',
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      artifactId: 'artifact-222',
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'knowledge document promotion requires doc_code',
    });
  });

  it('surfaces RPC errors when release activation promotion fails', async () => {
    const result = await promoteAgentControlPlaneLiveArtifact({
      client: createRpcClient({ releaseProjectionPromotionError: 'current actor is not allowed to activate a release projection' }),
      input: {
        artifactId: 'artifact-111',
        promotionTarget: 'release_projection_activation',
        targetPayload: {
          projection_id: 'projection-locked',
          allow_high_risk: true,
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      artifactId: 'artifact-111',
      promotedEntityType: null,
      promotedEntityId: null,
      artifactStatus: null,
      message: 'current actor is not allowed to activate a release projection',
    });
  });
});