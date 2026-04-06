import type {
  PricingSnapshotPresetAnalyticsPanelActions,
  PricingSnapshotPresetAnalyticsPanelModel,
} from './pricingSnapshotPresetAnalyticsPanelTypes';

export function PresetAnalyticsUsageSections({
  actions,
  model,
}: {
  actions: PricingSnapshotPresetAnalyticsPanelActions;
  model: PricingSnapshotPresetAnalyticsPanelModel;
}) {
  return (
    <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white/80 p-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Preset Usage Summary</div>
        <div className="mt-2 text-sm text-slate-600">
          {model.totalPresetUses > 0
            ? `สำหรับ ${model.analyticsLabel || 'รอบงานปัจจุบัน'} กลุ่มที่ถูกใช้งานมากที่สุดตอนนี้คือ ${model.mostUsedPresetGroup.label} ที่ ${model.mostUsedPresetGroup.totalUses} ครั้ง จากการใช้งาน preset ทั้งหมด ${model.totalPresetUses} ครั้ง`
            : `ยังไม่มีสถิติการใช้งาน preset ใน ${model.analyticsLabel || 'รอบนี้'}`}
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {model.presetUsageSummaries.map((group) => (
            <div key={group.kind} className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{group.label}</div>
              <div className="mt-1 text-2xl font-black text-slate-800">{group.totalUses}</div>
              <div className="text-xs text-slate-500">{group.presetCount} preset ในกลุ่มนี้</div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Usage Controls</div>
        <div className="mt-2 text-sm text-slate-600">รีเซ็ต ranking และ recent activity เพื่อเริ่มรอบงานใหม่ โดยไม่ลบ preset ที่บันทึกไว้</div>
        <input
          ref={model.analyticsArchiveImportInputRef}
          type="file"
          accept=".json"
          onChange={(event) => {
            void actions.onImportAnalyticsArchive(event);
          }}
          className="hidden"
        />
        <div className="mt-4 space-y-2">
          <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Analytics Cycle</div>
          <input
            type="text"
            value={model.analyticsLabel}
            onChange={(event) => actions.onAnalyticsLabelChange(event.target.value)}
            placeholder="เช่น รอบเช้า, รอบบ่าย, ปิดวัน"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
          />
          <div className="flex flex-wrap gap-2">
            {['รอบเช้า', 'รอบบ่าย', 'ปิดวัน'].map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => actions.onAnalyticsLabelChange(label)}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                  model.analyticsLabel === label
                    ? 'bg-[#2D5A27] text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={actions.onSaveAnalyticsSnapshot}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            บันทึกรอบนี้เป็น snapshot
          </button>
          <button
            type="button"
            onClick={() => actions.onExportPresetAnalytics('json')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Export analytics JSON
          </button>
          <button
            type="button"
            onClick={() => actions.onExportPresetAnalytics('csv')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Export analytics CSV
          </button>
          <button
            type="button"
            onClick={actions.onPrintPresetAnalyticsSummary}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            พิมพ์ analytics summary
          </button>
          <button
            type="button"
            onClick={actions.onExportAnalyticsArchive}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Export archive
          </button>
          <button
            type="button"
            onClick={actions.onOpenAnalyticsArchiveImportPicker}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Import archive
          </button>
        </div>
        <button
          type="button"
          onClick={actions.onResetPresetUsage}
          className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100"
        >
          รีเซ็ตสถิติการใช้ preset
        </button>
      </div>
    </div>
  );
}