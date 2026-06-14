// src/features/channel-profitability/components/ChannelCostUnavailableNotice.tsx
// Reusable FAIL-CLOSED banner (A15). When the A14_Cost_Basis required for a channel
// computation is missing, unposted, or otherwise unavailable, A15 produces NO profitability
// result and writes NO snapshot — it emits an explicit `channel_cost_unavailable` outcome and
// substitutes NO default or zero cost (Req 2.7). The compute RPC raises this `using errcode =
// 'check_violation'`, which the hooks surface as a non-retryable ChannelProfitabilityRpcError
// whose `channelCostUnavailable` flag is detected by `isChannelCostUnavailableError`.
//
// This presentation-only component renders that fail-closed state consistently wherever it
// surfaces, so the operator always sees the same clear, visually distinct "cannot compute:
// A14 cost basis unavailable" message rather than a silent zero or partial margin. It owns no
// data and performs no fetching — callers pass the failure context.
// Validates: Requirements 2.7

import type { SalesType, SubChannel } from '../types/channelProfitability';

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

const SUB_CHANNEL_LABELS: Record<SubChannel, string> = {
  grabfood: 'GrabFood',
  lineman: 'LINEMAN',
  robinhood: 'Robinhood',
  line_oa: 'LINE OA',
  first_party: 'ช่องทางตรง (First-party)',
};

export interface ChannelCostUnavailableNoticeProps {
  /** The MenuItem whose A14 cost basis was unavailable (if known). */
  menuItemId?: string;
  /** The base Sales_Type the computation was requested for (if known). */
  baseSalesType?: SalesType;
  /** The Sub_Channel refinement (if any). */
  subChannel?: SubChannel | null;
  /** The raw RPC / outcome message, surfaced verbatim for diagnosis. */
  message?: string | null;
  /** Optional context label for where the fail-closed state surfaced. */
  context?: string;
}

export function ChannelCostUnavailableNotice({
  menuItemId,
  baseSalesType,
  subChannel,
  message,
  context,
}: ChannelCostUnavailableNoticeProps) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex flex-col gap-2 rounded-[1.25rem] border border-red-300 bg-red-50/80 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-red-800">
          หยุดการคำนวณ (Fail Closed) — Channel Cost Unavailable
        </h3>
        {context && (
          <span className="inline-flex items-center rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-xs font-medium text-red-700">
            {context}
          </span>
        )}
      </div>

      <p className="text-xs text-red-700">
        ไม่สามารถคำนวณกำไรต่อช่องทางได้: ฐานต้นทุนจาก A14 (A14_Cost_Basis) หายไป ยังไม่ถูกเผยแพร่
        หรือไม่พร้อมใช้งาน จึงไม่มีการสร้างผลลัพธ์หรือสแนปช็อตใด ๆ และจะไม่แทนค่าต้นทุนด้วยศูนย์หรือค่าเริ่มต้น
        — cannot compute channel profitability: the A14 cost basis is unavailable.
      </p>

      {(menuItemId || baseSalesType || subChannel) && (
        <dl className="grid grid-cols-1 gap-1 text-xs text-red-700 sm:grid-cols-2">
          {menuItemId && (
            <div className="flex justify-between gap-2">
              <dt className="text-red-400">Menu Item</dt>
              <dd className="truncate font-mono">{menuItemId}</dd>
            </div>
          )}
          {baseSalesType && (
            <div className="flex justify-between gap-2">
              <dt className="text-red-400">Sales_Type</dt>
              <dd>{SALES_TYPE_LABELS[baseSalesType]}</dd>
            </div>
          )}
          {subChannel && (
            <div className="flex justify-between gap-2">
              <dt className="text-red-400">Sub_Channel</dt>
              <dd>{SUB_CHANNEL_LABELS[subChannel]}</dd>
            </div>
          )}
        </dl>
      )}

      {message && (
        <p className="mt-1 rounded-lg border border-red-200 bg-white px-3 py-2 font-mono text-xs text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
