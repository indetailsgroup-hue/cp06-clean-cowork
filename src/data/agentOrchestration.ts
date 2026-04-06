export const agentKeys = [
  'system_orchestrator',
  'knowledge_curator',
  'food_science_reviewer',
  'schema_orchestrator',
  'runtime_playbook_builder',
  'franchise_execution_designer',
  'release_qa_reviewer',
] as const;

export type AgentKey = typeof agentKeys[number];

export const agentWorkflowStatuses = [
  'draft',
  'queued',
  'running',
  'awaiting_human_input',
  'awaiting_review',
  'completed',
  'failed',
  'cancelled',
  'archived',
] as const;

export type AgentWorkflowStatus = typeof agentWorkflowStatuses[number];

export const agentRunStatuses = [
  'queued',
  'running',
  'blocked',
  'awaiting_human_input',
  'awaiting_review',
  'succeeded',
  'failed',
  'cancelled',
] as const;

export type AgentRunStatus = typeof agentRunStatuses[number];

export const agentHandoffStatuses = [
  'proposed',
  'accepted',
  'declined',
  'superseded',
  'expired',
] as const;

export type AgentHandoffStatus = typeof agentHandoffStatuses[number];

export const agentArtifactStatuses = [
  'proposed',
  'attached',
  'approved',
  'rejected',
  'superseded',
  'emitted',
] as const;

export type AgentArtifactStatus = typeof agentArtifactStatuses[number];

export const agentArtifactTypes = [
  'document_draft',
  'fact_drift_report',
  'finding_report',
  'knowledge_package_candidate',
  'review_packet',
  'runtime_patch',
  'sql_migration',
  'validation_report',
  'override_packet',
  'training_packet',
  'handover_report',
  'prompt_diff',
  'other',
] as const;

export type AgentArtifactType = typeof agentArtifactTypes[number];

export const agentArtifactPromotionTargets = [
  'knowledge_package_upsert',
  'review_task_decision_submit',
  'knowledge_document_upsert',
  'release_projection_activation',
  'operational_override_request_request',
  'training_verification_record',
  'dispatch_handover_event_record',
] as const;

export type AgentArtifactPromotionTarget = typeof agentArtifactPromotionTargets[number];

const artifactPromotionTargetsByArtifactType: Partial<Record<AgentArtifactType, readonly AgentArtifactPromotionTarget[]>> = {
  knowledge_package_candidate: ['knowledge_package_upsert'],
  document_draft: ['knowledge_document_upsert'],
  review_packet: ['review_task_decision_submit'],
  runtime_patch: ['release_projection_activation'],
  validation_report: ['release_projection_activation'],
  override_packet: ['operational_override_request_request'],
  training_packet: ['training_verification_record'],
  handover_report: ['dispatch_handover_event_record'],
};

const artifactPromotionTargetLabels: Record<AgentArtifactPromotionTarget, string> = {
  knowledge_package_upsert: 'Knowledge Package Upsert',
  review_task_decision_submit: 'Review Task Decision',
  knowledge_document_upsert: 'Knowledge Document Upsert',
  release_projection_activation: 'Release Projection Activation',
  operational_override_request_request: 'Operational Override Request',
  training_verification_record: 'Training Verification',
  dispatch_handover_event_record: 'Dispatch Handover Event',
};

const artifactPromotionTargetEntityTypes: Record<AgentArtifactPromotionTarget, string> = {
  knowledge_package_upsert: 'knowledge_package',
  review_task_decision_submit: 'review_task',
  knowledge_document_upsert: 'knowledge_document',
  release_projection_activation: 'release_projection',
  operational_override_request_request: 'operational_override_request',
  training_verification_record: 'training_verification',
  dispatch_handover_event_record: 'dispatch_handover_event',
};

export type AgentWorkflowTemplateType =
  | 'prompt_package_intake'
  | 'schema_change_request'
  | 'site_incident_triage'
  | 'release_readiness_review';

export interface AgentDefinition {
  key: AgentKey;
  displayName: string;
  responsibilityScope: string;
  summary: string;
  usesPromptPackage: boolean;
  requiresHumanReview: boolean;
  handoffTargets: AgentKey[];
  primaryOutputs: string[];
}

export interface AgentWorkflowTemplateStep {
  order: number;
  agentKey: AgentKey;
  objective: string;
  output: string;
}

export interface AgentWorkflowTemplate {
  type: AgentWorkflowTemplateType;
  title: string;
  summary: string;
  linkedTables: string[];
  linkedRpcs: string[];
  promotionTargets: string[];
  steps: AgentWorkflowTemplateStep[];
}

export interface AgentControlPlaneRpc {
  name: string;
  actor: string;
  purpose: string;
  guard: string;
}

export const AGENT_DEFINITIONS: readonly AgentDefinition[] = [
  {
    key: 'system_orchestrator',
    displayName: 'System Orchestrator',
    responsibilityScope: 'workflow routing',
    summary: 'รับโจทย์กว้าง, classify งาน, และส่งต่อไป specialist agent ที่เหมาะที่สุด',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['knowledge_curator', 'food_science_reviewer', 'schema_orchestrator', 'runtime_playbook_builder', 'franchise_execution_designer', 'release_qa_reviewer'],
    primaryOutputs: ['routing_plan', 'handoff_request'],
  },
  {
    key: 'knowledge_curator',
    displayName: 'Knowledge Curator',
    responsibilityScope: 'governance docs',
    summary: 'ดูแล blueprint, prompt contract, lifecycle rules, และ boundary ระหว่าง package/review/release',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['food_science_reviewer', 'schema_orchestrator', 'release_qa_reviewer'],
    primaryOutputs: ['knowledge_package_candidate', 'document_draft', 'doc_patch', 'integration_note', 'governance_alignment'],
  },
  {
    key: 'food_science_reviewer',
    displayName: 'Food Science Reviewer',
    responsibilityScope: 'scientific review',
    summary: 'ตรวจ HACCP, FDA temp, compound accuracy, CCP/OPRP wording, และ fact drift',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['knowledge_curator', 'runtime_playbook_builder', 'release_qa_reviewer'],
    primaryOutputs: ['finding_report', 'fact_drift_report'],
  },
  {
    key: 'schema_orchestrator',
    displayName: 'Schema Orchestrator',
    responsibilityScope: 'schema / RLS / RPC',
    summary: 'ออกแบบและแก้ schema, Supabase migrations, claim helpers, RPCs, และ policy alignment',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['knowledge_curator', 'runtime_playbook_builder', 'release_qa_reviewer'],
    primaryOutputs: ['sql_migration', 'rpc_spec', 'policy_note'],
  },
  {
    key: 'runtime_playbook_builder',
    displayName: 'Runtime Playbook Builder',
    responsibilityScope: 'runtime UI and reference surfaces',
    summary: 'แก้ React runtime, AI SOP surfaces, master sauce references, และ access-control contract',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['food_science_reviewer', 'knowledge_curator', 'release_qa_reviewer'],
    primaryOutputs: ['runtime_patch', 'reference_patch', 'validation_report'],
  },
  {
    key: 'franchise_execution_designer',
    displayName: 'Franchise Execution Designer',
    responsibilityScope: 'site execution controls',
    summary: 'ดูแล override, training verification, station certification, dispatch proof, และ execution controls ระดับสาขา',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['schema_orchestrator', 'knowledge_curator', 'release_qa_reviewer'],
    primaryOutputs: ['override_packet', 'training_packet', 'execution_schema_note'],
  },
  {
    key: 'release_qa_reviewer',
    displayName: 'Release QA Reviewer',
    responsibilityScope: 'validation and release readiness',
    summary: 'ตรวจ regressions, missing tests, validation gaps, และ policy drift ก่อนถือว่าพร้อม merge/release',
    usesPromptPackage: true,
    requiresHumanReview: true,
    handoffTargets: ['knowledge_curator', 'schema_orchestrator', 'runtime_playbook_builder', 'franchise_execution_designer'],
    primaryOutputs: ['review_packet', 'validation_report', 'release_readiness_note'],
  },
];

export const AGENT_WORKFLOW_TEMPLATES: readonly AgentWorkflowTemplate[] = [
  {
    type: 'prompt_package_intake',
    title: 'Prompt Package Intake',
    summary: 'รับ prompt contract ใหม่, เช็ก governance fit, ตรวจ scientific drift, align runtime references, แล้วค่อยปิดด้วย QA review',
    linkedTables: ['agent_workflows', 'agent_runs', 'agent_artifacts', 'knowledge_packages', 'knowledge_documents', 'document_sections', 'review_tasks', 'release_projections'],
    linkedRpcs: ['start_agent_workflow', 'queue_agent_run', 'resolve_agent_handoff', 'complete_agent_run', 'register_agent_artifact', 'review_agent_artifact', 'promote_agent_artifact_to_knowledge_package', 'promote_agent_artifact_to_knowledge_document', 'promote_agent_artifact_to_release_projection_activation'],
    promotionTargets: ['Knowledge Package Upsert', 'Knowledge Document Upsert', 'AI SOP reference layer', 'Release Projection Activation'],
    steps: [
      { order: 1, agentKey: 'knowledge_curator', objective: 'เปิด package shell และ map prompt package เข้ากับ family/version ที่ถูกต้อง', output: 'knowledge_package_candidate' },
      { order: 2, agentKey: 'knowledge_curator', objective: 'เขียน draft document ชุดแรกสำหรับ governance/reference layer', output: 'document_draft' },
      { order: 3, agentKey: 'food_science_reviewer', objective: 'ตรวจ fact drift กับ hard constraints', output: 'fact_drift_report' },
      { order: 4, agentKey: 'runtime_playbook_builder', objective: 'แก้ reference/runtime layer ที่ low-risk', output: 'runtime_patch' },
      { order: 5, agentKey: 'release_qa_reviewer', objective: 'ตรวจ targeted validation และ release readiness', output: 'validation_report' },
    ],
  },
  {
    type: 'schema_change_request',
    title: 'Schema Change Request',
    summary: 'route งาน schema ไปหา specialist, ออก migration/RLS, แล้วตรวจ release impact ก่อน merge',
    linkedTables: ['agent_workflows', 'agent_runs', 'agent_handoffs', 'agent_artifacts', 'review_tasks'],
    linkedRpcs: ['start_agent_workflow', 'queue_agent_run', 'resolve_agent_handoff', 'complete_agent_run', 'register_agent_artifact', 'review_agent_artifact', 'promote_agent_artifact_to_review_task_decision'],
    promotionTargets: ['SQL migration', 'Review Task Decision', 'policy note'],
    steps: [
      { order: 1, agentKey: 'system_orchestrator', objective: 'classify งานและ route ไป lane ที่ถูกต้อง', output: 'routing_plan' },
      { order: 2, agentKey: 'schema_orchestrator', objective: 'ออก schema/RLS/RPC changes', output: 'sql_migration' },
      { order: 3, agentKey: 'release_qa_reviewer', objective: 'ตรวจ regression และ policy drift', output: 'review_packet' },
    ],
  },
  {
    type: 'site_incident_triage',
    title: 'Site Incident Triage',
    summary: 'ใช้กับ incident หน้างานที่อาจต้องออก override packet, dispatch reasoning, หรือ execution change ระดับ site',
    linkedTables: ['agent_workflows', 'agent_runs', 'agent_artifacts', 'operational_override_requests', 'dispatch_handover_events'],
    linkedRpcs: ['start_agent_workflow', 'queue_agent_run', 'register_agent_artifact', 'review_agent_artifact', 'promote_agent_artifact_to_business_entity'],
    promotionTargets: ['operational override request', 'dispatch handover event', 'execution schema note'],
    steps: [
      { order: 1, agentKey: 'system_orchestrator', objective: 'คัดแยกว่าเป็น override, dispatch, หรือ training/control issue', output: 'routing_plan' },
      { order: 2, agentKey: 'franchise_execution_designer', objective: 'สรุป control action สำหรับ site', output: 'override_packet' },
      { order: 3, agentKey: 'release_qa_reviewer', objective: 'ตรวจว่าการแก้ปัญหาไม่ชน standard และ release boundary', output: 'validation_report' },
    ],
  },
  {
    type: 'release_readiness_review',
    title: 'Release Readiness Review',
    summary: 'ตรวจว่าชุดเปลี่ยนแปลงพร้อม promote เข้า review/release flow หรือยัง โดยเน้น regression, policy drift, และ missing validation',
    linkedTables: ['agent_workflows', 'agent_runs', 'agent_handoffs', 'agent_artifacts', 'release_projections'],
    linkedRpcs: ['start_agent_workflow', 'queue_agent_run', 'complete_agent_run', 'register_agent_artifact', 'review_agent_artifact', 'promote_agent_artifact_to_release_projection_activation'],
    promotionTargets: ['validation report', 'Release Projection Activation', 'release readiness note'],
    steps: [
      { order: 1, agentKey: 'system_orchestrator', objective: 'รวบรวม scope ของ change set', output: 'routing_plan' },
      { order: 2, agentKey: 'release_qa_reviewer', objective: 'ตรวจ regression, tests, และ policy drift', output: 'validation_report' },
      { order: 3, agentKey: 'knowledge_curator', objective: 'ยืนยัน boundary ระหว่าง prompt / review / runtime truth', output: 'governance_alignment' },
    ],
  },
];

export const AGENT_CONTROL_PLANE_RPCS: readonly AgentControlPlaneRpc[] = [
  {
    name: 'start_agent_workflow',
    actor: 'governance roles หรือ branch_manager ของ site นั้น',
    purpose: 'เปิด workflow orchestration และผูก context กับ package/release/batch/site',
    guard: 'governance role หรือ branch_manager + site access',
  },
  {
    name: 'queue_agent_run',
    actor: 'governance roles / service',
    purpose: 'queue run ของ agent ตัวถัดไปและขยับ workflow เข้าสู่ running',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'resolve_agent_handoff',
    actor: 'governance roles / service',
    purpose: 'บันทึกการ handoff ระหว่าง agents พร้อม accept/decline status',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'complete_agent_run',
    actor: 'governance roles / service',
    purpose: 'ปิด run ด้วย output summary, error, และ optional workflow status update',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'register_agent_artifact',
    actor: 'governance roles / service',
    purpose: 'เก็บ artifact เช่น document draft, SQL patch, validation report, หรือ override packet',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'review_agent_artifact',
    actor: 'governance roles / service',
    purpose: 'approve หรือ reject artifact พร้อมเก็บ review actor/notes ก่อนเปิดทาง promotion',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'promote_agent_artifact_to_business_entity',
    actor: 'governance roles / service',
    purpose: 'promote approved override/training/handover artifacts เข้า business RPC แล้ว mark artifact เป็น emitted',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'promote_agent_artifact_to_knowledge_package',
    actor: 'governance roles / service',
    purpose: 'promote approved knowledge_package_candidate เข้า package_families/knowledge_packages แล้ว optional seed review_tasks ก่อน mark artifact เป็น emitted',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'promote_agent_artifact_to_review_task_decision',
    actor: 'governance roles / service',
    purpose: 'promote approved review_packet เข้า submit_review_task_decision(...) แล้ว mark artifact เป็น emitted',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'promote_agent_artifact_to_knowledge_document',
    actor: 'governance roles / service',
    purpose: 'promote approved document_draft เข้า knowledge_documents/document_sections แล้ว mark artifact เป็น emitted',
    guard: 'governance role เท่านั้น',
  },
  {
    name: 'promote_agent_artifact_to_release_projection_activation',
    actor: 'qa_release / executive_owner / admin / service',
    purpose: 'promote approved runtime_patch หรือ validation_report เข้า activate_release_projection(...) แล้ว mark artifact เป็น emitted',
    guard: 'release authority เท่านั้น',
  },
];

export function getAgentDefinitionByKey(agentKey: AgentKey): AgentDefinition | undefined {
  return AGENT_DEFINITIONS.find((agent) => agent.key === agentKey);
}

export function getAgentDefinitionsByKeys(agentKeysToResolve: readonly AgentKey[]): AgentDefinition[] {
  return agentKeysToResolve
    .map((agentKey) => getAgentDefinitionByKey(agentKey))
    .filter((agent): agent is AgentDefinition => agent !== undefined);
}

export function getWorkflowTemplateByType(type: AgentWorkflowTemplateType): AgentWorkflowTemplate | undefined {
  return AGENT_WORKFLOW_TEMPLATES.find((template) => template.type === type);
}

export function getPromotionTargetsForArtifactType(artifactType: AgentArtifactType): AgentArtifactPromotionTarget[] {
  return [...(artifactPromotionTargetsByArtifactType[artifactType] ?? [])];
}

export function getPromotionTargetLabel(target: AgentArtifactPromotionTarget): string {
  return artifactPromotionTargetLabels[target];
}

export function getPromotionTargetEntityType(target: AgentArtifactPromotionTarget): string {
  return artifactPromotionTargetEntityTypes[target];
}

export function inferAgentArtifactTypeFromOutput(outputSummary: string): AgentArtifactType {
  const normalizedOutput = outputSummary.toLowerCase();

  if (normalizedOutput.includes('package')) {
    return 'knowledge_package_candidate';
  }

  if (normalizedOutput.includes('document') || normalizedOutput.includes('doc_')) {
    return 'document_draft';
  }

  if (normalizedOutput.includes('finding')) {
    return 'finding_report';
  }

  if (normalizedOutput.includes('fact') || normalizedOutput.includes('drift')) {
    return 'fact_drift_report';
  }

  if (normalizedOutput.includes('sql')) {
    return 'sql_migration';
  }

  if (normalizedOutput.includes('runtime')) {
    return 'runtime_patch';
  }

  if (normalizedOutput.includes('review')) {
    return 'review_packet';
  }

  if (normalizedOutput.includes('validation')) {
    return 'validation_report';
  }

  if (normalizedOutput.includes('override')) {
    return 'override_packet';
  }

  if (normalizedOutput.includes('training')) {
    return 'training_packet';
  }

  if (normalizedOutput.includes('handover')) {
    return 'handover_report';
  }

  if (normalizedOutput.includes('prompt')) {
    return 'prompt_diff';
  }

  return 'other';
}

export function buildAgentWorkflowLaneLabel(template: AgentWorkflowTemplate): string {
  return template.steps
    .map((step) => getAgentDefinitionByKey(step.agentKey)?.displayName ?? step.agentKey)
    .join(' -> ');
}

export function getAgentRegistryStats() {
  return {
    agentCount: AGENT_DEFINITIONS.length,
    workflowTemplateCount: AGENT_WORKFLOW_TEMPLATES.length,
    rpcCount: AGENT_CONTROL_PLANE_RPCS.length,
    promptBoundAgentCount: AGENT_DEFINITIONS.filter((agent) => agent.usesPromptPackage).length,
  };
}