// src/features/recipe-bom-management/components/PackagingSpecEditor.tsx
// Per-sales-type packaging editor. A react-hook-form form captures one packaging
// BomLine (sales_type, A2 packaging ingredient ref, quantity, UOM) and validates
// it CLIENT-SIDE with packagingSchema (shape only; Req 7.3) before calling
// useDefinePackagingSpec() → define_packaging_spec. The owning version must be a
// draft; the server re-checks the A2 packaging ingredient existence and UOM
// convertibility, and those rejects surface as a NON-RETRYABLE RecipeRpcError
// (check_violation) shown inline. Existing packaging lines on the version are
// listed from useRecipeVersion (the bom_line rows flagged is_packaging).
// Requirements: 7.3

import { useForm } from 'react-hook-form';
import { useRecipeVersion } from '../hooks/useRecipeVersion';
import { useDefinePackagingSpec } from '../hooks/useDefinePackagingSpec';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import { packagingSchema } from '../schemas/packagingSchema';
import type { SalesType } from '../types/recipe';

interface PackagingSpecEditorProps {
  /** The owning RecipeVersion. Packaging is writable only while it is a draft. */
  recipeVersionId: string;
  /** Whether the editor accepts writes. Defaults to true. */
  editable?: boolean;
}

// quantity captured as text so an empty box is a clean validation error.
interface PackagingFormFields {
  sales_type: SalesType;
  packaging_ingredient_ref: string;
  quantity: string;
  uom: string;
}

const SALES_TYPE_OPTIONS: { value: SalesType; label: string }[] = [
  { value: 'dine_in', label: 'ทานที่ร้าน (Dine-in)' },
  { value: 'delivery', label: 'เดลิเวอรี (Delivery)' },
  { value: 'takeaway', label: 'กลับบ้าน (Takeaway)' },
];

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน',
  delivery: 'เดลิเวอรี',
  takeaway: 'กลับบ้าน',
};

const DEFAULT_VALUES: PackagingFormFields = {
  sales_type: 'dine_in',
  packaging_ingredient_ref: '',
  quantity: '',
  uom: '',
};

// ===== Error classification =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message: 'ไม่มีสิทธิ์กำหนดบรรจุภัณฑ์ — ต้องเป็นบทบาทผู้สร้างสูตร (Authoring_Role)',
      };
    }
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ข้อมูลไม่ผ่านการตรวจสอบ — เวอร์ชันต้องเป็นฉบับร่าง วัตถุดิบบรรจุภัณฑ์ต้องมีใน A2 และหน่วยต้องแปลงได้',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึกบรรจุภัณฑ์';
  return { kind: 'retryable', message };
}

// ===== Main component =====

export function PackagingSpecEditor({
  recipeVersionId,
  editable = true,
}: PackagingSpecEditorProps) {
  const versionQuery = useRecipeVersion(recipeVersionId);
  const definePackaging = useDefinePackagingSpec();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<PackagingFormFields>({ defaultValues: DEFAULT_VALUES });

  const isDraft = versionQuery.data?.status === 'draft';
  const canEdit = editable && isDraft;
  // Packaging lines are the version's BOM lines flagged is_packaging.
  const packagingLines = (versionQuery.data?.bom_lines ?? []).filter(
    (line) => line.is_packaging,
  );

  const onSubmit = handleSubmit(async (values) => {
    clearErrors('root.serverError');

    const candidate = {
      sales_type: values.sales_type,
      packaging_ingredient_ref: values.packaging_ingredient_ref.trim(),
      quantity: values.quantity.trim() === '' ? NaN : Number(values.quantity),
      uom: values.uom,
    };

    const result = packagingSchema.safeParse(candidate);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (
          field === 'packaging_ingredient_ref' ||
          field === 'quantity' ||
          field === 'uom' ||
          field === 'sales_type'
        ) {
          setError(field, { type: 'validation', message: issue.message });
        } else {
          setError('root.serverError', { type: 'blocked', message: issue.message });
        }
      }
      return;
    }

    try {
      await definePackaging.mutateAsync({
        recipe_version_id: recipeVersionId,
        ...result.data,
      });
      reset(DEFAULT_VALUES);
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', { type: feedback.kind, message: feedback.message });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || definePackaging.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          ตัวกำหนดบรรจุภัณฑ์ (Packaging Spec Editor)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          กำหนดรายการบรรจุภัณฑ์ต่อช่องทางการขาย โดยอ้างอิงวัตถุดิบบรรจุภัณฑ์จาก A2
        </p>
      </div>

      {canEdit ? (
        <form onSubmit={onSubmit} noValidate aria-label="กำหนดบรรจุภัณฑ์ (Define packaging spec)">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* sales_type */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pkg-sales-type" className="text-xs font-medium text-stone-700">
                ช่องทางการขาย (Sales Type)
              </label>
              <select
                id="pkg-sales-type"
                {...register('sales_type')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              >
                {SALES_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* packaging_ingredient_ref */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pkg-ref" className="text-xs font-medium text-stone-700">
                รหัสวัตถุดิบบรรจุภัณฑ์ A2 (Packaging ref)
              </label>
              <input
                id="pkg-ref"
                type="text"
                placeholder="00000000-0000-0000-0000-000000000000"
                aria-invalid={errors.packaging_ingredient_ref ? 'true' : 'false'}
                aria-describedby={
                  errors.packaging_ingredient_ref ? 'pkg-ref-error' : undefined
                }
                {...register('packaging_ingredient_ref')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.packaging_ingredient_ref && (
                <p id="pkg-ref-error" role="alert" className="text-xs text-red-600">
                  {errors.packaging_ingredient_ref.message}
                </p>
              )}
            </div>

            {/* quantity */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pkg-quantity" className="text-xs font-medium text-stone-700">
                ปริมาณ (Quantity)
              </label>
              <input
                id="pkg-quantity"
                type="number"
                step="any"
                min="0"
                placeholder="0.00"
                aria-invalid={errors.quantity ? 'true' : 'false'}
                aria-describedby={errors.quantity ? 'pkg-quantity-error' : undefined}
                {...register('quantity')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.quantity && (
                <p id="pkg-quantity-error" role="alert" className="text-xs text-red-600">
                  {errors.quantity.message}
                </p>
              )}
            </div>

            {/* uom */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pkg-uom" className="text-xs font-medium text-stone-700">
                หน่วย (UOM)
              </label>
              <input
                id="pkg-uom"
                type="text"
                placeholder="ea, box ..."
                aria-invalid={errors.uom ? 'true' : 'false'}
                aria-describedby={errors.uom ? 'pkg-uom-error' : undefined}
                {...register('uom')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.uom && (
                <p id="pkg-uom-error" role="alert" className="text-xs text-red-600">
                  {errors.uom.message}
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              aria-disabled={busy}
              className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'กำลังบันทึก...' : 'เพิ่มบรรจุภัณฑ์'}
            </button>
          </div>

          {rootError?.type === 'blocked' && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
              <span className="font-semibold">ไม่สามารถกำหนดบรรจุภัณฑ์ได้</span>
              <span>{rootError.message}</span>
              <span className="text-xs text-amber-600">
                รายการถูกปฏิเสธตามการตรวจสอบและจะไม่ลองใหม่อัตโนมัติ
              </span>
            </div>
          )}

          {rootError?.type === 'retryable' && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
            >
              {rootError.message}
            </div>
          )}
        </form>
      ) : (
        <div className="rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3 text-sm text-stone-500">
          เวอร์ชันนี้ไม่ใช่ฉบับร่าง — บรรจุภัณฑ์เป็นแบบอ่านอย่างเดียว
        </div>
      )}

      {/* Existing packaging lines */}
      <div className="mt-6 border-t border-stone-100 pt-5">
        <h3 className="mb-3 text-sm font-bold text-stone-800">
          บรรจุภัณฑ์ปัจจุบัน (Current Packaging Lines)
        </h3>

        {versionQuery.isLoading && (
          <div className="py-4 text-center text-sm text-stone-500" aria-live="polite">
            กำลังโหลด...
          </div>
        )}

        {versionQuery.isError && (
          <div className="py-4 text-center text-sm text-red-600" role="alert">
            เกิดข้อผิดพลาด: {versionQuery.error?.message ?? 'ไม่สามารถโหลดได้'}
          </div>
        )}

        {!versionQuery.isLoading && !versionQuery.isError && (
          <>
            {packagingLines.length === 0 ? (
              <div className="py-4 text-center text-sm text-stone-500">
                ยังไม่มีรายการบรรจุภัณฑ์ในเวอร์ชันนี้
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {packagingLines.map((line) => (
                  <li
                    key={line.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3 text-xs text-stone-600"
                  >
                    <span className="font-mono text-stone-500">
                      {line.ingredient_ref ?? '—'}
                    </span>
                    <span aria-hidden="true" className="text-stone-300">
                      ·
                    </span>
                    <span className="font-medium text-stone-800">
                      {line.quantity} {line.uom}
                    </span>
                    {line.sales_type && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-700">
                        {SALES_TYPE_LABELS[line.sales_type]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
