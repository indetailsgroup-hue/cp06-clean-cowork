import { describe, expect, it } from 'vitest';
import {
  AGENT_CONTROL_PLANE_RPCS,
  AGENT_DEFINITIONS,
  AGENT_WORKFLOW_TEMPLATES,
  buildAgentWorkflowLaneLabel,
  getAgentDefinitionByKey,
  getAgentDefinitionsByKeys,
  getPromotionTargetEntityType,
  getPromotionTargetLabel,
  getPromotionTargetsForArtifactType,
  getAgentRegistryStats,
  getWorkflowTemplateByType,
  inferAgentArtifactTypeFromOutput,
} from './agentOrchestration';

describe('agentOrchestration', () => {
  it('exposes the seeded agent registry and resolves handoff targets in order', () => {
    const agents = getAgentDefinitionsByKeys(['knowledge_curator', 'food_science_reviewer', 'release_qa_reviewer']);

    expect(AGENT_DEFINITIONS).toHaveLength(7);
    expect(agents.map((agent) => agent.key)).toEqual([
      'knowledge_curator',
      'food_science_reviewer',
      'release_qa_reviewer',
    ]);
  });

  it('builds workflow labels from the registered agent display names', () => {
    const template = getWorkflowTemplateByType('schema_change_request');

    expect(template).toBeDefined();
    expect(buildAgentWorkflowLaneLabel(template!)).toContain('System Orchestrator');
    expect(buildAgentWorkflowLaneLabel(template!)).toContain('Schema Orchestrator');
  });

  it('keeps workflow templates and RPC registry aligned to the control-plane design', () => {
    const stats = getAgentRegistryStats();

    expect(stats).toEqual({
      agentCount: 7,
      workflowTemplateCount: 4,
      rpcCount: 11,
      promptBoundAgentCount: 7,
    });

    expect(getAgentDefinitionByKey('runtime_playbook_builder')?.primaryOutputs).toContain('runtime_patch');
    expect(getAgentDefinitionByKey('knowledge_curator')?.primaryOutputs).toContain('knowledge_package_candidate');
    expect(getAgentDefinitionByKey('knowledge_curator')?.primaryOutputs).toContain('document_draft');
    expect(AGENT_WORKFLOW_TEMPLATES[0]?.linkedTables).toContain('agent_workflows');
    expect(AGENT_WORKFLOW_TEMPLATES[0]?.linkedTables).toContain('knowledge_documents');
    expect(AGENT_WORKFLOW_TEMPLATES[0]?.steps[0]?.output).toBe('knowledge_package_candidate');
    expect(AGENT_WORKFLOW_TEMPLATES[0]?.steps[1]?.output).toBe('document_draft');
    expect(AGENT_WORKFLOW_TEMPLATES[0]?.steps).toHaveLength(5);
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('queue_agent_run');
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('review_agent_artifact');
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('promote_agent_artifact_to_business_entity');
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('promote_agent_artifact_to_knowledge_package');
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('promote_agent_artifact_to_review_task_decision');
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('promote_agent_artifact_to_knowledge_document');
    expect(AGENT_CONTROL_PLANE_RPCS.map((rpc) => rpc.name)).toContain('promote_agent_artifact_to_release_projection_activation');
    expect(getPromotionTargetsForArtifactType('knowledge_package_candidate')).toEqual(['knowledge_package_upsert']);
    expect(getPromotionTargetsForArtifactType('document_draft')).toEqual(['knowledge_document_upsert']);
    expect(getPromotionTargetsForArtifactType('review_packet')).toEqual(['review_task_decision_submit']);
    expect(getPromotionTargetsForArtifactType('runtime_patch')).toEqual(['release_projection_activation']);
    expect(getPromotionTargetsForArtifactType('validation_report')).toEqual(['release_projection_activation']);
    expect(getPromotionTargetsForArtifactType('override_packet')).toEqual(['operational_override_request_request']);
    expect(getPromotionTargetLabel('knowledge_package_upsert')).toBe('Knowledge Package Upsert');
    expect(getPromotionTargetEntityType('knowledge_package_upsert')).toBe('knowledge_package');
    expect(getPromotionTargetLabel('review_task_decision_submit')).toBe('Review Task Decision');
    expect(getPromotionTargetEntityType('review_task_decision_submit')).toBe('review_task');
    expect(getPromotionTargetLabel('knowledge_document_upsert')).toBe('Knowledge Document Upsert');
    expect(getPromotionTargetEntityType('knowledge_document_upsert')).toBe('knowledge_document');
    expect(getPromotionTargetLabel('release_projection_activation')).toBe('Release Projection Activation');
    expect(getPromotionTargetEntityType('release_projection_activation')).toBe('release_projection');
    expect(getPromotionTargetLabel('dispatch_handover_event_record')).toBe('Dispatch Handover Event');
    expect(getPromotionTargetEntityType('training_verification_record')).toBe('training_verification');
    expect(inferAgentArtifactTypeFromOutput('knowledge_package_candidate')).toBe('knowledge_package_candidate');
    expect(inferAgentArtifactTypeFromOutput('fact_drift_report')).toBe('fact_drift_report');
    expect(inferAgentArtifactTypeFromOutput('finding_report')).toBe('finding_report');
    expect(inferAgentArtifactTypeFromOutput('validation_report')).toBe('validation_report');
    expect(inferAgentArtifactTypeFromOutput('document_draft')).toBe('document_draft');
    expect(inferAgentArtifactTypeFromOutput('prompt_diff + integration_note')).toBe('prompt_diff');
  });
});