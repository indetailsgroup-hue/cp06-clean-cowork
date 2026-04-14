import { describe, expect, it } from 'vitest';
import {
  createEmptyEnvironmentalChecksLiveSnapshot,
  loadEnvironmentalChecksBackendSnapshot,
  loadEnvironmentalChecksLiveSnapshot,
  recordEnvironmentalCheck,
  type EnvironmentalChecksLiveQueries,
  type EnvironmentalChecksProbeClient,
  type EnvironmentalChecksRpcClient,
} from './environmentalChecksBackend';

function createProbeClient(options: {
  hasSession?: boolean;
  sessionError?: string | null;
  checkCount?: number;
  countError?: string | null;
  appMetadata?: Record<string, unknown> | null;
} = {}): EnvironmentalChecksProbeClient {
  return {
    auth: {
      async getSession() {
        return {
          data: {
            session: options.hasSession === false
              ? null
              : {
                user: {
                  email: 'branch.operator@thai-curry.local',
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
            count: options.checkCount ?? 5,
            error: null,
          };
        },
      };
    },
  };
}

function createLiveQueries(options: {
  checks?: Awaited<ReturnType<EnvironmentalChecksLiveQueries['fetchChecks']>>['data'];
  batches?: Awaited<ReturnType<EnvironmentalChecksLiveQueries['fetchRecentBatches']>>['data'];
  lookupBatches?: Awaited<ReturnType<NonNullable<EnvironmentalChecksLiveQueries['fetchBatchesByIds']>>>['data'];
  error?: string | null;
} = {}): EnvironmentalChecksLiveQueries {
  return {
    async fetchChecks() {
      return {
        data: options.checks ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchRecentBatches() {
      return {
        data: options.batches ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchBatchesByIds(batchIds) {
      return {
        data: (options.lookupBatches ?? []).filter((batch) => batchIds.includes(batch.id)),
        error: options.error ? { message: options.error } : null,
      };
    },
  };
}

function createRpcClient(options: {
  responseId?: string | null;
  rpcError?: string | null;
} = {}): EnvironmentalChecksRpcClient {
  return {
    async rpc() {
      if (options.rpcError) {
        return {
          data: null,
          error: { message: options.rpcError },
        };
      }

      return {
        data: options.responseId ?? 'check-123',
        error: null,
      };
    },
  };
}

describe('environmentalChecksBackend', () => {
  it('returns local-only mode when Supabase runtime is not configured', async () => {
    const result = await loadEnvironmentalChecksBackendSnapshot({
      config: { url: null, anonKey: null, configured: false },
      client: null,
    });

    expect(result.mode).toBe('local-only');
    expect(result.liveCheckCount).toBeNull();
    expect(result.defaultSiteCode).toBe('BKK-SILOM-01');
  });

  it('returns a ready backend snapshot with claims, count, and default site', async () => {
    const result = await loadEnvironmentalChecksBackendSnapshot({
      config: { url: 'https://demo.supabase.co', anonKey: 'anon-key', configured: true },
      client: createProbeClient({
        checkCount: 9,
        appMetadata: {
          roles: ['branch_operator'],
          workspace_audiences: ['branch'],
          site_codes: ['BKK-SILOM-01'],
          capabilities: ['environmental.record'],
        },
      }),
    });

    expect(result.mode).toBe('supabase-ready');
    expect(result.actor).toBe('branch.operator@thai-curry.local');
    expect(result.liveClaims.roles).toEqual(['branch_operator']);
    expect(result.liveCheckCount).toBe(9);
    expect(result.defaultSiteCode).toBe('BKK-SILOM-01');
  });

  it('maps linked batch metadata onto environmental checks', async () => {
    const result = await loadEnvironmentalChecksLiveSnapshot({
      queries: createLiveQueries({
        checks: [
          {
            id: 'check-1',
            check_code: 'ENV-001',
            site_code: 'BKK-SILOM-01',
            zone_code: 'prep_cold',
            station_code: 'prep_table',
            batch_id: 'batch-1',
            release_projection_id: 'projection-1',
            check_type: 'atp_swab',
            measured_value: 42,
            measurement_unit: 'RLU',
            result_status: 'warning',
            observed_at: '2026-04-08T00:00:00Z',
            observed_by: 'branch.operator@thai-curry.local',
            evidence_uri: 'https://example.com/evidence.png',
            follow_up_required: true,
            notes: 'Reclean prep table',
          },
        ],
        batches: [
          {
            id: 'batch-1',
            batch_code: 'PB-001',
            runtime_key: 'master_sauce_cp02',
            release_projection_id: 'projection-1',
            stage_type: 'cook',
            site_code: 'BKK-SILOM-01',
            started_at: '2026-04-08T00:00:00Z',
            finished_at: null,
            process_state: 'in_process',
          },
        ],
      }),
    });

    expect(result.error).toBeNull();
    expect(result.checks[0]).toMatchObject({
      checkCode: 'ENV-001',
      batchCode: 'PB-001',
      followUpRequired: true,
      measurementUnit: 'RLU',
    });
    expect(result.recentBatches[0]).toMatchObject({ batchCode: 'PB-001' });
  });

  it('hydrates missing batch context for visible checks outside the recent-batch slice', async () => {
    const result = await loadEnvironmentalChecksLiveSnapshot({
      queries: createLiveQueries({
        checks: [
          {
            id: 'check-99',
            check_code: 'ENV-099',
            site_code: 'BKK-SILOM-01',
            zone_code: 'prep_cold',
            station_code: 'prep_table',
            batch_id: 'batch-99',
            release_projection_id: 'projection-99',
            check_type: 'atp_swab',
            measured_value: 51,
            measurement_unit: 'RLU',
            result_status: 'warning',
            observed_at: '2026-04-08T00:00:00Z',
            observed_by: 'branch.operator@thai-curry.local',
            evidence_uri: null,
            follow_up_required: true,
            notes: 'Hydrate older batch context',
          },
        ],
        batches: [],
        lookupBatches: [
          {
            id: 'batch-99',
            batch_code: 'PB-099',
            runtime_key: 'master_sauce_cp02',
            release_projection_id: 'projection-99',
            stage_type: 'cook',
            site_code: 'BKK-SILOM-01',
            started_at: '2026-04-01T00:00:00Z',
            finished_at: null,
            process_state: 'in_process',
          },
        ],
      }),
    });

    expect(result.checks[0]).toMatchObject({
      checkCode: 'ENV-099',
      batchCode: 'PB-099',
    });
    expect(result.recentBatches).toEqual([]);
  });

  it('returns an empty live snapshot when no live queries are available', async () => {
    const result = await loadEnvironmentalChecksLiveSnapshot({ queries: null, client: null });

    expect(result.checks).toEqual(createEmptyEnvironmentalChecksLiveSnapshot().checks);
    expect(result.recentBatches).toEqual(createEmptyEnvironmentalChecksLiveSnapshot().recentBatches);
    expect(result.error).toBeNull();
  });

  it('uses the environmental check RPC contract', async () => {
    const result = await recordEnvironmentalCheck({
      client: createRpcClient({ responseId: 'check-999' }),
      input: {
        checkCode: 'ENV-NEW-01',
        siteCode: 'BKK-SILOM-01',
        zoneCode: 'prep_cold',
        checkType: 'atp_swab',
        measuredValue: 38,
        measurementUnit: 'RLU',
        resultStatus: 'pass',
      },
    });

    expect(result).toMatchObject({ ok: true, checkId: 'check-999' });
  });

  it('rejects warning and fail checks when follow-up is not required', async () => {
    const result = await recordEnvironmentalCheck({
      client: createRpcClient({ responseId: 'check-999' }),
      input: {
        checkCode: 'ENV-NEW-02',
        siteCode: 'BKK-SILOM-01',
        zoneCode: 'prep_cold',
        checkType: 'atp_swab',
        resultStatus: 'warning',
        followUpRequired: false,
      },
    });

    expect(result).toMatchObject({
      ok: false,
      checkId: null,
      message: 'Warning และ fail environmental checks ต้องตั้ง follow-up required = true ก่อนบันทึก',
    });
  });
});