import { useEffect, useMemo, useState } from 'react';
import {
  AGENT_CONTROL_PLANE_RPCS,
  AGENT_DEFINITIONS,
  AGENT_WORKFLOW_TEMPLATES,
  buildAgentWorkflowLaneLabel,
  getAgentDefinitionByKey,
  getAgentDefinitionsByKeys,
  getPromotionTargetLabel,
  getPromotionTargetsForArtifactType,
  getAgentRegistryStats,
  getWorkflowTemplateByType,
  type AgentArtifactPromotionTarget,
  type AgentWorkflowTemplateType,
} from '../../data/agentOrchestration';
import {
  canOperateAgentControlPlane,
  canStartAgentWorkflow,
  canViewAgentWorkflow,
  normalizeAppAccessClaims,
} from '../../data/accessControl';
import {
  clearPendingAgentControlPlaneWorkflowJump,
  loadPendingAgentControlPlaneWorkflowJump,
  type AgentControlPlaneWorkflowJump,
} from '../../data/agentControlPlaneNavigation';
import {
  type AgentControlPlaneLiveWorkflowSummary,
  advanceAgentControlPlaneLiveWorkflow,
  createEmptyAgentControlPlaneLiveSnapshot,
  createLocalOnlyBackendSnapshot,
  getAgentControlPlaneLiveAdvancePlan,
  loadAgentControlPlaneBackendSnapshot,
  loadAgentControlPlaneLiveSnapshot,
  normalizeAgentControlPlaneBackendError,
  promoteAgentControlPlaneLiveArtifact,
  reviewAgentControlPlaneLiveArtifact,
  signInAgentControlPlaneSession,
  signOutAgentControlPlaneSession,
  subscribeToAgentControlPlaneSessionChanges,
  startAgentControlPlaneLiveWorkflow,
} from '../../data/agentControlPlaneBackend';
import { buildDefaultAgentPromotionPayload } from '../../data/agentControlPlanePromotionPayloads';
import {
  approveArtifactSimulation,
  clearAgentControlPlaneState,
  getWorkflowArtifacts,
  getWorkflowBusinessEntities,
  getWorkflowHandoffs,
  getWorkflowProgress,
  getWorkflowRuns,
  loadAgentControlPlaneState,
  persistAgentControlPlaneState,
  promoteArtifactSimulation,
  simulateNextWorkflowStep,
  startWorkflowSimulation,
} from '../../data/agentControlPlaneStore';

type SampleAccessProfile = {
  label: string;
  actor: string;
  siteCode: string | null;
  claims: ReturnType<typeof normalizeAppAccessClaims>;
};

const sampleAccessProfiles: readonly SampleAccessProfile[] = [
  {
    label: 'Knowledge Curator',
    actor: 'curator@thai-curry.local',
    siteCode: 'BKK-HQ-01',
    claims: normalizeAppAccessClaims({
      roles: ['knowledge_curator'],
      workspaceAudiences: ['central'],
    }),
  },
  {
    label: 'Branch Manager',
    actor: 'manager.silom@thai-curry.local',
    siteCode: 'BKK-SILOM-01',
    claims: normalizeAppAccessClaims({
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
    }),
  },
  {
    label: 'Branch Operator',
    actor: 'operator.silom@thai-curry.local',
    siteCode: 'BKK-SILOM-01',
    claims: normalizeAppAccessClaims({
      roles: ['branch_operator'],
      workspaceAudiences: ['branch'],
      siteCodes: ['BKK-SILOM-01'],
    }),
  },
];

const defaultWorkflowType: AgentWorkflowTemplateType = 'prompt_package_intake';
const defaultSignInSiteCode = sampleAccessProfiles.find((profile) => profile.siteCode?.trim() && profile.claims.workspaceAudiences.includes('branch'))?.siteCode ?? 'BKK-SILOM-01';

type SeedSessionAccount = {
  label: string;
  email: string;
};

type BackendRefreshMessage = {
  tone: 'success' | 'neutral' | 'warning' | 'danger';
  text: string;
};

function normalizeSiteSlug(siteCode: string | null | undefined): string {
  const normalizedSiteCode = siteCode?.trim() ?? '';
  if (normalizedSiteCode.length === 0) {
    return 'bkk-silom-01';
  }

  return normalizedSiteCode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildSeedSessionAccounts(siteCode: string | null | undefined): SeedSessionAccount[] {
  const siteSlug = normalizeSiteSlug(siteCode);

  return [
    { label: 'Admin', email: `admin.${siteSlug}@example.com` },
    { label: 'QA Release', email: `qa.release.${siteSlug}@example.com` },
    { label: 'Food Science', email: `food.science.${siteSlug}@example.com` },
    { label: 'Branch Manager', email: `branch.manager.${siteSlug}@example.com` },
    { label: 'Branch Operator', email: `branch.operator.${siteSlug}@example.com` },
  ];
}

function formatRefreshTimestamp(timestamp: string | null): string {
  if (!timestamp) {
    return 'ยังไม่ refresh ในรอบนี้';
  }

  const parsedDate = new Date(timestamp);
  if (Number.isNaN(parsedDate.getTime())) {
    return timestamp;
  }

  return parsedDate.toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatSignedDelta(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function buildBackendRefreshMessage(
  previousBackendSnapshot: {
    mode: string;
    liveWorkflowCount: number | null;
    liveArtifactCount: number | null;
    detail: string;
  },
  previousLiveWorkflowSnapshot: {
    workflows: Array<{ workflowCode: string }>;
    error: string | null;
  },
  nextBackendSnapshot: {
    mode: string;
    liveWorkflowCount: number | null;
    liveArtifactCount: number | null;
    detail: string;
  },
  nextLiveWorkflowSnapshot: {
    workflows: Array<{ workflowCode: string }>;
    error: string | null;
  },
): BackendRefreshMessage {
  if (nextBackendSnapshot.mode !== 'supabase-ready') {
    return {
      tone: nextBackendSnapshot.mode === 'supabase-error'
        ? 'danger'
        : nextBackendSnapshot.mode === 'supabase-auth-required'
          ? 'warning'
          : 'neutral',
      text: nextBackendSnapshot.mode === previousBackendSnapshot.mode
        ? `Refreshed backend status. ${nextBackendSnapshot.detail}`
        : `Backend mode changed to ${nextBackendSnapshot.mode}. ${nextBackendSnapshot.detail}`,
    };
  }

  if (nextLiveWorkflowSnapshot.error) {
    return {
      tone: 'danger',
      text: `Refreshed backend status, but live workflow snapshot failed: ${nextLiveWorkflowSnapshot.error}`,
    };
  }

  const workflowDelta = (nextBackendSnapshot.liveWorkflowCount ?? 0) - (previousBackendSnapshot.liveWorkflowCount ?? 0);
  const artifactDelta = (nextBackendSnapshot.liveArtifactCount ?? 0) - (previousBackendSnapshot.liveArtifactCount ?? 0);
  const previousWorkflowCodes = new Set(previousLiveWorkflowSnapshot.workflows.map((workflow) => workflow.workflowCode));
  const nextWorkflowCodes = nextLiveWorkflowSnapshot.workflows.map((workflow) => workflow.workflowCode);
  const addedWorkflowCodes = nextWorkflowCodes.filter((workflowCode) => !previousWorkflowCodes.has(workflowCode));
  const removedWorkflowCodes = previousLiveWorkflowSnapshot.workflows
    .map((workflow) => workflow.workflowCode)
    .filter((workflowCode) => !new Set(nextWorkflowCodes).has(workflowCode));

  if (workflowDelta === 0 && artifactDelta === 0 && addedWorkflowCodes.length === 0 && removedWorkflowCodes.length === 0) {
    return {
      tone: 'neutral',
      text: 'Refreshed successfully. No visible workflow or artifact changes detected.',
    };
  }

  const changeParts: string[] = [];
  if (workflowDelta !== 0) {
    changeParts.push(`workflows ${formatSignedDelta(workflowDelta)}`);
  }
  if (artifactDelta !== 0) {
    changeParts.push(`artifacts ${formatSignedDelta(artifactDelta)}`);
  }
  if (addedWorkflowCodes.length > 0) {
    changeParts.push(`added ${addedWorkflowCodes.slice(0, 2).join(', ')}`);
  }
  if (removedWorkflowCodes.length > 0) {
    changeParts.push(`removed ${removedWorkflowCodes.slice(0, 2).join(', ')}`);
  }

  return {
    tone: 'success',
    text: `Refresh detected changes: ${changeParts.join(' · ')}`,
  };
}

function createLiveWorkflowAnchorId(workflowCode: string): string {
  const normalizedWorkflowCode = workflowCode.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  return `live-workflow-${normalizedWorkflowCode || 'unknown'}`;
}

function createLocalWorkflowAnchorId(workflowCode: string): string {
  const normalizedWorkflowCode = workflowCode.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  return `local-workflow-${normalizedWorkflowCode || 'unknown'}`;
}

function getBackendRefreshMessageBadgeLabel(tone: BackendRefreshMessage['tone']): string {
  return tone === 'success'
    ? 'refresh_ok'
    : tone === 'warning'
      ? 'refresh_warning'
      : tone === 'danger'
        ? 'refresh_failed'
        : 'refresh_info';
}

function isSmokeValidationWorkflow(workflow: Pick<AgentControlPlaneLiveWorkflowSummary, 'requestSummary' | 'runtimeKey'>): boolean {
  const requestSummary = workflow.requestSummary.trim().toLowerCase();
  const runtimeKey = workflow.runtimeKey?.trim().toLowerCase() ?? '';

  return runtimeKey.startsWith('control-plane-smoke-')
    || requestSummary.startsWith('control plane smoke')
    || requestSummary.startsWith('branch control plane smoke');
}

function ToneBadge({ label, tone }: { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' | 'info' }) {
  const toneClassName = {
    success: 'bg-emerald-100 text-emerald-700',
    warning: 'bg-amber-100 text-amber-700',
    neutral: 'bg-stone-100 text-stone-500',
    danger: 'bg-rose-100 text-rose-700',
    info: 'bg-sky-100 text-sky-700',
  }[tone];

  return (
    <span className={[
      'inline-flex rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em]',
      toneClassName,
    ].join(' ')}>
      {label}
    </span>
  );
}

function StatusBadge({ active, label }: { active: boolean; label: string }) {
  return (
    <span
      className={[
        'inline-flex rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em]',
        active ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-100 text-stone-500',
      ].join(' ')}
    >
      {label}
    </span>
  );
}

export function AIAgentControlTab() {
  const [selectedWorkflowType, setSelectedWorkflowType] = useState<AgentWorkflowTemplateType>(defaultWorkflowType);
  const [selectedProfileLabel, setSelectedProfileLabel] = useState(sampleAccessProfiles[0]?.label ?? 'Knowledge Curator');
  const [controlPlaneState, setControlPlaneState] = useState(() => loadAgentControlPlaneState());
  const [backendSnapshot, setBackendSnapshot] = useState(() => createLocalOnlyBackendSnapshot());
  const [liveWorkflowSnapshot, setLiveWorkflowSnapshot] = useState(() => createEmptyAgentControlPlaneLiveSnapshot());
  const [isRefreshingBackend, setIsRefreshingBackend] = useState(false);
  const [isStartingLiveWorkflow, setIsStartingLiveWorkflow] = useState(false);
  const [liveSiteCode, setLiveSiteCode] = useState('');
  const [liveRuntimeKey, setLiveRuntimeKey] = useState('');
  const [livePackageId, setLivePackageId] = useState('');
  const [liveReleaseProjectionId, setLiveReleaseProjectionId] = useState('');
  const [liveActionMessage, setLiveActionMessage] = useState<{ tone: 'success' | 'danger' | 'neutral'; text: string } | null>(null);
  const [liveEmail, setLiveEmail] = useState('');
  const [livePassword, setLivePassword] = useState('');
  const [isSigningInLiveSession, setIsSigningInLiveSession] = useState(false);
  const [isSigningOutLiveSession, setIsSigningOutLiveSession] = useState(false);
  const [liveSessionMessage, setLiveSessionMessage] = useState<{ tone: 'success' | 'danger' | 'neutral'; text: string } | null>(null);
  const [promotingArtifactId, setPromotingArtifactId] = useState<string | null>(null);
  const [livePromotionPayloads, setLivePromotionPayloads] = useState<Record<string, string>>({});
  const [livePromotionMessages, setLivePromotionMessages] = useState<Record<string, { tone: 'success' | 'danger'; text: string }>>({});
  const [reviewingArtifactId, setReviewingArtifactId] = useState<string | null>(null);
  const [liveReviewNotes, setLiveReviewNotes] = useState<Record<string, string>>({});
  const [liveReviewMessages, setLiveReviewMessages] = useState<Record<string, { tone: 'success' | 'danger'; text: string }>>({});
  const [advancingWorkflowId, setAdvancingWorkflowId] = useState<string | null>(null);
  const [liveWorkflowMessages, setLiveWorkflowMessages] = useState<Record<string, { tone: 'success' | 'danger'; text: string }>>({});
  const [showSmokeValidationWorkflows, setShowSmokeValidationWorkflows] = useState(true);
  const [backendRefreshedAt, setBackendRefreshedAt] = useState<string | null>(null);
  const [backendRefreshMessage, setBackendRefreshMessage] = useState<BackendRefreshMessage | null>(null);
  const [pendingWorkflowJump, setPendingWorkflowJump] = useState<AgentControlPlaneWorkflowJump | null>(() => loadPendingAgentControlPlaneWorkflowJump());
  const [highlightedWorkflowJump, setHighlightedWorkflowJump] = useState<AgentControlPlaneWorkflowJump | null>(null);

  const selectedWorkflow = getWorkflowTemplateByType(selectedWorkflowType) ?? AGENT_WORKFLOW_TEMPLATES[0];
  const stats = getAgentRegistryStats();
  const selectedProfile = sampleAccessProfiles.find((profile) => profile.label === selectedProfileLabel) ?? sampleAccessProfiles[0];
  const canStartSelectedWorkflow = canStartAgentWorkflow(selectedProfile.claims, selectedProfile.siteCode);
  const canOperateSelectedProfile = canOperateAgentControlPlane(selectedProfile.claims);
  const simulatedWorkflows = useMemo(
    () => [...controlPlaneState.workflows].sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    [controlPlaneState.workflows],
  );

  useEffect(() => {
    persistAgentControlPlaneState(controlPlaneState);
  }, [controlPlaneState]);

  const refreshBackendSnapshot = async (
    options: {
      shouldApply?: () => boolean;
      announce?: boolean;
    } = {},
  ) => {
    const shouldApply = options.shouldApply ?? (() => true);
    const announce = options.announce ?? false;
    const previousBackendSnapshot = backendSnapshot;
    const previousLiveWorkflowSnapshot = liveWorkflowSnapshot;

    if (!announce) {
      setBackendRefreshMessage(null);
    }

    setIsRefreshingBackend(true);

    try {
      const refreshedAt = new Date().toISOString();
      const snapshot = await loadAgentControlPlaneBackendSnapshot();
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot(snapshot);

      if (snapshot.mode === 'supabase-ready') {
        const liveSnapshot = await loadAgentControlPlaneLiveSnapshot();
        if (!shouldApply()) {
          return;
        }

        setLiveWorkflowSnapshot(liveSnapshot);
        setBackendRefreshedAt(liveSnapshot.fetchedAt ?? refreshedAt);
        if (announce) {
          setBackendRefreshMessage(buildBackendRefreshMessage(previousBackendSnapshot, previousLiveWorkflowSnapshot, snapshot, liveSnapshot));
        }
      } else {
        setLiveWorkflowSnapshot(createEmptyAgentControlPlaneLiveSnapshot());
        setBackendRefreshedAt(refreshedAt);
        if (announce) {
          setBackendRefreshMessage(buildBackendRefreshMessage(
            previousBackendSnapshot,
            previousLiveWorkflowSnapshot,
            snapshot,
            createEmptyAgentControlPlaneLiveSnapshot(),
          ));
        }
      }
    } catch (error) {
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot({
        mode: 'supabase-error',
        sourceLabel: 'Supabase error',
        detail: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
        actor: null,
        liveClaims: normalizeAppAccessClaims(),
        liveWorkflowCount: null,
        liveArtifactCount: null,
        configured: true,
      });
      setLiveWorkflowSnapshot(createEmptyAgentControlPlaneLiveSnapshot());
      setBackendRefreshedAt(new Date().toISOString());
      if (announce) {
        setBackendRefreshMessage({
          tone: 'danger',
          text: `Refresh failed: ${normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error))}`,
        });
      }
    } finally {
      if (shouldApply()) {
        setIsRefreshingBackend(false);
      }
    }
  };

  useEffect(() => {
    let isMounted = true;

    void refreshBackendSnapshot({ shouldApply: () => isMounted });
    const unsubscribe = subscribeToAgentControlPlaneSessionChanges({
      onChange: (change) => {
        if (!isMounted) {
          return;
        }

        if (change.actor) {
          setLiveEmail((currentEmail) => {
            const normalizedEmail = currentEmail.trim();
            return normalizedEmail.length > 0 ? normalizedEmail : change.actor ?? '';
          });
        }

        if (!change.hasSession) {
          setLivePassword('');
        }

        void refreshBackendSnapshot({ shouldApply: () => isMounted });
      },
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (backendSnapshot.mode !== 'supabase-ready' || canOperateAgentControlPlane(backendSnapshot.liveClaims)) {
      return;
    }

    const fallbackSiteCode = backendSnapshot.liveClaims.siteCodes[0]?.trim() ?? '';
    if (fallbackSiteCode.length === 0) {
      return;
    }

    setLiveSiteCode((currentSiteCode) => {
      const normalizedCurrentSiteCode = currentSiteCode.trim();
      if (normalizedCurrentSiteCode.length === 0) {
        return fallbackSiteCode;
      }

      return backendSnapshot.liveClaims.siteCodes.includes(normalizedCurrentSiteCode)
        ? currentSiteCode
        : fallbackSiteCode;
    });
  }, [backendSnapshot]);

  const launchWorkflowSimulation = () => {
    if (!canStartSelectedWorkflow) {
      return;
    }

    setControlPlaneState((currentState) => startWorkflowSimulation(currentState, {
      workflowType: selectedWorkflowType,
      requestedBy: selectedProfile.actor,
      siteCode: selectedProfile.siteCode,
    }));
  };

  const advanceWorkflowSimulation = (workflowId: string) => {
    if (!canOperateSelectedProfile) {
      return;
    }

    setControlPlaneState((currentState) => simulateNextWorkflowStep(currentState, workflowId, selectedProfile.actor));
  };

  const approveArtifactForSimulation = (artifactId: string) => {
    if (!canOperateSelectedProfile) {
      return;
    }

    setControlPlaneState((currentState) => approveArtifactSimulation(currentState, artifactId, selectedProfile.actor));
  };

  const promoteArtifactForSimulation = (artifactId: string, promotionTarget: Parameters<typeof promoteArtifactSimulation>[2]) => {
    if (!canOperateSelectedProfile) {
      return;
    }

    setControlPlaneState((currentState) => promoteArtifactSimulation(currentState, artifactId, promotionTarget, selectedProfile.actor));
  };

  const resetWorkflowSimulation = () => {
    setControlPlaneState(clearAgentControlPlaneState());
  };

  const jumpToLiveWorkflow = (workflowCode: string) => {
    const targetWorkflow = liveWorkflowSnapshot.workflows.find((workflow) => workflow.workflowCode === workflowCode);
    if (!targetWorkflow) {
      return;
    }

    if (!showSmokeValidationWorkflows && isSmokeValidationWorkflow(targetWorkflow)) {
      setShowSmokeValidationWorkflows(true);
    }

    setPendingWorkflowJump({ scope: 'live', workflowCode });
  };

  const buildLivePromotionPayloadDefaults = (
    workflow: { workflowCode: string; requestSummary: string; runtimeKey: string | null },
    artifact: { artifactType: string; artifactTitle: string; artifactPayload: Record<string, unknown>; createdBy: string; createdAt: string },
    promotionTarget: AgentArtifactPromotionTarget,
  ) => buildDefaultAgentPromotionPayload({
    promotionTarget,
    artifactType: artifact.artifactType,
    artifactTitle: artifact.artifactTitle,
    artifactPayload: artifact.artifactPayload,
    createdBy: artifact.createdBy,
    createdAt: artifact.createdAt,
    workflowCode: workflow.workflowCode,
    workflowRequestSummary: workflow.requestSummary,
    workflowRuntimeKey: workflow.runtimeKey,
  });

  const parseLivePromotionPayload = (
    workflow: { workflowCode: string; requestSummary: string; runtimeKey: string | null },
    artifact: { id: string; artifactType: string; artifactTitle: string; artifactPayload: Record<string, unknown>; createdBy: string; createdAt: string },
    promotionTarget: AgentArtifactPromotionTarget,
  ) => {
    const rawPayload = livePromotionPayloads[artifact.id]?.trim() ?? '';
    if (rawPayload.length === 0) {
      return {
        ok: true as const,
        payload: buildLivePromotionPayloadDefaults(workflow, artifact, promotionTarget),
      };
    }

    try {
      const parsedPayload = JSON.parse(rawPayload) as unknown;
      if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
        return {
          ok: false as const,
          message: 'Promotion payload ต้องเป็น JSON object เท่านั้น',
        };
      }

      return {
        ok: true as const,
        payload: parsedPayload as Record<string, unknown>,
      };
    } catch (error) {
      return {
        ok: false as const,
        message: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
      };
    }
  };

  const startLiveWorkflow = () => {
    if (!canStartLiveWorkflow) {
      return;
    }

    setIsStartingLiveWorkflow(true);
    setLiveActionMessage(null);

    void startAgentControlPlaneLiveWorkflow({
      input: {
        workflowType: selectedWorkflow.type,
        requestSummary: selectedWorkflow.summary,
        requestPayload: {
          source: 'ai_agents_tab',
          workflow_title: selectedWorkflow.title,
          linked_tables: selectedWorkflow.linkedTables,
          linked_rpcs: selectedWorkflow.linkedRpcs,
          promotion_targets: selectedWorkflow.promotionTargets,
        },
        siteCode: resolvedLiveSiteCode,
        runtimeKey: liveRuntimeKey.trim(),
        packageId: livePackageId.trim() || null,
        releaseProjectionId: liveReleaseProjectionId.trim() || null,
      },
    })
      .then(async (result) => {
        setLiveActionMessage({
          tone: result.ok ? 'success' : 'danger',
          text: result.message,
        });

        if (result.ok) {
          await refreshBackendSnapshot();
        }
      })
      .catch((error) => {
        setLiveActionMessage({
          tone: 'danger',
          text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
        });
      })
      .finally(() => {
        setIsStartingLiveWorkflow(false);
      });
  };

  const signInLiveSession = () => {
    setIsSigningInLiveSession(true);
    setLiveSessionMessage(null);

    void signInAgentControlPlaneSession({
      email: liveEmail,
      password: livePassword,
    })
      .then(async (result) => {
        setLiveSessionMessage({
          tone: result.ok ? 'success' : 'danger',
          text: result.message,
        });

        if (result.ok) {
          setLiveEmail(result.actor ?? liveEmail.trim());
          setLivePassword('');
          await refreshBackendSnapshot();
        }
      })
      .catch((error) => {
        setLiveSessionMessage({
          tone: 'danger',
          text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
        });
      })
      .finally(() => {
        setIsSigningInLiveSession(false);
      });
  };

  const signOutLiveSession = () => {
    setIsSigningOutLiveSession(true);
    setLiveSessionMessage(null);

    void signOutAgentControlPlaneSession()
      .then(async (result) => {
        setLiveSessionMessage({
          tone: result.ok ? 'success' : 'danger',
          text: result.message,
        });

        if (result.ok) {
          setLivePassword('');
          await refreshBackendSnapshot();
        }
      })
      .catch((error) => {
        setLiveSessionMessage({
          tone: 'danger',
          text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
        });
      })
      .finally(() => {
        setIsSigningOutLiveSession(false);
      });
  };

  const promoteLiveArtifact = (
    workflow: { workflowCode: string; requestSummary: string; runtimeKey: string | null },
    artifact: { id: string; artifactType: string; artifactTitle: string; artifactPayload: Record<string, unknown>; createdBy: string; createdAt: string },
    promotionTarget: AgentArtifactPromotionTarget,
  ) => {
    if (!canOperateLiveSession) {
      return;
    }

    const parsedPayload = parseLivePromotionPayload(workflow, artifact, promotionTarget);
    if (!parsedPayload.ok) {
      setLivePromotionMessages((currentMessages) => ({
        ...currentMessages,
        [artifact.id]: {
          tone: 'danger',
          text: parsedPayload.message,
        },
      }));
      return;
    }

    setPromotingArtifactId(artifact.id);
    setLivePromotionMessages((currentMessages) => {
      const nextMessages = { ...currentMessages };
      delete nextMessages[artifact.id];
      return nextMessages;
    });

    void promoteAgentControlPlaneLiveArtifact({
      input: {
        artifactId: artifact.id,
        promotionTarget,
        targetPayload: parsedPayload.payload,
      },
    })
      .then(async (result) => {
        setLivePromotionMessages((currentMessages) => ({
          ...currentMessages,
          [artifact.id]: {
            tone: result.ok ? 'success' : 'danger',
            text: result.message,
          },
        }));

        if (result.ok) {
          setLivePromotionPayloads((currentPayloads) => ({
            ...currentPayloads,
            [artifact.id]: '',
          }));
          await refreshBackendSnapshot();
        }
      })
      .catch((error) => {
        setLivePromotionMessages((currentMessages) => ({
          ...currentMessages,
          [artifact.id]: {
            tone: 'danger',
            text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
          },
        }));
      })
      .finally(() => {
        setPromotingArtifactId(null);
      });
  };

  const reviewLiveArtifact = (artifactId: string, reviewStatus: 'approved' | 'rejected') => {
    if (!canOperateLiveSession) {
      return;
    }

    setReviewingArtifactId(artifactId);
    setLiveReviewMessages((currentMessages) => {
      const nextMessages = { ...currentMessages };
      delete nextMessages[artifactId];
      return nextMessages;
    });

    void reviewAgentControlPlaneLiveArtifact({
      input: {
        artifactId,
        reviewStatus,
        reviewNotes: liveReviewNotes[artifactId] ?? '',
      },
    })
      .then(async (result) => {
        setLiveReviewMessages((currentMessages) => ({
          ...currentMessages,
          [artifactId]: {
            tone: result.ok ? 'success' : 'danger',
            text: result.message,
          },
        }));

        if (result.ok) {
          await refreshBackendSnapshot();
        }
      })
      .catch((error) => {
        setLiveReviewMessages((currentMessages) => ({
          ...currentMessages,
          [artifactId]: {
            tone: 'danger',
            text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
          },
        }));
      })
      .finally(() => {
        setReviewingArtifactId(null);
      });
  };

  const advanceLiveWorkflow = (workflowId: string) => {
    if (!canOperateLiveSession) {
      return;
    }

    const workflow = liveWorkflowSnapshot.workflows.find((item) => item.id === workflowId);
    if (!workflow) {
      return;
    }

    setAdvancingWorkflowId(workflowId);
    setLiveWorkflowMessages((currentMessages) => {
      const nextMessages = { ...currentMessages };
      delete nextMessages[workflowId];
      return nextMessages;
    });

    void advanceAgentControlPlaneLiveWorkflow({ workflow })
      .then(async (result) => {
        setLiveWorkflowMessages((currentMessages) => ({
          ...currentMessages,
          [workflowId]: {
            tone: result.ok ? 'success' : 'danger',
            text: result.message,
          },
        }));

        if (result.ok) {
          await refreshBackendSnapshot();
        }
      })
      .catch((error) => {
        setLiveWorkflowMessages((currentMessages) => ({
          ...currentMessages,
          [workflowId]: {
            tone: 'danger',
            text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
          },
        }));
      })
      .finally(() => {
        setAdvancingWorkflowId(null);
      });
  };

  const workflowCount = simulatedWorkflows.length;
  const normalizedLiveSiteCode = liveSiteCode.trim();
  const resolvedLiveSiteCode = normalizedLiveSiteCode.length > 0 ? normalizedLiveSiteCode : null;
  const canOperateLiveSession = backendSnapshot.mode === 'supabase-ready' && canOperateAgentControlPlane(backendSnapshot.liveClaims);
  const canStartLiveWorkflow = backendSnapshot.mode === 'supabase-ready'
    && !isStartingLiveWorkflow
    && canStartAgentWorkflow(backendSnapshot.liveClaims, resolvedLiveSiteCode);
  const liveRoleSummary = backendSnapshot.liveClaims.roles.length > 0
    ? backendSnapshot.liveClaims.roles.join(', ')
    : 'none';
  const liveSiteScopeSummary = canOperateLiveSession
    ? backendSnapshot.liveClaims.siteCodes.length > 0
      ? `governance-wide (claims: ${backendSnapshot.liveClaims.siteCodes.join(', ')})`
      : 'governance-wide'
    : backendSnapshot.liveClaims.siteCodes.length > 0
      ? backendSnapshot.liveClaims.siteCodes.join(', ')
      : 'requester/site scoped';
  const liveStartHint = backendSnapshot.mode !== 'supabase-ready'
    ? null
    : canOperateLiveSession
      ? 'session นี้เป็น governance role จึง start, advance, review, และ promote live workflows ได้'
      : backendSnapshot.liveClaims.siteCodes.length > 0
        ? canStartLiveWorkflow
          ? `session นี้ start workflow ได้สำหรับ site ${resolvedLiveSiteCode ?? backendSnapshot.liveClaims.siteCodes[0]}`
          : `session นี้ start workflow ได้เฉพาะ site: ${backendSnapshot.liveClaims.siteCodes.join(', ')}`
        : 'session นี้ใช้ดู requester/site-scoped workflows ได้ แต่ start live workflow ไม่ได้';
  const liveSessionReferenceLabel = backendSnapshot.mode !== 'supabase-ready'
    ? backendSnapshot.configured
      ? 'live_session_required'
      : 'local_reference_only'
    : canOperateLiveSession
      ? 'live_governance_session'
      : canStartLiveWorkflow
        ? 'live_site_scoped_session'
        : 'live_read_only_session';
  const liveSessionReferenceTone: 'success' | 'warning' | 'neutral' = backendSnapshot.mode !== 'supabase-ready'
    ? backendSnapshot.configured
      ? 'warning'
      : 'neutral'
    : canOperateLiveSession || canStartLiveWorkflow
      ? 'success'
      : 'warning';
  const signInSeedSiteCode = resolvedLiveSiteCode
    ?? backendSnapshot.liveClaims.siteCodes[0]
    ?? defaultSignInSiteCode;
  const signInSeedAccounts = buildSeedSessionAccounts(signInSeedSiteCode);
  const preferredSeedAdminEmail = signInSeedAccounts[0]?.email ?? 'admin.bkk-silom-01@example.com';
  const referenceSiteCode = resolvedLiveSiteCode
    ?? backendSnapshot.liveClaims.siteCodes[0]
    ?? selectedProfile.siteCode
    ?? 'BKK-SILOM-01';
  const referenceRequestedBy = backendSnapshot.actor ?? selectedProfile.actor;
  const canViewSelectedProfileReference = canViewAgentWorkflow(
    selectedProfile.claims,
    referenceRequestedBy,
    referenceSiteCode,
    selectedProfile.actor,
  );
  const canStartSelectedProfileReference = canStartAgentWorkflow(selectedProfile.claims, referenceSiteCode);
  const selectedLiveSiteSummary = resolvedLiveSiteCode
    ?? (canOperateLiveSession
      ? 'governance-wide / not pinned'
      : backendSnapshot.liveClaims.siteCodes[0] ?? 'not specified');
  const smokeWorkflowCount = liveWorkflowSnapshot.workflows.filter(isSmokeValidationWorkflow).length;
  const businessWorkflowCount = Math.max(liveWorkflowSnapshot.workflows.length - smokeWorkflowCount, 0);
  const smokeArtifactCount = liveWorkflowSnapshot.workflows
    .filter(isSmokeValidationWorkflow)
    .reduce((sum, workflow) => sum + workflow.artifactCount, 0);
  const totalLiveArtifactCountFromSnapshot = liveWorkflowSnapshot.workflows
    .reduce((sum, workflow) => sum + workflow.artifactCount, 0);
  const businessArtifactCount = Math.max(totalLiveArtifactCountFromSnapshot - smokeArtifactCount, 0);
  const visibleLiveWorkflows = showSmokeValidationWorkflows
    ? liveWorkflowSnapshot.workflows
    : liveWorkflowSnapshot.workflows.filter((workflow) => !isSmokeValidationWorkflow(workflow));
  const backendRefreshSummary = formatRefreshTimestamp(backendRefreshedAt);
  const snapshotCoverageCodes = liveWorkflowSnapshot.workflows.slice(0, 3).map((workflow) => workflow.workflowCode);
  const hiddenSnapshotWorkflowCount = backendSnapshot.liveWorkflowCount !== null
    ? Math.max(backendSnapshot.liveWorkflowCount - liveWorkflowSnapshot.workflows.length, 0)
    : 0;
  const snapshotCoverageSummary = liveWorkflowSnapshot.error
    ? `Snapshot error: ${liveWorkflowSnapshot.error}`
    : liveWorkflowSnapshot.workflows.length === 0
      ? 'Snapshot ยังไม่พบ workflow ที่ session นี้มองเห็นได้'
      : `Snapshot covers ${liveWorkflowSnapshot.workflows.length} workflow${liveWorkflowSnapshot.workflows.length === 1 ? '' : 's'} in this round`;
  const backendTone = backendSnapshot.mode === 'supabase-ready'
    ? 'success'
    : backendSnapshot.mode === 'supabase-auth-required'
      ? 'warning'
      : backendSnapshot.mode === 'supabase-error'
        ? 'danger'
        : 'neutral';

  useEffect(() => {
    if (!pendingWorkflowJump) {
      return;
    }

    const targetWorkflow = pendingWorkflowJump.scope === 'live'
      ? visibleLiveWorkflows.find((workflow) => workflow.workflowCode === pendingWorkflowJump.workflowCode)
      : simulatedWorkflows.find((workflow) => workflow.workflowCode === pendingWorkflowJump.workflowCode);
    if (!targetWorkflow) {
      return;
    }

    const targetElement = document.getElementById(
      pendingWorkflowJump.scope === 'live'
        ? createLiveWorkflowAnchorId(targetWorkflow.workflowCode)
        : createLocalWorkflowAnchorId(targetWorkflow.workflowCode),
    );
    if (!targetElement) {
      return;
    }

    if (typeof targetElement.scrollIntoView === 'function') {
      targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (typeof targetElement.focus === 'function') {
      targetElement.focus();
    }

    setHighlightedWorkflowJump(pendingWorkflowJump);
    setPendingWorkflowJump(null);
    clearPendingAgentControlPlaneWorkflowJump();
  }, [pendingWorkflowJump, simulatedWorkflows, visibleLiveWorkflows]);

  useEffect(() => {
    if (!highlightedWorkflowJump) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setHighlightedWorkflowJump((currentJump) => {
        if (!currentJump) {
          return null;
        }

        return currentJump.scope === highlightedWorkflowJump.scope && currentJump.workflowCode === highlightedWorkflowJump.workflowCode
          ? null
          : currentJump;
      });
    }, 1800);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [highlightedWorkflowJump]);

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">
              AI Agents & Control Plane
            </div>
            <h2 className="mt-4 text-2xl font-black text-stone-900 sm:text-3xl">ศูนย์กลางการ route งานระหว่าง AI agents</h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              หน้านี้สรุปว่าในระบบของเรา agent แต่ละตัวทำงานอะไร, handoff กันอย่างไร, และ control-plane
              RPC ชุดไหนที่รองรับ orchestration ระดับระบบจริง โดยยังไม่ชนกับ package/review/release truth เดิม
            </p>
          </div>
          <div className="grid w-full gap-3 sm:grid-cols-2 xl:max-w-md">
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Agents</div>
              <div className="mt-2 text-3xl font-black text-stone-900">{stats.agentCount}</div>
            </div>
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Workflow Templates</div>
              <div className="mt-2 text-3xl font-black text-stone-900">{stats.workflowTemplateCount}</div>
            </div>
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Control RPCs</div>
              <div className="mt-2 text-3xl font-black text-stone-900">{stats.rpcCount}</div>
            </div>
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Prompt-Bound</div>
              <div className="mt-2 text-3xl font-black text-stone-900">{stats.promptBoundAgentCount}</div>
            </div>
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4 sm:col-span-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Local Simulations</div>
              <div className="mt-2 text-3xl font-black text-stone-900">{workflowCount}</div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Workflow Templates</div>
              <h3 className="mt-2 text-2xl font-black text-stone-900">เลือก flow ที่อยาก route</h3>
            </div>
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-stone-400">
              {buildAgentWorkflowLaneLabel(selectedWorkflow)}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {AGENT_WORKFLOW_TEMPLATES.map((template) => {
              const isActive = template.type === selectedWorkflowType;

              return (
                <button
                  key={template.type}
                  type="button"
                  onClick={() => setSelectedWorkflowType(template.type)}
                  className={[
                    'rounded-full px-4 py-2 text-sm font-bold transition',
                    isActive
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200',
                  ].join(' ')}
                >
                  {template.title}
                </button>
              );
            })}
          </div>

          <div className="mt-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
            <h4 className="text-xl font-black text-stone-900">{selectedWorkflow.title}</h4>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">{selectedWorkflow.summary}</p>

            <div className="mt-5 grid gap-3">
              {selectedWorkflow.steps.map((step) => {
                const agent = getAgentDefinitionsByKeys([step.agentKey])[0];

                return (
                  <div key={step.order} className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Step {step.order}</div>
                        <div className="mt-1 text-lg font-black text-stone-900">{agent?.displayName ?? step.agentKey}</div>
                      </div>
                      <StatusBadge active={agent?.requiresHumanReview ?? false} label={(agent?.requiresHumanReview ?? false) ? 'Human Review' : 'Auto Only'} />
                    </div>
                    <p className="mt-3 text-sm text-stone-600">{step.objective}</p>
                    <div className="mt-3 rounded-2xl bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-600">
                      Output: {step.output}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Linked Tables</div>
                <ul className="mt-3 space-y-2 text-sm text-stone-600">
                  {selectedWorkflow.linkedTables.map((tableName) => (
                    <li key={tableName} className="rounded-xl bg-white px-3 py-2">{tableName}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Control RPCs</div>
                <ul className="mt-3 space-y-2 text-sm text-stone-600">
                  {selectedWorkflow.linkedRpcs.map((rpcName) => (
                    <li key={rpcName} className="rounded-xl bg-white px-3 py-2">{rpcName}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Promotion Targets</div>
                <ul className="mt-3 space-y-2 text-sm text-stone-600">
                  {selectedWorkflow.promotionTargets.map((target) => (
                    <li key={target} className="rounded-xl bg-white px-3 py-2">{target}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8">
          <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-md">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Backend Source</div>
                <h3 className="mt-2 text-2xl font-black text-stone-900">{backendSnapshot.sourceLabel}</h3>
                <p className="mt-3 text-sm leading-relaxed text-stone-600">{backendSnapshot.detail}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ToneBadge label={backendSnapshot.mode} tone={backendTone} />
                <button
                  type="button"
                  onClick={() => {
                    void refreshBackendSnapshot({ announce: true });
                  }}
                  disabled={isRefreshingBackend}
                  className="rounded-full bg-white px-4 py-2 text-sm font-bold text-stone-600 transition hover:bg-stone-100"
                >
                  {isRefreshingBackend ? 'Refreshing Backend...' : 'Refresh Backend Status'}
                </button>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Actor</div>
                <div className="mt-2 text-sm font-black text-stone-900">{backendSnapshot.actor ?? 'no live session'}</div>
              </div>
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Live Workflows</div>
                <div className="mt-2 text-2xl font-black text-stone-900">{backendSnapshot.liveWorkflowCount ?? '—'}</div>
                {backendSnapshot.mode === 'supabase-ready' && smokeWorkflowCount > 0 ? (
                  <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                    business {businessWorkflowCount} / smoke {smokeWorkflowCount}
                  </div>
                ) : null}
              </div>
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Live Artifacts</div>
                <div className="mt-2 text-2xl font-black text-stone-900">{backendSnapshot.liveArtifactCount ?? '—'}</div>
                {backendSnapshot.mode === 'supabase-ready' && smokeArtifactCount > 0 ? (
                  <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                    business {businessArtifactCount} / smoke {smokeArtifactCount}
                  </div>
                ) : null}
              </div>
            </div>
            {backendSnapshot.mode === 'supabase-ready' ? (
              <div className="mt-3 rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
                ตัวเลข Live Workflows และ Live Artifacts เป็นยอดรวมที่ session นี้มองเห็นได้ผ่าน RLS ใน Supabase ไม่ได้จำกัดเฉพาะ workflow ที่เพิ่ง start จากฟอร์มด้านล่าง
              </div>
            ) : null}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Status Refreshed</div>
                <div className="mt-2 font-semibold text-stone-800">{backendRefreshSummary}</div>
              </div>
              <div className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Snapshot Coverage</div>
                <div className="mt-2 font-semibold text-stone-800">{snapshotCoverageSummary}</div>
                {snapshotCoverageCodes.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {snapshotCoverageCodes.map((workflowCode) => (
                      <button
                        key={workflowCode}
                        type="button"
                        onClick={() => jumpToLiveWorkflow(workflowCode)}
                        className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-bold text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900"
                      >
                        {workflowCode}
                      </button>
                    ))}
                    {hiddenSnapshotWorkflowCount > 0 ? (
                      <span className="rounded-full bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-600">
                        + {hiddenSnapshotWorkflowCount} more beyond the loaded snapshot
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {snapshotCoverageCodes.length > 0 ? (
                  <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                    click a workflow code to jump to its live card
                  </div>
                ) : null}
              </div>
            </div>
            {backendRefreshMessage ? (
              <div className={[
                'mt-3 rounded-[1.5rem] border px-4 py-4 shadow-sm',
                backendRefreshMessage.tone === 'success'
                  ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-white text-emerald-900'
                  : backendRefreshMessage.tone === 'warning'
                    ? 'border-amber-200 bg-gradient-to-r from-amber-50 to-white text-amber-900'
                    : backendRefreshMessage.tone === 'danger'
                      ? 'border-rose-200 bg-gradient-to-r from-rose-50 to-white text-rose-900'
                      : 'border-stone-200 bg-gradient-to-r from-stone-100 to-white text-stone-800',
              ].join(' ')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em]">Refresh Result</div>
                  <ToneBadge label={getBackendRefreshMessageBadgeLabel(backendRefreshMessage.tone)} tone={backendRefreshMessage.tone === 'danger' ? 'danger' : backendRefreshMessage.tone === 'warning' ? 'warning' : backendRefreshMessage.tone === 'success' ? 'success' : 'neutral'} />
                </div>
                <div className="mt-2 text-sm font-semibold leading-relaxed">{backendRefreshMessage.text}</div>
              </div>
            ) : null}
            {!backendSnapshot.configured ? (
              <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-500">
                ถ้าต้องการต่อ Supabase จริง ให้ตั้งค่า <strong>VITE_SUPABASE_URL</strong> และ <strong>VITE_SUPABASE_PUBLISHABLE_KEY</strong> หรือ <strong>VITE_SUPABASE_ANON_KEY</strong> ใน `.env`
              </div>
            ) : null}

            {backendSnapshot.configured ? (
              <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Session Control</div>
                    <div className="mt-1 text-lg font-black text-stone-900">Sign in หรือ sign out live Supabase session</div>
                  </div>
                  <ToneBadge label={backendSnapshot.mode === 'supabase-ready' ? 'live_session_ready' : 'live_session_required'} tone={backendSnapshot.mode === 'supabase-ready' ? 'success' : 'warning'} />
                </div>
                {backendSnapshot.mode === 'supabase-ready' ? (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="rounded-2xl bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-700">
                        Current live actor: {backendSnapshot.actor ?? 'unknown actor'}
                      </div>
                      <button
                        type="button"
                        onClick={signOutLiveSession}
                        disabled={isSigningOutLiveSession}
                        className={[
                          'rounded-full px-4 py-2 text-sm font-bold transition',
                          isSigningOutLiveSession
                            ? 'cursor-not-allowed bg-stone-200 text-stone-400'
                            : 'bg-stone-900 text-white hover:bg-stone-800',
                        ].join(' ')}
                      >
                        {isSigningOutLiveSession ? 'Signing Out...' : 'Sign Out Live Session'}
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl bg-stone-50 px-4 py-3 text-sm text-stone-700">
                        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Live Roles</div>
                        <div className="mt-2 font-semibold">{liveRoleSummary}</div>
                      </div>
                      <div className="rounded-2xl bg-stone-50 px-4 py-3 text-sm text-stone-700">
                        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Site Scope</div>
                        <div className="mt-2 font-semibold">{liveSiteScopeSummary}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-3 text-sm leading-relaxed text-stone-600">
                      ถ้า project Supabase นี้เปิด email/password auth ไว้ คุณสามารถ sign in จากหน้านี้แล้วใช้ live workflow controls ต่อได้ทันที
                    </p>
                    <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Seed Accounts</div>
                      <p className="mt-2 leading-relaxed">
                        smoke auth ล่าสุดผ่านกับบัญชี bootstrap ของ site <strong>{signInSeedSiteCode}</strong> ด้านล่าง ใช้ password เดียวกับ <strong>SUPABASE_BOOTSTRAP_USER_PASSWORD</strong>
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {signInSeedAccounts.map((account) => (
                          <button
                            key={account.email}
                            type="button"
                            onClick={() => {
                              setLiveEmail(account.email);
                              setLiveSessionMessage(null);
                            }}
                            className="rounded-2xl border border-sky-200 bg-white px-3 py-2 text-left transition hover:border-sky-300 hover:bg-sky-100"
                          >
                            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">{account.label}</div>
                            <div className="mt-1 text-sm font-semibold text-stone-800">{account.email}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Supabase Email</div>
                        <input
                          type="email"
                          value={liveEmail}
                          onChange={(event) => setLiveEmail(event.target.value)}
                          placeholder={preferredSeedAdminEmail}
                          className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                        />
                      </label>
                      <label className="block">
                        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Supabase Password</div>
                        <input
                          type="password"
                          value={livePassword}
                          onChange={(event) => setLivePassword(event.target.value)}
                          placeholder="••••••••"
                          className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                        />
                      </label>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={signInLiveSession}
                        disabled={isSigningInLiveSession}
                        className={[
                          'rounded-full px-4 py-2 text-sm font-bold transition',
                          isSigningInLiveSession
                            ? 'cursor-not-allowed bg-stone-200 text-stone-400'
                            : 'bg-stone-900 text-white hover:bg-stone-800',
                        ].join(' ')}
                      >
                        {isSigningInLiveSession ? 'Signing In...' : 'Sign In Live Session'}
                      </button>
                    </div>
                  </>
                )}
                {liveSessionMessage ? (
                  <div className={[
                    'mt-4 rounded-2xl px-4 py-3 text-sm',
                    liveSessionMessage.tone === 'success'
                      ? 'bg-emerald-50 text-emerald-800'
                      : liveSessionMessage.tone === 'danger'
                        ? 'bg-rose-50 text-rose-800'
                        : 'bg-stone-100 text-stone-700',
                  ].join(' ')}>
                    {liveSessionMessage.text}
                  </div>
                ) : null}
                {backendSnapshot.mode === 'supabase-ready' && !canOperateLiveSession ? (
                  <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    session นี้ดู workflow ตาม RLS ได้ แต่การ execute next step, review, และ promote live artifacts ต้องใช้ governance role
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Control Action</div>
                  <div className="mt-1 text-lg font-black text-stone-900">Start workflow ผ่าน RPC จริง</div>
                </div>
                <ToneBadge label={selectedWorkflow.type} tone="info" />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-stone-600">
                action นี้ใช้ authenticated Supabase actor ด้านบน ไม่ได้ใช้ simulation actor ด้านล่าง โดยจะเรียก `start_agent_workflow(...)`
                พร้อม metadata ของ workflow template ที่เลือกอยู่ตอนนี้
              </p>
              {liveStartHint ? (
                <div className={[
                  'mt-3 rounded-2xl px-4 py-3 text-sm',
                  canStartLiveWorkflow || canOperateLiveSession
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-amber-50 text-amber-800',
                ].join(' ')}>
                  {liveStartHint}
                </div>
              ) : null}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Site Code</div>
                  <input
                    value={liveSiteCode}
                    onChange={(event) => setLiveSiteCode(event.target.value)}
                    placeholder="BKK-HQ-01"
                    className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                  />
                </label>
                <label className="block">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Runtime Key</div>
                  <input
                    value={liveRuntimeKey}
                    onChange={(event) => setLiveRuntimeKey(event.target.value)}
                    placeholder="cp-02"
                    className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                  />
                </label>
                <label className="block">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Linked Package ID</div>
                  <input
                    value={livePackageId}
                    onChange={(event) => setLivePackageId(event.target.value)}
                    placeholder="optional package uuid"
                    className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                  />
                </label>
                <label className="block">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Linked Release Projection ID</div>
                  <input
                    value={liveReleaseProjectionId}
                    onChange={(event) => setLiveReleaseProjectionId(event.target.value)}
                    placeholder="optional release projection uuid"
                    className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                  />
                </label>
              </div>
              <div className="mt-2 text-xs text-stone-500">
                ใส่ linked package หรือ release projection เฉพาะตอนต้องเปิด workflow ที่ผูกกับ review/release context เดิม เช่น schema review packet หรือ activation follow-up
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                      onClick={startLiveWorkflow}
                  disabled={!canStartLiveWorkflow}
                  className={[
                    'rounded-full px-5 py-3 text-sm font-bold transition',
                    canStartLiveWorkflow
                      ? 'bg-stone-900 text-white hover:bg-stone-800'
                      : 'cursor-not-allowed bg-stone-200 text-stone-400',
                  ].join(' ')}
                >
                  {isStartingLiveWorkflow ? 'Starting Live Workflow...' : 'Start Live Workflow'}
                </button>
                {liveActionMessage ? <ToneBadge label={liveActionMessage.tone === 'success' ? 'live_start_ok' : liveActionMessage.tone === 'danger' ? 'live_start_failed' : 'live_start'} tone={liveActionMessage.tone === 'success' ? 'success' : liveActionMessage.tone === 'danger' ? 'danger' : 'neutral'} /> : null}
              </div>
              {liveActionMessage ? (
                <div className={[
                  'mt-4 rounded-2xl px-4 py-3 text-sm',
                  liveActionMessage.tone === 'success'
                    ? 'bg-emerald-50 text-emerald-800'
                    : liveActionMessage.tone === 'danger'
                      ? 'bg-rose-50 text-rose-800'
                      : 'bg-stone-100 text-stone-700',
                ].join(' ')}>
                  {liveActionMessage.text}
                </div>
              ) : null}
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Workflow Snapshot</div>
                {smokeWorkflowCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowSmokeValidationWorkflows((current) => !current)}
                    className="rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-stone-600 transition hover:bg-stone-200"
                  >
                    {showSmokeValidationWorkflows ? `Hide Smoke Validation (${smokeWorkflowCount})` : `Show Smoke Validation (${smokeWorkflowCount})`}
                  </button>
                ) : null}
              </div>
              {backendSnapshot.mode === 'supabase-ready' ? (
                liveWorkflowSnapshot.error ? (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                    ไม่สามารถโหลด live workflows ได้: {liveWorkflowSnapshot.error}
                  </div>
                ) : visibleLiveWorkflows.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-500">
                    {smokeWorkflowCount > 0 && !showSmokeValidationWorkflows
                      ? `ซ่อน smoke validation workflows อยู่ ${smokeWorkflowCount} รายการ`
                      : 'ยังไม่พบ live workflows ใน Supabase control plane'}
                  </div>
                ) : (
                  visibleLiveWorkflows.map((workflow) => {
                    const advancePlan = getAgentControlPlaneLiveAdvancePlan(workflow);
                    const isAdvancingThisWorkflow = advancingWorkflowId === workflow.id;
                    const workflowMessage = liveWorkflowMessages[workflow.id];
                    const isSmokeWorkflow = isSmokeValidationWorkflow(workflow);
                    const isHighlightedWorkflow = highlightedWorkflowJump?.scope === 'live' && highlightedWorkflowJump.workflowCode === workflow.workflowCode;

                    return (
                    <div
                      key={workflow.id}
                      id={createLiveWorkflowAnchorId(workflow.workflowCode)}
                      data-workflow-code={workflow.workflowCode}
                      data-runtime-key={workflow.runtimeKey ?? ''}
                      tabIndex={-1}
                      className={[
                        'rounded-2xl border bg-white px-4 py-3 outline-none transition',
                        isHighlightedWorkflow
                          ? 'border-emerald-300 ring-2 ring-emerald-200'
                          : 'border-stone-200',
                      ].join(' ')}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">{workflow.workflowCode}</div>
                          <div className="mt-1 text-sm font-black text-stone-900">{workflow.requestSummary}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {isSmokeWorkflow ? <ToneBadge label="smoke_validation" tone="neutral" /> : null}
                          <ToneBadge
                            label={workflow.workflowStatus}
                            tone={workflow.workflowStatus === 'completed' ? 'success' : workflow.workflowStatus === 'running' ? 'info' : 'warning'}
                          />
                        </div>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl bg-stone-50 px-3 py-2">
                          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Requested By</div>
                          <div className="mt-1 text-sm font-semibold text-stone-800">{workflow.requestedBy}</div>
                        </div>
                        <div className="rounded-2xl bg-stone-50 px-3 py-2">
                          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Site / Runtime</div>
                          <div className="mt-1 text-sm font-semibold text-stone-800">{workflow.siteCode ?? 'governance'} / {workflow.runtimeKey ?? '—'}</div>
                        </div>
                        <div className="rounded-2xl bg-stone-50 px-3 py-2">
                          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Artifacts</div>
                          <div className="mt-1 text-sm font-semibold text-stone-800">{workflow.artifactCount} total / {workflow.emittedArtifactCount} emitted</div>
                        </div>
                      </div>
                      <div className="mt-3 rounded-2xl bg-stone-50 px-4 py-3 text-sm text-stone-600">
                        {advancePlan ? (
                          <>
                            <span className="font-bold text-stone-900">Next Step:</span> {advancePlan.stepOrder}/{advancePlan.totalSteps} · {advancePlan.nextAgentDisplayName}
                            <span className="mt-1 block">{advancePlan.objective}</span>
                          </>
                        ) : (
                          <>
                            <span className="font-bold text-stone-900">Next Step:</span> ไม่มี step ที่ execute ต่อได้แล้ว หรือ workflow type นี้ยังไม่ map กับ local template
                          </>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        {(() => {
                          const canAdvanceWorkflow = canOperateLiveSession && advancePlan !== null && advancingWorkflowId === null;

                          return (
                        <button
                          type="button"
                          onClick={() => advanceLiveWorkflow(workflow.id)}
                          disabled={!canAdvanceWorkflow}
                          className={[
                            'rounded-full px-4 py-2 text-sm font-bold transition',
                            canAdvanceWorkflow
                              ? 'bg-sky-600 text-white hover:bg-sky-500'
                              : 'cursor-not-allowed bg-stone-200 text-stone-400',
                          ].join(' ')}
                        >
                          {isAdvancingThisWorkflow
                            ? 'Executing Live Step...'
                            : advancePlan?.isFinalStep
                              ? 'Execute Final Live Step'
                              : 'Execute Next Live Step'}
                        </button>
                          );
                        })()}
                      </div>
                      {workflowMessage ? (
                        <div className={[
                          'mt-3 rounded-2xl px-3 py-2 text-sm',
                          workflowMessage.tone === 'success'
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-rose-50 text-rose-800',
                        ].join(' ')}>
                          {workflowMessage.text}
                        </div>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {workflow.latestArtifactTypes.length > 0 ? workflow.latestArtifactTypes.map((artifactType) => (
                          <span key={artifactType} className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">
                            {artifactType}
                          </span>
                        )) : (
                          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-500">
                            no artifacts yet
                          </span>
                        )}
                      </div>
                      <div className="mt-4 grid gap-4 xl:grid-cols-3">
                        <div className="space-y-3">
                          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Runs</div>
                          {workflow.runs.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-sm text-stone-500">
                              ยังไม่มี live runs ใน workflow นี้
                            </div>
                          ) : (
                            workflow.runs.map((run) => (
                              <div key={run.id} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-sm font-black text-stone-900">
                                    #{run.runSequence} {getAgentDefinitionByKey(run.agentKey as never)?.displayName ?? run.agentKey}
                                  </div>
                                  <ToneBadge
                                    label={run.runStatus}
                                    tone={run.runStatus === 'succeeded' ? 'success' : run.runStatus === 'running' ? 'info' : run.runStatus === 'failed' ? 'danger' : 'warning'}
                                  />
                                </div>
                                <div className="mt-2 text-xs font-semibold text-stone-500">Triggered By: {run.triggeredBy}</div>
                                <p className="mt-2 text-sm text-stone-600">{run.outputSummary ?? run.inputSummary}</p>
                                {run.errorSummary ? (
                                  <div className="mt-2 rounded-2xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                                    {run.errorSummary}
                                  </div>
                                ) : null}
                              </div>
                            ))
                          )}
                        </div>

                        <div className="space-y-3">
                          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Handoffs</div>
                          {workflow.handoffs.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-sm text-stone-500">
                              workflow นี้ยังไม่มี handoff record
                            </div>
                          ) : (
                            workflow.handoffs.map((handoff) => (
                              <div key={handoff.id} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-sm font-black text-stone-900">To {getAgentDefinitionByKey(handoff.toAgentKey as never)?.displayName ?? handoff.toAgentKey}</div>
                                  <ToneBadge
                                    label={handoff.handoffStatus}
                                    tone={handoff.handoffStatus === 'accepted' ? 'success' : handoff.handoffStatus === 'declined' ? 'danger' : 'warning'}
                                  />
                                </div>
                                <p className="mt-2 text-sm text-stone-600">{handoff.handoffReason}</p>
                                <div className="mt-2 text-xs font-semibold text-stone-500">
                                  From Run: {handoff.fromRunId}{handoff.resolvedAt ? ` | Resolved ${handoff.resolvedAt}` : ''}
                                </div>
                              </div>
                            ))
                          )}
                        </div>

                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live Artifacts</div>
                            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">
                              approve/reject ได้ก่อน แล้วค่อย promote เฉพาะ approved artifact
                            </div>
                          </div>
                          {workflow.artifacts.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-sm text-stone-500">
                              workflow นี้ยังไม่มี live artifacts
                            </div>
                          ) : (
                            workflow.artifacts.map((artifact) => {
                              const eligiblePromotionTargets = getPromotionTargetsForArtifactType(artifact.artifactType as never);
                              const isPromotingThisArtifact = promotingArtifactId === artifact.id;
                              const isReviewingThisArtifact = reviewingArtifactId === artifact.id;
                              const canReviewArtifact = canOperateLiveSession
                                && !['emitted', 'superseded'].includes(artifact.artifactStatus)
                                && promotingArtifactId === null
                                && reviewingArtifactId === null;
                              const canPromoteArtifact = canOperateLiveSession
                                && artifact.artifactStatus === 'approved'
                                && promotingArtifactId === null
                                && reviewingArtifactId === null;
                              const artifactPayloadKeys = Object.keys(artifact.artifactPayload);
                              const promotionMessage = livePromotionMessages[artifact.id];
                              const reviewMessage = liveReviewMessages[artifact.id];
                              const defaultPackagePayload = buildLivePromotionPayloadDefaults(workflow, artifact, 'knowledge_package_upsert');
                              const defaultDocumentPayload = buildLivePromotionPayloadDefaults(workflow, artifact, 'knowledge_document_upsert');
                              const promotionPayloadPlaceholder = artifact.artifactType === 'review_packet'
                                ? '{"task_id":"review-task-uuid","decision":"approved","review_notes":"ready for board"}'
                                : eligiblePromotionTargets.includes('knowledge_package_upsert')
                                  ? JSON.stringify(defaultPackagePayload, null, 2)
                                  : eligiblePromotionTargets.includes('knowledge_document_upsert')
                                    ? JSON.stringify(defaultDocumentPayload, null, 2)
                                    : eligiblePromotionTargets.includes('release_projection_activation')
                                      ? '{"projection_id":"release-projection-uuid","allow_high_risk":false}'
                                      : '{"request_type":"agent_override","target_key":"dispatch-window"}';

                              return (
                                <div
                                  key={artifact.id}
                                  data-artifact-id={artifact.id}
                                  data-artifact-type={artifact.artifactType}
                                  className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <div className="text-sm font-black text-stone-900">{artifact.artifactTitle}</div>
                                      <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">{artifact.artifactType}</div>
                                    </div>
                                    <ToneBadge
                                      label={artifact.artifactStatus}
                                      tone={artifact.artifactStatus === 'emitted' ? 'success' : artifact.artifactStatus === 'approved' ? 'info' : 'warning'}
                                    />
                                  </div>
                                  <div className="mt-2 text-xs font-semibold text-stone-500">Created By: {artifact.createdBy}</div>
                                  {artifact.reviewedBy ? (
                                    <div className="mt-2 rounded-2xl bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">
                                      Reviewed By: {artifact.reviewedBy}{artifact.reviewedAt ? ` | ${artifact.reviewedAt}` : ''}
                                    </div>
                                  ) : null}
                                  {artifact.reviewNotes ? (
                                    <div className="mt-2 rounded-2xl bg-white px-3 py-2 text-xs font-semibold text-stone-700">
                                      Review Notes: {artifact.reviewNotes}
                                    </div>
                                  ) : null}
                                  {artifact.linkedEntityType && artifact.linkedEntityId ? (
                                    <div className="mt-2 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                                      Linked to: {artifact.linkedEntityType} ({artifact.linkedEntityId})
                                    </div>
                                  ) : null}
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    {artifactPayloadKeys.length > 0 ? artifactPayloadKeys.map((payloadKey) => (
                                      <span key={payloadKey} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-600">
                                        {payloadKey}
                                      </span>
                                    )) : (
                                      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-500">
                                        empty payload
                                      </span>
                                    )}
                                  </div>

                                  <label className="mt-3 block">
                                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Review Notes</div>
                                    <textarea
                                      value={liveReviewNotes[artifact.id] ?? ''}
                                      onChange={(event) => {
                                        const nextValue = event.target.value;
                                        setLiveReviewNotes((currentNotes) => ({
                                          ...currentNotes,
                                          [artifact.id]: nextValue,
                                        }));
                                      }}
                                      placeholder="approve หรือ reject พร้อม note สั้นๆ"
                                      rows={3}
                                      className="mt-2 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                                    />
                                  </label>
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => reviewLiveArtifact(artifact.id, 'approved')}
                                      disabled={!canReviewArtifact}
                                      className={[
                                        'rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] transition',
                                        canReviewArtifact
                                          ? 'bg-amber-500 text-white hover:bg-amber-400'
                                          : 'cursor-not-allowed bg-stone-200 text-stone-400',
                                      ].join(' ')}
                                    >
                                      {isReviewingThisArtifact ? 'Reviewing...' : 'Approve Live Artifact'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => reviewLiveArtifact(artifact.id, 'rejected')}
                                      disabled={!canReviewArtifact}
                                      className={[
                                        'rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] transition',
                                        canReviewArtifact
                                          ? 'bg-rose-600 text-white hover:bg-rose-500'
                                          : 'cursor-not-allowed bg-stone-200 text-stone-400',
                                      ].join(' ')}
                                    >
                                      {isReviewingThisArtifact ? 'Reviewing...' : 'Reject Live Artifact'}
                                    </button>
                                  </div>

                                  {reviewMessage ? (
                                    <div className={[
                                      'mt-3 rounded-2xl px-3 py-2 text-sm',
                                      reviewMessage.tone === 'success'
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : 'bg-rose-50 text-rose-800',
                                    ].join(' ')}>
                                      {reviewMessage.text}
                                    </div>
                                  ) : null}

                                  {eligiblePromotionTargets.length > 0 ? (
                                    <>
                                      <label className="mt-3 block">
                                        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Promotion Payload JSON</div>
                                        <textarea
                                          value={livePromotionPayloads[artifact.id] ?? ''}
                                          onChange={(event) => {
                                            const nextValue = event.target.value;
                                            setLivePromotionPayloads((currentPayloads) => ({
                                              ...currentPayloads,
                                              [artifact.id]: nextValue,
                                            }));
                                          }}
                                          placeholder={promotionPayloadPlaceholder}
                                          rows={4}
                                          className="mt-2 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-stone-400"
                                        />
                                      </label>
                                      <div className="mt-2 text-xs text-stone-500">
                                        {artifact.artifactType === 'review_packet'
                                          ? 'สำหรับ review packet ให้ส่ง task_id และ decision เป็นอย่างน้อย; review_notes และ blocking_issues จะใช้เติม review task RPC ตอน promote'
                                          : eligiblePromotionTargets.includes('knowledge_package_upsert')
                                            ? 'สำหรับ knowledge_package_candidate ถ้าปล่อย textarea ว่าง ระบบจะใช้ defaults จาก workflow/artifact metadata ให้ก่อน; แก้ JSON เพิ่มได้เมื่ออยาก override family_code, domain_type, version_label, หรือ open_review'
                                          : eligiblePromotionTargets.includes('knowledge_document_upsert')
                                            ? 'สำหรับ document_draft ถ้าปล่อย textarea ว่าง ระบบจะ derive doc_code, document_type, title, และ section_key จาก workflow step ให้ก่อน; ถ้าต้อง override section content ค่อยเติม JSON เพิ่ม'
                                          : eligiblePromotionTargets.includes('release_projection_activation')
                                            ? 'สำหรับ runtime_patch หรือ validation_report ให้ส่ง projection_id หรือผูก release_projection_id มากับ workflow; allow_high_risk ใช้ได้เฉพาะ release authority ที่มีสิทธิ์พอ'
                                          : 'payload นี้จะ merge ทับกับ artifact payload เดิมก่อนเรียก RPC จริง จึงใช้เติม field บังคับเฉพาะ target ได้'}
                                      </div>
                                      <div className="mt-3 flex flex-wrap gap-2">
                                        {eligiblePromotionTargets.map((promotionTarget) => (
                                          <button
                                            key={promotionTarget}
                                            type="button"
                                            onClick={() => promoteLiveArtifact(workflow, artifact, promotionTarget)}
                                            disabled={!canPromoteArtifact}
                                            className={[
                                              'rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] transition',
                                              canPromoteArtifact
                                                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                                : 'cursor-not-allowed bg-stone-200 text-stone-400',
                                            ].join(' ')}
                                          >
                                            {isPromotingThisArtifact ? 'Promoting...' : `Promote to ${getPromotionTargetLabel(promotionTarget)}`}
                                          </button>
                                        ))}
                                      </div>
                                    </>
                                  ) : (
                                    <div className="mt-3 rounded-2xl bg-white px-3 py-2 text-xs font-semibold text-stone-500">
                                      round-1 dispatcher ยังไม่รองรับ live target สำหรับ artifact ประเภทนี้
                                    </div>
                                  )}

                                  {promotionMessage ? (
                                    <div className={[
                                      'mt-3 rounded-2xl px-3 py-2 text-sm',
                                      promotionMessage.tone === 'success'
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : 'bg-rose-50 text-rose-800',
                                    ].join(' ')}>
                                      {promotionMessage.text}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })
                )
              ) : backendSnapshot.mode === 'supabase-auth-required' ? (
                <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  Supabase config พร้อมแล้ว แต่ยังไม่มี session จึงยังโหลด live workflow list ไม่ได้
                </div>
              ) : backendSnapshot.mode === 'supabase-error' ? (
                <div className="rounded-2xl border border-dashed border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  backend probe มีปัญหา จึงยังไม่แสดง live workflow list ในรอบนี้
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-500">
                  ใช้ local simulator เป็นหลักอยู่ ถ้าตั้ง env และมี session แล้ว ส่วนนี้จะแสดง live workflows จาก Supabase control plane
                </div>
              )}
            </div>
          </div>

          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Access Reference</div>
          <h3 className="mt-2 text-2xl font-black text-stone-900">แยก live session จริงออกจาก simulation matrix</h3>

          <div className="mt-5 rounded-[1.5rem] border border-sky-200 bg-sky-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Live Session</div>
                <div className="mt-1 text-lg font-black text-stone-900">สิทธิ์จริงของ authenticated actor ตอนนี้</div>
              </div>
              <ToneBadge label={liveSessionReferenceLabel} tone={liveSessionReferenceTone} />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-stone-700">
              card นี้อ้างจาก Supabase session ด้านบนและเป็น source of truth สำหรับปุ่ม Start/Execute/Review/Promote ในส่วน live control
            </p>
            {backendSnapshot.mode === 'supabase-ready' ? (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  <StatusBadge active={canStartLiveWorkflow} label="Start Selected Site" />
                  <StatusBadge active={canOperateLiveSession} label="Advance / Review / Promote" />
                  <StatusBadge active label="Read Workflow List" />
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-700">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Authenticated Actor</div>
                    <div className="mt-2 font-semibold">{backendSnapshot.actor ?? 'unknown actor'}</div>
                  </div>
                  <div className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-700">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Selected Live Site</div>
                    <div className="mt-2 font-semibold">{selectedLiveSiteSummary}</div>
                  </div>
                </div>
                {liveStartHint ? (
                  <div className={[
                    'mt-4 rounded-2xl px-4 py-3 text-sm',
                    canStartLiveWorkflow || canOperateLiveSession
                      ? 'bg-white text-stone-700'
                      : 'bg-amber-100 text-amber-900',
                  ].join(' ')}>
                    {liveStartHint}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="mt-4 rounded-2xl bg-white px-4 py-3 text-sm text-stone-700">
                {backendSnapshot.configured
                  ? 'ยังไม่มี authenticated session จริงในรอบนี้ จึงใช้ simulation profiles ด้านล่างเป็น reference ไปก่อน'
                  : 'ยังไม่ได้ configure Supabase runtime จึงแสดง local simulation matrix เป็น policy reference เท่านั้น'}
              </div>
            )}
          </div>

          <div className="mt-5 rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Simulation Actor (reference only)</div>
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              ปุ่มด้านล่างเปลี่ยนแค่ local reference matrix นี้ ไม่ได้ sign in/sign out หรือเปลี่ยน live actor ด้านบน
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-700">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Reference Workflow</div>
                <div className="mt-2 font-semibold">{selectedWorkflow.title}</div>
              </div>
              <div className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-700">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Reference Site</div>
                <div className="mt-2 font-semibold">{referenceSiteCode}</div>
              </div>
              <div className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-700">
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Reference Requested By</div>
                <div className="mt-2 font-semibold">{referenceRequestedBy}</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {sampleAccessProfiles.map((profile) => {
                const isActive = profile.label === selectedProfileLabel;

                return (
                  <button
                    key={profile.label}
                    type="button"
                    onClick={() => setSelectedProfileLabel(profile.label)}
                    className={[
                      'rounded-full px-4 py-2 text-sm font-bold transition',
                      isActive
                        ? 'bg-stone-900 text-white'
                        : 'bg-white text-stone-600 hover:bg-stone-100',
                    ].join(' ')}
                  >
                    {profile.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusBadge active={canStartSelectedProfileReference} label="Can Start Reference Flow" />
              <StatusBadge active={canOperateSelectedProfile} label="Can Advance Agent Runs" />
              <StatusBadge active={canViewSelectedProfileReference} label="Can View Reference Workflow" />
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {sampleAccessProfiles.map((profile) => {
              const canStart = canStartAgentWorkflow(profile.claims, referenceSiteCode);
              const canOperate = canOperateAgentControlPlane(profile.claims);
              const canView = canViewAgentWorkflow(
                profile.claims,
                referenceRequestedBy,
                referenceSiteCode,
                profile.actor,
              );

              return (
                <div key={profile.label} className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                  <div className="text-base font-black text-stone-900">{profile.label}</div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <StatusBadge active={canStart} label="Start Workflow" />
                    <StatusBadge active={canOperate} label="Operate Control Plane" />
                    <StatusBadge active={canView} label="View Site Workflow" />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 rounded-[1.5rem] border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
            Control plane ใช้ route งานและเก็บ artifact ของ AI เท่านั้น ยังต้อง promote เข้า
            `knowledge_packages`, `review_tasks`, `release_projections`, หรือ phase-2 execution tables ผ่าน gate ที่ถูกต้องก่อนเสมอ
          </div>
        </section>
      </div>

      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Local Workflow Simulator</div>
            <h3 className="mt-2 text-2xl font-black text-stone-900">ลอง route งานและขยับ agent ทีละ step ได้เลย</h3>
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              simulator นี้ใช้ state ใน browser เพื่อพิสูจน์ flow ว่า workflow หนึ่งถูกเปิด, ส่งต่อ, เกิด run,
              เกิด handoff, ผ่าน human gate, และ promote artifact เข้า business entity จำลองได้จริงก่อนต่อ backend จริง
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={launchWorkflowSimulation}
              disabled={!canStartSelectedWorkflow}
              className={[
                'rounded-full px-5 py-3 text-sm font-bold transition',
                canStartSelectedWorkflow
                  ? 'bg-stone-900 text-white hover:bg-stone-800'
                  : 'cursor-not-allowed bg-stone-200 text-stone-400',
              ].join(' ')}
            >
              Start Local Workflow
            </button>
            <button
              type="button"
              onClick={resetWorkflowSimulation}
              className="rounded-full bg-stone-100 px-5 py-3 text-sm font-bold text-stone-600 transition hover:bg-stone-200"
            >
              Clear Local Workflows
            </button>
          </div>
        </div>

        {simulatedWorkflows.length === 0 ? (
          <div className="mt-6 rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 p-6 text-sm text-stone-500">
            ยังไม่มี workflow simulation เริ่มต้น เลือก actor profile และ template ด้านบน แล้วกด <strong>Start Local Workflow</strong>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            {simulatedWorkflows.map((workflow) => {
              const progress = getWorkflowProgress(controlPlaneState, workflow.id);
              const runs = getWorkflowRuns(controlPlaneState, workflow.id);
              const handoffs = getWorkflowHandoffs(controlPlaneState, workflow.id);
              const artifacts = getWorkflowArtifacts(controlPlaneState, workflow.id);
              const businessEntities = getWorkflowBusinessEntities(controlPlaneState, workflow.id);
              const canAdvanceWorkflow = canOperateSelectedProfile && workflow.workflowStatus !== 'completed';
              const isHighlightedWorkflow = highlightedWorkflowJump?.scope === 'local' && highlightedWorkflowJump.workflowCode === workflow.workflowCode;

              return (
                <article
                  key={workflow.id}
                  id={createLocalWorkflowAnchorId(workflow.workflowCode)}
                  tabIndex={-1}
                  className={[
                    'rounded-[1.75rem] border bg-stone-50 p-5 outline-none transition',
                    isHighlightedWorkflow
                      ? 'border-emerald-300 ring-2 ring-emerald-200'
                      : 'border-stone-200',
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">{workflow.workflowCode}</div>
                      <h4 className="mt-1 text-xl font-black text-stone-900">{workflow.title}</h4>
                    </div>
                    <ToneBadge
                      label={workflow.workflowStatus}
                      tone={workflow.workflowStatus === 'completed' ? 'success' : workflow.workflowStatus === 'running' ? 'info' : 'warning'}
                    />
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-2xl bg-white px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Steps</div>
                      <div className="mt-2 text-2xl font-black text-stone-900">{progress.completedSteps}/{progress.totalSteps}</div>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Artifacts</div>
                      <div className="mt-2 text-2xl font-black text-stone-900">{artifacts.length}</div>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Handoffs</div>
                      <div className="mt-2 text-2xl font-black text-stone-900">{handoffs.length}</div>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Promotions</div>
                      <div className="mt-2 text-2xl font-black text-stone-900">{businessEntities.length}</div>
                    </div>
                  </div>

                  <div className="mt-4 rounded-2xl bg-white px-4 py-3 text-sm text-stone-600">
                    <div><span className="font-bold text-stone-900">Requested By:</span> {workflow.requestedBy}</div>
                    <div className="mt-2"><span className="font-bold text-stone-900">Site:</span> {workflow.siteCode ?? 'governance / cross-site'}</div>
                    <div className="mt-2"><span className="font-bold text-stone-900">Result:</span> {workflow.resultSummary ?? 'ยังไม่ปิด workflow'}</div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => advanceWorkflowSimulation(workflow.id)}
                      disabled={!canAdvanceWorkflow}
                      className={[
                        'rounded-full px-4 py-2 text-sm font-bold transition',
                        canAdvanceWorkflow
                          ? 'bg-sky-600 text-white hover:bg-sky-500'
                          : 'cursor-not-allowed bg-stone-200 text-stone-400',
                      ].join(' ')}
                    >
                      Advance Workflow
                    </button>
                    {!canOperateSelectedProfile ? (
                      <span className="rounded-full bg-amber-100 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-700">
                        current actor start ได้ แต่ยัง operate control plane ไม่ได้
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-5 space-y-3">
                    {runs.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-500">
                        workflow นี้ยังไม่มี run ถูก execute
                      </div>
                    ) : (
                      runs.map((run) => (
                        <div key={run.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="text-sm font-black text-stone-900">#{run.runSequence} {getAgentDefinitionsByKeys([run.agentKey as never])[0]?.displayName ?? run.agentKey}</div>
                            <ToneBadge label={run.runStatus} tone={run.runStatus === 'succeeded' ? 'success' : 'warning'} />
                          </div>
                          <p className="mt-2 text-sm text-stone-600">{run.objective}</p>
                          <div className="mt-2 text-xs font-semibold text-stone-500">Output: {run.outputSummary}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="mt-5 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Artifacts</div>
                    {artifacts.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-500">
                        workflow นี้ยังไม่มี artifact ถูกสร้าง
                      </div>
                    ) : (
                      artifacts.map((artifact) => {
                        const eligiblePromotionTargets = getPromotionTargetsForArtifactType(artifact.artifactType);
                        const canApproveArtifact = canOperateSelectedProfile && artifact.artifactStatus === 'attached';
                        const canPromoteArtifact = canOperateSelectedProfile && artifact.artifactStatus === 'approved';
                        const artifactPayloadKeys = Object.keys(artifact.artifactPayload);

                        return (
                          <div key={artifact.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="text-sm font-black text-stone-900">{artifact.title}</div>
                              <ToneBadge
                                label={artifact.artifactStatus}
                                tone={artifact.artifactStatus === 'emitted' ? 'success' : artifact.artifactStatus === 'approved' ? 'info' : 'warning'}
                              />
                            </div>
                            <div className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-stone-400">{artifact.artifactType}</div>
                            <p className="mt-2 text-sm text-stone-600">{artifact.payloadSummary}</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              {artifactPayloadKeys.length > 0 ? artifactPayloadKeys.map((payloadKey) => (
                                <span key={payloadKey} className="rounded-full bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-600">
                                  {payloadKey}
                                </span>
                              )) : (
                                <span className="rounded-full bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-500">
                                  empty payload
                                </span>
                              )}
                            </div>
                            {artifactPayloadKeys.length > 0 ? (
                              <details className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3">
                                <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
                                  Artifact Payload
                                </summary>
                                <pre className="mt-3 overflow-x-auto rounded-xl bg-stone-900 p-3 text-xs leading-relaxed text-stone-100">
                                  {JSON.stringify(artifact.artifactPayload, null, 2)}
                                </pre>
                              </details>
                            ) : null}
                            {artifact.linkedEntityType !== null && artifact.linkedEntityId !== null ? (
                              <div className="mt-3 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                                Promoted to: {artifact.linkedEntityType} ({artifact.linkedEntityId})
                              </div>
                            ) : null}
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => approveArtifactForSimulation(artifact.id)}
                                disabled={!canApproveArtifact}
                                className={[
                                  'rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] transition',
                                  canApproveArtifact
                                    ? 'bg-amber-500 text-white hover:bg-amber-400'
                                    : 'cursor-not-allowed bg-stone-200 text-stone-400',
                                ].join(' ')}
                              >
                                Approve Artifact
                              </button>

                              {eligiblePromotionTargets.map((promotionTarget) => (
                                <button
                                  key={promotionTarget}
                                  type="button"
                                  onClick={() => promoteArtifactForSimulation(artifact.id, promotionTarget)}
                                  disabled={!canPromoteArtifact}
                                  className={[
                                    'rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] transition',
                                    canPromoteArtifact
                                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                      : 'cursor-not-allowed bg-stone-200 text-stone-400',
                                  ].join(' ')}
                                >
                                  Promote to {getPromotionTargetLabel(promotionTarget)}
                                </button>
                              ))}

                              {eligiblePromotionTargets.length === 0 ? (
                                <span className="rounded-full bg-stone-100 px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
                                  round-1 dispatcher ยังไม่รองรับ target นี้
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="mt-5 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Promoted Business Entities</div>
                    {businessEntities.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-500">
                        workflow นี้ยังไม่มี business entity ที่ถูก emit จาก artifact
                      </div>
                    ) : (
                      businessEntities.map((entity) => (
                        <div key={entity.id} className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">{entity.entityType}</div>
                              <div className="mt-1 text-sm font-black text-emerald-950">{entity.entityCode}</div>
                            </div>
                            <ToneBadge label={entity.status} tone="success" />
                          </div>
                          <div className="mt-2 text-sm text-emerald-900">{entity.title}</div>
                          <div className="mt-2 text-xs font-semibold text-emerald-800">Source Artifact: {entity.sourceArtifactId}</div>
                        </div>
                      ))
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Agent Registry</div>
            <h3 className="mt-2 text-2xl font-black text-stone-900">specialist agents ที่ระบบรู้จัก</h3>
          </div>
        </div>

        <div className="mt-6 grid gap-4 xl:grid-cols-2">
          {AGENT_DEFINITIONS.map((agent) => {
            const handoffTargets = getAgentDefinitionsByKeys(agent.handoffTargets);

            return (
              <article key={agent.key} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">{agent.responsibilityScope}</div>
                    <h4 className="mt-1 text-xl font-black text-stone-900">{agent.displayName}</h4>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge active={agent.usesPromptPackage} label="Prompt Bound" />
                    <StatusBadge active={agent.requiresHumanReview} label="Human Gate" />
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-stone-600">{agent.summary}</p>

                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Primary Outputs</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {agent.primaryOutputs.map((output) => (
                        <span key={output} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-600">
                          {output}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Handoff Targets</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {handoffTargets.map((target) => (
                        <span key={target.key} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-600">
                          {target.displayName}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8">
        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">RPC Registry</div>
        <h3 className="mt-2 text-2xl font-black text-stone-900">control-plane entry points ที่เขียนโค้ดต่อได้ทันที</h3>

        <div className="mt-6 grid gap-4 xl:grid-cols-2">
          {AGENT_CONTROL_PLANE_RPCS.map((rpc) => (
            <article key={rpc.name} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
              <div className="text-lg font-black text-stone-900">{rpc.name}</div>
              <p className="mt-2 text-sm text-stone-600">{rpc.purpose}</p>
              <div className="mt-4 rounded-2xl bg-white px-4 py-3 text-sm text-stone-600">
                <div><span className="font-bold text-stone-900">Actor:</span> {rpc.actor}</div>
                <div className="mt-2"><span className="font-bold text-stone-900">Guard:</span> {rpc.guard}</div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}