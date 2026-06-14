// src/features/ai-assistant-autonomy-ladder/components/ReverseActionControl.tsx
// L3 reversal control for an executed autonomous action. Renders a human "undo"
// button that calls useReverseAction().mutate({ action_log_id }) — the SECURITY
// DEFINER RPC re-checks can_manage_autonomy for the original action's site, requires
// tier_used = L3_auto_with_notify with a passing guardrail and now() <=
// reversible_until, and appends one immutable reversal log row (the original row is
// never mutated). The button is enabled ONLY while now < reversibleUntil; once the
// window passes it is disabled and the deadline is shown as expired. Permission-denied
// (42501) and validation (check_violation — window passed / already reversed) surface
// as NON-RETRYABLE inline warnings; a successful reversal shows a confirmation.
// Validates: Requirements 7.2, 7.3, 11.1

import { useEffect, useState } from 'react';
import { useReverseAction } from '../hooks/useReverseAction';
import { isAutonomyRpcError } from '../hooks/autonomyErrors';

interface ReverseActionControlProps {
  /** The autonomous_action_log row id to reverse. */
  actionLogId: string;
  /** The reversible window deadline (ISO timestamp) from reversible_until. */
  reversibleUntil: string;
}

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

// A human-readable mm:ss-style countdown for the remaining reversible window.
function formatRemaining(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string }
  | { kind: 'success'; message: string };

function classifyError(error: unknown): Feedback {
  if (isAutonomyRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์ย้อนกลับการกระทำของสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations'
        : 'ไม่สามารถย้อนกลับได้ — หน้าต่างเวลาย้อนกลับสิ้นสุดลงแล้ว หรือรายการนี้ถูกย้อนกลับไปแล้ว',
    };
  }
  const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการย้อนกลับการกระทำ';
  return { kind: 'retryable', message };
}

// ===== Component =====

export function ReverseActionControl({
  actionLogId,
  reversibleUntil,
}: ReverseActionControlProps) {
  const reverse = useReverseAction();
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // Tick once a second so the countdown updates and the button disables itself the
  // instant the window closes (now >= reversibleUntil) without a manual refresh.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const deadlineMs = new Date(reversibleUntil).getTime();
  const msRemaining = deadlineMs - now;
  const withinWindow = Number.isFinite(deadlineMs) && msRemaining > 0;
  const reversed = feedback?.kind === 'success';

  async function handleReverse() {
    setFeedback(null);
    try {
      await reverse.mutateAsync({ action_log_id: actionLogId });
      setFeedback({
        kind: 'success',
        message: 'ย้อนกลับการกระทำเรียบร้อยแล้ว — บันทึกการย้อนกลับถูกเพิ่มในประวัติ (ไม่มีสถานะค้าง)',
      });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  // Disabled once the window has passed, while a reversal is in-flight, or after a
  // successful reversal (the RPC rejects a second attempt with check_violation).
  const disabled = !withinWindow || reverse.isPending || reversed;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleReverse}
          disabled={disabled}
          aria-disabled={disabled}
          aria-label="ย้อนกลับการกระทำอัตโนมัติ (L3)"
          className="rounded-xl border border-[#2D5A27]/30 bg-white px-4 py-2 text-sm font-medium text-[#2D5A27] hover:bg-[#2D5A27]/5 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
        >
          {reverse.isPending ? 'กำลังย้อนกลับ...' : 'ย้อนกลับการกระทำ (Reverse)'}
        </button>

        {/* Countdown while open; expired notice once the window has passed. */}
        {withinWindow ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600"
            aria-live="polite"
            title={`ย้อนกลับได้จนถึง ${formatDateTime(reversibleUntil)}`}
          >
            เหลือเวลา {formatRemaining(msRemaining)}
          </span>
        ) : (
          !reversed && (
            <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-500">
              หมดเวลาย้อนกลับ ({formatDateTime(reversibleUntil)})
            </span>
          )
        )}
      </div>

      {/* Non-retryable policy warning (permission / window passed / already reversed). */}
      {feedback?.kind === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">ไม่สามารถย้อนกลับได้</span>
          <span>{feedback.message}</span>
          <span className="text-xs text-amber-600">
            การกระทำนี้ถูกปฏิเสธตามนโยบายและจะไม่ลองใหม่อัตโนมัติ
          </span>
        </div>
      )}

      {feedback?.kind === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}

      {feedback?.kind === 'success' && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
