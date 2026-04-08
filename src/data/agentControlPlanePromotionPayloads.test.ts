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

  it('builds DS-01 package defaults from nested payload and provenance summary', () => {
    const payload = buildDefaultAgentPromotionPayload({
      promotionTarget: 'knowledge_package_upsert',
      artifactType: 'knowledge_package_candidate',
      artifactTitle: 'Knowledge Curator · knowledge_package_candidate',
      artifactPayload: {
        source: 'ds01_intake_tab_live_seed',
        runtime_key: 'ds01-intake-live',
        source_provenance: {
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
        },
        knowledge_package_payload: {
          family_code: 'PF-GAENG-MASSAMAN',
          domain_type: 'menu_family',
          package_version: 'KP-GAENG-MASSAMAN-2026.04-R1',
          package_title: 'Gaeng Massaman Draft Knowledge Package',
          objective: 'Convert DS-01 dossier into governed package scaffolds',
          open_review: true,
        },
      },
      createdBy: 'curator@thai-curry.local',
      createdAt: '2026-04-06T01:00:00.000Z',
      workflowCode: 'AWF-20260406-000777',
      workflowRequestSummary: 'DS-01 Intake · Gaeng Massaman Draft Knowledge Package',
    });

    expect(payload).toEqual({
      family_code: 'PF-GAENG-MASSAMAN',
      canonical_name: 'Gaeng Massaman',
      domain_type: 'menu_family',
      version_label: '2026.04-R1',
      title: 'Gaeng Massaman Draft Knowledge Package',
      objective: 'Convert DS-01 dossier into governed package scaffolds',
      source_channel: 'ai_generated',
      risk_level: 'low',
      change_summary: 'Promoted from AWF-20260406-000777 | source source gaeng-massaman.pdf, pdf, embedded OCR 78.2%, quality review',
      created_by: 'curator@thai-curry.local',
      human_owner: 'curator@thai-curry.local',
      open_review: true,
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

  it('builds DS-01 document defaults with carried provenance metadata', () => {
    const payload = buildDefaultAgentPromotionPayload({
      promotionTarget: 'knowledge_document_upsert',
      artifactType: 'document_draft',
      artifactTitle: 'Knowledge Curator · document_draft',
      artifactPayload: {
        source: 'ds01_intake_tab_live_seed',
        doc_code: 'PK02',
        section_key: 'process_validation',
        source_provenance: {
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
        },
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
      createdBy: 'curator@thai-curry.local',
      createdAt: '2026-04-06T01:00:00.000Z',
      workflowRequestSummary: 'DS-01 Intake · Gaeng Massaman Draft Knowledge Package',
    });

    expect(payload).toEqual({
      doc_code: 'PK02',
      document_type: 'process',
      title: 'Gaeng Massaman Process / Validation Draft',
      section_key: 'process_validation',
      section_heading: 'Process flow and thermal path',
      source_uri: 'drive://gaeng-massaman.pdf',
      metadata: {
        family_code: 'PF-GAENG-MASSAMAN',
        package_version: 'KP-GAENG-MASSAMAN-2026.04-R1',
        projection_scope: 'reference_only',
        source_provenance: {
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
        },
      },
    });
  });
});