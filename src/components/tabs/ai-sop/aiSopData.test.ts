import { describe, expect, it } from 'vitest';
import {
  FALLBACK_AI_REPLY,
  PDI_ASSETS,
  SAFETY_LIMITS,
  SOUS_VIDE_ROWS,
  buildFallbackAiSopBundle,
  findAiSopReply,
  loadAiSopReleaseSource,
  type AiSopReleaseClient,
  type AiSopReleaseRow,
} from './aiSopData';

function createReleaseClient(
  result: { data: AiSopReleaseRow | null; error: { message: string } | null },
): AiSopReleaseClient {
  const query = {
    select() {
      return query;
    },
    eq() {
      return query;
    },
    async maybeSingle() {
      return result;
    },
  };

  return {
    from() {
      return query;
    },
  };
}

describe('aiSopData', () => {
  it('returns knowledge-base answers for recognized keywords and falls back otherwise', () => {
    expect(findAiSopReply('ขอข้อมูล cp-06')).toContain('CP-06 เครื่องแกงเขียวหวาน');
    expect(findAiSopReply('ช่วยอธิบาย HACCP ให้หน่อย')).toContain('Danger Zone: 5–60°C');
    expect(findAiSopReply('ขอ sous vide protocol')).toContain('Ice Bath → core ≤ 5°C ภายใน 60 นาที');
    expect(findAiSopReply('ถามเรื่องไม่รู้จัก')).toBe(FALLBACK_AI_REPLY);
  });

  it('keeps the SOP reference tables populated', () => {
    expect(SOUS_VIDE_ROWS).toHaveLength(5);
    expect(SOUS_VIDE_ROWS.at(-1)).toMatchObject({ protein: 'กุ้ง', mechanism: 'Residue Heat only' });
    expect(SAFETY_LIMITS[0]).toMatchObject({ label: 'Aflatoxin B1' });
    expect(SAFETY_LIMITS.find((limit) => limit.label === 'Danger Zone')).toMatchObject({ value: '5–60°C' });
    expect(SAFETY_LIMITS.find((limit) => limit.label === 'Ice Bath')).toMatchObject({ value: 'Core ≤ 5°C / 60 min' });
    expect(PDI_ASSETS.at(-1)).toMatchObject({ file: 'haccp-smart-label.html' });
  });

  it('builds the fallback AI SOP bundle from local authoring data', () => {
    const bundle = buildFallbackAiSopBundle();

    expect(bundle.initialAiMessage).toContain('Claude AI');
    expect(bundle.responses['cp-06']).toContain('CP-06 เครื่องแกงเขียวหวาน');
    expect(bundle.sousVideRows).toHaveLength(5);
    expect(bundle.safetyLimits.find((limit) => limit.label === 'Danger Zone')).toMatchObject({ value: '5–60°C' });
    expect(bundle.pdiAssets.at(-1)).toMatchObject({ file: 'haccp-smart-label.html' });
  });

  it('falls back to local data when Supabase is not configured', async () => {
    const result = await loadAiSopReleaseSource(null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(result.bundle.sousVideRows).toHaveLength(5);
  });

  it('returns the active release bundle when Supabase has a valid AI SOP projection', async () => {
    const result = await loadAiSopReleaseSource(createReleaseClient({
      data: {
        id: 'ai-sop-projection-1',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: {
          initialAiMessage: 'Released AI SOP opening',
          fallbackAiReply: 'Released fallback',
          responses: {
            released: 'Released response',
          },
          sousVideRows: [
            { protein: 'ปลากะพง', temp: '63', hours: '0.75', mechanism: 'Released mechanism' },
          ],
          safetyLimits: [
            { label: 'Released Limit', value: '≤ 10' },
          ],
          pdiAssets: [
            { label: 'Released Asset', file: 'master-sop-card.html', desc: 'Released desc' },
          ],
        },
      },
      error: null,
    }));

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('ai-sop-projection-1');
    expect(result.bundle.initialAiMessage).toBe('Released AI SOP opening');
    expect(result.bundle.responses.released).toBe('Released response');
  });

  it('falls back to local data when the release snapshot is invalid or the query errors', async () => {
    const invalidSnapshot = await loadAiSopReleaseSource(createReleaseClient({
      data: {
        id: 'ai-sop-invalid',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: { hello: 'world' },
      },
      error: null,
    }));

    expect(invalidSnapshot.status).toBe('local-fallback');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadAiSopReleaseSource(createReleaseClient({
      data: null,
      error: { message: 'permission denied' },
    }));

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });
});