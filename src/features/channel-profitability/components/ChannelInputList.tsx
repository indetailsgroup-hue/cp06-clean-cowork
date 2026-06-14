// src/features/channel-profitability/components/ChannelInputList.tsx
// RLS-scoped list of the effective-dated channel-revenue inputs (ChannelPrice /
// AggregatorCommission / PlatformFee) for a MenuItem + Brand_Scope. Reads
// useChannelInputs(menuItemId, brandScope) — a direct, RLS-scoped read of the
// channel_revenue_input table behind the same Finance/Costing gate as the read RPCs —
// and renders one row per input grouped by Channel (base Sales_Type + Sub_Channel) and
// kind, showing its effective window, scope/site, value, and VAT handling.
//
// An open-window input (effective_end === null) carries a retire control wired to
// useRetireChannelInput() (retire_channel_input): retiring closes the window at a chosen
// end date (append-style; never deletes history). The SECURITY DEFINER RPC re-checks the
// Costing_Role (42501) and rejects an effective_end that is not strictly after the input's
// start (check_violation); both surface as a NON-RETRYABLE inline warning (mirrors
// CostRateList). Handles the loading / empty / error states.
// Requirements: 1.1

import { useState } from 'react';
import {
  useChannelInputs,
  useRetireChannelInput,
} from '../hooks/useChannelInputs';
import { isChannelProfitabilityRpcError } from '../hooks/channelProfitabilityErrors';
import type {
  ChannelInputKind,
  ChannelRevenueInputRow,
  CostScope,
  SalesType,
  SubChannel,
  VatHandling,
} from '../types/channelProfitability';

// ===== Display constants =====

const KIND_LABELS: Record<ChannelInputKind, string> = {
  channel_price: 'ราคาขาย (Channel Price)',
  aggregator_commission: 'ค่าคอมมิชชัน (Aggregator Commission)',
  platform_fee: 'ค่าธรรมเนียมแพลตฟอร์ม (Platform Fee)',
};

const KIND_BADGE_STYLES: Record<ChannelInputKind, string> = {
  channel_price: 'border-sky-200 bg-sky-50 text-sky-700',
  aggregator_commission: 'border-amber-200 bg-amber-50 text-amber-700',
  platform_fee: 'border-violet-200 bg-violet-50 text-violet-700',
};

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานในร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'ซื้อกลับ (Takeaway)',
};

const SUB_CHANNEL_LABELS: Record<SubChannel, string> = {
  grabfood: 'GrabFood',
  lineman: 'LINEMAN',
  robinhood: 'Robinhood',
  line_oa: 'LINE OA',
  first_party: 'First-party',
};

const SCOPE_LABELS: Record<CostScope, string> = {
  site: 'เฉพาะสาขา (Site)',
  brand: 'ทั้งแบรนด์ (Brand)',
};

const SCOPE_BADGE_STYLES: Record<CostScope, string> = {
  site: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  brand: 'border-indigo-200 bg-indigo-50 text-indigo-700',
};

const VAT_LABELS: Record<VatHandling, string> = {
  inclusive: 'รวม VAT (Inclusive)',
  exclusive: 'ไม่รวม VAT (Exclusive)',
};

// ===== Helpers =====

function channelLabel(input: ChannelRevenueInputRow): string {
  const base = SALES_TYPE_LABELS[input.base_sales_type];
  if (input.sub_channel === null) return base;
  return `${base} · ${SUB_CHANNEL_LABELS[input.sub_channel]}`;
}

// A commission is a percentage; price/fee is a currency amount.
function formatValue(input: ChannelRevenueInputRow): string {
  if (input.kind === 'aggregator_commission') {
    return `${input.value}%`;
  }
  return `${input.value}`;
}

function formatDate(isoString: string | null): string {
  if (!isoString) return '—';
  try {
    return new Date(isoString).toLocaleDateString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return isoString;
  }
}

// ===== Error classification (mirrors the costing/recipe house pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isChannelProfitabilityRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message:
          'ไม่มีสิทธิ์ปลดอินพุตช่องทาง — ต้องเป็น Costing_Role (finance / operations / admin)',
      };
    }
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ไม่สามารถปลดอินพุตได้ — วันที่สิ้นสุดต้องอยู่หลังวันที่เริ่มมีผล',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการปลดอินพุตช่องทาง';
  return { kind: 'retryable', message };
}

// ===== Sub-component: a single channel-input row =====

interface ChannelInputRowItemProps {
  input: ChannelRevenueInputRow;
}

function ChannelInputRowItem({ input }: ChannelInputRowItemProps) {
  const retire = useRetireChannelInput();
  const isOpenWindow = input.effective_end === null;
  const [endDate, setEndDate] = useState('');
  const [showRetire, setShowRetire] = useState(false);

  const retiringThis =
    retire.isPending && retire.variables?.input_id === input.id;
  const feedback = retire.isError ? classifyError(retire.error) : null;

  const onRetire = () => {
    if (endDate.trim() === '') return;
    retire.mutate(
      { input_id: input.id, effective_end: endDate },
      {
        onSuccess: () => {
          setShowRetire(false);
          setEndDate('');
        },
      },
    );
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${KIND_BADGE_STYLES[input.kind]}`}
          >
            {KIND_LABELS[input.kind]}
          </span>
          <span className="font-semibold text-stone-800">{channelLabel(input)}</span>
          <span aria-hidden="true" className="text-stone-300">
            ·
          </span>
          <span className="font-semibold text-stone-800">{formatValue(input)}</span>
          {input.kind === 'channel_price' && input.vat_handling && (
            <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 text-stone-600">
              {VAT_LABELS[input.vat_handling]}
            </span>
          )}
          {isOpenWindow && (
            <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-green-700">
              ใช้งานอยู่ (Open)
            </span>
          )}
        </div>

        {isOpenWindow && !showRetire && (
          <button
            type="button"
            onClick={() => setShowRetire(true)}
            aria-label={`ปลดอินพุตช่องทาง ${channelLabel(input)} (Retire channel input)`}
            className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
          >
            ปลด (Retire)
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${SCOPE_BADGE_STYLES[input.scope]}`}
        >
          {SCOPE_LABELS[input.scope]}
        </span>
        {input.scope === 'site' && input.site_code && (
          <span className="font-mono text-stone-500">{input.site_code}</span>
        )}
        <span aria-hidden="true" className="text-stone-300">
          ·
        </span>
        <span>
          เริ่ม {formatDate(input.effective_date)} → สิ้นสุด{' '}
          {formatDate(input.effective_end)}
        </span>
      </div>

      {isOpenWindow && showRetire && (
        <div className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-2">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`retire-end-${input.id}`}
              className="text-xs font-medium text-stone-700"
            >
              วันที่สิ้นสุด (Effective End)
            </label>
            <input
              id={`retire-end-${input.id}`}
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-stone-200 bg-white p-2 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
            />
          </div>
          <button
            type="button"
            onClick={onRetire}
            disabled={retiringThis || endDate.trim() === ''}
            aria-disabled={retiringThis || endDate.trim() === ''}
            className="rounded-lg bg-[#2D5A27] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {retiringThis ? 'กำลังปลด...' : 'ยืนยันปลด'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowRetire(false);
              setEndDate('');
            }}
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-50"
          >
            ยกเลิก
          </button>
        </div>
      )}

      {feedback?.kind === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          {feedback.message}
        </div>
      )}
      {feedback?.kind === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}
    </li>
  );
}

// ===== Main component =====

interface ChannelInputListProps {
  menuItemId: string;
  brandScope: string;
}

export function ChannelInputList({ menuItemId, brandScope }: ChannelInputListProps) {
  const { data, isLoading, isError, error } = useChannelInputs(menuItemId, brandScope);
  const inputs = data ?? [];
  const ready = menuItemId.length > 0 && brandScope.length > 0;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        อินพุตรายได้ช่องทาง (Channel Revenue Inputs)
      </h2>

      {!ready && (
        <div className="py-8 text-center text-sm text-stone-500">
          ระบุรหัสเมนู (MenuItem) และ Brand_Scope เพื่อดูอินพุตรายได้ช่องทาง
        </div>
      )}

      {ready && (
        <>
          {isLoading && (
            <div className="py-8 text-center text-stone-500" aria-live="polite">
              กำลังโหลดข้อมูล...
            </div>
          )}

          {isError && (
            <div className="py-8 text-center text-red-600" role="alert">
              เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดอินพุตช่องทางได้'}
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {inputs.length === 0 ? (
                <div className="py-8 text-center text-stone-500">
                  ยังไม่มีอินพุตรายได้ช่องทางสำหรับเมนูนี้
                </div>
              ) : (
                <ul
                  className="flex flex-col gap-3"
                  aria-label="รายการอินพุตรายได้ช่องทาง"
                >
                  {inputs.map((input) => (
                    <ChannelInputRowItem key={input.id} input={input} />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
