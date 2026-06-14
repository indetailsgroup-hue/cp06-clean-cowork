// src/features/recipe-bom-management/components/DependentsPanel.tsx
// Auto-propagation review backlog for a recipe. Reads useDependents(recipeId)
// (get_dependents, SECURITY INVOKER + RLS-scoped) and surfaces the dependents flagged
// `review_required` — every parent RecipeVersion that references the recipe directly
// or transitively and is awaiting review after a sub-recipe published a new active
// version (Req 10.3). Each row carries a mark-reviewed control wired to
// useReviewDependent() (review_dependent), with an optional "open a new draft" toggle
// so the reviewer can incorporate the change into a fresh draft RecipeVersion — never
// mutating a published dependent's BOM lines (Req 10.4). The other dependents (current
// / reviewed) are shown for context. Server 42501 (role) / check_violation (not
// awaiting review) surface as NON-RETRYABLE inline warnings.
// Validates: Requirements 10.3, 10.4

import { useState } from 'react';
import { useDependents, type DependentVersion } from '../hooks/useDependents';
import { useReviewDependent } from '../hooks/useReviewDependent';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import type { PropagationStatus, VersionStatus } from '../types/recipe';

// ===== Display constants =====

const PROPAGATION_LABELS: Record<PropagationStatus, string> = {
  current: 'เป็นปัจจุบัน (Current)',
  review_required: 'ต้องตรวจสอบ (Review required)',
  reviewed: 'ตรวจสอบแล้ว (Reviewed)',
};

const PROPAGATION_BADGE_STYLES: Record<PropagationStatus, string> = {
  current: 'bg-stone-100 text-stone-500 border-stone-200',
  review_required: 'bg-amber-50 text-amber-700 border-amber-200',
  reviewed: 'bg-green-50 text-green-700 border-green-200',
};

const STATUS_LABELS: Record<VersionStatus, string> = {
  draft: 'ฉบับร่าง',
  published: 'เผยแพร่แล้ว',
  archived: 'เก็บถาวร',
};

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

// ===== Error classification =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message: 'ไม่มีสิทธิ์ — ต้องเป็น Authoring_Role หรือ Publishing_Role',
      };
    }
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ไม่สามารถทำเครื่องหมายตรวจสอบได้ — เวอร์ชันนี้อาจไม่ได้อยู่ในสถานะรอตรวจสอบ',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการตรวจสอบ';
  return { kind: 'retryable', message };
}

// ===== Sub-component: a single review_required dependent row =====

function DependentRow({ dependent }: { dependent: DependentVersion }) {
  const reviewDependent = useReviewDependent();
  const [createDraft, setCreateDraft] = useState(false);
  const feedback = reviewDependent.isError
    ? classifyError(reviewDependent.error)
    : null;

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-stone-800">
            เวอร์ชัน {dependent.version_number}
          </span>
          <span className="font-mono text-xs text-stone-500">
            {dependent.recipe_version_id}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${PROPAGATION_BADGE_STYLES[dependent.propagation_status]}`}
          >
            {PROPAGATION_LABELS[dependent.propagation_status]}
          </span>
        </div>
        <span className="text-xs text-stone-500">
          {STATUS_LABELS[dependent.status]} · มีผล {formatDate(dependent.effective_date)}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-2">
        <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
          <input
            type="checkbox"
            checked={createDraft}
            onChange={(event) => setCreateDraft(event.target.checked)}
            className="h-4 w-4 rounded border-stone-300 text-[#2D5A27] focus:ring-[#2D5A27]/30"
          />
          เปิดฉบับร่างใหม่เพื่อรับการเปลี่ยนแปลง (Open a new draft)
        </label>

        <button
          type="button"
          onClick={() =>
            reviewDependent.mutate({
              recipe_version_id: dependent.recipe_version_id,
              create_draft: createDraft,
            })
          }
          disabled={reviewDependent.isPending}
          aria-disabled={reviewDependent.isPending}
          aria-label={`ทำเครื่องหมายว่าตรวจสอบแล้วสำหรับเวอร์ชัน ${dependent.version_number}`}
          className="rounded-lg bg-[#2D5A27] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {reviewDependent.isPending
            ? 'กำลังบันทึก...'
            : createDraft
              ? 'ตรวจสอบแล้ว + สร้างฉบับร่าง'
              : 'ทำเครื่องหมายว่าตรวจสอบแล้ว'}
        </button>
      </div>

      {feedback && (
        <div
          role="alert"
          aria-live="assertive"
          className={`rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === 'blocked'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-red-200 bg-red-50 font-medium text-red-800'
          }`}
        >
          {feedback.message}
        </div>
      )}
    </li>
  );
}

// ===== Sub-component: a context row (current / reviewed dependents) =====

function DependentContextRow({ dependent }: { dependent: DependentVersion }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 bg-white px-4 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-stone-700">
          เวอร์ชัน {dependent.version_number}
        </span>
        <span className="font-mono text-stone-400">{dependent.recipe_version_id}</span>
      </div>
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${PROPAGATION_BADGE_STYLES[dependent.propagation_status]}`}
      >
        {PROPAGATION_LABELS[dependent.propagation_status]}
      </span>
    </li>
  );
}

// ===== Main component =====

interface DependentsPanelProps {
  /** The recipe whose dependents (direct or transitive) are reviewed. */
  recipeId: string;
}

export function DependentsPanel({ recipeId }: DependentsPanelProps) {
  const { data, isLoading, isError, error } = useDependents(recipeId);
  const dependents = data ?? [];
  const reviewRequired = dependents.filter(
    (d) => d.propagation_status === 'review_required',
  );
  const others = dependents.filter(
    (d) => d.propagation_status !== 'review_required',
  );

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-stone-800">
          เวอร์ชันที่ขึ้นกับสูตรนี้ (Dependents)
        </h2>
        {reviewRequired.length > 0 && (
          <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
            {reviewRequired.length} รอตรวจสอบ
          </span>
        )}
      </div>

      {recipeId.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">
          เลือกสูตรเพื่อดูเวอร์ชันที่ขึ้นกับสูตรนี้
        </div>
      )}

      {recipeId.length > 0 && (
        <>
          {isLoading && (
            <div className="py-8 text-center text-stone-500" aria-live="polite">
              กำลังโหลดข้อมูล...
            </div>
          )}

          {isError && (
            <div className="py-8 text-center text-red-600" role="alert">
              เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดรายการที่ขึ้นต่อกันได้'}
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {dependents.length === 0 ? (
                <div className="py-8 text-center text-stone-500">
                  ไม่มีเวอร์ชันใดขึ้นกับสูตรนี้
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {/* review_required backlog with the mark-reviewed control */}
                  <div>
                    <h3 className="mb-2 text-sm font-bold text-stone-800">
                      รอการตรวจสอบ (Review required)
                    </h3>
                    {reviewRequired.length === 0 ? (
                      <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3 text-sm text-stone-500">
                        ไม่มีเวอร์ชันที่รอการตรวจสอบ
                      </div>
                    ) : (
                      <ul
                        className="flex flex-col gap-3"
                        aria-label="เวอร์ชันที่รอการตรวจสอบ"
                      >
                        {reviewRequired.map((dependent) => (
                          <DependentRow
                            key={dependent.recipe_version_id}
                            dependent={dependent}
                          />
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Other dependents for context */}
                  {others.length > 0 && (
                    <div className="border-t border-stone-100 pt-4">
                      <h3 className="mb-2 text-sm font-bold text-stone-800">
                        เวอร์ชันอื่นที่ขึ้นต่อกัน (Other dependents)
                      </h3>
                      <ul
                        className="flex flex-col gap-2"
                        aria-label="เวอร์ชันอื่นที่ขึ้นต่อกัน"
                      >
                        {others.map((dependent) => (
                          <DependentContextRow
                            key={dependent.recipe_version_id}
                            dependent={dependent}
                          />
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
