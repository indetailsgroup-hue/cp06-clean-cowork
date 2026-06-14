// src/features/channel-profitability/components/ChannelRankingTable.tsx
// Channel ranking table (A15). Reads useChannelRanking(get_channel_ranking) and renders a
// MenuItem's Channels ordered ASCENDING by ChannelMargin — least profitable first (Req 4.1) —
// with the canonical tie-break already applied server-side (Req 4.2). Each ranked row carries
// ChannelMargin, ContributionMargin, Profit_%, Channel_Food_Cost_%, and the viability flag
// (Req 4.3, 4.4); the least- and most-profitable Channels are called out (Req 4.3). Any
// offered Channel whose A14 basis was unavailable at compute time is rendered in a DISTINCT
// `channel_cost_unavailable` section WITHOUT a rank position (Req 4.5), and a MenuItem that
// offers no Channels renders an explicit EMPTY state rather than an error (Req 4.6).
// KPI percents are null when their own denominator is zero/absent and render as a distinct
// "—" rather than 0 (Req 3.x).
// Validates: Requirements 4.1, 4.3, 4.4, 4.5, 4.6

import {
  useChannelRanking,
  type ChannelRankingArgs,
  type ChannelRankingEntry,
  type ChannelRankingUnavailableEntry,
} from '../hooks/useChannelRanking';
import type { SalesType, SubChannel } from '../types/channelProfitability';

// ===== Display constants =====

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

// ===== Helpers =====

const currency = new Intl.NumberFormat('th-TH', {
  style: 'currency',
  currency: 'THB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percent = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(value: number): string {
  return Number.isFinite(value) ? currency.format(value) : '—';
}

// A null/absent KPI percent renders as a distinct "—", never 0 (Req 3.x).
function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${percent.format(value)}%`;
}

function channelLabel(baseSalesType: SalesType, subChannel: SubChannel | null): string {
  const base = SALES_TYPE_LABELS[baseSalesType] ?? baseSalesType;
  if (!subChannel) return base;
  const sub = SUB_CHANNEL_LABELS[subChannel] ?? subChannel;
  return `${base} · ${sub}`;
}

// ===== Sub-component: a single ranked row =====

interface RankRowProps {
  entry: ChannelRankingEntry;
  isLeast: boolean;
  isMost: boolean;
}

function RankRow({ entry, isLeast, isMost }: RankRowProps) {
  return (
    <tr className="border-b border-stone-100 last:border-0">
      <th scope="row" className="px-3 py-2.5 text-left">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-stone-100 text-xs font-bold text-stone-600">
            {entry.rank}
          </span>
          <div className="flex flex-col">
            <span className="font-medium text-stone-800">
              {channelLabel(entry.base_sales_type, entry.sub_channel)}
            </span>
            <span className="flex flex-wrap gap-1">
              {isLeast && (
                <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[0.65rem] font-medium text-red-700">
                  กำไรน้อยที่สุด (Least)
                </span>
              )}
              {isMost && (
                <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-1.5 py-0.5 text-[0.65rem] font-medium text-green-700">
                  กำไรมากที่สุด (Most)
                </span>
              )}
            </span>
          </div>
        </div>
      </th>
      <td
        className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
          entry.channel_margin < 0 ? 'text-red-700' : 'text-stone-800'
        }`}
      >
        {formatMoney(entry.channel_margin)}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums text-stone-700">
        {formatMoney(entry.contribution_margin)}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums text-stone-700">
        {formatPercent(entry.profit_percent)}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums text-stone-700">
        {formatPercent(entry.channel_food_cost_percent)}
      </td>
      <td className="px-3 py-2.5 text-center">
        {entry.viability ? (
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
            ไม่คุ้ม (Unviable)
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
            คุ้ม (Viable)
          </span>
        )}
      </td>
    </tr>
  );
}

// ===== Sub-component: the channel_cost_unavailable section (Req 4.5) =====

function UnavailableSection({
  entries,
}: {
  entries: ChannelRankingUnavailableEntry[];
}) {
  if (entries.length === 0) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-4 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50/70 p-4"
    >
      <h4 className="text-sm font-bold text-red-800">
        ช่องทางที่ไม่มีฐานต้นทุน A14 (Channel cost unavailable)
      </h4>
      <p className="text-xs text-red-700">
        ช่องทางต่อไปนี้ไม่มีฐานต้นทุนจาก A14 ที่พร้อมใช้งาน จึงไม่ถูกจัดอันดับและไม่แทนด้วยต้นทุนศูนย์ (Req 4.5).
      </p>
      <ul className="flex flex-col gap-1.5" aria-label="ช่องทางที่ไม่มีฐานต้นทุน">
        {entries.map((entry) => (
          <li
            key={entry.channel}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs"
          >
            <span className="font-medium text-red-800">
              {channelLabel(entry.base_sales_type, entry.sub_channel)}
            </span>
            <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[0.65rem] font-medium text-red-700">
              channel_cost_unavailable
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ===== Main component =====

export interface ChannelRankingTableProps {
  args: ChannelRankingArgs;
}

export function ChannelRankingTable({ args }: ChannelRankingTableProps) {
  const { data, isLoading, isError, error } = useChannelRanking(args);

  const ranking = data?.ranking ?? [];
  const unavailable = data?.unavailable ?? [];
  const isEmpty = ranking.length === 0 && unavailable.length === 0;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-lg font-bold text-stone-800">
        การจัดอันดับช่องทาง (Channel Ranking)
      </h2>
      <p className="mb-5 text-xs text-stone-500">
        เรียงจากกำไรน้อยที่สุดไปมากที่สุด (least → most profitable) ตาม ChannelMargin
        พร้อมธงความคุ้มค่าของแต่ละช่องทาง
      </p>

      {isLoading && (
        <div className="py-8 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดการจัดอันดับ...
        </div>
      )}

      {isError && (
        <div className="py-8 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดการจัดอันดับช่องทางได้'}
        </div>
      )}

      {!isLoading && !isError && (
        <>
          {isEmpty ? (
            <div className="py-8 text-center text-sm text-stone-500">
              ยังไม่มีช่องทางการขายสำหรับเมนูนี้ในขอบเขตและวันที่ที่เลือก
              <span className="mt-1 block text-xs text-stone-400">
                (No channels offered — empty ranking)
              </span>
            </div>
          ) : (
            <>
              {ranking.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <caption className="sr-only">
                      การจัดอันดับช่องทางการขายเรียงจากกำไรน้อยที่สุดไปมากที่สุด
                    </caption>
                    <thead>
                      <tr className="border-b border-stone-200 text-xs text-stone-400">
                        <th scope="col" className="px-3 py-2 text-left font-medium">
                          อันดับ / ช่องทาง (Rank / Channel)
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          ChannelMargin
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          ContributionMargin
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Profit %
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Food Cost %
                        </th>
                        <th scope="col" className="px-3 py-2 text-center font-medium">
                          ความคุ้ม (Viability)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranking.map((entry) => (
                        <RankRow
                          key={entry.channel}
                          entry={entry}
                          isLeast={data?.least_profitable === entry.channel}
                          isMost={data?.most_profitable === entry.channel}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <UnavailableSection entries={unavailable} />
            </>
          )}
        </>
      )}
    </div>
  );
}
