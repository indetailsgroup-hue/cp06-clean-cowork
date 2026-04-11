import { describe, expect, it } from 'vitest';
import {
  createEmptyDigitalLabelsLiveSnapshot,
  loadDigitalLabelsBackendSnapshot,
  loadDigitalLabelsLiveSnapshot,
  setDigitalLabelStatus,
  type DigitalLabelsLiveQueries,
  type DigitalLabelsProbeClient,
  type DigitalLabelsRpcClient,
} from './digitalLabelsBackend';

function createProbeClient(options: {
  hasSession?: boolean;
  sessionError?: string | null;
  labelCount?: number;
  countError?: string | null;
  appMetadata?: Record<string, unknown> | null;
} = {}): DigitalLabelsProbeClient {
  return {
    auth: {
      async getSession() {
        return {
          data: {
            session: options.hasSession === false
              ? null
              : {
                user: {
                  email: 'qa.release@thai-curry.local',
                  app_metadata: options.appMetadata ?? null,
                },
              },
          },
          error: options.sessionError ? { message: options.sessionError } : null,
        };
      },
    },
    from() {
      return {
        async select() {
          if (options.countError) {
            return {
              count: null,
              error: { message: options.countError },
            };
          }

          return {
            count: options.labelCount ?? 5,
            error: null,
          };
        },
      };
    },
  };
}

function createLiveQueries(options: {
  labels?: Awaited<ReturnType<DigitalLabelsLiveQueries['fetchLabels']>>['data'];
  relatedLabels?: Awaited<ReturnType<NonNullable<DigitalLabelsLiveQueries['fetchLabelsByMenuLocales']>>>['data'];
  activeReleaseProjectionIds?: string[];
  error?: string | null;
} = {}): DigitalLabelsLiveQueries {
  return {
    async fetchLabels() {
      return {
        data: options.labels ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchLabelsByMenuLocales(menuKeys, locales) {
      return {
        data: (options.relatedLabels ?? []).filter((label) => menuKeys.includes(label.menu_key) && locales.includes(label.locale)),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchActiveReleaseProjectionIds(releaseProjectionIds) {
      return {
        data: (options.activeReleaseProjectionIds ?? [])
          .filter((releaseProjectionId) => releaseProjectionIds.includes(releaseProjectionId))
          .map((id) => ({ id })),
        error: options.error ? { message: options.error } : null,
      };
    },
  };
}

function createRpcClient(options: { responseId?: string | null; rpcError?: string | null } = {}): DigitalLabelsRpcClient {
  return {
    async rpc() {
      if (options.rpcError) {
        return {
          data: null,
          error: { message: options.rpcError },
        };
      }

      return {
        data: options.responseId ?? 'label-999',
        error: null,
      };
    },
  };
}

describe('digitalLabelsBackend', () => {
  it('returns local-only mode when Supabase runtime is not configured', async () => {
    const result = await loadDigitalLabelsBackendSnapshot({
      config: { url: null, anonKey: null, configured: false },
      client: null,
    });

    expect(result.mode).toBe('local-only');
    expect(result.configured).toBe(false);
  });

  it('returns a ready backend snapshot with claims and visible counts', async () => {
    const result = await loadDigitalLabelsBackendSnapshot({
      config: { url: 'https://demo.supabase.co', anonKey: 'anon-key', configured: true },
      client: createProbeClient({
        labelCount: 8,
        appMetadata: {
          roles: ['qa_release'],
          workspace_audiences: ['central'],
          market_scopes: ['th'],
        },
      }),
    });

    expect(result.mode).toBe('supabase-ready');
    expect(result.actor).toBe('qa.release@thai-curry.local');
    expect(result.liveClaims.roles).toEqual(['qa_release']);
    expect(result.liveLabelCount).toBe(8);
  });

  it('maps live digital label rows into frontend summaries', async () => {
    const result = await loadDigitalLabelsLiveSnapshot({
      queries: createLiveQueries({
        activeReleaseProjectionIds: ['projection-1'],
        labels: [
          {
            id: 'label-1',
            label_code: 'LBL-TH-001',
            package_id: 'package-1',
            release_projection_id: 'projection-1',
            menu_key: 'gaeng-kiew-wan',
            locale: 'th',
            label_type: 'customer_menu_flag',
            label_status: 'released',
            payload_json: {
              title: 'แกงเขียวหวานไก่',
              allergen_statement: 'soy possible',
              qr_url: 'https://example.com/label.pdf',
            },
            artifact_uri: 'https://example.com/artifact.pdf',
            checksum_sha256: 'abc123',
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-08T00:00:00Z',
            released_at: '2026-04-08T01:00:00Z',
            superseded_by_label_id: null,
            created_at: '2026-04-08T00:00:00Z',
            updated_at: '2026-04-08T01:00:00Z',
          },
        ],
      }),
    });

    expect(result.error).toBeNull();
    expect(result.labels[0]).toMatchObject({
      labelCode: 'LBL-TH-001',
      menuKey: 'gaeng-kiew-wan',
      labelStatus: 'released',
      artifactUri: 'https://example.com/artifact.pdf',
      hasActiveReleaseProjection: true,
    });
  });

  it('marks linked release projections inactive when they are not currently active', async () => {
    const result = await loadDigitalLabelsLiveSnapshot({
      queries: createLiveQueries({
        activeReleaseProjectionIds: [],
        labels: [
          {
            id: 'label-2',
            label_code: 'LBL-TH-002',
            package_id: 'package-2',
            release_projection_id: 'projection-2',
            menu_key: 'massaman-gai',
            locale: 'th',
            label_type: 'customer_menu_flag',
            label_status: 'approved',
            payload_json: {},
            artifact_uri: null,
            checksum_sha256: null,
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-08T00:00:00Z',
            released_at: null,
            superseded_by_label_id: null,
            created_at: '2026-04-08T00:00:00Z',
            updated_at: '2026-04-08T01:00:00Z',
          },
        ],
      }),
    });

    expect(result.labels[0]).toMatchObject({
      releaseProjectionId: 'projection-2',
      hasActiveReleaseProjection: false,
    });
  });

  it('hydrates only runtime-valid superseding candidates outside the first visible page', async () => {
    const result = await loadDigitalLabelsLiveSnapshot({
      queries: createLiveQueries({
        labels: [
          {
            id: 'label-3',
            label_code: 'LBL-TH-003',
            package_id: 'package-3',
            release_projection_id: 'projection-3',
            menu_key: 'gaeng-phed-neua',
            locale: 'th',
            label_type: 'customer_menu_flag',
            label_status: 'released',
            payload_json: {},
            artifact_uri: null,
            checksum_sha256: null,
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-08T00:00:00Z',
            released_at: '2026-04-08T01:00:00Z',
            superseded_by_label_id: null,
            created_at: '2026-04-08T00:00:00Z',
            updated_at: '2026-04-08T01:00:00Z',
          },
        ],
        relatedLabels: [
          {
            id: 'label-9',
            label_code: 'LBL-TH-009',
            package_id: 'package-9',
            release_projection_id: 'projection-9',
            menu_key: 'gaeng-phed-neua',
            locale: 'th',
            label_type: 'customer_menu_flag',
            label_status: 'approved',
            payload_json: {},
            artifact_uri: null,
            checksum_sha256: null,
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-08T00:30:00Z',
            released_at: null,
            superseded_by_label_id: null,
            created_at: '2026-04-08T00:30:00Z',
            updated_at: '2026-04-08T00:45:00Z',
          },
          {
            id: 'label-10',
            label_code: 'LBL-TH-010',
            package_id: 'package-10',
            release_projection_id: 'projection-10',
            menu_key: 'gaeng-phed-neua',
            locale: 'th',
            label_type: 'customer_menu_flag',
            label_status: 'released',
            payload_json: {},
            artifact_uri: null,
            checksum_sha256: null,
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-08T00:40:00Z',
            released_at: '2026-04-08T00:50:00Z',
            superseded_by_label_id: null,
            created_at: '2026-04-08T00:40:00Z',
            updated_at: '2026-04-08T00:50:00Z',
          },
        ],
        activeReleaseProjectionIds: ['projection-3', 'projection-10'],
      }),
    });

    expect(result.labels).toHaveLength(1);
    expect(result.supersedingCandidatesByLabelId?.['label-3']).toEqual([
      expect.objectContaining({
        id: 'label-10',
        labelCode: 'LBL-TH-010',
        labelStatus: 'released',
      }),
    ]);
  });

  it('returns an empty snapshot when no live queries are available', async () => {
    const result = await loadDigitalLabelsLiveSnapshot({ queries: null, client: null });

    expect(result.labels).toEqual(createEmptyDigitalLabelsLiveSnapshot().labels);
    expect(result.error).toBeNull();
  });

  it('uses the digital label status RPC contract for mutations', async () => {
    const calls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const result = await setDigitalLabelStatus({
      client: {
        async rpc(fn, params) {
          calls.push({ fn, params });

          return {
            data: 'label-123',
            error: null,
          };
        },
      },
      input: {
        labelId: 'label-1',
        nextStatus: 'released',
        expectedUpdatedAt: '2026-04-08T01:00:00Z',
      },
    });

    expect(result).toMatchObject({ ok: true, labelId: 'label-123' });
    expect(calls).toEqual([
      {
        fn: 'set_digital_label_status',
        params: {
          p_label_id: 'label-1',
          p_next_status: 'released',
          p_superseded_by_label_id: null,
          p_expected_updated_at: '2026-04-08T01:00:00Z',
        },
      },
    ]);
  });

  it('maps stale digital label conflicts to a reselect message', async () => {
    const result = await setDigitalLabelStatus({
      client: createRpcClient({ rpcError: 'stale digital label status update' }),
      input: {
        labelId: 'label-1',
        currentStatus: 'approved',
        nextStatus: 'released',
        expectedUpdatedAt: '2026-04-08T01:00:00Z',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      labelId: null,
      message: 'Live digital label state changed after refresh. Reload the current status before submitting.',
    });
  });

  it('rejects no-op digital label transitions before calling the RPC', async () => {
    let rpcCallCount = 0;

    const result = await setDigitalLabelStatus({
      client: {
        async rpc() {
          rpcCallCount += 1;
          return {
            data: 'label-1',
            error: null,
          };
        },
      },
      input: {
        labelId: 'label-1',
        currentStatus: 'released',
        nextStatus: 'released',
      },
    });

    expect(result.ok).toBe(false);
    expect(result.labelId).toBe('label-1');
    expect(result.message).toMatch(/อยู่ในสถานะ released อยู่แล้ว/i);
    expect(rpcCallCount).toBe(0);
  });

  it('rejects self-supersede transitions before calling the RPC', async () => {
    let rpcCallCount = 0;

    const result = await setDigitalLabelStatus({
      client: {
        async rpc() {
          rpcCallCount += 1;
          return {
            data: 'label-1',
            error: null,
          };
        },
      },
      input: {
        labelId: 'label-1',
        nextStatus: 'superseded',
        supersededByLabelId: 'label-1',
      },
    });

    expect(result.ok).toBe(false);
    expect(result.labelId).toBe('label-1');
    expect(result.message).toMatch(/ไม่สามารถ supersede ด้วยตัวเองได้/i);
    expect(rpcCallCount).toBe(0);
  });
});