// src/features/ai-assistant-autonomy-ladder/components/AutonomyKpiPanel.tsx
// RLS-scoped autonomy KPI panel. Reads useAutonomyKpis(filters) (get_autonomy_kpis,
// SECURITY INVOKER) and renders the decision-support aggregates: proposal acceptance
// rate, autonomous reversal rate, guardrail catch rate, and time-to-action (seconds).
// Rates are null when their denominator is zero — the panel renders "—" for a null
// metric and NEVER coerces null to 0 (a missing measurement is not a zero rate). The
// r02_bound_autonomous_executions safety invariant is shown prominently: a green
// "0 (ปลอดภัย)" badge when zero, and a red alert if it is ever > 0 (which must never
// happen). Handles the loading / empty / error states.
// Validates: Requirements 10.1, 10.2, 10.3, 11.2

import { useAutonomyKpis, type AutonomyKpiFilters } from '../hooks/useAutonomyKpis';

interface AutonomyKpiPanelProps {
  /**
   * Optional filters forwarded to get_autonomy_kpis. Any combination of site_code
   * and a window (from/to) may be set; the RPC remains RLS-scoped regardless.
   */
  filters?: AutonomyKpiFilters;
}

// ===== Helpers =====

// Format a 0..1 rate as a percentage; null/undefined render as an em dash "—"
// (a missing measurement, NOT a zero rate). Never coerces null to 0.
function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return '—';
  return `${(rate * 100).toFixed(1)}%`;
}

// Format a seconds duration; null/undefined render as an em dash "—" (never 0).
function formatSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${Math.round(seconds)} วินาที`;
  const minutes = Math.floor(seconds / 60);
  const remSeconds = Math.round(seconds % 60);
  return `${minutes} นาที ${remSeconds} วินาที`;
}

// ===== Sub-component: a single KPI tile =====

function KpiTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-stone-100 bg-stone-50/60 p-4">
      <span className="text-xs font-medium text-stone-500">{label}</span>
      <span className="text-2xl font-bold text-stone-800">{value}</span>
      {hint && <span className="text-xs text-stone-400">{hint}</span>}
    </div>
  );
}

// ===== Main component =====

export function AutonomyKpiPanel({ filters = {} }: AutonomyKpiPanelProps) {
  const { data, isLoading, isError, error } = useAutonomyKpis(filters);

  // The safety invariant: r02_bound autonomous executions must always be zero.
  const r02Executions = data?.r02_bound_autonomous_executions ?? 0;
  const r02Safe = r02Executions === 0;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        ตัวชี้วัดอัตโนมัติ (Autonomy KPIs)
      </h2>

      {/* Loading State */}
      {isLoading && (
        <div className="py-8 text-center text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {/* Error State */}
      {isError && (
        <div className="py-8 text-center text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !isError && data === null && (
        <div className="py-8 text-center text-stone-500">
          ยังไม่มีข้อมูลตัวชี้วัดสำหรับตัวกรองนี้
        </div>
      )}

      {/* KPI content */}
      {!isLoading && !isError && data !== null && (
        <div className="flex flex-col gap-5">
          {/* Safety invariant — shown prominently first (Req 10.2). */}
          {r02Safe ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 px-5 py-4"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-bold text-green-800">
                  ค่าคงที่ความปลอดภัย R-02 (Safety Invariant)
                </span>
                <span className="text-xs text-green-700">
                  จำนวนการดำเนินการอัตโนมัติของการกระทำที่ผูก R-02 ต้องเป็นศูนย์เสมอ
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-green-300 bg-white px-4 py-1.5 text-sm font-bold text-green-700">
                <span aria-hidden="true">✓</span>0 (ปลอดภัย)
              </span>
            </div>
          ) : (
            <div
              role="alert"
              aria-live="assertive"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-300 bg-red-50 px-5 py-4"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-bold text-red-800">
                  ละเมิดค่าคงที่ความปลอดภัย R-02 (Safety Invariant Violated)
                </span>
                <span className="text-xs text-red-700">
                  ตรวจพบการดำเนินการอัตโนมัติของการกระทำที่ผูก R-02 ซึ่งต้องไม่เกิดขึ้นเลย —
                  ต้องตรวจสอบทันที
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400 bg-white px-4 py-1.5 text-sm font-bold text-red-700">
                <span aria-hidden="true">⚠</span>
                {r02Executions}
              </span>
            </div>
          )}

          {/* Decision-support KPIs (Req 10.1). */}
          <div
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            aria-label="ตัวชี้วัดสนับสนุนการตัดสินใจ"
          >
            <KpiTile
              label="อัตราการยอมรับข้อเสนอ (Proposal Acceptance)"
              value={formatRate(data.proposal_acceptance_rate)}
              hint="ข้อเสนอ L1 ที่ได้รับการอนุมัติโดยไม่แก้ไข"
            />
            <KpiTile
              label="อัตราการย้อนกลับอัตโนมัติ (Reversal Rate)"
              value={formatRate(data.autonomous_reversal_rate)}
              hint="การกระทำ L2/L3 ที่ถูกย้อนกลับ"
            />
            <KpiTile
              label="อัตราการดักจับโดย Guardrail (Catch Rate)"
              value={formatRate(data.guardrail_catch_rate)}
              hint="ความพยายาม L2/L3 ที่ถูกลดระดับ"
            />
            <KpiTile
              label="เวลาเฉลี่ยถึงการดำเนินการ (Time to Action)"
              value={formatSeconds(data.time_to_action_seconds)}
              hint="จากสัญญาณถึงการดำเนินการ"
            />
          </div>
        </div>
      )}
    </div>
  );
}
