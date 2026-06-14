// src/features/channel-profitability/components/ChannelProfitabilityScreen.tsx
// Top-level composition for Channel Profitability (A15). Wires the channel-profitability flow
// in operator order and threads the selection state (Brand_Scope → MenuItem → Channel
// [base Sales_Type + Sub_Channel] + Site_Code + costing date + viability threshold) through
// the already-built, RLS-scoped panels:
//   ChannelInputForm / ChannelInputList            (effective-dated channel-revenue inputs)
//   → ProfitabilityPanel                           (compute + view margins + KPIs; fail-closed)
//   → ChannelRankingTable                          (least→most-profitable ranking + viability)
//   → SnapshotList                                 (draft/posted; post + correction-append —
//                                                    composed from the RLS-scoped profitability read)
//   → ProfitabilityAuditViewer                     (append-only, RLS-scoped audit trail)
// Each section reads the SECURITY INVOKER read RPCs and writes through the SECURITY DEFINER
// mutation RPCs; this screen only arranges them and manages selection with useState (mirroring
// CostingEngineScreen). The ProfitabilityPanel owns its own compute form (incl. the KPI cards
// it renders inline), so the screen-level selection drives the inputs, ranking, snapshot
// composition, and audit. It neither imports nor modifies the legacy src/utils/appDataCosting.ts
// (Req 8.5).
// Validates: Requirements 5.1, 5.5, 6.1, 8.5

import { useMemo, useState } from 'react';
import { useChannelProfitability } from '../hooks/useChannelProfitability';
import type {
  ProfitabilitySnapshot,
  SalesType,
  SubChannel,
} from '../types/channelProfitability';
import { ChannelInputForm } from './ChannelInputForm';
import { ChannelInputList } from './ChannelInputList';
import { ProfitabilityPanel } from './ProfitabilityPanel';
import { ChannelRankingTable } from './ChannelRankingTable';
import { SnapshotList } from './SnapshotList';
import { ProfitabilityAuditViewer } from './ProfitabilityAuditViewer';

const SALES_TYPE_OPTIONS: { value: SalesType; label: string }[] = [
  { value: 'dine_in', label: 'ทานที่ร้าน (Dine-in)' },
  { value: 'delivery', label: 'เดลิเวอรี (Delivery)' },
  { value: 'takeaway', label: 'กลับบ้าน (Takeaway)' },
];

const SUB_CHANNEL_OPTIONS: { value: '' | SubChannel; label: string }[] = [
  { value: '', label: '— (ไม่มี / base Sales_Type)' },
  { value: 'grabfood', label: 'GrabFood' },
  { value: 'lineman', label: 'LINEMAN' },
  { value: 'robinhood', label: 'Robinhood' },
  { value: 'line_oa', label: 'LINE OA' },
  { value: 'first_party', label: 'ช่องทางตรง (First-party)' },
];

interface ChannelProfitabilityScreenProps {
  /** Optional initial Brand_Scope (A1 company_id) to pre-fill the scope field. */
  initialBrandScope?: string;
}

export function ChannelProfitabilityScreen({
  initialBrandScope = '',
}: ChannelProfitabilityScreenProps) {
  // ===== Selection state (Brand_Scope → MenuItem → Channel → date) =====
  const [brandScope, setBrandScope] = useState(initialBrandScope);
  const [menuItemId, setMenuItemId] = useState('');
  const [baseSalesType, setBaseSalesType] = useState<SalesType>('dine_in');
  const [subChannel, setSubChannel] = useState<SubChannel | ''>('');
  const [siteCode, setSiteCode] = useState('');
  const [costingDate, setCostingDate] = useState('');
  const [viabilityThreshold, setViabilityThreshold] = useState('0');

  // Compose the SnapshotList input from the RLS-scoped profitability read for the selected
  // subject + channel; posting / correction only ever act on a single snapshot id, so the
  // list is assembled here from the read rather than owning its own fetch (mirrors
  // CostingEngineScreen).
  const profitabilityQuery = useChannelProfitability(
    {
      menuItemId,
      baseSalesType,
      subChannel: subChannel === '' ? null : subChannel,
      costingDate,
    },
    { enabled: menuItemId.length > 0 && costingDate.length > 0 },
  );

  const snapshots = useMemo<ProfitabilitySnapshot[]>(
    () => (profitabilityQuery.data ? [profitabilityQuery.data] : []),
    [profitabilityQuery.data],
  );

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  const parsedThreshold = Number(viabilityThreshold);
  const rankingThreshold = Number.isFinite(parsedThreshold) ? parsedThreshold : 0;

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-stone-900">
            กำไรต่อช่องทางการขาย (Channel Profitability)
          </h1>
          <p className="text-sm text-stone-500">
            คำนวณกำไรต่อช่องทางการขายของเมนูแต่ละรายการ — รายได้สุทธิ ChannelMargin
            ContributionMargin และ KPI ต่อช่องทาง พร้อมจัดอันดับและธงความคุ้มค่า A15
            ใช้ฐานต้นทุนจาก A14 แบบ verbatim (ไม่คำนวณต้นทุนเอง) หยุดทันทีเมื่อฐานต้นทุนไม่พร้อมใช้งาน
            และสแนปช็อตที่เผยแพร่แล้วแก้ไขไม่ได้
          </p>
        </header>

        {/* Scope + channel-subject controls */}
        <section className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-stone-800">
            ขอบเขตและช่องทาง (Scope & channel subject)
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-brand-scope" className="text-xs font-medium text-stone-700">
                ขอบเขตแบรนด์ (Brand_Scope / company_id)
              </label>
              <input
                id="cp-brand-scope"
                type="text"
                value={brandScope}
                onChange={(event) => setBrandScope(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-menu-item" className="text-xs font-medium text-stone-700">
                รหัสเมนู A3 (MenuItem id)
              </label>
              <input
                id="cp-menu-item"
                type="text"
                value={menuItemId}
                onChange={(event) => setMenuItemId(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-sales-type" className="text-xs font-medium text-stone-700">
                ช่องทางการขาย (Sales_Type)
              </label>
              <select
                id="cp-sales-type"
                value={baseSalesType}
                onChange={(event) => setBaseSalesType(event.target.value as SalesType)}
                className={inputClass}
              >
                {SALES_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-sub-channel" className="text-xs font-medium text-stone-700">
                ช่องทางย่อย (Sub_Channel)
              </label>
              <select
                id="cp-sub-channel"
                value={subChannel}
                onChange={(event) => setSubChannel(event.target.value as SubChannel | '')}
                className={inputClass}
              >
                {SUB_CHANNEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-site-code" className="text-xs font-medium text-stone-700">
                รหัสสาขา (Site_Code) — ไม่บังคับสำหรับการจัดอันดับ
              </label>
              <input
                id="cp-site-code"
                type="text"
                value={siteCode}
                onChange={(event) => setSiteCode(event.target.value)}
                placeholder="BKK-SILOM-01"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-costing-date" className="text-xs font-medium text-stone-700">
                วันคิดต้นทุน (Costing Date)
              </label>
              <input
                id="cp-costing-date"
                type="date"
                value={costingDate}
                onChange={(event) => setCostingDate(event.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="cp-viability-threshold"
                className="text-xs font-medium text-stone-700"
              >
                เกณฑ์ความคุ้ม Profit % (Viability threshold)
              </label>
              <input
                id="cp-viability-threshold"
                type="number"
                step="0.01"
                value={viabilityThreshold}
                onChange={(event) => setViabilityThreshold(event.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* 1. Effective-dated channel-revenue inputs (create + list/retire) */}
        <ChannelInputForm menuItemId={menuItemId} brandScope={brandScope} />
        <ChannelInputList menuItemId={menuItemId} brandScope={brandScope} />

        {/* 2. Compute + view channel profitability (margins + KPIs; fail-closed) */}
        <ProfitabilityPanel />

        {/* 3. Least→most-profitable channel ranking + viability flags */}
        {menuItemId.length > 0 && brandScope.length > 0 ? (
          <ChannelRankingTable
            args={{
              menuItemId,
              brandScope,
              siteCode: siteCode.trim() === '' ? null : siteCode.trim(),
              costingDate: costingDate.trim() === '' ? null : costingDate.trim(),
              viabilityThreshold: rankingThreshold,
            }}
          />
        ) : (
          <div className="rounded-[2rem] border border-stone-100 bg-white p-6 text-center text-sm text-stone-500 shadow-sm">
            ระบุ MenuItem และ Brand_Scope เพื่อดูการจัดอันดับช่องทาง
          </div>
        )}

        {/* 4. Draft vs posted snapshots (composed from the profitability read) +
               correction-append flow */}
        <SnapshotList snapshots={snapshots} />

        {/* 5. Filterable, RLS-scoped, append-only audit trail */}
        <ProfitabilityAuditViewer initialBrandScope={brandScope} />
      </div>
    </div>
  );
}
