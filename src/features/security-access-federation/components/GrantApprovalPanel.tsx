// src/features/security-access-federation/components/GrantApprovalPanel.tsx
// Approve / Reject actions for pending Grant_Requests.
// Separation-of-Duties (Req 7.2) and admin-required (Req 7.5) failures are surfaced
// as NON-RETRYABLE inline warnings — the panel does not auto-retry these.
// Validates: Requirements 7.2, 7.3, 7.4

import { useState } from 'react';
import {
  useGrantRequests,
  useApproveGrantRequest,
  useRejectGrantRequest,
} from '../hooks/useGrantRequests';
import { useAppRoles } from '../hooks/useAppRoles';
import type { RoleKey } from '../types/federation';

type ActionFeedback =
  | { kind: 'sod'; message: string }
  | { kind: 'admin_required'; message: string }
  | { kind: 'retryable'; message: string }
  | { kind: 'success'; message: string };

/**
 * Classify a mutation error. Separation-of-duties and admin-required failures are
 * deterministic policy rejections — retrying the same action will always fail, so
 * they are treated as non-retryable.
 */
function classifyError(message: string): ActionFeedback {
  const normalized = message.toLowerCase();

  if (
    normalized.includes('separation') ||
    normalized.includes('requester') ||
    normalized.includes('cannot approve') ||
    normalized.includes('same request')
  ) {
    return {
      kind: 'sod',
      message:
        'แยกหน้าที่ (Separation of Duties): ผู้ร้องขอไม่สามารถอนุมัติคำขอของตนเองได้ — ต้องให้ผู้อื่นอนุมัติ',
    };
  }

  if (normalized.includes('admin')) {
    return {
      kind: 'admin_required',
      message:
        'คำขอนี้กำหนดเป้าหมายเป็น Governance / Security Role — ต้องอนุมัติโดยผู้ใช้ที่มี role "admin" เท่านั้น',
    };
  }

  return { kind: 'retryable', message };
}

function isNonRetryable(feedback: ActionFeedback | undefined): boolean {
  return feedback?.kind === 'sod' || feedback?.kind === 'admin_required';
}

export function GrantApprovalPanel() {
  const { data: requests, isLoading, isError, error } = useGrantRequests({
    status: 'pending',
  });
  const { data: roles } = useAppRoles();

  const approveMutation = useApproveGrantRequest();
  const rejectMutation = useRejectGrantRequest();

  // Per-request feedback (warnings / errors / success) keyed by request id.
  const [feedback, setFeedback] = useState<Record<string, ActionFeedback>>({});
  // Tracks the request id + action currently in flight to scope the disabled state.
  const [activeAction, setActiveAction] = useState<
    { id: string; action: 'approve' | 'reject' } | null
  >(null);

  const roleLabels = new Map<RoleKey, string>(
    (roles ?? []).map((role) => [role.role_key, role.display_name]),
  );

  const pendingRequests = requests ?? [];

  function setRequestFeedback(id: string, value: ActionFeedback) {
    setFeedback((prev) => ({ ...prev, [id]: value }));
  }

  async function handleApprove(id: string) {
    // Do not auto-retry non-retryable policy rejections.
    if (isNonRetryable(feedback[id])) {
      return;
    }
    setActiveAction({ id, action: 'approve' });
    try {
      await approveMutation.mutateAsync(id);
      setRequestFeedback(id, { kind: 'success', message: 'อนุมัติคำขอสำเร็จ' });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการอนุมัติคำขอ';
      setRequestFeedback(id, classifyError(message));
    } finally {
      setActiveAction(null);
    }
  }

  async function handleReject(id: string) {
    setActiveAction({ id, action: 'reject' });
    try {
      await rejectMutation.mutateAsync(id);
      setRequestFeedback(id, { kind: 'success', message: 'ปฏิเสธคำขอแล้ว' });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการปฏิเสธคำขอ';
      setRequestFeedback(id, classifyError(message));
    } finally {
      setActiveAction(null);
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">อนุมัติ / ปฏิเสธคำขอ Grant</h2>

      {isLoading && (
        <div className="text-center py-8 text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {isError && (
        <div className="text-center py-8 text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {!isLoading && !isError && (
        <>
          {pendingRequests.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              ไม่มีคำขอ Grant ที่รออนุมัติ
            </div>
          ) : (
            <ul className="space-y-4">
              {pendingRequests.map((request) => {
                const requestFeedback = feedback[request.id];
                const blocked = isNonRetryable(requestFeedback);
                const isApproving =
                  activeAction?.id === request.id && activeAction.action === 'approve';
                const isRejecting =
                  activeAction?.id === request.id && activeAction.action === 'reject';
                const busy = isApproving || isRejecting;

                return (
                  <li
                    key={request.id}
                    className="rounded-2xl border border-stone-100 bg-stone-50/60 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-stone-800">
                          {roleLabels.get(request.role_key) ?? request.role_key}{' '}
                          <span className="font-mono text-xs text-stone-400">
                            ({request.role_key})
                          </span>
                        </p>
                        <p className="text-xs text-stone-500">
                          Principal:{' '}
                          <span className="font-mono">{request.principal_id}</span>
                        </p>
                        <p className="text-xs text-stone-500">
                          Site:{' '}
                          <span className="font-mono">{request.site_code ?? '—'}</span>
                        </p>
                        <p className="text-xs text-stone-500">
                          ผู้ร้องขอ: {request.requested_by}
                        </p>
                      </div>

                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => handleApprove(request.id)}
                          disabled={busy || blocked}
                          aria-label={`อนุมัติคำขอ ${request.role_key} สำหรับ ${request.principal_id}`}
                          className="rounded-xl bg-[#2D5A27] px-4 py-2 text-sm font-medium text-white hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
                        >
                          {isApproving ? 'กำลังอนุมัติ...' : 'อนุมัติ'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReject(request.id)}
                          disabled={busy}
                          aria-label={`ปฏิเสธคำขอ ${request.role_key} สำหรับ ${request.principal_id}`}
                          className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
                        >
                          {isRejecting ? 'กำลังปฏิเสธ...' : 'ปฏิเสธ'}
                        </button>
                      </div>
                    </div>

                    {/* Non-retryable policy warning (SoD / admin-required) */}
                    {blocked && (
                      <div
                        role="alert"
                        aria-live="assertive"
                        className="mt-3 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                      >
                        <span className="font-semibold">
                          {requestFeedback?.kind === 'sod'
                            ? 'ไม่สามารถอนุมัติได้ (Separation of Duties)'
                            : 'ต้องการสิทธิ์ Admin ในการอนุมัติ'}
                        </span>
                        <span>{requestFeedback?.message}</span>
                        <span className="text-xs text-amber-600">
                          การกระทำนี้ถูกปฏิเสธตามนโยบายและจะไม่ลองใหม่อัตโนมัติ
                        </span>
                      </div>
                    )}

                    {/* Retryable error */}
                    {requestFeedback?.kind === 'retryable' && (
                      <div
                        role="alert"
                        aria-live="assertive"
                        className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                      >
                        {requestFeedback.message}
                      </div>
                    )}

                    {/* Success */}
                    {requestFeedback?.kind === 'success' && (
                      <div
                        role="status"
                        aria-live="polite"
                        className="mt-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
                      >
                        {requestFeedback.message}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
