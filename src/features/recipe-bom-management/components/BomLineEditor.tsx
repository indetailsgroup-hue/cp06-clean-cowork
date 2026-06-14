// src/features/recipe-bom-management/components/BomLineEditor.tsx
// Draft-version BOM line editor. Lists the version's existing BomLines (via
// useRecipeVersion → get_recipe_version) and adds/removes lines through
// useBomLines() (add_bom_line / remove_bom_line). A react-hook-form form captures
// the line shape and validates it with the conjunctive bomLineSchema CLIENT-SIDE
// (exactly one reference matching the kind, quantity > 0, UOM present; Req 4.1).
// The server re-checks A2 ingredient existence, UOM convertibility, and direct/
// transitive cycle prevention; those rejects surface as a NON-RETRYABLE
// RecipeRpcError (check_violation) shown inline with the server's own message,
// which names the recipes in a cycle or reports the non-convertible unit
// (Req 4.4, 5.1, 5.2). A non-draft version is read-only.
// Requirements: 4.1, 4.4, 5.1, 5.2

import { useForm } from 'react-hook-form';
import { useRecipeVersion } from '../hooks/useRecipeVersion';
import { useBomLines } from '../hooks/useBomLines';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import { bomLineSchema } from '../schemas/bomLineSchema';
import type { BomLine, ComponentKind, SalesType } from '../types/recipe';

interface BomLineEditorProps {
  /** The owning RecipeVersion. BOM lines are writable only while it is a draft. */
  recipeVersionId: string;
  /**
   * Whether the editor accepts writes. Defaults to true; pass false for a
   * published/archived version so the editor renders read-only (the server
   * draft-only guard backstops regardless).
   */
  editable?: boolean;
}

// Local form shape: a single `ref` field is discriminated by component_kind, and
// quantity is captured as text so an empty box is a clean validation error rather
// than NaN. sales_type '' means an untagged base line.
interface BomLineFormFields {
  component_kind: ComponentKind;
  ref: string;
  quantity: string;
  uom: string;
  sales_type: '' | SalesType;
  is_packaging: boolean;
}

const COMPONENT_KIND_OPTIONS: { value: ComponentKind; label: string }[] = [
  { value: 'ingredient', label: 'วัตถุดิบ (Ingredient)' },
  { value: 'sub_recipe', label: 'สูตรย่อย (Sub-recipe)' },
];

const SALES_TYPE_OPTIONS: { value: '' | SalesType; label: string }[] = [
  { value: '', label: 'ใช้ร่วมทุกช่องทาง (Base — untagged)' },
  { value: 'dine_in', label: 'ทานที่ร้าน (Dine-in)' },
  { value: 'delivery', label: 'เดลิเวอรี (Delivery)' },
  { value: 'takeaway', label: 'กลับบ้าน (Takeaway)' },
];

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน',
  delivery: 'เดลิเวอรี',
  takeaway: 'กลับบ้าน',
};

const DEFAULT_VALUES: BomLineFormFields = {
  component_kind: 'ingredient',
  ref: '',
  quantity: '',
  uom: '',
  sales_type: '',
  is_packaging: false,
};

// ===== Error classification (mirrors the autonomy/predictive-ordering pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message:
          'ไม่มีสิทธิ์แก้ไข BOM — ต้องเป็นบทบาทผู้สร้างสูตร (Authoring_Role)',
      };
    }
    // check_violation / unique_violation: surface the server's own message, which
    // names the recipes forming a cycle, reports a non-convertible UOM, or flags a
    // non-draft version (Req 4.4, 5.1, 5.2).
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ข้อมูลไม่ผ่านการตรวจสอบ — ตรวจสอบการอ้างอิง วงจรของสูตร และหน่วยที่แปลงได้',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึก BOM';
  return { kind: 'retryable', message };
}

// ===== Sub-component: an existing BOM line row =====

function BomLineRow({
  line,
  editable,
  onRemove,
  removing,
}: {
  line: BomLine;
  editable: boolean;
  onRemove: (id: string) => void;
  removing: boolean;
}) {
  const ref = line.component_kind === 'ingredient' ? line.ingredient_ref : line.sub_recipe_id;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${
            line.component_kind === 'sub_recipe'
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {line.component_kind === 'sub_recipe' ? 'สูตรย่อย' : 'วัตถุดิบ'}
        </span>
        <span className="font-mono text-stone-500">{ref ?? '—'}</span>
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
        {line.is_packaging && (
          <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 text-stone-600">
            บรรจุภัณฑ์ (Packaging)
          </span>
        )}
      </div>
      {editable && (
        <button
          type="button"
          onClick={() => onRemove(line.id)}
          disabled={removing}
          aria-disabled={removing}
          aria-label="ลบรายการ BOM"
          className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {removing ? 'กำลังลบ...' : 'ลบ (Remove)'}
        </button>
      )}
    </li>
  );
}

// ===== Main component =====

export function BomLineEditor({ recipeVersionId, editable = true }: BomLineEditorProps) {
  const versionQuery = useRecipeVersion(recipeVersionId);
  const { addBomLine, removeBomLine } = useBomLines();

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<BomLineFormFields>({ defaultValues: DEFAULT_VALUES });

  const selectedKind = watch('component_kind');
  const lines = versionQuery.data?.bom_lines ?? [];
  // Only a draft version can be edited (server draft-only guard backstops).
  const isDraft = versionQuery.data?.status === 'draft';
  const canEdit = editable && isDraft;

  const onSubmit = handleSubmit(async (values) => {
    clearErrors('root.serverError');

    // Build the conjunctive candidate, discriminating the single ref by kind and
    // normalising empty inputs to null so the schema's exactly-one-reference rule
    // holds (Req 4.1).
    const candidate = {
      component_kind: values.component_kind,
      ingredient_ref:
        values.component_kind === 'ingredient' ? values.ref.trim() || null : null,
      sub_recipe_id:
        values.component_kind === 'sub_recipe' ? values.ref.trim() || null : null,
      quantity: values.quantity.trim() === '' ? NaN : Number(values.quantity),
      uom: values.uom,
      sales_type: values.sales_type === '' ? null : values.sales_type,
      is_packaging: values.is_packaging,
    };

    const result = bomLineSchema.safeParse(candidate);
    if (!result.success) {
      // Map the conjunctive Zod issues back onto the form fields.
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (field === 'ingredient_ref' || field === 'sub_recipe_id') {
          setError('ref', { type: 'validation', message: issue.message });
        } else if (field === 'quantity') {
          setError('quantity', { type: 'validation', message: issue.message });
        } else if (field === 'uom') {
          setError('uom', { type: 'validation', message: issue.message });
        } else {
          setError('root.serverError', { type: 'blocked', message: issue.message });
        }
      }
      return;
    }

    try {
      await addBomLine.mutateAsync({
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
  const busy = isSubmitting || addBomLine.isPending;
  const refLabel =
    selectedKind === 'sub_recipe' ? 'รหัสสูตรย่อย (Sub-recipe ID)' : 'รหัสวัตถุดิบ A2 (Ingredient ref)';

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          ตัวแก้ไข BOM (BOM Line Editor)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          เพิ่ม/ลบส่วนประกอบของสูตร — วัตถุดิบหรือสูตรย่อย พร้อมปริมาณ หน่วย
          และแท็กช่องทางการขาย ระบบจะตรวจวงจรของสูตรและการแปลงหน่วยที่ฝั่งเซิร์ฟเวอร์
        </p>
      </div>

      {/* Add form (only for an editable draft) */}
      {canEdit ? (
        <form onSubmit={onSubmit} noValidate aria-label="เพิ่มรายการ BOM (Add BOM line)">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* component_kind */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bom-kind" className="text-xs font-medium text-stone-700">
                ชนิดส่วนประกอบ (Component Kind)
              </label>
              <select
                id="bom-kind"
                {...register('component_kind')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              >
                {COMPONENT_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* ref (ingredient or sub-recipe, by kind) */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bom-ref" className="text-xs font-medium text-stone-700">
                {refLabel}
              </label>
              <input
                id="bom-ref"
                type="text"
                placeholder="00000000-0000-0000-0000-000000000000"
                aria-invalid={errors.ref ? 'true' : 'false'}
                aria-describedby={errors.ref ? 'bom-ref-error' : undefined}
                {...register('ref')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.ref && (
                <p id="bom-ref-error" role="alert" className="text-xs text-red-600">
                  {errors.ref.message}
                </p>
              )}
            </div>

            {/* quantity */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bom-quantity" className="text-xs font-medium text-stone-700">
                ปริมาณ (Quantity)
              </label>
              <input
                id="bom-quantity"
                type="number"
                step="any"
                min="0"
                placeholder="0.00"
                aria-invalid={errors.quantity ? 'true' : 'false'}
                aria-describedby={errors.quantity ? 'bom-quantity-error' : undefined}
                {...register('quantity')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.quantity && (
                <p id="bom-quantity-error" role="alert" className="text-xs text-red-600">
                  {errors.quantity.message}
                </p>
              )}
            </div>

            {/* uom */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bom-uom" className="text-xs font-medium text-stone-700">
                หน่วย (UOM)
              </label>
              <input
                id="bom-uom"
                type="text"
                placeholder="g, ml, ea ..."
                aria-invalid={errors.uom ? 'true' : 'false'}
                aria-describedby={errors.uom ? 'bom-uom-error' : undefined}
                {...register('uom')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.uom && (
                <p id="bom-uom-error" role="alert" className="text-xs text-red-600">
                  {errors.uom.message}
                </p>
              )}
            </div>

            {/* sales_type */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bom-sales-type" className="text-xs font-medium text-stone-700">
                ช่องทางการขาย (Sales Type)
              </label>
              <select
                id="bom-sales-type"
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

            {/* is_packaging */}
            <div className="flex items-center gap-2 sm:pt-6">
              <input
                id="bom-is-packaging"
                type="checkbox"
                {...register('is_packaging')}
                className="h-4 w-4 rounded border-stone-300 text-[#2D5A27] focus:ring-[#2D5A27]/30"
              />
              <label htmlFor="bom-is-packaging" className="text-xs font-medium text-stone-700">
                เป็นบรรจุภัณฑ์ (Packaging line)
              </label>
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              aria-disabled={busy}
              className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'กำลังเพิ่ม...' : 'เพิ่มรายการ BOM'}
            </button>
          </div>

          {rootError?.type === 'blocked' && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
              <span className="font-semibold">ไม่สามารถเพิ่มรายการ BOM ได้</span>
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
          เวอร์ชันนี้ไม่ใช่ฉบับร่าง — BOM เป็นแบบอ่านอย่างเดียว
          (published/archived versions are immutable)
        </div>
      )}

      {/* Existing lines */}
      <div className="mt-6 border-t border-stone-100 pt-5">
        <h3 className="mb-3 text-sm font-bold text-stone-800">
          รายการ BOM ปัจจุบัน (Current BOM Lines)
        </h3>

        {versionQuery.isLoading && (
          <div className="py-4 text-center text-sm text-stone-500" aria-live="polite">
            กำลังโหลดรายการ BOM...
          </div>
        )}

        {versionQuery.isError && (
          <div className="py-4 text-center text-sm text-red-600" role="alert">
            เกิดข้อผิดพลาด: {versionQuery.error?.message ?? 'ไม่สามารถโหลด BOM ได้'}
          </div>
        )}

        {!versionQuery.isLoading && !versionQuery.isError && (
          <>
            {lines.length === 0 ? (
              <div className="py-4 text-center text-sm text-stone-500">
                ยังไม่มีรายการ BOM ในเวอร์ชันนี้
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {lines.map((line) => {
                  const removing =
                    removeBomLine.isPending &&
                    removeBomLine.variables?.bom_line_id === line.id;
                  return (
                    <BomLineRow
                      key={line.id}
                      line={line}
                      editable={canEdit}
                      removing={removing}
                      onRemove={(id) => removeBomLine.mutate({ bom_line_id: id })}
                    />
                  );
                })}
              </ul>
            )}
            {removeBomLine.isError && (
              <div role="alert" className="mt-3 text-xs text-red-600">
                {classifyError(removeBomLine.error).message}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
