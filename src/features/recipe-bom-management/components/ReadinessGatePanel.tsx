// src/features/recipe-bom-management/components/ReadinessGatePanel.tsx
// Recipe_Readiness_Gate panel for a single RecipeVersion. Reads useRecipeVersion
// (get_recipe_version) for the version's r02_ready / allergen_complete flags and runs
// useExplosion for a Sales_Type to surface the live Allergen_Completeness signal and
// any unresolved leaf ingredients from the Explosion_Contract. The gate = resolved
// HACCP / R-02 readiness AND resolved Allergen_Completeness; when EITHER is unresolved
// the panel shows exactly WHY publish is blocked (food-safety incomplete, referencing
// R-02; and/or the leaf ingredients with missing A2 allergen declarations) and the
// publish control is disabled (Req 9.1, 9.2, 9.3). When the gate passes, a react-hook-
// form + zodResolver(publishSchema) form captures an effective_date (>= today) and
// calls usePublishRecipeVersion(); the server re-applies the gate, single-active
// dating, and auto-propagation, surfacing a 42501 / check_violation reject as a
// NON-RETRYABLE inline warning. The gate is READ here, never recomputed.
// Validates: Requirements 9.1, 9.2, 9.3

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRecipeVersion } from '../hooks/useRecipeVersion';
import { useExplosion } from '../hooks/useExplosion';
import { usePublishRecipeVersion } from '../hooks/usePublishRecipeVersion';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import { publishSchema, type PublishFormInput } from '../schemas/publishSchema';
import type { SalesType } from '../types/recipe';

interface ReadinessGatePanelProps {
  /** The RecipeVersion whose readiness gate is evaluated before publish. */
  recipeVersionId: string;
  /**
   * The Sales_Type the live allergen-completeness explosion is evaluated for.
   * Defaults to dine_in. The R-02 / allergen_complete version flags are sales-type
   * independent; the explosion adds the concrete unresolved-ingredient detail.
   */
  salesType?: SalesType;
}

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

// Today's calendar date as YYYY-MM-DD for the effective_date default / min bound.
function todayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ===== Error classification (mirrors the feature's autonomy/recipe pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message: 'ไม่มีสิทธิ์เผยแพร่ — ต้องเป็น Publishing_Role',
      };
    }
    // check_violation: readiness gate, overlapping active window, or effective_date.
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ไม่สามารถเผยแพร่ได้ — ด่านความพร้อม (Readiness Gate) หรือช่วงวันที่มีผลไม่ผ่านการตรวจสอบ',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการเผยแพร่เวอร์ชัน';
  return { kind: 'retryable', message };
}

// ===== Sub-component: a single gate signal row =====

function GateSignal({
  label,
  resolved,
  resolvedText,
  unresolvedText,
}: {
  label: string;
  resolved: boolean;
  resolvedText: string;
  unresolvedText: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      {resolved ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">
          ✓ {resolvedText}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
          ✕ {unresolvedText}
        </span>
      )}
    </div>
  );
}

// ===== Sub-component: the publish form (only rendered when the gate passes) =====

function PublishForm({ recipeVersionId }: { recipeVersionId: string }) {
  const publish = usePublishRecipeVersion();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PublishFormInput>({
    resolver: zodResolver(publishSchema),
    defaultValues: {
      recipe_version_id: recipeVersionId,
      effective_date: todayIso(),
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await publish.mutateAsync(values);
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', { type: feedback.kind, message: feedback.message });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || publish.isPending;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label="เผยแพร่เวอร์ชันสูตร (Publish recipe version)"
      className="mt-4 flex flex-col gap-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4"
    >
      <input type="hidden" {...register('recipe_version_id')} />
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`effective-date-${recipeVersionId}`}
          className="text-xs font-medium text-stone-700"
        >
          วันที่มีผล (Effective Date)
        </label>
        <input
          id={`effective-date-${recipeVersionId}`}
          type="date"
          min={todayIso()}
          aria-invalid={errors.effective_date ? 'true' : 'false'}
          {...register('effective_date')}
          className="rounded-xl border border-stone-200 bg-white p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
        />
        {errors.effective_date && (
          <p role="alert" className="text-xs text-red-600">
            {errors.effective_date.message}
          </p>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          aria-disabled={busy}
          className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'กำลังเผยแพร่...' : 'เผยแพร่เวอร์ชัน (Publish)'}
        </button>
      </div>

      {publish.isSuccess && !rootError && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs font-medium text-green-800"
        >
          เผยแพร่เวอร์ชันสำเร็จ
        </div>
      )}

      {rootError && (
        <div
          role="alert"
          aria-live="assertive"
          className={`rounded-lg border px-3 py-2 text-xs ${
            rootError.type === 'blocked'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-red-200 bg-red-50 font-medium text-red-800'
          }`}
        >
          {rootError.message}
        </div>
      )}
    </form>
  );
}

// ===== Main component =====

export function ReadinessGatePanel({
  recipeVersionId,
  salesType = 'dine_in',
}: ReadinessGatePanelProps) {
  const versionQuery = useRecipeVersion(recipeVersionId);
  // The explosion supplies the live Allergen_Completeness + the unresolved leaf list.
  const explosionQuery = useExplosion(
    { kind: 'version', recipeVersionId },
    salesType,
  );

  const version = versionQuery.data ?? null;
  const explosion = explosionQuery.data ?? null;

  // R-02 food-safety readiness is read straight from the version flag (Req 9.4).
  const r02Ready = version?.r02_ready ?? false;

  // Allergen_Completeness: the version flag AND, when available, the live explosion
  // signal. An explosion_failed result cannot confirm completeness.
  const explosionComplete =
    explosion?.outcome === 'explosion_ok' ? explosion.allergen_complete : null;
  const allergenComplete =
    (version?.allergen_complete ?? false) && explosionComplete !== false;

  const unresolvedIngredients =
    explosion?.outcome === 'explosion_ok' ? explosion.unresolved_ingredients : [];

  const gatePasses = r02Ready && allergenComplete;
  const alreadyPublished = version?.status !== 'draft';

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-stone-800">
          ด่านความพร้อมก่อนเผยแพร่ (Recipe Readiness Gate)
        </h2>
        <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-600">
          {SALES_TYPE_LABELS[salesType]}
        </span>
      </div>

      {recipeVersionId.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">
          เลือกเวอร์ชันสูตรเพื่อตรวจสอบความพร้อม
        </div>
      )}

      {recipeVersionId.length > 0 && (
        <>
          {versionQuery.isLoading && (
            <div className="py-8 text-center text-stone-500" aria-live="polite">
              กำลังโหลดข้อมูลความพร้อม...
            </div>
          )}

          {versionQuery.isError && (
            <div className="py-8 text-center text-red-600" role="alert">
              เกิดข้อผิดพลาด:{' '}
              {versionQuery.error?.message ?? 'ไม่สามารถโหลดข้อมูลเวอร์ชันได้'}
            </div>
          )}

          {!versionQuery.isLoading && !versionQuery.isError && !version && (
            <div className="py-8 text-center text-stone-500">ไม่พบเวอร์ชันสูตร</div>
          )}

          {!versionQuery.isLoading && !versionQuery.isError && version && (
            <div className="flex flex-col gap-3">
              {/* Gate signals */}
              <GateSignal
                label="ความพร้อมด้านความปลอดภัยอาหาร (HACCP / R-02)"
                resolved={r02Ready}
                resolvedText="พร้อม (Resolved)"
                unresolvedText="ยังไม่พร้อม (Unresolved)"
              />
              <GateSignal
                label="ความครบถ้วนของสารก่อภูมิแพ้ (Allergen Completeness)"
                resolved={allergenComplete}
                resolvedText="ครบถ้วน (Complete)"
                unresolvedText="ยังไม่ครบ (Incomplete)"
              />

              {/* Why publish is blocked (Req 9.2, 9.3) */}
              {!gatePasses && (
                <div
                  role="alert"
                  className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-800"
                >
                  <span className="font-semibold">การเผยแพร่ถูกระงับ (Publish blocked)</span>
                  <ul className="flex flex-col gap-1 text-xs">
                    {!r02Ready && (
                      <li>
                        • ความพร้อม HACCP / R-02 ยังไม่ resolved — ต้องผ่านด่าน R-02
                        ก่อนเผยแพร่ (อ้างอิงด่าน R-02 / MIRS M04)
                      </li>
                    )}
                    {!allergenComplete && (
                      <li>
                        • ข้อมูลสารก่อภูมิแพ้ยังไม่ครบ — ต้องแก้ไขข้อมูลวัตถุดิบใน A2
                        ให้ครบก่อนเผยแพร่
                      </li>
                    )}
                  </ul>

                  {/* The concrete leaf ingredients lacking an A2 declaration. */}
                  {!allergenComplete && unresolvedIngredients.length > 0 && (
                    <div className="mt-1 rounded-lg border border-amber-200 bg-white/60 px-3 py-2">
                      <p className="mb-1 text-xs font-medium text-amber-800">
                        วัตถุดิบที่ยังไม่มีข้อมูลสารก่อภูมิแพ้ (Unresolved ingredients)
                      </p>
                      <ul className="flex flex-col gap-1">
                        {unresolvedIngredients.map((ref) => (
                          <li key={ref} className="font-mono text-xs text-amber-800">
                            {ref}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Publish control (only when the gate passes and the version is a draft) */}
              {gatePasses && !alreadyPublished && (
                <PublishForm recipeVersionId={recipeVersionId} />
              )}

              {gatePasses && alreadyPublished && (
                <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3 text-sm text-stone-500">
                  เวอร์ชันนี้ไม่ใช่ฉบับร่าง — ไม่มีการดำเนินการเผยแพร่
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
