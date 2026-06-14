// src/features/recipe-bom-management/components/MenuItemEditor.tsx
// Menu-item editor for a single menu. Reads useMenu(menuId) (get_menu, SECURITY
// INVOKER) to list the menu's items, adds an item via a react-hook-form +
// zodResolver(menuItemSchema) form wired to useAddMenuItem() (add_menu_item: name +
// linked recipe_id, the recipe must share the menu's brand scope and the name must be
// unique within the menu), and registers Sales_Type variants per item via
// useDefineSalesTypeVariant() (define_sales_type_variant, idempotent). The server
// re-checks the authoring role (42501) and brand-scope / uniqueness (check_violation /
// unique_violation), surfacing as NON-RETRYABLE inline warnings.
// Validates: Requirements 1.2, 1.5

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMenu } from '../hooks/useMenu';
import { useAddMenuItem } from '../hooks/useAddMenuItem';
import { useDefineSalesTypeVariant } from '../hooks/useDefineSalesTypeVariant';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import { menuItemSchema, type MenuItemFormInput } from '../schemas/menuItemSchema';
import type { MenuItem, SalesType } from '../types/recipe';

// ===== Display constants =====

const SALES_TYPE_OPTIONS: { value: SalesType; label: string }[] = [
  { value: 'dine_in', label: 'ทานในร้าน (Dine-in)' },
  { value: 'delivery', label: 'จัดส่ง (Delivery)' },
  { value: 'takeaway', label: 'กลับบ้าน (Takeaway)' },
];

// ===== Error classification =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyAddItemError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message: 'ไม่มีสิทธิ์เพิ่มรายการ — ต้องเป็น Authoring_Role',
      };
    }
    if (error.code === '23505') {
      return {
        kind: 'blocked',
        message: 'ชื่อรายการนี้มีอยู่แล้วในเมนู — ชื่อต้องไม่ซ้ำภายในเมนูเดียวกัน',
      };
    }
    return {
      kind: 'blocked',
      message: 'ข้อมูลไม่ผ่านการตรวจสอบ — สูตรที่อ้างอิงต้องอยู่ใน Brand_Scope เดียวกับเมนู',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการเพิ่มรายการ';
  return { kind: 'retryable', message };
}

// ===== Sub-component: per-item Sales_Type variant control =====

function SalesTypeVariantControl({ item }: { item: MenuItem }) {
  const { mutate, isPending, variables, isError, error } = useDefineSalesTypeVariant();
  const [lastSalesType, setLastSalesType] = useState<SalesType | null>(null);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-stone-600">
        ตัวแปรตามช่องทางขาย (Sales_Type variants)
      </span>
      <div className="flex flex-wrap gap-2">
        {SALES_TYPE_OPTIONS.map((opt) => {
          const busy =
            isPending &&
            variables?.menu_item_id === item.id &&
            variables?.sales_type === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setLastSalesType(opt.value);
                mutate({ menu_item_id: item.id, sales_type: opt.value });
              }}
              disabled={busy}
              aria-disabled={busy}
              aria-label={`เพิ่มตัวแปร ${opt.label} ให้ ${item.name}`}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-[#2D5A27] hover:bg-stone-50 hover:text-[#2D5A27] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'กำลังเพิ่ม...' : `+ ${opt.label}`}
            </button>
          );
        })}
      </div>
      {isError && (
        <p role="alert" className="text-xs text-red-600">
          {isRecipeRpcError(error) && error.code === '42501'
            ? 'ไม่มีสิทธิ์กำหนดตัวแปรช่องทางขาย'
            : (error?.message ??
              `ไม่สามารถกำหนดตัวแปร ${lastSalesType ?? ''} ได้`)}
        </p>
      )}
    </div>
  );
}

// ===== Add-item form =====

function AddMenuItemForm({ menuId }: { menuId: string }) {
  const addItem = useAddMenuItem();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<MenuItemFormInput>({
    resolver: zodResolver(menuItemSchema),
    defaultValues: { name: '', recipe_id: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await addItem.mutateAsync({ ...values, menu_id: menuId });
      reset({ name: '', recipe_id: '' });
    } catch (error) {
      const feedback = classifyAddItemError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || addItem.isPending;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label="เพิ่มรายการเมนู (Add menu item)"
      className="mb-6 rounded-2xl border border-stone-100 bg-stone-50/60 p-4"
    >
      <h3 className="mb-3 text-sm font-bold text-stone-800">เพิ่มรายการเมนู</h3>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* name */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-name" className="text-xs font-medium text-stone-700">
            ชื่อรายการ (Item Name)
          </label>
          <input
            id="item-name"
            type="text"
            placeholder="ข้าวผัดกะเพรา"
            aria-invalid={errors.name ? 'true' : 'false'}
            aria-describedby={errors.name ? 'item-name-error' : undefined}
            {...register('name')}
            className="rounded-xl border border-stone-200 bg-white p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          {errors.name && (
            <p id="item-name-error" role="alert" className="text-xs text-red-600">
              {errors.name.message}
            </p>
          )}
        </div>

        {/* recipe_id */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-recipe-id" className="text-xs font-medium text-stone-700">
            สูตรที่เชื่อมโยง (Recipe ID)
          </label>
          <input
            id="item-recipe-id"
            type="text"
            placeholder="00000000-0000-0000-0000-000000000000"
            aria-invalid={errors.recipe_id ? 'true' : 'false'}
            aria-describedby={errors.recipe_id ? 'item-recipe-id-error' : undefined}
            {...register('recipe_id')}
            className="rounded-xl border border-stone-200 bg-white p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          {errors.recipe_id && (
            <p id="item-recipe-id-error" role="alert" className="text-xs text-red-600">
              {errors.recipe_id.message}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={busy}
          aria-disabled={busy}
          className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'กำลังเพิ่ม...' : 'เพิ่มรายการ'}
        </button>
      </div>

      {rootError?.type === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">ไม่สามารถเพิ่มรายการได้</span>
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
  );
}

// ===== Main component =====

interface MenuItemEditorProps {
  menuId: string;
}

export function MenuItemEditor({ menuId }: MenuItemEditorProps) {
  const { data: menu, isLoading, isError, error } = useMenu(menuId);
  const items = menu?.items ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        รายการเมนู (Menu Items)
        {menu && <span className="ml-2 text-sm font-normal text-stone-500">— {menu.name}</span>}
      </h2>

      <AddMenuItemForm menuId={menuId} />

      {isLoading && (
        <div className="py-8 text-center text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {isError && (
        <div className="py-8 text-center text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดรายการเมนูได้'}
        </div>
      )}

      {!isLoading && !isError && (
        <>
          {items.length === 0 ? (
            <div className="py-8 text-center text-stone-500">ยังไม่มีรายการในเมนูนี้</div>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="รายการในเมนู">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-stone-800">{item.name}</span>
                    <span className="font-mono text-xs text-stone-500">
                      สูตร: {item.recipe_id}
                    </span>
                  </div>
                  <SalesTypeVariantControl item={item} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
