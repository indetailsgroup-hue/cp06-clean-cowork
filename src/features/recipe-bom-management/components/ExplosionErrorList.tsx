// src/features/recipe-bom-management/components/ExplosionErrorList.tsx
// Full accumulated explosion-error renderer. When an explosion fails hard, the
// Explosion_Contract carries EVERY error it collected across the full traversal and
// NO partial leaves (Req 6.5, 6.6). This component renders that complete set at once
// — every missing_conversion, missing_active_version, and cycle error together — so
// the user resolves all problems in one pass rather than discovering them one at a
// time. It is presentation-only over the typed ExplosionError union.
// Requirements: 6.5, 6.6

import type { ExplosionError } from '../types/recipe';

interface ExplosionErrorListProps {
  errors: ExplosionError[];
}

const KIND_LABELS: Record<ExplosionError['kind'], string> = {
  missing_conversion: 'ไม่มีกฎการแปลงหน่วย (Missing conversion rule)',
  missing_active_version: 'ไม่มีเวอร์ชันที่ใช้งานอยู่ (Missing active version)',
  cycle: 'พบวงจรของสูตร (Cycle detected)',
};

function describeError(error: ExplosionError): string {
  switch (error.kind) {
    case 'missing_conversion':
      return `วัตถุดิบ ${error.ingredient_ref}: แปลงจาก "${error.from_uom}" เป็น "${error.to_uom}" ไม่ได้ (เวอร์ชัน ${error.recipe_version_id})`;
    case 'missing_active_version':
      return `สูตรย่อย ${error.sub_recipe_id} ไม่มี Active_Published_Version ขณะกระจาย BOM (เวอร์ชัน ${error.recipe_version_id})`;
    case 'cycle':
      return `วงจรของสูตร: ${error.recipes_in_cycle.join(' → ')}`;
    default: {
      // Exhaustiveness guard — every ExplosionError kind must be handled above.
      const _exhaustive: never = error;
      return String(_exhaustive);
    }
  }
}

export function ExplosionErrorList({ errors }: ExplosionErrorListProps) {
  if (errors.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-[1.5rem] border border-red-200 bg-red-50/70 p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-red-800">
          การกระจาย BOM ล้มเหลว (Explosion Failed)
        </h3>
        <span className="inline-flex items-center rounded-full border border-red-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-red-700">
          {errors.length} ข้อผิดพลาด
        </span>
      </div>

      <p className="mb-4 text-xs text-red-700">
        แสดงข้อผิดพลาดทั้งหมดพร้อมกันเพื่อให้แก้ไขได้ในครั้งเดียว — ไม่มีการแสดงผลลัพธ์บางส่วน
      </p>

      <ul className="flex flex-col gap-2">
        {errors.map((error, index) => (
          <li
            key={`${error.kind}-${index}`}
            className="flex flex-col gap-1 rounded-xl border border-red-100 bg-white px-4 py-3"
          >
            <span className="text-xs font-semibold text-red-700">
              {KIND_LABELS[error.kind]}
            </span>
            <span className="text-sm text-stone-700">{describeError(error)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
