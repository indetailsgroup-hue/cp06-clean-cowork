// src/features/costing-engine/components/ExplosionFailedNotice.tsx
// Reusable FAIL-CLOSED banner (A14). When an A3 BOM explosion returns the
// `explosion_failed` outcome, A14 produces NO cost — no StandardCost, no Menu_Cost, no
// retroactive adjustment (Req 2.3, 6.4, 8.5). This presentation-only component renders
// that fail-closed state consistently wherever it propagates into costing (the standard
// cost / menu cost / retro contexts), so the operator always sees the same clear,
// visually distinct "cannot cost: recipe explosion failed" message rather than a silent
// zero or partial cost. It owns no data and performs no fetching — callers pass the
// failure context and the accumulated A3 errors.
// Validates: Requirements 2.3, 6.4

import type { SalesType } from '../types/costing';

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

export interface ExplosionFailedNoticeProps {
  /** The RecipeVersion whose explosion failed (if known). */
  recipeVersionId?: string;
  /** The Sales_Type the failed explosion was requested for (if known). */
  salesType?: SalesType;
  /** The accumulated A3 explosion errors, surfaced verbatim for diagnosis. */
  errors?: unknown;
  /** Optional context label for where the failure surfaced (e.g. "Menu_Cost"). */
  context?: string;
}

// Normalise the opaque A3 `errors` payload into readable lines without assuming a shape.
function toErrorLines(errors: unknown): string[] {
  if (errors == null) return [];
  if (Array.isArray(errors)) {
    return errors.map((entry) =>
      typeof entry === 'string' ? entry : JSON.stringify(entry),
    );
  }
  if (typeof errors === 'string') return [errors];
  return [JSON.stringify(errors)];
}

export function ExplosionFailedNotice({
  recipeVersionId,
  salesType,
  errors,
  context,
}: ExplosionFailedNoticeProps) {
  const lines = toErrorLines(errors);

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex flex-col gap-2 rounded-[1.25rem] border border-red-300 bg-red-50/80 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-red-800">
          หยุดการคำนวณ (Fail Closed) — Explosion Failed
        </h3>
        {context && (
          <span className="inline-flex items-center rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-xs font-medium text-red-700">
            {context}
          </span>
        )}
      </div>

      <p className="text-xs text-red-700">
        ไม่สามารถคำนวณต้นทุนได้: การกระจายสูตร (BOM) ของ A3 ล้มเหลว จึงไม่มีการสร้างต้นทุนใด ๆ
        (ไม่คิดต้นทุนจากการกระจายที่ไม่สมบูรณ์) — cannot cost: recipe explosion failed.
      </p>

      {(recipeVersionId || salesType) && (
        <dl className="grid grid-cols-1 gap-1 text-xs text-red-700 sm:grid-cols-2">
          {recipeVersionId && (
            <div className="flex justify-between gap-2">
              <dt className="text-red-400">Recipe Version</dt>
              <dd className="truncate font-mono">{recipeVersionId}</dd>
            </div>
          )}
          {salesType && (
            <div className="flex justify-between gap-2">
              <dt className="text-red-400">Sales_Type</dt>
              <dd>{SALES_TYPE_LABELS[salesType]}</dd>
            </div>
          )}
        </dl>
      )}

      {lines.length > 0 && (
        <div className="mt-1">
          <h4 className="mb-1 text-xs font-semibold text-red-700">
            รายละเอียดข้อผิดพลาดจาก A3 (Explosion errors)
          </h4>
          <ul className="flex flex-col gap-1">
            {lines.map((line, index) => (
              <li
                key={`${index}-${line.slice(0, 16)}`}
                className="rounded-lg border border-red-200 bg-white px-3 py-2 font-mono text-xs text-red-700"
              >
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
