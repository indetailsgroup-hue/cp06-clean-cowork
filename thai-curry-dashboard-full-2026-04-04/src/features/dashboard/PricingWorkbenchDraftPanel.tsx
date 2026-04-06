import type { PricingWorkbenchDraftFieldsSectionProps } from './pricingWorkbenchInputPanelTypes';
import { PRICING_NUMERIC_FIELD_CONFIGS } from './pricingWorkbenchUtils';

export function PricingWorkbenchDraftFieldsSection({
  dirtyState,
  draftValues,
  onDraftChange,
  onFieldBlur,
  onFieldKeyDown,
}: PricingWorkbenchDraftFieldsSectionProps) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {PRICING_NUMERIC_FIELD_CONFIGS.map((fieldConfig) => (
        <label key={fieldConfig.field} className="flex flex-col gap-2 text-sm font-bold text-slate-700">
          {fieldConfig.label}
          <input
            type="number"
            min="0"
            step={fieldConfig.step}
            value={draftValues[fieldConfig.field]}
            onChange={(event) => onDraftChange(fieldConfig.field, event.target.value)}
            onBlur={() => onFieldBlur(fieldConfig.field)}
            onKeyDown={(event) => onFieldKeyDown(fieldConfig.field, event)}
            placeholder={fieldConfig.placeholder}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
          />
          <span className={`text-xs font-bold ${dirtyState[fieldConfig.field] ? 'text-amber-700' : 'text-slate-400'}`}>
            {dirtyState[fieldConfig.field] ? 'ยังไม่บันทึกลง history' : 'บันทึกล่าสุดแล้ว'}
          </span>
        </label>
      ))}
    </div>
  );
}

export function PricingWorkbenchDirtySummary({ dirtyFieldCount }: { dirtyFieldCount: number }) {
  return (
    <div className={`rounded-2xl border p-4 text-sm ${
      dirtyFieldCount > 0
        ? 'border-amber-200 bg-amber-50 text-amber-800'
        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
    }`}>
      <div className="font-bold">
        {dirtyFieldCount > 0
          ? `มีข้อมูลรอบันทึก ${dirtyFieldCount} ช่อง`
          : 'ไม่มี draft ค้างอยู่'}
      </div>
      <div className="mt-1">
        {dirtyFieldCount > 0
          ? 'กด Enter ในช่องตัวเลข, กด Ctrl+Enter ในหมายเหตุ หรือกดปุ่มบันทึกการแก้ไขเพื่อ commit ลง history พร้อมกัน'
          : 'ค่าทั้งหมดของสูตรนี้ถูก commit เข้าประวัติล่าสุดแล้ว'}
      </div>
    </div>
  );
}