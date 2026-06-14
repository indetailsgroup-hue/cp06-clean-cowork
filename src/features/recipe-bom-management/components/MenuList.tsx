// src/features/recipe-bom-management/components/MenuList.tsx
// RLS-scoped list of the menus of a brand scope. Reads useMenus(brandScope)
// (get_menus, SECURITY INVOKER) and renders one row per menu with its status badge
// and item count. A draft menu carries a publish action wired to usePublishMenu()
// (publish_menu): publish succeeds only when every item's recipe has an
// Active_Published_Version, otherwise the server check_violation (readiness gate) /
// 42501 (permission) surfaces as a NON-RETRYABLE inline warning and the menu stays
// draft. Handles the loading / empty / error states (mirrors AutonomousActionList).
// Validates: Requirements 1.1, 1.2, 1.5

import { usePublishMenu } from '../hooks/usePublishMenu';
import { useMenus, type MenuWithItems } from '../hooks/useMenus';
import { isRecipeRpcError } from '../hooks/recipeErrors';
import type { MenuStatus } from '../types/recipe';

// ===== Display constants =====

const STATUS_LABELS: Record<MenuStatus, string> = {
  draft: 'ฉบับร่าง (Draft)',
  published: 'เผยแพร่แล้ว (Published)',
};

const STATUS_BADGE_STYLES: Record<MenuStatus, string> = {
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  published: 'bg-green-50 text-green-700 border-green-200',
};

// ===== Error classification (mirrors the recipeErrors / autonomy pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isRecipeRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์เผยแพร่เมนู — ต้องเป็น Publishing_Role (governance หรือ admin)'
        : 'ไม่สามารถเผยแพร่ได้ — ทุกรายการในเมนูต้องมีสูตรที่มีเวอร์ชันเผยแพร่ที่ใช้งานอยู่ (Active_Published_Version)',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการเผยแพร่เมนู';
  return { kind: 'retryable', message };
}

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

// ===== Sub-component: a single menu row =====

interface MenuRowProps {
  menu: MenuWithItems;
  onSelectMenu?: (menuId: string) => void;
}

function MenuRow({ menu, onSelectMenu }: MenuRowProps) {
  const { mutate, isPending, variables, error, isError } = usePublishMenu();
  const isDraft = menu.status === 'draft';
  const publishBusy = isPending && variables?.menu_id === menu.id;
  const feedback = isError ? classifyError(error) : null;

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {onSelectMenu ? (
            <button
              type="button"
              onClick={() => onSelectMenu(menu.id)}
              className="text-sm font-semibold text-stone-800 underline-offset-2 hover:text-[#2D5A27] hover:underline"
            >
              {menu.name}
            </button>
          ) : (
            <span className="text-sm font-semibold text-stone-800">{menu.name}</span>
          )}
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[menu.status]}`}
          >
            {STATUS_LABELS[menu.status]}
          </span>
        </div>

        {isDraft && (
          <button
            type="button"
            onClick={() => mutate({ menu_id: menu.id })}
            disabled={publishBusy}
            aria-disabled={publishBusy}
            aria-label={`เผยแพร่เมนู ${menu.name}`}
            className="rounded-lg bg-[#2D5A27] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {publishBusy ? 'กำลังเผยแพร่...' : 'เผยแพร่ (Publish)'}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span>{menu.items.length} รายการ (items)</span>
        <span aria-hidden="true" className="text-stone-300">
          ·
        </span>
        <span>สร้างเมื่อ {formatDate(menu.created_at)}</span>
      </div>

      {feedback?.kind === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          {feedback.message}
        </div>
      )}
      {feedback?.kind === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}
    </li>
  );
}

// ===== Main component =====

interface MenuListProps {
  brandScope: string;
  onSelectMenu?: (menuId: string) => void;
}

export function MenuList({ brandScope, onSelectMenu }: MenuListProps) {
  const { data, isLoading, isError, error } = useMenus(brandScope);
  const menus = data ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        เมนู (Menus)
      </h2>

      {brandScope.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">
          เลือก Brand_Scope เพื่อดูเมนู
        </div>
      )}

      {brandScope.length > 0 && (
        <>
          {isLoading && (
            <div className="py-8 text-center text-stone-500" aria-live="polite">
              กำลังโหลดข้อมูล...
            </div>
          )}

          {isError && (
            <div className="py-8 text-center text-red-600" role="alert">
              เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดเมนูได้'}
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {menus.length === 0 ? (
                <div className="py-8 text-center text-stone-500">
                  ยังไม่มีเมนูใน Brand_Scope นี้
                </div>
              ) : (
                <ul className="flex flex-col gap-3" aria-label="รายการเมนู">
                  {menus.map((menu) => (
                    <MenuRow key={menu.id} menu={menu} onSelectMenu={onSelectMenu} />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
