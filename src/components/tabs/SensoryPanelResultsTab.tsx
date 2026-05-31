import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FlaskConical,
  Hourglass,
  Users,
  XCircle,
} from 'lucide-react';
import { z } from 'zod';
import { Card } from '../ui/Card';
import {
  ARM_COLORS,
  BRAND_FOREST,
  BRAND_PANEL_BG,
  HEDONIC_CI_BAND_FAIL,
  HEDONIC_CI_BAND_PASS,
  HEDONIC_MARKER_FAIL,
  HEDONIC_MARKER_PASS,
} from '../../lib/brandPalette';
import { CP06_TRIANGLE_TEST_PROTOCOL_PATH } from '../protocols/Cp06TriangleTestProtocolPage';

/* ------------------------------------------------------------------------- */
/*  Schema (Zod)                                                              */
/* ------------------------------------------------------------------------- */

export const TriangleTestArmSchema = z.object({
  arm_name: z.string(),
  citrate_pct: z.number(),
  salt_offset_pct: z.number(),
  correct_responses: z.number().int(),
  total_panelists: z.number().int().min(24),
  p_value: z.number(),
  verdict: z.enum(['PASS', 'FAIL']),
});

export const QdaAttributeSchema = z.object({
  heat: z.number(),
  salinity: z.number(),
  bitterness: z.number(),
  metallic: z.number(),
  sweet_creamy: z.number(),
  color_vividness: z.number(),
});

export const HedonicArmSchema = z.object({
  mean_delta: z.number(),
  ci_lower: z.number(),
  ci_upper: z.number(),
  verdict: z.enum(['PASS', 'FAIL']),
});

export const SensoryPanelResultSchema = z.object({
  panel_id: z.string(),
  session_date: z.string(),
  panel_lead: z.string(),
  water_hardness: z.enum(['soft', 'hard']),
  arms: z.array(TriangleTestArmSchema),
  qda: z.record(z.string(), QdaAttributeSchema),
  hedonic: z.record(z.string(), HedonicArmSchema),
  recommendation: z.enum([
    'ship_0_15',
    'ship_0_30_offset',
    'escalate_option_c',
    'reformulate',
  ]),
});

export type TriangleTestArm = z.infer<typeof TriangleTestArmSchema>;
export type QdaAttribute = z.infer<typeof QdaAttributeSchema>;
export type HedonicArm = z.infer<typeof HedonicArmSchema>;
export type SensoryPanelResult = z.infer<typeof SensoryPanelResultSchema>;

/* ------------------------------------------------------------------------- */
/*  Constants                                                                 */
/* ------------------------------------------------------------------------- */

// Brand palette aliases — resolved from the canonical tokens in
// `src/lib/brandPalette.ts`. Kept as local names so downstream JSX can stay
// terse (`FOREST`) while the hex literals live in a single hoisted module.
// Forest-hover is consumed directly via Tailwind `hover:bg-[#1f3f1b]` arbitrary
// class on the protocol link — no JS binding needed here.
const FOREST = BRAND_FOREST;
const PANEL_BG = BRAND_PANEL_BG;

const QDA_ATTRIBUTES: Array<{ key: keyof QdaAttribute; label_th: string; label_en: string }> = [
  { key: 'heat', label_th: 'ความเผ็ด', label_en: 'Heat' },
  { key: 'salinity', label_th: 'ความเค็ม', label_en: 'Salinity' },
  { key: 'bitterness', label_th: 'ความขม', label_en: 'Bitterness' },
  { key: 'metallic', label_th: 'รสโลหะ', label_en: 'Metallic' },
  { key: 'sweet_creamy', label_th: 'หวานครีมมี่', label_en: 'Sweet-Creamy' },
  { key: 'color_vividness', label_th: 'สีเขียวสด', label_en: 'Color Vividness' },
];

// 11-item human approval checklist sourced from CP-06-2026-04-19-citrate.md.
// Display-only — actual gate flips happen in the governance layer.
const FLAG_FLIP_CHECKLIST: Array<{ id: string; label_th: string; label_en: string }> = [
  { id: 'tri_p_gt_05_015', label_th: 'Triangle p > 0.05 (arm 0.15%)', label_en: 'Triangle p > 0.05 (0.15% arm)' },
  { id: 'tri_p_gt_05_030', label_th: 'Triangle p > 0.05 (arm 0.30% + salt offset)', label_en: 'Triangle p > 0.05 (0.30% + offset arm)' },
  { id: 'qda_no_supra', label_th: 'QDA ไม่มี attribute เกิน supra-threshold', label_en: 'QDA: no attribute supra-threshold' },
  { id: 'hedonic_delta', label_th: 'Hedonic Δ ≤ 0.5 (95% CI ครอบคลุมศูนย์)', label_en: 'Hedonic Δ ≤ 0.5 (95% CI overlaps zero)' },
  { id: 'water_hard_replicate', label_th: 'Replicate ใน hard water (≥150 mg/L CaCO₃)', label_en: 'Replicate in hard water (≥150 mg/L CaCO₃)' },
  { id: 'panel_lead_signoff', label_th: 'Panel Lead เซ็นยืนยันผล', label_en: 'Panel Lead sign-off' },
  { id: 'food_safety_signoff', label_th: 'Food-Safety Reviewer อนุมัติ (R-02)', label_en: 'Food-Safety Reviewer approval (R-02)' },
  { id: 'cost_reviewer_signoff', label_th: 'Cost Reviewer ยืนยัน margin', label_en: 'Cost Reviewer margin sign-off' },
  { id: 'qa_reviewer_signoff', label_th: 'QA Reviewer ยืนยัน CCP/CL ไม่กระทบ', label_en: 'QA Reviewer: CCP/CL unaffected' },
  { id: 'haccp_table_updated', label_th: 'HACCP Master Table อัปเดต citation', label_en: 'HACCP Master Table citation updated' },
  { id: 'human_owner_signoff', label_th: 'Human Owner อนุมัติ flag flip (R-04)', label_en: 'Human Owner flag-flip approval (R-04)' },
];

/* ------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* ------------------------------------------------------------------------- */

type StatusTone = 'pass' | 'conditional' | 'fail';

function statusPillClasses(tone: StatusTone): string {
  switch (tone) {
    case 'pass':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'conditional':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'fail':
      return 'bg-red-50 text-red-800 border-red-200';
  }
}

function StatusPill({
  tone,
  children,
  testId,
}: {
  tone: StatusTone;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] ${statusPillClasses(tone)}`}
    >
      {tone === 'pass' ? (
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      ) : tone === 'fail' ? (
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {children}
    </span>
  );
}

function formatPValue(p: number): string {
  if (p < 0.001) return 'p < 0.001';
  return `p = ${p.toFixed(3)}`;
}

const RECOMMENDATION_META: Record<
  SensoryPanelResult['recommendation'],
  { tone: StatusTone; title_th: string; title_en: string; body_th: string; body_en: string }
> = {
  ship_0_15: {
    tone: 'pass',
    title_th: 'แนะนำ: ปล่อยสูตร 0.15% ซิเตรต',
    title_en: 'Recommendation: ship 0.15% citrate',
    body_th: 'ผ่าน Triangle + QDA + Hedonic — ปลอดภัยสำหรับ flag flip ระดับเริ่มต้น',
    body_en: 'Passed all three test arms — safe for initial flag flip in production.',
  },
  ship_0_30_offset: {
    tone: 'pass',
    title_th: 'แนะนำ: ปล่อยสูตร 0.30% ซิเตรต + ลดเกลือ',
    title_en: 'Recommendation: ship 0.30% citrate + salt offset',
    body_th: 'ผ่านทุก gate รวมถึง salinity offset — เลือกสูตรที่ให้ Color benefit สูงสุด',
    body_en: 'All gates green including salt-offset arm — selects the higher color-stability formulation.',
  },
  escalate_option_c: {
    tone: 'conditional',
    title_th: 'ส่งต่อ Option C — ทบทวนสูตรสำรอง',
    title_en: 'Escalate to Option C — review backup formulation',
    body_th: 'ผลคลุมเครือ — ต้อง human review + repeat panel ใน hard water condition',
    body_en: 'Inconclusive results — requires human review and a repeat panel in hard-water condition.',
  },
  reformulate: {
    tone: 'fail',
    title_th: 'ไม่ผ่าน — กลับไปออกแบบสูตรใหม่',
    title_en: 'Fail — return to formulation drawing board',
    body_th: 'อย่างน้อย 1 arm ตก Triangle หรือ Hedonic — flag CP06_CITRATE_OVERLAY ต้องคงเป็น false',
    body_en: 'At least one arm failed Triangle or Hedonic — CP06_CITRATE_OVERLAY must remain false.',
  },
};

/* ------------------------------------------------------------------------- */
/*  Sub-views                                                                 */
/* ------------------------------------------------------------------------- */

function PendingValidationCard() {
  return (
    <section
      role="complementary"
      aria-labelledby="sensory-pending-title"
      data-testid="sensory-pending-card"
      className="rounded-[2rem] border border-amber-200 bg-amber-50/70 p-8 shadow-sm"
    >
      <div className="flex items-start gap-4">
        <div
          className="flex h-12 w-12 flex-none items-center justify-center rounded-full"
          style={{ background: FOREST, color: '#fff' }}
          aria-hidden="true"
        >
          <Hourglass className="h-6 w-6" />
        </div>
        <div className="flex-1">
          <h2
            id="sensory-pending-title"
            className="font-[Sarabun] text-2xl font-bold tracking-tight"
            style={{ color: FOREST }}
          >
            รอผล Sensory Panel · Awaiting Triangle Test
          </h2>
          <p className="mt-1 text-sm text-amber-900">
            Pending Validation — CP-06 Citrate Overlay (v1.10-exp) · ISO 4120:2021 · n ≥ 24
          </p>
        </div>
      </div>

      <div
        role="status"
        aria-live="polite"
        className="mt-6 inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-800"
      >
        <span
          className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-500 motion-reduce:animate-none"
          aria-hidden="true"
        />
        Conditional-Go · Feature flag <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">CP06_CITRATE_OVERLAY</code> = false
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-[1.5rem] border border-amber-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
            Why this is gated · ทำไมถึงล็อก
          </div>
          <p
            id="sensory-pending-reason"
            className="mt-2 text-sm leading-relaxed text-stone-700"
          >
            ฟีเจอร์ overlay ของไตรโซเดียมซิเตรต 0.15–0.30% จะยังถูกซ่อนใน production
            จนกว่าจะมีผลแผง Triangle / QDA / Hedonic ครบทุก arm และผ่าน 11-item
            flag-flip checklist (R-02 + R-04).
          </p>
        </div>
        <div className="rounded-[1.5rem] border border-amber-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
            Next steps · ขั้นตอนถัดไป
          </div>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-stone-700">
            <li>R&amp;D ดำเนินการ Triangle Test ตาม Protocol ISO 4120:2021</li>
            <li>วาง result JSON เข้า prop <code className="rounded bg-stone-100 px-1 font-mono text-[12px] text-stone-700">result</code></li>
            <li>Human Owner ตรวจ checklist ก่อน flip flag</li>
          </ol>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <a
          href={CP06_TRIANGLE_TEST_PROTOCOL_PATH}
          data-testid="sensory-protocol-link"
          aria-describedby="sensory-pending-reason"
          className="inline-flex items-center gap-2 rounded-[1rem] border border-transparent bg-[#2D5A27] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1f3f1b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D5A27] focus-visible:rounded-sm"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open Triangle Test Protocol
        </a>
        <span className="text-xs text-stone-600">
          Reference · CP-06-2026-04-19-citrate.md
        </span>
      </div>
    </section>
  );
}

function PanelMetadataCard({ result }: { result: SensoryPanelResult }) {
  const totalPanelists = result.arms.reduce(
    (acc, arm) => Math.max(acc, arm.total_panelists),
    0,
  );
  const meetsMinimum = totalPanelists >= 24;

  return (
    <Card className="bg-white">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className="flex h-11 w-11 flex-none items-center justify-center rounded-2xl"
            style={{ background: FOREST, color: '#fff' }}
            aria-hidden="true"
          >
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2
              className="font-[Sarabun] text-2xl font-bold tracking-tight"
              style={{ color: FOREST }}
            >
              ข้อมูลแผงประเมิน · Panel Metadata
            </h2>
            <p className="text-sm text-stone-500">
              CP-06 · Triangle Test (ISO 4120:2021) + QDA + Hedonic 9-pt
            </p>
          </div>
        </div>
        <StatusPill
          tone={meetsMinimum ? 'pass' : 'conditional'}
          testId="panel-n-pill"
        >
          n = {totalPanelists}
        </StatusPill>
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <MetaCell label_th="Panel ID" label_en="Panel ID" value={result.panel_id} />
        <MetaCell label_th="วันที่" label_en="Session Date" value={result.session_date} />
        <MetaCell label_th="หัวหน้าแผง" label_en="Panel Lead" value={result.panel_lead} />
        <MetaCell
          label_th="ความกระด้างของน้ำ"
          label_en="Water Hardness"
          value={result.water_hardness === 'hard' ? 'Hard (≥150 mg/L)' : 'Soft (<60 mg/L)'}
        />
      </dl>
    </Card>
  );
}

function MetaCell({
  label_th,
  label_en,
  value,
}: {
  label_th: string;
  label_en: string;
  value: string;
}) {
  return (
    <div className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 p-4">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
        {label_th} · {label_en}
      </dt>
      <dd className="mt-1.5 font-[Sarabun] text-base font-semibold text-stone-800">{value}</dd>
    </div>
  );
}

function TriangleTestTable({ arms }: { arms: TriangleTestArm[] }) {
  return (
    <Card>
      <header className="flex items-center gap-3">
        <FlaskConical className="h-5 w-5" style={{ color: FOREST }} aria-hidden="true" />
        <h3
          className="font-[Sarabun] text-xl font-bold"
          style={{ color: FOREST }}
        >
          Triangle Test Results · ผลทดสอบสามเหลี่ยม
        </h3>
      </header>
      <p className="mt-1 text-sm text-stone-500">
        PASS = p &gt; 0.05 (no perceivable difference vs control)
      </p>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse text-sm" data-testid="triangle-test-table">
          <thead>
            <tr className="border-b border-stone-200 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
              <th className="py-3 pr-4">Arm</th>
              <th className="py-3 pr-4">Citrate %</th>
              <th className="py-3 pr-4">Salt offset %</th>
              <th className="py-3 pr-4">Correct / n</th>
              <th className="py-3 pr-4">p-value</th>
              <th className="py-3 pr-4 text-right">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {arms.map((arm) => (
              <tr
                key={arm.arm_name}
                className="border-b border-stone-100 last:border-0"
                data-testid={`triangle-row-${arm.arm_name}`}
              >
                <td className="py-3 pr-4 font-[Sarabun] font-semibold text-stone-800">
                  {arm.arm_name}
                </td>
                <td className="py-3 pr-4 text-stone-700">{arm.citrate_pct.toFixed(2)}%</td>
                <td className="py-3 pr-4 text-stone-700">
                  {arm.salt_offset_pct === 0
                    ? '—'
                    : `${arm.salt_offset_pct > 0 ? '+' : ''}${arm.salt_offset_pct.toFixed(3)}%`}
                </td>
                <td className="py-3 pr-4 font-mono text-stone-700">
                  {arm.correct_responses} / {arm.total_panelists}
                </td>
                <td className="py-3 pr-4 font-mono text-stone-700">{formatPValue(arm.p_value)}</td>
                <td className="py-3 pr-4 text-right">
                  <StatusPill
                    tone={arm.verdict === 'PASS' ? 'pass' : 'fail'}
                    testId={`triangle-verdict-${arm.arm_name}`}
                  >
                    {arm.verdict}
                  </StatusPill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function QdaChartCard({
  qda,
  arms,
}: {
  qda: SensoryPanelResult['qda'];
  arms: TriangleTestArm[];
}) {
  // Build chart data: one row per attribute, one bar per arm.
  const chartData = useMemo(() => {
    return QDA_ATTRIBUTES.map(({ key, label_th, label_en }) => {
      const row: Record<string, string | number> = {
        attribute: `${label_th}\n${label_en}`,
      };
      for (const arm of arms) {
        const armScores = qda[arm.arm_name];
        if (armScores) {
          row[arm.arm_name] = armScores[key];
        }
      }
      return row;
    });
  }, [arms, qda]);

  // Forest-green palette for arms — imported from `src/lib/brandPalette.ts`.
  // ARM_COLORS[0] is always the canonical brand forest green (#2D5A27).

  return (
    <Card>
      <header className="flex items-center gap-3">
        <ClipboardList className="h-5 w-5" style={{ color: FOREST }} aria-hidden="true" />
        <h3 className="font-[Sarabun] text-xl font-bold" style={{ color: FOREST }}>
          QDA Attribute Means · ค่าเฉลี่ย QDA (15 cm scale)
        </h3>
      </header>
      <p className="mt-1 text-sm text-stone-500">
        Higher score = more intense perception. Compare each arm vs Control.
      </p>

      <div
        className="mt-5 h-[360px] w-full"
        role="img"
        aria-label="QDA bar chart comparing sensory attribute means across triangle test arms"
        aria-describedby="qda-chart-sr-table-caption"
        data-testid="qda-chart"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
            <XAxis
              dataKey="attribute"
              tick={{ fontSize: 11, fill: '#57534e' }}
              interval={0}
              height={50}
            />
            <YAxis
              domain={[0, 15]}
              tick={{ fontSize: 11, fill: '#57534e' }}
              label={{
                value: 'Mean (cm)',
                angle: -90,
                position: 'insideLeft',
                style: { fontSize: 11, fill: '#57534e' },
              }}
            />
            <Tooltip
              contentStyle={{
                background: '#fff',
                border: `1px solid ${FOREST}`,
                borderRadius: '1rem',
                fontFamily: 'Sarabun, sans-serif',
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            {arms.map((arm, idx) => (
              <Bar
                key={arm.arm_name}
                dataKey={arm.arm_name}
                fill={ARM_COLORS[idx % ARM_COLORS.length]}
                radius={[6, 6, 0, 0]}
              >
                {chartData.map((_, cellIdx) => (
                  <Cell
                    key={`cell-${arm.arm_name}-${cellIdx}`}
                    fill={ARM_COLORS[idx % ARM_COLORS.length]}
                  />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Screen-reader alternative to the BarChart. Data is derived from the
          same `QDA_ATTRIBUTES` + `qda` source as the chart rows (DRY). */}
      <table className="sr-only" data-testid="qda-chart-sr-table">
        <caption id="qda-chart-sr-table-caption" className="sr-only">
          QDA Attribute Means — comparison across triangle test arms (15 cm line
          scale). Higher score indicates more intense perceived attribute.
        </caption>
        <thead>
          <tr>
            <th scope="col">Attribute</th>
            {arms.map((arm) => (
              <th key={arm.arm_name} scope="col">
                {arm.arm_name} mean (cm)
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {QDA_ATTRIBUTES.map(({ key, label_th, label_en }) => (
            <tr key={key}>
              <th scope="row">
                {label_th} · {label_en}
              </th>
              {arms.map((arm) => {
                const armScores = qda[arm.arm_name];
                const value = armScores ? armScores[key] : null;
                return (
                  <td key={arm.arm_name}>
                    {value === null || value === undefined
                      ? 'no data'
                      : value.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function HedonicTableCard({
  hedonic,
  arms,
}: {
  hedonic: SensoryPanelResult['hedonic'];
  arms: TriangleTestArm[];
}) {
  // For visual scale: ±1.0 on a 9-pt scale is the meaningful Δ range.
  const scaleMax = 1.0;

  return (
    <Card>
      <header>
        <h3 className="font-[Sarabun] text-xl font-bold" style={{ color: FOREST }}>
          Hedonic 9-pt Acceptance · คะแนนความชอบ
        </h3>
        <p className="mt-1 text-sm text-stone-500">
          Mean Δ vs Control · 95% CI · PASS if |Δ| ≤ 0.5 and CI overlaps zero
        </p>
      </header>

      <ul className="mt-5 space-y-4" data-testid="hedonic-list">
        {arms.map((arm) => {
          const entry = hedonic[arm.arm_name];
          if (!entry) {
            return (
              <li
                key={arm.arm_name}
                className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500"
              >
                {arm.arm_name} — no hedonic data submitted
              </li>
            );
          }

          // Map a Δ value in [-scaleMax, +scaleMax] to a 0..100 % position on a track.
          const clamp = (v: number) => Math.max(-scaleMax, Math.min(scaleMax, v));
          const pct = (v: number) => ((clamp(v) + scaleMax) / (2 * scaleMax)) * 100;
          const meanPct = pct(entry.mean_delta);
          const ciLowerPct = pct(entry.ci_lower);
          const ciUpperPct = pct(entry.ci_upper);

          return (
            <li
              key={arm.arm_name}
              className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 p-4"
              data-testid={`hedonic-row-${arm.arm_name}`}
            >
              <div className="flex items-center justify-between">
                <div className="font-[Sarabun] font-semibold text-stone-800">
                  {arm.arm_name}
                </div>
                <StatusPill
                  tone={entry.verdict === 'PASS' ? 'pass' : 'fail'}
                  testId={`hedonic-verdict-${arm.arm_name}`}
                >
                  {entry.verdict}
                </StatusPill>
              </div>

              <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-stone-700">
                <span>
                  Δ mean ={' '}
                  <span className="font-mono font-semibold">
                    {entry.mean_delta >= 0 ? '+' : ''}
                    {entry.mean_delta.toFixed(2)}
                  </span>
                </span>
                <span className="text-stone-600">
                  95% CI [{entry.ci_lower.toFixed(2)}, {entry.ci_upper.toFixed(2)}]
                </span>
              </div>

              {/* CI track: zero-line + CI band + mean marker */}
              <div
                className="relative mt-3 h-3 w-full rounded-full bg-stone-200"
                role="presentation"
              >
                {/* zero line */}
                <div
                  className="absolute top-[-4px] h-5 w-px bg-stone-400"
                  style={{ left: '50%' }}
                  aria-hidden="true"
                />
                {/* CI band */}
                <div
                  className="absolute inset-y-0 rounded-full"
                  style={{
                    left: `${ciLowerPct}%`,
                    width: `${Math.max(2, ciUpperPct - ciLowerPct)}%`,
                    background:
                      entry.verdict === 'PASS'
                        ? HEDONIC_CI_BAND_PASS
                        : HEDONIC_CI_BAND_FAIL,
                  }}
                  aria-hidden="true"
                />
                {/* mean marker */}
                <div
                  className="absolute top-[-3px] h-5 w-1.5 rounded-full"
                  style={{
                    left: `calc(${meanPct}% - 3px)`,
                    background:
                      entry.verdict === 'PASS'
                        ? HEDONIC_MARKER_PASS
                        : HEDONIC_MARKER_FAIL,
                  }}
                  aria-hidden="true"
                />
              </div>

              <div className="mt-1 flex justify-between text-[10px] uppercase tracking-[0.15em] text-stone-600">
                <span>−1.0</span>
                <span>0</span>
                <span>+1.0</span>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function RecommendationCallout({ result }: { result: SensoryPanelResult }) {
  const meta = RECOMMENDATION_META[result.recommendation];
  const toneStyles =
    meta.tone === 'pass'
      ? 'border-emerald-300 bg-emerald-50'
      : meta.tone === 'conditional'
        ? 'border-amber-300 bg-amber-50'
        : 'border-red-300 bg-red-50';

  return (
    <section
      data-testid="recommendation-callout"
      className={`rounded-[2rem] border-2 ${toneStyles} p-7 shadow-sm`}
      aria-labelledby="sensory-recommendation-title"
    >
      <div className="flex items-start gap-4">
        <StatusPill tone={meta.tone}>
          {meta.tone === 'pass' ? 'PASS' : meta.tone === 'conditional' ? 'CONDITIONAL' : 'FAIL'}
        </StatusPill>
        <div className="flex-1">
          <h3
            id="sensory-recommendation-title"
            className="font-[Sarabun] text-2xl font-bold leading-tight"
            style={{ color: FOREST }}
          >
            {meta.title_th}
          </h3>
          <p className="mt-1 text-sm font-semibold text-stone-700">{meta.title_en}</p>
          <p className="mt-3 text-base leading-relaxed text-stone-700">{meta.body_th}</p>
          <p className="mt-1 text-sm leading-relaxed text-stone-500">{meta.body_en}</p>
        </div>
      </div>
    </section>
  );
}

function FlagFlipChecklistCard() {
  return (
    <Card style={{ background: PANEL_BG }}>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h3
            className="font-[Sarabun] text-xl font-bold"
            style={{ color: FOREST }}
          >
            Flag-Flip Gate · 11-Item Approval Checklist
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Read-only summary · ใช้ใน governance layer เท่านั้น (R-04 Human-in-the-Loop)
          </p>
        </div>
        <span className="rounded-full border border-stone-300 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-600">
          Display only
        </span>
      </header>

      <ul className="mt-5 grid gap-2 md:grid-cols-2" data-testid="flag-flip-checklist">
        {FLAG_FLIP_CHECKLIST.map((item) => (
          <li
            key={item.id}
            className="flex items-start gap-3 rounded-[1.25rem] border border-stone-200 bg-white p-3"
          >
            <input
              type="checkbox"
              checked={false}
              readOnly
              disabled
              aria-label={`${item.label_th} (read-only)`}
              className="mt-1 h-4 w-4 cursor-not-allowed accent-stone-400"
            />
            <div className="flex-1">
              <div className="font-[Sarabun] text-sm font-semibold text-stone-800">
                {item.label_th}
              </div>
              <div className="text-xs text-stone-500">{item.label_en}</div>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-xs text-stone-500">
        Source · CP-06-2026-04-19-citrate.md · Approval recorded in <code className="rounded bg-stone-100 px-1 font-mono text-stone-700">tcck_pins</code> ledger.
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------------- */
/*  Public component                                                          */
/* ------------------------------------------------------------------------- */

export interface SensoryPanelResultsTabProps {
  result: SensoryPanelResult | null;
}

export function SensoryPanelResultsTab({ result }: SensoryPanelResultsTabProps) {
  if (result === null) {
    return (
      <div
        className="space-y-6"
        data-testid="sensory-panel-results-tab"
      >
        <PendingValidationCard />
        <FlagFlipChecklistCard />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="sensory-panel-results-tab">
      <PanelMetadataCard result={result} />
      <TriangleTestTable arms={result.arms} />
      <QdaChartCard qda={result.qda} arms={result.arms} />
      <HedonicTableCard hedonic={result.hedonic} arms={result.arms} />
      <RecommendationCallout result={result} />
      <FlagFlipChecklistCard />
    </div>
  );
}

export default SensoryPanelResultsTab;
