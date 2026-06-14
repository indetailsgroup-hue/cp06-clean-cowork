// src/features/ai-predictive-ordering/components/PurchaseOrderLineRow.tsx
// Per-line review row for a Purchase_Order. Presents the demand/supply breakdown
// (Ingredient_Demand, effective On_Hand_Stock, Projected_Stock_On_Delivery,
// Net_Requirement, Pack_Size), the immutable AI_Suggested_Quantity, and the
// derived effective Order_Quantity (coalesce(override_qty, ai_suggested_qty) via
// the pure orderMath.effectiveQty). CCP lines are highlighted. Below the summary
// it composes the decision-support context badge, the override control, and the
// session-scoped on-hand adjust control.
// Validates: Requirements 5.1, 6.1, 6.2, 6.4, 7.1, 7.2, 7.3

import type { PurchaseOrderLineView } from '../types/ordering';
import { effectiveQty } from '../utils/orderMath';
import { SuggestionContextBadge } from './SuggestionContextBadge';
import { OverrideQtyControl } from './OverrideQtyControl';
import { OnHandAdjustControl } from './OnHandAdjustControl';

interface PurchaseOrderLineRowProps {
  /** The line view returned by get_po_lines (keyed by `line_id`). */
  line: PurchaseOrderLineView;
  /** The ordering_session id the parent PO belongs to (for on-hand adjust). */
  sessionId: string;
  /** The ingredient id for this line (used by the on-hand adjust control). */
  ingredientId: string;
}

const formatQty = (value: number): string =>
  value.toLocaleString('th-TH', { maximumFractionDigits: 2 });

// A single labeled metric cell in the demand/supply breakdown.
function Metric({
  label,
  value,
  unit,
}: {
  label: string;
  value: number;
  unit?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
        {label}
      </span>
      <span className="font-mono text-sm text-stone-700">
        {formatQty(value)}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
  );
}

export function PurchaseOrderLineRow({
  line,
  sessionId,
  ingredientId,
}: PurchaseOrderLineRowProps) {
  // Derive the effective Order_Quantity from the immutable AI suggestion plus the
  // layered override — the suggestion is never mutated (Req 6.2; P9).
  const effective = effectiveQty(line.ai_suggested_qty, line.override_qty);
  const hasOverride = line.override_qty != null;

  return (
    <div
      className={`flex flex-col gap-4 rounded-[1.5rem] border bg-white p-5 shadow-sm ${
        line.is_ccp ? 'border-amber-300 ring-1 ring-amber-200' : 'border-stone-100'
      }`}
    >
      {/* Header: ingredient identity + CCP flag */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold text-stone-800">{line.ingredient_name}</span>
          <span className="font-mono text-xs text-stone-400">{line.ingredient_code}</span>
        </div>
        <div className="flex items-center gap-2">
          {line.is_ccp && (
            <span
              className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
              title="Critical Control Point ingredient — always human-gated."
            >
              CCP
            </span>
          )}
          {!line.within_par && (
            <span
              className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600"
              title="Order quantity is above the branch par level."
            >
              เกิน par
            </span>
          )}
        </div>
      </div>

      {/* Demand / supply / net breakdown */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        <Metric label="ความต้องการ" value={line.ingredient_demand} />
        <Metric label="สต๊อกคงเหลือ" value={line.on_hand_effective} />
        <Metric label="กำลังจะมาถึง" value={line.projected_on_delivery} />
        <Metric label="ต้องสั่งสุทธิ" value={line.net_requirement} />
        <Metric label="ขนาดแพ็ค" value={line.pack_size} />
      </div>

      {/* AI suggestion preserved beside the effective order quantity (P9) */}
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
        <div className="flex items-baseline gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
            AI แนะนำ
          </span>
          <span className="font-mono text-sm text-stone-700">
            {formatQty(line.ai_suggested_qty)} แพ็ค
          </span>
        </div>
        <span aria-hidden="true" className="text-stone-300">
          →
        </span>
        <div className="flex items-baseline gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
            สั่งจริง
          </span>
          <span
            className={`font-mono text-sm font-semibold ${
              hasOverride ? 'text-[#2D5A27]' : 'text-stone-700'
            }`}
          >
            {formatQty(effective)} แพ็ค
          </span>
        </div>
        <SuggestionContextBadge
          lastOrderQty={line.last_order_qty}
          nWeekAverageQty={line.n_week_average_qty}
          unitLabel="แพ็ค"
        />
      </div>

      {/* Controls: override (whole packs) + session-scoped on-hand adjust */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OverrideQtyControl
          lineId={line.line_id}
          aiSuggestedQty={line.ai_suggested_qty}
          overrideQty={line.override_qty}
          unitLabel="แพ็ค"
        />
        <OnHandAdjustControl
          sessionId={sessionId}
          ingredientId={ingredientId}
          currentOnHand={line.on_hand_effective}
        />
      </div>
    </div>
  );
}
