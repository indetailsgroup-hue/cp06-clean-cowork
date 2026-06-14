// src/features/recipe-bom-management/components/MenuForm.tsx
// Create-a-menu form. A react-hook-form + zodResolver(menuSchema) form captures a
// name (1–200) and a Brand_Scope (A1 company_id uuid, pre-filled from the active
// brand scope) and on submit calls useCreateMenu().mutateAsync (create_menu). The
// new menu is always created in status `draft`; the server re-checks the authoring
// role (42501) and re-validates the brand scope against A1 (check_violation), both
// surfacing as a NON-RETRYABLE inline warning (mirrors AutonomyPolicyEditor).
// Validates: Requirements 1.1

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateMenu } from '../hooks/useCreateMenu';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import { menuSchema, type MenuFormInput } from '../schemas/menuSchema';

// ===== Error classification =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์สร้างเมนู — ต้องเป็น Authoring_Role (chef / rnd / operations / admin)'
        : 'ข้อมูลไม่ผ่านการตรวจสอบ — Brand_Scope ต้องตรงกับสาขาที่ใช้งานอยู่ใน A1',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้างเมนู';
  return { kind: 'retryable', message };
}

// ===== Main component =====

interface MenuFormProps {
  /** Default Brand_Scope (A1 company_id) to pre-fill; remains editable. */
  brandScope?: string;
  /** Called with the new menu id after a successful create. */
  onCreated?: (menuId: string) => void;
}

export function MenuForm({ brandScope = '', onCreated }: MenuFormProps) {
  const createMenu = useCreateMenu();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<MenuFormInput>({
    resolver: zodResolver(menuSchema),
    defaultValues: {
      name: '',
      brand_scope: brandScope,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const menuId = await createMenu.mutateAsync(values);
      reset({ name: '', brand_scope: values.brand_scope });
      onCreated?.(menuId);
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || createMenu.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          สร้างเมนู (Create Menu)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          เมนูใหม่จะถูกสร้างในสถานะฉบับร่าง (draft) และจะเผยแพร่ได้เมื่อทุกรายการมีสูตรที่มีเวอร์ชันใช้งานอยู่
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate aria-label="สร้างเมนู (Create menu)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* name */}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="menu-name" className="text-xs font-medium text-stone-700">
              ชื่อเมนู (Menu Name)
            </label>
            <input
              id="menu-name"
              type="text"
              placeholder="เมนูฤดูร้อน 2026"
              aria-invalid={errors.name ? 'true' : 'false'}
              aria-describedby={errors.name ? 'menu-name-error' : undefined}
              {...register('name')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.name && (
              <p id="menu-name-error" role="alert" className="text-xs text-red-600">
                {errors.name.message}
              </p>
            )}
          </div>

          {/* brand_scope */}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="menu-brand-scope" className="text-xs font-medium text-stone-700">
              ขอบเขตแบรนด์ (Brand_Scope / company_id)
            </label>
            <input
              id="menu-brand-scope"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.brand_scope ? 'true' : 'false'}
              aria-describedby={errors.brand_scope ? 'menu-brand-scope-error' : undefined}
              {...register('brand_scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.brand_scope && (
              <p id="menu-brand-scope-error" role="alert" className="text-xs text-red-600">
                {errors.brand_scope.message}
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
            {busy ? 'กำลังบันทึก...' : 'สร้างเมนู'}
          </button>
        </div>

        {rootError?.type === 'blocked' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <span className="font-semibold">ไม่สามารถสร้างเมนูได้</span>
            <span>{rootError.message}</span>
            <span className="text-xs text-amber-600">
              คำขอนี้ถูกปฏิเสธและจะไม่ลองใหม่อัตโนมัติ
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
    </div>
  );
}
