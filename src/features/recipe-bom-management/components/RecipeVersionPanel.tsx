// src/features/recipe-bom-management/components/RecipeVersionPanel.tsx
// Recipe version lifecycle panel. Reads useRecipe(recipeId) (get_recipe, SECURITY
// INVOKER) to show every RecipeVersion's draft / published / archived state, its
// version number, yield, effective window, and which one is the Active_Published_
// Version. A published (or archived) version can be revised into a NEW draft (number
// = max + 1, copying its BOM lines) via useCreateDraftRevision() (create_draft_
// revision) — rejected with unique_violation when an open draft already exists. The
// single open draft is editable (yield / metadata) via useEditDraftVersion()
// (edit_draft_version); published / archived versions are immutable. Server 42501 /
// check_violation / unique_violation surface as NON-RETRYABLE inline warnings.
// Validates: Requirements 2.1, 2.5, 3.1

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRecipe } from '../hooks/useRecipe';
import { useCreateDraftRevision } from '../hooks/useCreateDraftRevision';
import { useEditDraftVersion } from '../hooks/useEditDraftVersion';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import type { RecipeVersion, VersionStatus } from '../types/recipe';

// ===== Display constants =====

const STATUS_LABELS: Record<VersionStatus, string> = {
  draft: 'ฉบับร่าง (Draft)',
  published: 'เผยแพร่แล้ว (Published)',
  archived: 'เก็บถาวร (Archived)',
};

const STATUS_BADGE_STYLES: Record<VersionStatus, string> = {
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  published: 'bg-green-50 text-green-700 border-green-200',
  archived: 'bg-stone-100 text-stone-500 border-stone-200',
};

// ===== Inline draft-edit schema (yield only; shape mirrors recipeSchema's yield) =====

const editDraftSchema = z.object({
  yield_qty: z
    .number({ invalid_type_error: 'Yield quantity must be a number' })
    .finite('Yield quantity must be a finite number')
    .positive('Yield quantity must be greater than zero'),
  yield_uom: z.string().trim().min(1, 'Yield UOM is required'),
});

type EditDraftFormInput = z.infer<typeof editDraftSchema>;

// ===== Helpers =====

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

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown, blockedDefault: string): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return { kind: 'blocked', message: 'ไม่มีสิทธิ์ — ต้องเป็น Authoring_Role' };
    }
    if (error.code === '23505') {
      return {
        kind: 'blocked',
        message: 'มีฉบับร่างที่เปิดอยู่แล้ว — อนุญาตให้มีฉบับร่างได้ครั้งละหนึ่งเวอร์ชันเท่านั้น',
      };
    }
    return { kind: 'blocked', message: blockedDefault };
  }
  const message = error instanceof Error ? error.message : blockedDefault;
  return { kind: 'retryable', message };
}

// ===== Sub-component: draft yield editor =====

function DraftEditForm({ version }: { version: RecipeVersion }) {
  const editDraft = useEditDraftVersion();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<EditDraftFormInput>({
    resolver: zodResolver(editDraftSchema),
    defaultValues: {
      yield_qty: version.yield_qty,
      yield_uom: version.yield_uom,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await editDraft.mutateAsync({
        recipe_version_id: version.id,
        yield_qty: values.yield_qty,
        yield_uom: values.yield_uom,
      });
    } catch (error) {
      const feedback = classifyError(
        error,
        'ข้อมูลไม่ผ่านการตรวจสอบ — แก้ไขได้เฉพาะเวอร์ชันที่เป็นฉบับร่างเท่านั้น',
      );
      setError('root.serverError', { type: feedback.kind, message: feedback.message });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || editDraft.isPending;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={`แก้ไขฉบับร่าง v${version.version_number}`}
      className="mt-2 flex flex-col gap-3 rounded-lg border border-stone-100 bg-white p-3"
    >
      <span className="text-xs font-medium text-stone-600">แก้ไข Yield ของฉบับร่าง</span>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`yield-qty-${version.id}`}
            className="text-xs font-medium text-stone-700"
          >
            ปริมาณผลผลิต (Yield Qty)
          </label>
          <input
            id={`yield-qty-${version.id}`}
            type="number"
            step="any"
            aria-invalid={errors.yield_qty ? 'true' : 'false'}
            {...register('yield_qty', { valueAsNumber: true })}
            className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          {errors.yield_qty && (
            <p role="alert" className="text-xs text-red-600">
              {errors.yield_qty.message}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`yield-uom-${version.id}`}
            className="text-xs font-medium text-stone-700"
          >
            หน่วยผลผลิต (Yield UOM)
          </label>
          <input
            id={`yield-uom-${version.id}`}
            type="text"
            placeholder="kg"
            aria-invalid={errors.yield_uom ? 'true' : 'false'}
            {...register('yield_uom')}
            className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          {errors.yield_uom && (
            <p role="alert" className="text-xs text-red-600">
              {errors.yield_uom.message}
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          aria-disabled={busy}
          className="rounded-xl bg-[#2D5A27] px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'กำลังบันทึก...' : 'บันทึกฉบับร่าง'}
        </button>
      </div>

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

// ===== Sub-component: revise control =====

function ReviseControl({
  recipeId,
  sourceVersion,
}: {
  recipeId: string;
  sourceVersion: RecipeVersion;
}) {
  const reviseDraft = useCreateDraftRevision();
  const feedback = reviseDraft.isError
    ? classifyError(
        reviseDraft.error,
        'ไม่สามารถสร้างฉบับร่างใหม่ได้',
      )
    : null;

  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() =>
          reviseDraft.mutate({
            recipe_id: recipeId,
            source_version_id: sourceVersion.id,
          })
        }
        disabled={reviseDraft.isPending}
        aria-disabled={reviseDraft.isPending}
        aria-label={`แก้ไขสูตรโดยสร้างฉบับร่างใหม่จาก v${sourceVersion.version_number}`}
        className="self-start rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-[#2D5A27] hover:bg-stone-50 hover:text-[#2D5A27] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {reviseDraft.isPending
          ? 'กำลังสร้างฉบับร่าง...'
          : `แก้ไข (สร้างฉบับร่างจาก v${sourceVersion.version_number})`}
      </button>
      {feedback && (
        <p
          role="alert"
          className={`text-xs ${feedback.kind === 'blocked' ? 'text-amber-700' : 'font-medium text-red-600'}`}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}

// ===== Main component =====

interface RecipeVersionPanelProps {
  recipeId: string;
}

export function RecipeVersionPanel({ recipeId }: RecipeVersionPanelProps) {
  const { data: recipe, isLoading, isError, error } = useRecipe(recipeId);
  // Versions sorted newest first for display; the highest published is the revise base.
  const versions = [...(recipe?.versions ?? [])].sort(
    (a, b) => b.version_number - a.version_number,
  );
  const activeId = recipe?.active_published_version_id ?? null;
  const latestPublished = versions.find((v) => v.status === 'published') ?? null;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        เวอร์ชันสูตร (Recipe Versions)
        {recipe && (
          <span className="ml-2 text-sm font-normal text-stone-500">— {recipe.name}</span>
        )}
      </h2>

      {recipeId.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">เลือกสูตรเพื่อดูเวอร์ชัน</div>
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
              เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดเวอร์ชันสูตรได้'}
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {versions.length === 0 ? (
                <div className="py-8 text-center text-stone-500">ยังไม่มีเวอร์ชันสำหรับสูตรนี้</div>
              ) : (
                <ul className="flex flex-col gap-3" aria-label="รายการเวอร์ชันสูตร">
                  {versions.map((version) => {
                    const isActive = version.id === activeId;
                    return (
                      <li
                        key={version.id}
                        className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-stone-800">
                              เวอร์ชัน {version.version_number}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[version.status]}`}
                            >
                              {STATUS_LABELS[version.status]}
                            </span>
                            {isActive && (
                              <span
                                className="inline-flex items-center rounded-full border border-green-300 bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800"
                                aria-label="เวอร์ชันที่ใช้งานอยู่ (Active_Published_Version)"
                              >
                                ★ ใช้งานอยู่
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-stone-500">
                            ผลผลิต {version.yield_qty} {version.yield_uom}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                          <span>มีผล {formatDate(version.effective_date)}</span>
                          <span aria-hidden="true" className="text-stone-300">→</span>
                          <span>สิ้นสุด {formatDate(version.effective_end)}</span>
                        </div>

                        {/* The single open draft is editable; published/archived are immutable. */}
                        {version.status === 'draft' && <DraftEditForm version={version} />}
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Revise: open a NEW draft from the latest published version. */}
              {latestPublished && (
                <div className="mt-5 border-t border-stone-100 pt-4">
                  <h3 className="mb-1 text-sm font-bold text-stone-800">แก้ไขสูตร (Revise)</h3>
                  <p className="mb-1 text-xs text-stone-500">
                    เผยแพร่แล้วเปลี่ยนแปลงไม่ได้ — การแก้ไขจะสร้างฉบับร่างใหม่โดยคัดลอก BOM จากเวอร์ชันต้นทาง
                  </p>
                  <ReviseControl recipeId={recipeId} sourceVersion={latestPublished} />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
