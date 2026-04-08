export type AgentControlPlaneWorkflowJumpScope = 'local' | 'live';

export interface AgentControlPlaneWorkflowJump {
  scope: AgentControlPlaneWorkflowJumpScope;
  workflowCode: string;
}

const AGENT_CONTROL_PLANE_PENDING_JUMP_KEY = 'thai-curry-agent-control-plane-pending-jump';

function canUseSessionStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';
}

function normalizeWorkflowJump(value: unknown): AgentControlPlaneWorkflowJump | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Partial<AgentControlPlaneWorkflowJump>;
  if ((candidate.scope !== 'local' && candidate.scope !== 'live') || typeof candidate.workflowCode !== 'string') {
    return null;
  }

  const workflowCode = candidate.workflowCode.trim();
  if (workflowCode.length === 0) {
    return null;
  }

  return {
    scope: candidate.scope,
    workflowCode,
  };
}

export function loadPendingAgentControlPlaneWorkflowJump(): AgentControlPlaneWorkflowJump | null {
  if (!canUseSessionStorage()) {
    return null;
  }

  try {
    return normalizeWorkflowJump(JSON.parse(window.sessionStorage.getItem(AGENT_CONTROL_PLANE_PENDING_JUMP_KEY) ?? 'null') as unknown);
  } catch {
    return null;
  }
}

export function persistPendingAgentControlPlaneWorkflowJump(jump: AgentControlPlaneWorkflowJump): void {
  if (!canUseSessionStorage()) {
    return;
  }

  window.sessionStorage.setItem(AGENT_CONTROL_PLANE_PENDING_JUMP_KEY, JSON.stringify(jump));
}

export function clearPendingAgentControlPlaneWorkflowJump(): void {
  if (!canUseSessionStorage()) {
    return;
  }

  window.sessionStorage.removeItem(AGENT_CONTROL_PLANE_PENDING_JUMP_KEY);
}