import { beforeEach, describe, expect, it } from 'vitest';
import {
  AGENT_CONTROL_PLANE_STORAGE_KEY,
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
} from './agentControlPlaneStore';

describe('agentControlPlaneStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('loads an empty control-plane state by default and persists workflow state to localStorage', () => {
    const emptyState = loadAgentControlPlaneState();
    expect(emptyState).toEqual(clearAgentControlPlaneState());

    const startedState = startWorkflowSimulation(emptyState, {
      workflowType: 'prompt_package_intake',
      requestedBy: 'curator@thai-curry.local',
      siteCode: 'BKK-HQ-01',
    });

    persistAgentControlPlaneState(startedState);

    expect(window.localStorage.getItem(AGENT_CONTROL_PLANE_STORAGE_KEY)).toContain('prompt_package_intake');
    expect(loadAgentControlPlaneState().workflows[0]).toMatchObject({
      workflowType: 'prompt_package_intake',
      workflowStatus: 'queued',
    });
  });

  it('simulates workflow steps by creating runs, artifacts, and handoffs until completion', () => {
    let state = startWorkflowSimulation(clearAgentControlPlaneState(), {
      workflowType: 'schema_change_request',
      requestedBy: 'architect@thai-curry.local',
      siteCode: null,
    });

    const workflowId = state.workflows[0]?.id;
    expect(workflowId).toBeDefined();

    state = simulateNextWorkflowStep(state, workflowId!, 'qa@thai-curry.local');
    expect(getWorkflowRuns(state, workflowId!)).toHaveLength(1);
    expect(getWorkflowArtifacts(state, workflowId!)).toHaveLength(1);
    expect(getWorkflowHandoffs(state, workflowId!)).toHaveLength(0);
    expect(getWorkflowArtifacts(state, workflowId!)[0]).toMatchObject({
      artifactStatus: 'attached',
    });
    expect(getWorkflowProgress(state, workflowId!)).toEqual({
      totalSteps: 3,
      completedSteps: 1,
      remainingSteps: 2,
    });

    state = simulateNextWorkflowStep(state, workflowId!, 'qa@thai-curry.local');
    expect(getWorkflowRuns(state, workflowId!)).toHaveLength(2);
    expect(getWorkflowArtifacts(state, workflowId!)).toHaveLength(2);
    expect(getWorkflowHandoffs(state, workflowId!)).toHaveLength(1);

    state = simulateNextWorkflowStep(state, workflowId!, 'qa@thai-curry.local');
    expect(getWorkflowRuns(state, workflowId!)).toHaveLength(3);
    expect(getWorkflowArtifacts(state, workflowId!)).toHaveLength(3);
    expect(getWorkflowHandoffs(state, workflowId!)).toHaveLength(2);
    expect(state.workflows[0]).toMatchObject({
      workflowStatus: 'completed',
    });
  });

  it('approves and promotes eligible artifacts into simulated business entities', () => {
    let state = startWorkflowSimulation(clearAgentControlPlaneState(), {
      workflowType: 'site_incident_triage',
      requestedBy: 'manager@thai-curry.local',
      siteCode: 'BKK-SILOM-01',
    });

    const workflowId = state.workflows[0]?.id;
    expect(workflowId).toBeDefined();

    state = simulateNextWorkflowStep(state, workflowId!, 'curator@thai-curry.local');
    state = simulateNextWorkflowStep(state, workflowId!, 'curator@thai-curry.local');

    const overrideArtifact = getWorkflowArtifacts(state, workflowId!).find((artifact) => artifact.artifactType === 'override_packet');
    expect(overrideArtifact).toBeDefined();
    expect(overrideArtifact?.artifactStatus).toBe('attached');

    state = approveArtifactSimulation(state, overrideArtifact!.id, 'qa@thai-curry.local');
    expect(getWorkflowArtifacts(state, workflowId!).find((artifact) => artifact.id === overrideArtifact!.id)).toMatchObject({
      artifactStatus: 'approved',
      approvedBy: 'qa@thai-curry.local',
    });

    state = promoteArtifactSimulation(state, overrideArtifact!.id, 'operational_override_request_request', 'qa@thai-curry.local');

    expect(getWorkflowArtifacts(state, workflowId!).find((artifact) => artifact.id === overrideArtifact!.id)).toMatchObject({
      artifactStatus: 'emitted',
      linkedEntityType: 'operational_override_request',
    });
    expect(getWorkflowBusinessEntities(state, workflowId!)).toHaveLength(1);
    expect(getWorkflowBusinessEntities(state, workflowId!)[0]).toMatchObject({
      entityType: 'operational_override_request',
      siteCode: 'BKK-SILOM-01',
      status: 'submitted',
    });
  });
});