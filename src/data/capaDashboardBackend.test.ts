import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyCapaDashboardLiveSnapshot,
  loadCapaDashboardBackendSnapshot,
  loadCapaDashboardLiveSnapshot,
  type CapaDashboardLiveQueries,
  type CapaDashboardProbeClient,
} from './capaDashboardBackend';

function createProbeClient(options: {
  hasSession?: boolean;
  sessionError?: string | null;
  caseCount?: number;
  countError?: string | null;
  appMetadata?: Record<string, unknown> | null;
} = {}): CapaDashboardProbeClient {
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
            count: options.caseCount ?? 4,
            error: null,
          };
        },
      };
    },
  };
}

function createLiveQueries(options: {
  cases?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchCases']>>['data'];
  casesByTriggerReferences?: Awaited<ReturnType<NonNullable<CapaDashboardLiveQueries['fetchCasesByTriggerReferences']>>>['data'];
  evidence?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchEvidence']>>['data'];
  environmentalChecks?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchEnvironmentalChecks']>>['data'];
  dispatchHandovers?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchDispatchHandovers']>>['data'];
  operationalOverrides?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchOperationalOverrides']>>['data'];
  recentDispatchHandovers?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchRecentDispatchHandovers']>>['data'];
  recentOperationalOverrides?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchRecentOperationalOverrides']>>['data'];
  productionBatches?: Awaited<ReturnType<CapaDashboardLiveQueries['fetchProductionBatches']>>['data'];
  error?: string | null;
} = {}): CapaDashboardLiveQueries {
  const slicePage = <TRow,>(rows: TRow[] | undefined, limit: number, offset: number = 0) => (
    (rows ?? []).slice(offset, offset + limit)
  );

  return {
    async fetchCases() {
      return {
        data: options.cases ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchCasesByTriggerReferences(triggerType, triggerReferenceIds) {
      return {
        data: (options.casesByTriggerReferences ?? options.cases ?? []).filter((capaCase) => (
          capaCase.trigger_type === triggerType
          && typeof capaCase.trigger_reference_id === 'string'
          && triggerReferenceIds.includes(capaCase.trigger_reference_id)
        )),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchEvidence() {
      return {
        data: options.evidence ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchEnvironmentalChecks() {
      return {
        data: options.environmentalChecks ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchDispatchHandovers() {
      return {
        data: options.dispatchHandovers ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchOperationalOverrides() {
      return {
        data: options.operationalOverrides ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchRecentDispatchHandovers(limit, offset = 0) {
      return {
        data: slicePage(options.recentDispatchHandovers, limit, offset),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchRecentOperationalOverrides(limit, offset = 0) {
      return {
        data: slicePage(options.recentOperationalOverrides, limit, offset),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchProductionBatches() {
      return {
        data: options.productionBatches ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
  };
}

describe('capaDashboardBackend', () => {
  it('returns local-only mode when Supabase runtime is not configured', async () => {
    const result = await loadCapaDashboardBackendSnapshot({
      config: { url: null, anonKey: null, configured: false },
      client: null,
    });

    expect(result.mode).toBe('local-only');
    expect(result.liveCaseCount).toBeNull();
  });

  it('returns a ready backend snapshot with claims and count', async () => {
    const result = await loadCapaDashboardBackendSnapshot({
      config: { url: 'https://demo.supabase.co', anonKey: 'anon-key', configured: true },
      client: createProbeClient({
        caseCount: 9,
        appMetadata: {
          roles: ['qa_release'],
          workspace_audiences: ['central'],
        },
      }),
    });

    expect(result.mode).toBe('supabase-ready');
    expect(result.actor).toBe('qa.release@thai-curry.local');
    expect(result.liveClaims.roles).toEqual(['qa_release']);
    expect(result.liveCaseCount).toBe(9);
  });

  it('maps cross-trigger CAPA cases with resolved trigger rows and batch codes', async () => {
    const result = await loadCapaDashboardLiveSnapshot({
      queries: createLiveQueries({
        cases: [
          {
            id: 'capa-env',
            capa_code: 'CAPA-ENV-001',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'environmental_check',
            trigger_reference_id: 'check-1',
            title: 'Environmental case',
            problem_statement: 'ATP failure',
            containment_action: 'Hold and clean',
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-101',
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-09T00:00:00Z',
            updated_at: '2026-04-09T00:10:00Z',
          },
          {
            id: 'capa-dsp',
            capa_code: 'CAPA-DSP-001',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'dispatch_handover_event',
            trigger_reference_id: 'handover-1',
            title: 'Dispatch delay',
            problem_statement: 'Late handover',
            containment_action: 'Escalate to QA',
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-102',
            due_at: null,
            status: 'in_progress',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-09T00:00:00Z',
            updated_at: '2026-04-09T00:10:00Z',
          },
          {
            id: 'capa-ovr',
            capa_code: 'CAPA-OVR-001',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'operational_override_request',
            trigger_reference_id: 'override-1',
            title: 'Override drift',
            problem_statement: 'Override risk mismatch',
            containment_action: 'Pause override',
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-103',
            due_at: null,
            status: 'awaiting_verification',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-09T00:00:00Z',
            updated_at: '2026-04-09T00:10:00Z',
          },
        ],
        evidence: [
          {
            id: 'evidence-1',
            capa_case_id: 'capa-env',
            evidence_type: 'photo',
            evidence_uri: 'https://example.com/evidence.png',
            note: 'After reclean',
            recorded_by: 'qa.release@thai-curry.local',
            recorded_at: '2026-04-09T01:00:00Z',
            created_at: '2026-04-09T01:00:00Z',
          },
        ],
        environmentalChecks: [
          {
            id: 'check-1',
            check_code: 'ENV-001',
            site_code: 'BKK-SILOM-01',
            zone_code: 'prep_cold',
            station_code: 'prep_table',
            batch_id: 'batch-1',
            release_projection_id: 'projection-1',
            check_type: 'atp_swab',
            measured_value: 89,
            measurement_unit: 'RLU',
            result_status: 'fail',
            observed_at: '2026-04-09T00:30:00Z',
            observed_by: 'branch.operator@thai-curry.local',
            evidence_uri: null,
            follow_up_required: true,
            notes: 'Reclean required',
          },
        ],
        dispatchHandovers: [
          {
            id: 'handover-1',
            order_reference: 'ORD-001',
            site_code: 'BKK-SILOM-01',
            menu_key: 'gaeng-kiew-wan',
            runtime_key: 'cp02',
            batch_id: 'batch-2',
            release_projection_id: 'projection-2',
            handover_status: 'delayed',
            rider_reference: 'RIDER-77',
            packaging_type: 'sealed_bowl',
            seal_check: 'warning',
            final_temp_c: 66,
            dispatch_window_min: 25,
            delay_minutes: 9,
            delay_reason: 'traffic',
            handover_evidence_uri: 'https://example.com/handover.png',
            recorded_by: 'branch.manager@thai-curry.local',
            recorded_at: '2026-04-09T00:45:00Z',
            notes: 'Dispatch pass congestion',
          },
        ],
        recentDispatchHandovers: [
          {
            id: 'handover-2',
            order_reference: 'ORD-002',
            site_code: 'BKK-SILOM-01',
            menu_key: 'massaman-gai',
            runtime_key: 'cp03',
            batch_id: 'batch-2',
            release_projection_id: 'projection-2',
            handover_status: 'prepared',
            rider_reference: 'RIDER-88',
            packaging_type: 'sealed_bowl',
            seal_check: 'pass',
            final_temp_c: 71,
            dispatch_window_min: 18,
            delay_minutes: null,
            delay_reason: null,
            handover_evidence_uri: null,
            recorded_by: 'branch.operator@thai-curry.local',
            recorded_at: '2026-04-09T00:50:00Z',
            notes: 'Queued for rider pickup',
          },
          {
            id: 'handover-1',
            order_reference: 'ORD-001',
            site_code: 'BKK-SILOM-01',
            menu_key: 'gaeng-kiew-wan',
            runtime_key: 'cp02',
            batch_id: 'batch-2',
            release_projection_id: 'projection-2',
            handover_status: 'delayed',
            rider_reference: 'RIDER-77',
            packaging_type: 'sealed_bowl',
            seal_check: 'warning',
            final_temp_c: 66,
            dispatch_window_min: 25,
            delay_minutes: 9,
            delay_reason: 'traffic',
            handover_evidence_uri: 'https://example.com/handover.png',
            recorded_by: 'branch.manager@thai-curry.local',
            recorded_at: '2026-04-09T00:45:00Z',
            notes: 'Dispatch pass congestion',
          },
        ],
        operationalOverrides: [
          {
            id: 'override-1',
            override_code: 'OVR-001',
            site_code: 'BKK-SILOM-01',
            runtime_key: 'cp02',
            release_projection_id: 'projection-3',
            package_id: 'package-1',
            target_scope: 'menu_item',
            target_key: 'gaeng-kiew-wan',
            request_type: 'time_extension',
            title: 'Extend hold time',
            risk_level: 'medium',
            requested_adjustment: { hold_time_min: 45 },
            justification: 'unexpected rider delay',
            requested_by: 'branch.manager@thai-curry.local',
            request_status: 'approved',
            review_notes: 'Approved for current shift only',
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-09T00:40:00Z',
            effective_from: '2026-04-09T00:40:00Z',
            effective_until: '2026-04-09T01:40:00Z',
            activated_at: '2026-04-09T00:41:00Z',
            expired_at: null,
            reverted_at: null,
            revert_notes: null,
            evidence_uri: 'https://example.com/override.pdf',
            created_at: '2026-04-09T00:30:00Z',
            updated_at: '2026-04-09T00:41:00Z',
          },
        ],
        recentOperationalOverrides: [
          {
            id: 'override-2',
            override_code: 'OVR-002',
            site_code: 'BKK-SILOM-01',
            runtime_key: 'cp03',
            release_projection_id: 'projection-4',
            package_id: null,
            target_scope: 'site_only',
            target_key: null,
            request_type: 'seal_substitution',
            title: 'Use temporary seal stock',
            risk_level: 'low',
            requested_adjustment: { seal_type: 'backup_stock' },
            justification: 'Primary seal stock delayed',
            requested_by: 'branch.manager@thai-curry.local',
            request_status: 'submitted',
            review_notes: null,
            approved_by: null,
            approved_at: null,
            effective_from: '2026-04-09T00:45:00Z',
            effective_until: '2026-04-09T04:45:00Z',
            activated_at: null,
            expired_at: null,
            reverted_at: null,
            revert_notes: null,
            evidence_uri: null,
            created_at: '2026-04-09T00:45:00Z',
            updated_at: '2026-04-09T00:45:00Z',
          },
          {
            id: 'override-1',
            override_code: 'OVR-001',
            site_code: 'BKK-SILOM-01',
            runtime_key: 'cp02',
            release_projection_id: 'projection-3',
            package_id: 'package-1',
            target_scope: 'menu_item',
            target_key: 'gaeng-kiew-wan',
            request_type: 'time_extension',
            title: 'Extend hold time',
            risk_level: 'medium',
            requested_adjustment: { hold_time_min: 45 },
            justification: 'unexpected rider delay',
            requested_by: 'branch.manager@thai-curry.local',
            request_status: 'approved',
            review_notes: 'Approved for current shift only',
            approved_by: 'qa.release@thai-curry.local',
            approved_at: '2026-04-09T00:40:00Z',
            effective_from: '2026-04-09T00:40:00Z',
            effective_until: '2026-04-09T01:40:00Z',
            activated_at: '2026-04-09T00:41:00Z',
            expired_at: null,
            reverted_at: null,
            revert_notes: null,
            evidence_uri: 'https://example.com/override.pdf',
            created_at: '2026-04-09T00:30:00Z',
            updated_at: '2026-04-09T00:41:00Z',
          },
        ],
        productionBatches: [
          { id: 'batch-1', batch_code: 'PB-001' },
          { id: 'batch-2', batch_code: 'PB-002' },
        ],
      }),
    });

    expect(result.error).toBeNull();
    expect(result.cases).toHaveLength(3);
    expect(result.environmentalChecks[0]).toMatchObject({ checkCode: 'ENV-001', batchCode: 'PB-001' });
    expect(result.dispatchHandovers.find((handover) => handover.id === 'handover-1')).toMatchObject({ orderReference: 'ORD-001', batchCode: 'PB-002' });
    expect(result.operationalOverrides.find((overrideRequest) => overrideRequest.id === 'override-1')).toMatchObject({ overrideCode: 'OVR-001', requestStatus: 'approved' });
    expect(result.recentDispatchHandovers[0]).toMatchObject({ orderReference: 'ORD-002', batchCode: 'PB-002' });
    expect(result.recentOperationalOverrides[0]).toMatchObject({ overrideCode: 'OVR-002', requestStatus: 'submitted' });
  });

  it('keeps the recent inbox bounded while still paging past linked triggers', async () => {
    const result = await loadCapaDashboardLiveSnapshot({
      limit: 24,
      queries: createLiveQueries({
        cases: [
          ...Array.from({ length: 8 }, (_, index) => ({
            id: `capa-dsp-${index + 1}`,
            capa_code: `CAPA-DSP-00${index + 1}`,
            site_code: 'BKK-SILOM-01',
            trigger_type: 'dispatch_handover_event',
            trigger_reference_id: `handover-${index + 1}`,
            title: `Dispatch ${index + 1}`,
            problem_statement: 'Delayed handover',
            containment_action: null,
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: `EMP-DSP-${index + 1}`,
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
            updated_at: `2026-04-09T00:${String(index).padStart(2, '0')}:30Z`,
          })),
          ...Array.from({ length: 8 }, (_, index) => ({
            id: `capa-ovr-${index + 1}`,
            capa_code: `CAPA-OVR-00${index + 1}`,
            site_code: 'BKK-SILOM-01',
            trigger_type: 'operational_override_request',
            trigger_reference_id: `override-${index + 1}`,
            title: `Override ${index + 1}`,
            problem_statement: 'Override requires follow-up',
            containment_action: null,
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: `EMP-OVR-${index + 1}`,
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: `2026-04-09T01:${String(index).padStart(2, '0')}:00Z`,
            updated_at: `2026-04-09T01:${String(index).padStart(2, '0')}:30Z`,
          })),
        ],
        dispatchHandovers: Array.from({ length: 8 }, (_, index) => ({
          id: `handover-${index + 1}`,
          order_reference: `ORD-00${index + 1}`,
          site_code: 'BKK-SILOM-01',
          menu_key: 'gaeng-kiew-wan',
          runtime_key: 'cp02',
          batch_id: 'batch-1',
          release_projection_id: null,
          handover_status: 'warning',
          rider_reference: null,
          packaging_type: 'sealed_bowl',
          seal_check: 'warning',
          final_temp_c: 66,
          dispatch_window_min: 24,
          delay_minutes: index,
          delay_reason: null,
          handover_evidence_uri: null,
          recorded_by: 'branch.operator@thai-curry.local',
          recorded_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
          notes: null,
        })),
        recentDispatchHandovers: Array.from({ length: 9 }, (_, index) => ({
          id: `handover-${index + 1}`,
          order_reference: `ORD-00${index + 1}`,
          site_code: 'BKK-SILOM-01',
          menu_key: 'gaeng-kiew-wan',
          runtime_key: 'cp02',
          batch_id: 'batch-1',
          release_projection_id: null,
          handover_status: 'warning',
          rider_reference: null,
          packaging_type: 'sealed_bowl',
          seal_check: 'warning',
          final_temp_c: 66,
          dispatch_window_min: 24,
          delay_minutes: index,
          delay_reason: null,
          handover_evidence_uri: null,
          recorded_by: 'branch.operator@thai-curry.local',
          recorded_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
          notes: null,
        })),
        operationalOverrides: Array.from({ length: 8 }, (_, index) => ({
          id: `override-${index + 1}`,
          override_code: `OVR-00${index + 1}`,
          site_code: 'BKK-SILOM-01',
          runtime_key: 'cp02',
          release_projection_id: null,
          package_id: null,
          target_scope: 'site_only',
          target_key: null,
          request_type: 'time_extension',
          title: `Override ${index + 1}`,
          risk_level: 'medium',
          requested_adjustment: { hold_time_min: 45 },
          justification: 'Delay recovery',
          requested_by: 'branch.manager@thai-curry.local',
          request_status: 'submitted',
          review_notes: null,
          approved_by: null,
          approved_at: null,
          effective_from: '2026-04-09T00:00:00Z',
          effective_until: '2026-04-09T04:00:00Z',
          activated_at: null,
          expired_at: null,
          reverted_at: null,
          revert_notes: null,
          evidence_uri: null,
          created_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
          updated_at: `2026-04-09T00:${String(index).padStart(2, '0')}:30Z`,
        })),
        recentOperationalOverrides: Array.from({ length: 9 }, (_, index) => ({
          id: `override-${index + 1}`,
          override_code: `OVR-00${index + 1}`,
          site_code: 'BKK-SILOM-01',
          runtime_key: 'cp02',
          release_projection_id: null,
          package_id: null,
          target_scope: 'site_only',
          target_key: null,
          request_type: 'time_extension',
          title: `Override ${index + 1}`,
          risk_level: 'medium',
          requested_adjustment: { hold_time_min: 45 },
          justification: 'Delay recovery',
          requested_by: 'branch.manager@thai-curry.local',
          request_status: 'submitted',
          review_notes: null,
          approved_by: null,
          approved_at: null,
          effective_from: '2026-04-09T00:00:00Z',
          effective_until: '2026-04-09T04:00:00Z',
          activated_at: null,
          expired_at: null,
          reverted_at: null,
          revert_notes: null,
          evidence_uri: null,
          created_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
          updated_at: `2026-04-09T00:${String(index).padStart(2, '0')}:30Z`,
        })),
        productionBatches: [
          {
            id: 'batch-1',
            batch_code: 'PB-001',
          },
        ],
      }),
    });

    expect(result.dispatchHandovers).toHaveLength(8);
    expect(result.operationalOverrides).toHaveLength(8);
    expect(result.recentDispatchHandovers).toHaveLength(1);
    expect(result.recentOperationalOverrides).toHaveLength(1);
    expect(result.recentDispatchHandovers[0]).toMatchObject({ orderReference: 'ORD-009' });
    expect(result.recentOperationalOverrides[0]).toMatchObject({ overrideCode: 'OVR-009' });
  });

  it('keeps paging after the inbox fills so off-page linked triggers still hydrate their CAPA cases', async () => {
    const result = await loadCapaDashboardLiveSnapshot({
      limit: 24,
      queries: createLiveQueries({
        cases: [],
        casesByTriggerReferences: [
          {
            id: 'capa-dsp-off-page',
            capa_code: 'CAPA-DSP-099',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'dispatch_handover_event',
            trigger_reference_id: 'handover-9',
            title: 'Older linked dispatch case',
            problem_statement: 'Already linked off page',
            containment_action: null,
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-DSP-099',
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-09T01:30:00Z',
            updated_at: '2026-04-09T01:35:00Z',
          },
          {
            id: 'capa-ovr-off-page',
            capa_code: 'CAPA-OVR-099',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'operational_override_request',
            trigger_reference_id: 'override-9',
            title: 'Older linked override case',
            problem_statement: 'Already linked off page',
            containment_action: null,
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-OVR-099',
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-09T01:40:00Z',
            updated_at: '2026-04-09T01:45:00Z',
          },
        ],
        recentDispatchHandovers: Array.from({ length: 9 }, (_, index) => ({
          id: `handover-${index + 1}`,
          order_reference: `ORD-00${index + 1}`,
          site_code: 'BKK-SILOM-01',
          menu_key: 'gaeng-kiew-wan',
          runtime_key: 'cp02',
          batch_id: 'batch-1',
          release_projection_id: null,
          handover_status: 'warning',
          rider_reference: null,
          packaging_type: 'sealed_bowl',
          seal_check: 'warning',
          final_temp_c: 66,
          dispatch_window_min: 24,
          delay_minutes: index,
          delay_reason: null,
          handover_evidence_uri: null,
          recorded_by: 'branch.operator@thai-curry.local',
          recorded_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
          notes: null,
        })),
        recentOperationalOverrides: Array.from({ length: 9 }, (_, index) => ({
          id: `override-${index + 1}`,
          override_code: `OVR-00${index + 1}`,
          site_code: 'BKK-SILOM-01',
          runtime_key: 'cp02',
          release_projection_id: null,
          package_id: null,
          target_scope: 'site_only',
          target_key: null,
          request_type: 'time_extension',
          title: `Override ${index + 1}`,
          risk_level: 'medium',
          requested_adjustment: { hold_time_min: 45 },
          justification: 'Delay recovery',
          requested_by: 'branch.manager@thai-curry.local',
          request_status: 'submitted',
          review_notes: null,
          approved_by: null,
          approved_at: null,
          effective_from: '2026-04-09T00:00:00Z',
          effective_until: '2026-04-09T04:00:00Z',
          activated_at: null,
          expired_at: null,
          reverted_at: null,
          revert_notes: null,
          evidence_uri: null,
          created_at: `2026-04-09T00:${String(index).padStart(2, '0')}:00Z`,
          updated_at: `2026-04-09T00:${String(index).padStart(2, '0')}:30Z`,
        })),
      }),
    });

    expect(result.cases).toEqual(expect.arrayContaining([
      expect.objectContaining({ capaCode: 'CAPA-DSP-099', triggerReferenceId: 'handover-9' }),
      expect.objectContaining({ capaCode: 'CAPA-OVR-099', triggerReferenceId: 'override-9' }),
    ]));
    expect(result.recentDispatchHandovers).toHaveLength(8);
    expect(result.recentOperationalOverrides).toHaveLength(8);
    expect(result.recentDispatchHandovers[0]).toMatchObject({ orderReference: 'ORD-001' });
    expect(result.recentOperationalOverrides[0]).toMatchObject({ overrideCode: 'OVR-001' });
  });

  it('caps linked trigger lookback to the visible dashboard window', async () => {
    const fetchRecentDispatchHandovers = vi.fn(async (pageLimit: number, offset: number = 0) => ({
      data: Array.from({ length: pageLimit }, (_, index) => ({
        id: `handover-${offset + index + 1}`,
        order_reference: `ORD-${String(offset + index + 1).padStart(3, '0')}`,
        site_code: 'BKK-SILOM-01',
        menu_key: 'gaeng-kiew-wan',
        runtime_key: 'cp02',
        batch_id: 'batch-1',
        release_projection_id: null,
        handover_status: 'warning',
        rider_reference: null,
        packaging_type: 'sealed_bowl',
        seal_check: 'warning',
        final_temp_c: 66,
        dispatch_window_min: 24,
        delay_minutes: 1,
        delay_reason: null,
        handover_evidence_uri: null,
        recorded_by: 'branch.operator@thai-curry.local',
        recorded_at: `2026-04-09T00:${String((offset + index) % 60).padStart(2, '0')}:00Z`,
        notes: null,
      })),
      error: null,
    }));
    const fetchRecentOperationalOverrides = vi.fn(async () => ({
      data: [],
      error: null,
    }));

    const result = await loadCapaDashboardLiveSnapshot({
      limit: 24,
      queries: {
        async fetchCases() {
          return { data: [], error: null };
        },
        async fetchCasesByTriggerReferences() {
          return { data: [], error: null };
        },
        async fetchEvidence() {
          return { data: [], error: null };
        },
        async fetchEnvironmentalChecks() {
          return { data: [], error: null };
        },
        async fetchDispatchHandovers() {
          return { data: [], error: null };
        },
        async fetchOperationalOverrides() {
          return { data: [], error: null };
        },
        fetchRecentDispatchHandovers,
        fetchRecentOperationalOverrides,
        async fetchProductionBatches() {
          return { data: [{ id: 'batch-1', batch_code: 'PB-001' }], error: null };
        },
      },
    });

    expect(fetchRecentDispatchHandovers).toHaveBeenCalledTimes(3);
    expect(fetchRecentDispatchHandovers).toHaveBeenNthCalledWith(1, 8, 0);
    expect(fetchRecentDispatchHandovers).toHaveBeenNthCalledWith(2, 8, 8);
    expect(fetchRecentDispatchHandovers).toHaveBeenNthCalledWith(3, 8, 16);
    expect(result.recentDispatchHandovers).toHaveLength(8);
    expect(result.recentDispatchHandovers[0]).toMatchObject({ orderReference: 'ORD-001' });
  });

  it('hydrates linked CAPA cases outside the visible case slice while filtering recent trigger inbox rows', async () => {
    const result = await loadCapaDashboardLiveSnapshot({
      queries: createLiveQueries({
        cases: [],
        casesByTriggerReferences: [
          {
            id: 'capa-dsp-off-page',
            capa_code: 'CAPA-DSP-099',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'dispatch_handover_event',
            trigger_reference_id: 'handover-1',
            title: 'Older linked dispatch case',
            problem_statement: 'Already linked',
            containment_action: null,
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-900',
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-01T00:10:00Z',
          },
          {
            id: 'capa-ovr-off-page',
            capa_code: 'CAPA-OVR-099',
            site_code: 'BKK-SILOM-01',
            trigger_type: 'operational_override_request',
            trigger_reference_id: 'override-1',
            title: 'Older linked override case',
            problem_statement: 'Already linked',
            containment_action: null,
            root_cause: null,
            corrective_action: null,
            preventive_action: null,
            owner_employee_code: 'EMP-901',
            due_at: null,
            status: 'open',
            context_json: {},
            verified_by: null,
            verified_at: null,
            closed_at: null,
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-01T00:10:00Z',
          },
        ],
        recentDispatchHandovers: [
          {
            id: 'handover-1',
            order_reference: 'ORD-001',
            site_code: 'BKK-SILOM-01',
            menu_key: 'gaeng-kiew-wan',
            runtime_key: 'cp02',
            batch_id: 'batch-1',
            release_projection_id: null,
            handover_status: 'warning',
            rider_reference: null,
            packaging_type: 'sealed_bowl',
            seal_check: 'warning',
            final_temp_c: 66,
            dispatch_window_min: 24,
            delay_minutes: 4,
            delay_reason: null,
            handover_evidence_uri: null,
            recorded_by: 'branch.operator@thai-curry.local',
            recorded_at: '2026-04-09T00:00:00Z',
            notes: null,
          },
          {
            id: 'handover-2',
            order_reference: 'ORD-002',
            site_code: 'BKK-SILOM-01',
            menu_key: 'massaman-gai',
            runtime_key: 'cp03',
            batch_id: 'batch-1',
            release_projection_id: null,
            handover_status: 'warning',
            rider_reference: null,
            packaging_type: 'sealed_bowl',
            seal_check: 'warning',
            final_temp_c: 68,
            dispatch_window_min: 22,
            delay_minutes: 2,
            delay_reason: null,
            handover_evidence_uri: null,
            recorded_by: 'branch.operator@thai-curry.local',
            recorded_at: '2026-04-09T00:05:00Z',
            notes: null,
          },
        ],
        recentOperationalOverrides: [
          {
            id: 'override-1',
            override_code: 'OVR-001',
            site_code: 'BKK-SILOM-01',
            runtime_key: 'cp02',
            release_projection_id: null,
            package_id: null,
            target_scope: 'site_only',
            target_key: null,
            request_type: 'time_extension',
            title: 'Linked override',
            risk_level: 'medium',
            requested_adjustment: { hold_time_min: 45 },
            justification: 'Already linked',
            requested_by: 'branch.manager@thai-curry.local',
            request_status: 'submitted',
            review_notes: null,
            approved_by: null,
            approved_at: null,
            effective_from: '2026-04-09T00:00:00Z',
            effective_until: '2026-04-09T04:00:00Z',
            activated_at: null,
            expired_at: null,
            reverted_at: null,
            revert_notes: null,
            evidence_uri: null,
            created_at: '2026-04-09T00:00:00Z',
            updated_at: '2026-04-09T00:10:00Z',
          },
          {
            id: 'override-2',
            override_code: 'OVR-002',
            site_code: 'BKK-SILOM-01',
            runtime_key: 'cp03',
            release_projection_id: null,
            package_id: null,
            target_scope: 'site_only',
            target_key: null,
            request_type: 'time_extension',
            title: 'Unlinked override',
            risk_level: 'medium',
            requested_adjustment: { hold_time_min: 30 },
            justification: 'Needs review',
            requested_by: 'branch.manager@thai-curry.local',
            request_status: 'submitted',
            review_notes: null,
            approved_by: null,
            approved_at: null,
            effective_from: '2026-04-09T00:00:00Z',
            effective_until: '2026-04-09T04:00:00Z',
            activated_at: null,
            expired_at: null,
            reverted_at: null,
            revert_notes: null,
            evidence_uri: null,
            created_at: '2026-04-09T00:05:00Z',
            updated_at: '2026-04-09T00:15:00Z',
          },
        ],
        productionBatches: [
          {
            id: 'batch-1',
            batch_code: 'PB-001',
          },
        ],
      }),
    });

    expect(result.cases).toHaveLength(2);
    expect(result.cases).toEqual(expect.arrayContaining([
      expect.objectContaining({ capaCode: 'CAPA-DSP-099', triggerReferenceId: 'handover-1' }),
      expect.objectContaining({ capaCode: 'CAPA-OVR-099', triggerReferenceId: 'override-1' }),
    ]));
    expect(result.recentDispatchHandovers).toHaveLength(1);
    expect(result.recentDispatchHandovers[0]).toMatchObject({ id: 'handover-2', orderReference: 'ORD-002' });
    expect(result.recentOperationalOverrides).toHaveLength(1);
    expect(result.recentOperationalOverrides[0]).toMatchObject({ id: 'override-2', overrideCode: 'OVR-002' });
  });

  it('returns an empty live snapshot when no queries are available', async () => {
    const result = await loadCapaDashboardLiveSnapshot({ queries: null, client: null });

    expect(result).toEqual(createEmptyCapaDashboardLiveSnapshot());
  });
});