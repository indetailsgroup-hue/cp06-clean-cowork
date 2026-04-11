import { describe, expect, it } from 'vitest';

import { buildKnowledgeDraftImportArtifacts } from './lib/obsidianKnowledgeDraftImport.mjs';

describe('Obsidian knowledge draft import', () => {
  it('builds a governed knowledge-draft folder from export JSON', () => {
    const importArtifacts = buildKnowledgeDraftImportArtifacts({
      generated_at: '2026-04-12T04:10:00.000Z',
      vault_root: 'obsidian-vault',
      governance: {
        export_scope: 'draft_only',
        package_status_suggestion: 'human_edited',
        runtime_authority: 'forbidden',
      },
      filters: {
        family_code: 'PF-CP-06',
        package_candidate: '2026.04-R1',
      },
      family_codes: ['PF-CP-06'],
      package_candidates: ['2026.04-R1'],
      note_counts: {
        total: 3,
        by_type: {
          atomic_note: 2,
          validation_checklist: 1,
        },
        by_risk: {
          red_zone: 1,
          high: 2,
        },
      },
      stale_note_ids: [],
      unresolved_links: [],
      notes: [
        {
          note_id: 'AN-cp06-cooling-window',
          title: 'CP-06 Cooling Window',
          file_path: '20_ATOMIC_NOTES/AN-cp06-cooling-window.md',
          note_type: 'atomic_note',
          truth_layer: 'draft',
          review_status: 'review_ready',
          risk_level: 'red_zone',
          claim_type: 'ccp',
          projection_scope: null,
          tags: ['cooling', 'ccp', 'process'],
          review_roles: ['food_science'],
          draft_doc_buckets: [],
          source_refs: ['LAB-CP06-001'],
          related_repo_docs: ['docs/MASTER_AI_PROMPT_PACKAGE_V1.json'],
          linked_note_ids: ['CK-cp06-review'],
          body: 'Cooling draft body',
        },
        {
          note_id: 'AN-cp06-label-window',
          title: 'CP-06 Dispatch Label Window',
          file_path: '20_ATOMIC_NOTES/AN-cp06-label-window.md',
          note_type: 'atomic_note',
          truth_layer: 'draft',
          review_status: 'review_ready',
          risk_level: 'high',
          claim_type: 'shelf_life',
          projection_scope: null,
          tags: ['label', 'storage', 'dispatch'],
          review_roles: ['qa_release'],
          draft_doc_buckets: ['pk03'],
          source_refs: ['QA-CP06-001'],
          related_repo_docs: ['docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md'],
          linked_note_ids: [],
          body: 'Dispatch label draft body',
        },
        {
          note_id: 'CK-cp06-review',
          title: 'CP-06 Review Checklist',
          file_path: '60_VALIDATION_CHECKLISTS/CK-cp06-review.md',
          note_type: 'validation_checklist',
          truth_layer: 'draft',
          review_status: 'unreviewed',
          risk_level: 'high',
          claim_type: null,
          projection_scope: null,
          tags: ['review', 'process'],
          review_roles: ['food_science', 'operations'],
          draft_doc_buckets: [],
          source_refs: ['INTAKE-CP06-001'],
          related_repo_docs: ['docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md'],
          linked_note_ids: [],
          body: 'Checklist body',
        },
      ],
      scientific_claim_candidates: [
        {
          note_id: 'AN-cp06-cooling-window',
          title: 'CP-06 Cooling Window',
          claim_type: 'ccp',
          risk_level: 'red_zone',
          source_refs: ['LAB-CP06-001'],
          related_repo_docs: ['docs/MASTER_AI_PROMPT_PACKAGE_V1.json'],
        },
        {
          note_id: 'AN-cp06-label-window',
          title: 'CP-06 Dispatch Label Window',
          claim_type: 'shelf_life',
          risk_level: 'high',
          source_refs: ['QA-CP06-001'],
          related_repo_docs: ['docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md'],
        },
      ],
      checklist_candidates: [
        {
          note_id: 'CK-cp06-review',
          title: 'CP-06 Review Checklist',
          review_roles: ['food_science', 'operations'],
          risk_level: 'high',
        },
      ],
      prompt_assets: [],
      warnings: [],
    }, {
      outputRootDisplay: 'docs/knowledge-drafts',
    });

    expect(importArtifacts.folderSlug).toBe('cp-06');
    expect(importArtifacts.generatedFiles).toContain('PACKAGE_OVERVIEW_TH.md');
    expect(importArtifacts.generatedFiles).toContain('SCIENTIFIC_CLAIM_CANDIDATES_TH.md');
    expect(importArtifacts.generatedFiles).toContain('PK02_PROCESS_VALIDATION_TH.md');
    expect(importArtifacts.generatedFiles).toContain('DS01_OBSIDIAN_INTAKE_NOTE_TH.md');
    expect(importArtifacts.files['PACKAGE_OVERVIEW_TH.md']).toContain('PF-CP-06');
    expect(importArtifacts.files['PACKAGE_OVERVIEW_TH.md']).toContain('Runtime authority');
    expect(importArtifacts.files['PACKAGE_OVERVIEW_TH.md']).toContain('`forbidden`');
    expect(importArtifacts.files['PACKAGE_OVERVIEW_TH.md']).toContain('scaffold assignment source: manual=1, inferred=2');
    expect(importArtifacts.files['OBSIDIAN_NOTE_INVENTORY_TH.md']).toContain('Cooling draft body');
    expect(importArtifacts.files['SCIENTIFIC_CLAIM_CANDIDATES_TH.md']).toContain('CP-06 Cooling Window');
    expect(importArtifacts.files['REVIEW_CHECKLIST_CANDIDATES_TH.md']).toContain('food_science');
    expect(importArtifacts.files['PK02_PROCESS_VALIDATION_TH.md']).toContain('CP-06 Cooling Window');
    expect(importArtifacts.files['PK03_PACKAGING_CONTEXT_TH.md']).toContain('CP-06 Dispatch Label Window');
    expect(importArtifacts.files['DS01_OBSIDIAN_INTAKE_NOTE_TH.md']).toContain('PK02');
    expect(importArtifacts.files['DS01_OBSIDIAN_INTAKE_NOTE_TH.md']).toContain('| AN-cp06-cooling-window | atomic_note | `PK02` | `inferred` | review_ready | red_zone |');
    expect(importArtifacts.files['DS01_OBSIDIAN_INTAKE_NOTE_TH.md']).toContain('| AN-cp06-label-window | atomic_note | `PK03` | `manual` | review_ready | high |');
    expect(importArtifacts.manifest.scaffold_assignments['AN-cp06-cooling-window']).toContain('pk02');
    expect(importArtifacts.manifest.scaffold_assignments['AN-cp06-label-window']).toEqual(['pk03']);
    expect(importArtifacts.manifest.scaffold_assignment_sources['AN-cp06-label-window']).toBe('manual');
  });
});