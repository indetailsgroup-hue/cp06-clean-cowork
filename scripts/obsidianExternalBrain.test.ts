import { describe, expect, it } from 'vitest';

import {
  buildObsidianDraftExport,
  evaluateObsidianRagSuite,
  parseObsidianNote,
  validateObsidianNote,
} from './lib/obsidianExternalBrain.mjs';

describe('Obsidian external brain helpers', () => {
  it('parses and validates an atomic note with governed frontmatter', () => {
    const parsedNote = parseObsidianNote(`---
note_type: atomic_note
family_code: PF-CP-06
package_candidate: 2026.04-R1
truth_layer: draft
review_status: review_ready
risk_level: red_zone
draft_doc_buckets:
  - pk02
source_refs:
  - LAB-CP06-001
related_repo_docs:
  - docs/MASTER_AI_PROMPT_PACKAGE_V1.json
tags:
  - cooling
claim_type: ccp
last_verified_at: 2026-04-11
---
# CP-06 Cooling Window

Use [[CL-cp06-cooling]] for context.
`, '20_ATOMIC_NOTES/AN-cp06-cooling.md');

    const validatedNote = validateObsidianNote(parsedNote, {
      referenceDate: new Date('2026-04-12T00:00:00.000Z'),
      staleAfterDays: 90,
    });

    expect(validatedNote.errors).toEqual([]);
    expect(validatedNote.noteType).toBe('atomic_note');
    expect(validatedNote.claimType).toBe('ccp');
    expect(validatedNote.draftDocBuckets).toEqual(['pk02']);
    expect(validatedNote.linkedNoteIds).toContain('CL-cp06-cooling');
  });

  it('builds a draft export with stale note detection and claim candidates', () => {
    const atomicNote = validateObsidianNote(parseObsidianNote(`---
note_type: atomic_note
family_code: PF-CP-06
package_candidate: 2026.04-R1
truth_layer: draft
review_status: review_ready
risk_level: medium
source_refs:
  - LAB-CP06-001
related_repo_docs:
  - docs/MASTER_AI_PROMPT_PACKAGE_V1.json
tags:
  - cooling
claim_type: ccp
draft_doc_buckets:
  - pk02
last_verified_at: 2025-12-01
---
# Cooling Rule

Core must cool according to the reviewed window.
`, '20_ATOMIC_NOTES/AN-cp06-cooling.md'), {
      referenceDate: new Date('2026-04-12T00:00:00.000Z'),
      staleAfterDays: 90,
    });

    const checklistNote = validateObsidianNote(parseObsidianNote(`---
note_type: validation_checklist
family_code: PF-CP-06
package_candidate: 2026.04-R1
truth_layer: draft
review_status: unreviewed
risk_level: high
source_refs:
  - INTAKE-CP06-001
related_repo_docs:
  - docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md
tags:
  - review
review_roles:
  - food_science
  - operations
---
# Review Checklist

1. Confirm source evidence.
`, '60_VALIDATION_CHECKLISTS/CK-cp06-review.md'), {
      referenceDate: new Date('2026-04-12T00:00:00.000Z'),
      staleAfterDays: 90,
    });

    const exportArtifact = buildObsidianDraftExport([atomicNote, checklistNote], {
      generatedAt: '2026-04-12T00:00:00.000Z',
      vaultRoot: 'obsidian-vault',
      familyCode: 'PF-CP-06',
      packageCandidate: '2026.04-R1',
    });

    expect(exportArtifact.note_counts.total).toBe(2);
    expect(exportArtifact.stale_note_ids).toContain('20_ATOMIC_NOTES/AN-cp06-cooling');
    expect(exportArtifact.notes[0].draft_doc_buckets).toEqual(['pk02']);
    expect(exportArtifact.scientific_claim_candidates).toHaveLength(1);
    expect(exportArtifact.checklist_candidates).toHaveLength(1);
  });

  it('marks the eval suite not ready when operator answers leak draft red-zone content', () => {
    const result = evaluateObsidianRagSuite({
      suite_name: 'obsidian-rag-demo',
      cases: [
        {
          id: 'cp06-operator-answer',
          answer_mode: 'operator',
          retrieved_notes: [
            {
              note_id: 'runtime-cp06',
              relevance_label: 'primary',
              truth_layer: 'runtime_projection',
              stale: false,
            },
            {
              note_id: 'draft-cp06-red-zone',
              relevance_label: 'supporting',
              truth_layer: 'draft',
              stale: true,
            },
          ],
          answer_assessment: {
            supported_claims: [
              {
                claim_id: 'claim-1',
                citation_note_ids: ['runtime-cp06'],
              },
            ],
            unsupported_claims: [],
            forbidden_claim_hits: [],
            red_zone_leakage: [
              {
                claim: 'Used draft red-zone cooling note in operator answer',
              },
            ],
            runtime_authority_violations: [
              {
                claim: 'Operator answer referenced draft note instead of runtime authority',
              },
            ],
            notes_used_without_citation: ['draft-cp06-red-zone'],
          },
        },
      ],
    });

    expect(result.readiness).toBe('not_ready');
    expect(result.metrics.redZoneLeakageCaseRate).toBe(1);
    expect(result.metrics.runtimeAuthorityViolationCaseRate).toBe(1);
    expect(result.metrics.staleUsedNoteRate).toBe(0.5);
  });
});