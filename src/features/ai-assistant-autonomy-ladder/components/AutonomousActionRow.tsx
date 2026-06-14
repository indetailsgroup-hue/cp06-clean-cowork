// src/features/ai-assistant-autonomy-ladder/components/AutonomousActionRow.tsx
// A single append-only autonomous_action_log entry. Shows action_type, principal,
// site_code, the tier_used badge (L0–L3), the guardrail_result badge
// (pass/fail/not_evaluated), and executed_at. It surfaces the reversible-window
// state: an executed L3 action (tier_used = L3_auto_with_notify, guardrail_result =
// pass) that is still within reversible_until and not yet reversed renders the
// ReverseActionControl; once reversed (reversed_at set, or this is itself a reversal
// row with detail.mode = 'action_reversed') it shows a "reversed" badge instead.
// The before/after payload JSON is expandable in <pre> (mirrors POAuditViewer).
// Validates: Requirements 6.1, 7.1, 7.2, 7.3, 11.1

import { useState } from 'react';
import type {
  AutonomousActionLogEntry,
  AutonomyTier,
  GuardrailResult,
} from '../types/autonomy';
import { ReverseActionControl } from './ReverseActionControl';

interface AutonomousActionRowProps {
  /** The append-only action log entry to render. */
  entry: AutonomousActionLogEntry;
}

// ===== Constants =====

const TIER_LABELS: Record<AutonomyTier, string> = {
  L0_advisory: 'L0 · ให้คำแนะนำ',
  L1_propose: 'L1 · เสนอ',
  L2_auto_within_guardrail: 'L2 · อัตโนมัติในกรอบ',
  L3_auto_with_notify: 'L3 · อัตโนมัติพร้อมแจ้งเตือน',
};

const TIER_BADGE_STYLES: Record<AutonomyTier, string> = {
  L0_advisory: 'bg-stone-50 text-stone-700 border-stone-200',
  L1_propose: 'bg-blue-50 text-blue-700 border-blue-200',
  L2_auto_within_guardrail: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  L3_auto_with_notify: 'bg-purple-50 text-purple-700 border-purple-200',
};

const GUARDRAIL_LABELS: Record<GuardrailResult, string> = {
  pass: 'ผ่าน Guardrail',
  fail: 'ไม่ผ่าน Guardrail',
  not_evaluated: 'ไม่ได้ประเมิน',
};

const GUARDRAIL_BADGE_STYLES: Record<GuardrailResult, string> = {
  pass: 'bg-green-50 text-green-700 border-green-200',
  fail: 'bg-red-50 text-red-700 border-red-200',
  not_evaluated: 'bg-stone-50 text-stone-600 border-stone-200',
};

// ===== Helpers =====

function formatDateTime(isoString: string): string {
  try {
    return new Date(isoString).toLocaleString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function formatState(state: unknown): string {
  if (state === null || state === undefined) return '—';
  try {
    return JSON.stringify(state, null, 2);
  } catch {
    return String(state);
  }
}

function tierLabel(tier: AutonomyTier): string {
  return TIER_LABELS[tier] ?? tier;
}

function tierBadgeStyle(tier: AutonomyTier): string {
  return TIER_BADGE_STYLES[tier] ?? 'bg-stone-50 text-stone-700 border-stone-200';
}

function guardrailLabel(result: GuardrailResult): string {
  return GUARDRAIL_LABELS[result] ?? result;
}

function guardrailBadgeStyle(result: GuardrailResult): string {
  return GUARDRAIL_BADGE_STYLES[result] ?? 'bg-stone-50 text-stone-600 border-stone-200';
}

// Whether this row is itself a reversal entry (detail.mode = 'action_reversed').
function isReversalRow(detail: unknown): boolean {
  return (
    typeof detail === 'object' &&
    detail !== null &&
    (detail as { mode?: unknown }).mode === 'action_reversed'
  );
}

// ===== Component =====

export function AutonomousActionRow({ entry }: AutonomousActionRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  // An action is already reversed if its own reversed_at is stamped, or this row is
  // the appended reversal entry (detail.mode = 'action_reversed').
  const alreadyReversed = entry.reversed_at !== null || isReversalRow(entry.detail);

  // The reverse control is offered only for an executed L3 action with a passing
  // guardrail, a reversible window deadline, and not already reversed; the control
  // itself enforces now < reversible_until (Req 7.1, 7.2, 7.3).
  const showReverseControl =
    entry.tier_used === 'L3_auto_with_notify' &&
    entry.guardrail_result === 'pass' &&
    entry.reversible_until !== null &&
    !alreadyReversed;

  return (
    <div className="flex flex-col gap-3 rounded-[1.5rem] border border-stone-100 bg-white p-5 shadow-sm">
      {/* Header: action identity + tier/guardrail badges */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold text-stone-800">{entry.action_type}</span>
          <span className="font-mono text-xs text-stone-400">
            {entry.principal}
            {entry.site_code ? ` · ${entry.site_code}` : ''}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${tierBadgeStyle(entry.tier_used)}`}
          >
            {tierLabel(entry.tier_used)}
          </span>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${guardrailBadgeStyle(entry.guardrail_result)}`}
          >
            {guardrailLabel(entry.guardrail_result)}
          </span>
          {alreadyReversed && (
            <span
              className="inline-flex items-center rounded-full border border-stone-300 bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600"
              title="การกระทำนี้ถูกย้อนกลับแล้ว"
            >
              ย้อนกลับแล้ว
            </span>
          )}
        </div>
      </div>

      {/* Executed timestamp */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-stone-500">
        <span>
          ดำเนินการเมื่อ:{' '}
          <span className="font-mono text-stone-700">{formatDateTime(entry.executed_at)}</span>
        </span>
        {entry.reversible_until && (
          <span>
            ย้อนกลับได้ถึง:{' '}
            <span className="font-mono text-stone-700">
              {formatDateTime(entry.reversible_until)}
            </span>
          </span>
        )}
        {entry.reversed_at && (
          <span>
            ย้อนกลับเมื่อ:{' '}
            <span className="font-mono text-stone-700">{formatDateTime(entry.reversed_at)}</span>
            {entry.reversed_by ? ` (${entry.reversed_by})` : ''}
          </span>
        )}
      </div>

      {/* L3 reverse control within the reversible window (Req 7.1, 7.2, 7.3) */}
      {showReverseControl && entry.reversible_until && (
        <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
          <ReverseActionControl
            actionLogId={entry.id}
            reversibleUntil={entry.reversible_until}
          />
        </div>
      )}

      {/* Expandable before/after payload JSON (mirrors POAuditViewer) */}
      <div>
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          aria-expanded={isExpanded}
          aria-label={`${isExpanded ? 'ซ่อน' : 'ดู'}ข้อมูล payload ก่อน/หลังของรายการนี้`}
          className="flex items-center gap-1 text-xs font-medium text-[#2D5A27] transition-colors hover:text-[#1e3d1a]"
        >
          <span
            className={`inline-block transition-transform ${isExpanded ? 'rotate-90' : ''}`}
            aria-hidden="true"
          >
            ▶
          </span>
          {isExpanded ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียด'}
        </button>

        {isExpanded && (
          <div className="mt-3 flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-medium text-stone-500">
                  payload ก่อน (payload_before)
                </p>
                <pre className="overflow-x-auto rounded-lg border border-stone-200 bg-white p-2 text-xs text-stone-700">
                  {formatState(entry.payload_before)}
                </pre>
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-stone-500">
                  payload หลัง (payload_after)
                </p>
                <pre className="overflow-x-auto rounded-lg border border-stone-200 bg-white p-2 text-xs text-stone-700">
                  {formatState(entry.payload_after)}
                </pre>
              </div>
            </div>
            {entry.detail !== null && entry.detail !== undefined && (
              <div>
                <p className="mb-1 text-xs font-medium text-stone-500">
                  รายละเอียดเพิ่มเติม (detail)
                </p>
                <pre className="overflow-x-auto rounded-lg border border-stone-200 bg-white p-2 text-xs text-stone-700">
                  {formatState(entry.detail)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
