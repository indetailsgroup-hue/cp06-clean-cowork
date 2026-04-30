import { resolveQuadrant } from '../config/screenQuadrants';
import type { PersonaSearchResult } from '../types/persona';

const baseStub = {
  stale: false,
  degraded: false,
  raw_chunks: [],
  briefs: [
    {
      expert_id: 'atul-gawande',
      display_name: 'Atul Gawande, MD',
      theme: 'Theme 47 — Checklist Discipline & Surgical Safety',
      one_liner: 'Run every CCP gate as a hard-stop checklist; the read-back, not the reader, is what catches the miss.',
      credential_tier: 'A',
      confidence_overall: 'High',
      source_count: 14,
      top_quotes: [
        'We have the knowledge. The checklist is just the discipline to use it.',
        'Under conditions of complexity, not only are checklists a help, they are required for success.',
      ],
      rrule_hint: 'R-02',
    },
    {
      expert_id: 'robert-l-shewfelt',
      display_name: 'Robert L. Shewfelt, PhD',
      theme: 'Theme 11 — Sensory Quality & Postharvest Loss',
      one_liner: 'Sensory drift starts before the lab notices it — pH and Brix should be sampled at the gate, not the audit.',
      credential_tier: 'A',
      confidence_overall: 'High',
      source_count: 9,
      top_quotes: [
        'Quality is what the consumer perceives, not what the QC sheet records.',
      ],
      rrule_hint: 'R-02',
    },
    {
      expert_id: 'donella-meadows',
      display_name: 'Donella Meadows',
      theme: 'Theme 50 — Systems Leverage & Dynamic Behavior',
      one_liner: 'Your CCP gate is a delay-and-feedback loop. Tighten the feedback first; the delay will follow.',
      credential_tier: 'A',
      confidence_overall: 'High',
      source_count: 11,
      top_quotes: [
        'The most powerful intervention point in any system is the paradigm out of which the system arises.',
      ],
      rrule_hint: 'R-04',
    },
  ],
} as const;

export function buildStubPersonaResult(screenId: string): PersonaSearchResult {
  return {
    ...baseStub,
    resolved_quadrant: resolveQuadrant(screenId),
    resolution_source: 'screen_map',
    cached_at: new Date().toISOString(),
    briefs: baseStub.briefs.map((brief) => ({
      ...brief,
      top_quotes: [...brief.top_quotes],
    })),
    raw_chunks: [],
  };
}