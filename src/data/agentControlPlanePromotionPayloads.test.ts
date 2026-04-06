import { describe, expect, it } from 'vitest';
import { buildDefaultAgentPromotionPayload } from './agentControlPlanePromotionPayloads';

describe('agentControlPlanePromotionPayloads', () => {
  it('builds workflow-derived defaults for knowledge package promotion', () => {
    const payload = buildDefaultAgentPromotionPayload({
      promotionTarget: 'knowledge_package_upsert',
      artifactType: 'knowledge_package_candidate',
      artifactTitle: 'Knowledge Curator · knowledge_package_candidate',
      artifactPayload: {
        workflow_code: 'AWF-20260405-000321',
        request_summary: 'Align CP-02 prompt package with governance layer',
        runtime_key: 'cp-02',
        requested_by: 'curator@thai-curry.local',
      },
      createdBy: 'curator@thai-curry.local',
      createdAt: '2026-04-05T01:00:00.000Z',
    });

    expect(payload).toEqual({
      family_code: 'PF-CP-02',
      canonical_name: 'CP-02',
      domain_type: 'curry_paste',
      version_label: '2026.04-000321',
      title: 'Align CP-02 prompt package with governance layer',
      objective: 'Align CP-02 prompt package with governance layer',
      source_channel: 'ai_generated',
      risk_level: 'low',
      change_summary: 'Promoted from AWF-20260405-000321',
      created_by: 'curator@thai-curry.local',
      human_owner: 'curator@thai-curry.local',
      open_review: false,
    });
  });

  it('builds workflow-derived defaults for knowledge document promotion', () => {
    const payload = buildDefaultAgentPromotionPayload({
      promotionTarget: 'knowledge_document_upsert',
      artifactType: 'document_draft',
      artifactTitle: 'Knowledge Curator · document_draft',
      artifactPayload: {
        agent_key: 'knowledge_curator',
        step_order: 2,
        objective: 'เขียน draft document ชุดแรกสำหรับ governance/reference layer',
      },
      createdBy: 'curator@thai-curry.local',
      createdAt: '2026-04-05T01:00:00.000Z',
      workflowRequestSummary: 'Align CP-02 prompt package with governance layer',
    });

    expect(payload).toEqual({
      doc_code: 'PK02',
      document_type: 'process',
      title: 'Align CP-02 prompt package with governance layer',
      section_key: 'step_02',
      section_heading: 'เขียน draft document ชุดแรกสำหรับ governance/reference layer',
    });
  });
});