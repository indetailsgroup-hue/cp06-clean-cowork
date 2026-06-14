// src/features/recipe-bom-management/components/RecipeAuditViewer.tsx
// Filterable, RLS-scoped view over the append-only Recipe_Audit_Log. A local filter
// form captures any combination of event_type, recipe reference, Brand_Scope,
// Site_Code, performed_by, and a performed_at date range; useRecipeAudit(filters)
// (get_recipe_audit, SECURITY INVOKER) returns only the entries the caller is
// authorized to read, newest-first. Each entry shows its event type, entity ref,
// brand/site scope, actor, timestamp, and — for draft-edit / variant / publish events
// — the before/after and detail JSON (incl. the readiness determination audited at
// publish). The trail is read-only: it is append-only at the database level.
// Validates: Requirements 12.5

import { useMemo, useState } from 'react';
import {
  useRecipeAudit,
  type RecipeAuditFilters,
} from '../hooks/useRecipeAudit';
import type { RecipeAuditEntry, RecipeEventType } from '../types/recipe';

// ===== Display constants =====

const EVENT_TYPE_LABELS: Record<RecipeEventType, string> = {
  recipe_created: 'สร้างสูตร (Recipe created)',
  version_created: 'สร้างเวอร์ชัน (Version created)',
  draft_edited: 'แก้ไขฉบับร่าง (Draft edited)',
  version_published: 'เผยแพร่เวอร์ชัน (Version published)',
  version_archived: 'เก็บถาวรเวอร์ชัน (Version archived)',
  variant_changed: 'เปลี่ยนตัวแปร (Variant changed)',
  packaging_changed: 'เปลี่ยนบรรจุภัณฑ์ (Packaging changed)',
  allergen_map_changed: 'เปลี่ยนแผนที่สารก่อภูมิแพ้ (Allergen map changed)',
  auto_propagated: 'แพร่อัตโนมัติ (Auto propagated)',
};

const EVENT_TYPE_OPTIONS: RecipeEventType[] = [
  'recipe_created',
  'version_created',
  'draft_edited',
  'version_published',
  'version_archived',
  'variant_changed',
  'packaging_changed',
  'allergen_map_changed',
  'auto_propagated',
];

// Local form shape: all text inputs; an empty string means the dimension is unset.
interface AuditFilterFields {
  event_type: '' | RecipeEventType;
  recipe_ref: string;
  brand_scope: string;
  site_code: string;
  performed_by: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

const EMPTY_FILTERS: AuditFilterFields = {
  event_type: '',
  recipe_ref: '',
  brand_scope: '',
  site_code: '',
  performed_by: '',
  from: '',
  to: '',
};

function formatTimestamp(isoString: string): string {
  try {
    return new Date(isoString).toLocaleString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

// Map the local form fields to the hook filter object, dropping empties (which the
// hook passes as null so the RPC leaves that dimension unconstrained). Date inputs
// are widened to whole-day ISO bounds.
function toFilters(fields: AuditFilterFields): RecipeAuditFilters {
  const filters: RecipeAuditFilters = {};
  if (fields.event_type) filters.event_type = fields.event_type;
  if (fields.recipe_ref.trim()) filters.recipe_ref = fields.recipe_ref.trim();
  if (fields.brand_scope.trim()) filters.brand_scope = fields.brand_scope.trim();
  if (fields.site_code.trim()) filters.site_code = fields.site_code.trim();
  if (fields.performed_by.trim()) filters.performed_by = fields.performed_by.trim();
  if (fields.from) filters.from = `${fields.from}T00:00:00.000Z`;
  if (fields.to) filters.to = `${fields.to}T23:59:59.999Z`;
  return filters;
}

// ===== Sub-component: a JSON detail block =====

function JsonBlock({
  label,
  value,
}: {
  label: string;
  value: Record<string, unknown> | null;
}) {
  if (!value || Object.keys(value).length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-stone-500">{label}</span>
      <pre className="overflow-x-auto rounded-lg border border-stone-100 bg-stone-50 px-3 py-2 text-xs text-stone-700">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

// ===== Sub-component: a single audit entry =====

function AuditEntryRow({ entry }: { entry: RecipeAuditEntry }) {
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-stone-700">
          {EVENT_TYPE_LABELS[entry.event_type]}
        </span>
        <span className="text-xs text-stone-500">{formatTimestamp(entry.performed_at)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span className="font-mono">{entry.entity_ref}</span>
        <span aria-hidden="true" className="text-stone-300">·</span>
        <span>โดย {entry.performed_by}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
        <span>Brand: {entry.brand_scope}</span>
        {entry.site_code && (
          <>
            <span aria-hidden="true" className="text-stone-300">·</span>
            <span>Site: {entry.site_code}</span>
          </>
        )}
      </div>

      <JsonBlock label="ก่อน (Before)" value={entry.before_state} />
      <JsonBlock label="หลัง (After)" value={entry.after_state} />
      <JsonBlock label="รายละเอียด (Detail)" value={entry.detail} />
    </li>
  );
}

// ===== Main component =====

export function RecipeAuditViewer() {
  const [fields, setFields] = useState<AuditFilterFields>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditFilterFields>(EMPTY_FILTERS);

  const filters = useMemo(() => toFilters(applied), [applied]);
  const { data, isLoading, isError, error } = useRecipeAudit(filters);
  const entries = data ?? [];

  const update = <K extends keyof AuditFilterFields>(
    key: K,
    value: AuditFilterFields[K],
  ) => setFields((prev) => ({ ...prev, [key]: value }));

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setApplied(fields);
  };

  const onReset = () => {
    setFields(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
  };

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        บันทึกการตรวจสอบสูตร (Recipe Audit Trail)
      </h2>

      {/* Filter form */}
      <form
        onSubmit={onSubmit}
        aria-label="ตัวกรองบันทึกการตรวจสอบ (Audit filters)"
        className="mb-6 rounded-2xl border border-stone-100 bg-stone-50/60 p-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-event-type" className="text-xs font-medium text-stone-700">
              ประเภทเหตุการณ์ (Event type)
            </label>
            <select
              id="audit-event-type"
              value={fields.event_type}
              onChange={(e) => update('event_type', e.target.value as AuditFilterFields['event_type'])}
              className={inputClass}
            >
              <option value="">ทั้งหมด (All)</option>
              {EVENT_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {EVENT_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-recipe-ref" className="text-xs font-medium text-stone-700">
              อ้างอิงสูตร / เอนทิตี (Recipe / entity ref)
            </label>
            <input
              id="audit-recipe-ref"
              type="text"
              value={fields.recipe_ref}
              onChange={(e) => update('recipe_ref', e.target.value)}
              placeholder="uuid"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-brand-scope" className="text-xs font-medium text-stone-700">
              ขอบเขตแบรนด์ (Brand_Scope)
            </label>
            <input
              id="audit-brand-scope"
              type="text"
              value={fields.brand_scope}
              onChange={(e) => update('brand_scope', e.target.value)}
              placeholder="company_id"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-site-code" className="text-xs font-medium text-stone-700">
              รหัสสาขา (Site_Code)
            </label>
            <input
              id="audit-site-code"
              type="text"
              value={fields.site_code}
              onChange={(e) => update('site_code', e.target.value)}
              placeholder="site_code"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="audit-performed-by" className="text-xs font-medium text-stone-700">
              ดำเนินการโดย (Performed by)
            </label>
            <input
              id="audit-performed-by"
              type="text"
              value={fields.performed_by}
              onChange={(e) => update('performed_by', e.target.value)}
              placeholder="actor"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="audit-from" className="text-xs font-medium text-stone-700">
                ตั้งแต่ (From)
              </label>
              <input
                id="audit-from"
                type="date"
                value={fields.from}
                onChange={(e) => update('from', e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="audit-to" className="text-xs font-medium text-stone-700">
                ถึง (To)
              </label>
              <input
                id="audit-to"
                type="date"
                value={fields.to}
                onChange={(e) => update('to', e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50"
          >
            ล้างตัวกรอง (Reset)
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#2D5A27] px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-[#234a1f]"
          >
            ใช้ตัวกรอง (Apply)
          </button>
        </div>
      </form>

      {/* Results */}
      {isLoading && (
        <div className="py-8 text-center text-stone-500" aria-live="polite">
          กำลังโหลดบันทึกการตรวจสอบ...
        </div>
      )}

      {isError && (
        <div className="py-8 text-center text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดบันทึกการตรวจสอบได้'}
        </div>
      )}

      {!isLoading && !isError && (
        <>
          {entries.length === 0 ? (
            <div className="py-8 text-center text-stone-500">
              ไม่พบบันทึกการตรวจสอบที่ตรงกับตัวกรอง
            </div>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="รายการบันทึกการตรวจสอบ">
              {entries.map((entry) => (
                <AuditEntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
