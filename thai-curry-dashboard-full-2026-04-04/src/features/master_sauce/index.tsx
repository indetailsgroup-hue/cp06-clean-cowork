import { useState } from 'react';
import { CP_DATABASE } from '../../data/cpDatabase';
import { Card } from '../../components/Card';
import { PricingAuditTimeline } from '../../components/PricingAuditTimeline';
import {
  calculatePricingMetrics,
  createEmptyScenario,
  formatCurrency,
  getApprovalStatusClass,
  getApprovalStatusLabel,
  loadPricingScenarios,
} from '../../lib/pricing';
import type { PricingScenarioMap } from '../../types/pricing';

interface MasterSauceFeatureProps {
  selectedCpId: string;
  onSelectedCpChange: (cpId: string) => void;
  onOpenPricingWorkbench: (cpId: string) => void;
}

export function MasterSauceFeature({
  selectedCpId,
  onSelectedCpChange,
  onOpenPricingWorkbench,
}: MasterSauceFeatureProps) {
  const cpItems = Object.values(CP_DATABASE);
  const [pricingScenarios] = useState<PricingScenarioMap>(() => loadPricingScenarios(cpItems));
  const selectedCp = cpItems.find((cp) => cp.id === selectedCpId) ?? cpItems[0];

  if (!selectedCp) {
    return null;
  }

  const selectedPricingScenario = pricingScenarios[selectedCp.id] ?? createEmptyScenario(selectedCp.id);
  const selectedPricingMetrics = calculatePricingMetrics(selectedCp, selectedPricingScenario);

  return (
    <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
      <Card title="เลือกเครื่องแกงมาตรฐาน" subtitle="เลือก CP ที่ต้องการตรวจสถานะก่อนเริ่มผลิตหรือทวน SOP">
        <div className="space-y-3">
          {cpItems.map((cp) => {
            const isActive = cp.id === selectedCp.id;
            const isGpsLow = cp.target_gp < 62;
            const pricingScenario = pricingScenarios[cp.id] ?? createEmptyScenario(cp.id);
            const pricingMetrics = calculatePricingMetrics(cp, pricingScenario);

            return (
              <button
                key={cp.id}
                type="button"
                onClick={() => onSelectedCpChange(cp.id)}
                className={`w-full rounded-[1.5rem] border p-4 text-left transition-colors ${
                  isActive
                    ? 'border-[#2D5A27] bg-[#f1f7ed]'
                    : 'border-slate-200 bg-white hover:border-[#9fb497] hover:bg-[#f8fbf5]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-500">{cp.id}</div>
                    <div className="text-lg font-black text-slate-900">{cp.name_th}</div>
                    <div className="mt-1 text-sm text-slate-500">{cp.name_en}</div>
                  </div>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-bold text-white"
                    style={{ backgroundColor: cp.label_color }}
                  >
                    GP {cp.target_gp}%
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between text-sm">
                  <span className="text-slate-600">Yield {cp.yield_index}</span>
                  <span className={isGpsLow ? 'font-bold text-red-600' : 'font-bold text-emerald-700'}>
                    {isGpsLow ? 'ต้องทวนต้นทุน' : 'พร้อมใช้งาน'}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between text-sm text-slate-500">
                  <span>ข้อมูลต้นทุน</span>
                  <span className={pricingMetrics.isReady ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>
                    {pricingMetrics.completedFields}/3
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between text-sm text-slate-500">
                  <span>สถานะอนุมัติ</span>
                  <span className={`rounded-full border px-2 py-1 text-xs font-bold ${getApprovalStatusClass(pricingScenario.approvalStatus)}`}>
                    {getApprovalStatusLabel(pricingScenario.approvalStatus)}
                  </span>
                </div>

                <div className="mt-2 text-xs text-slate-500">
                  {pricingScenario.history[0]
                    ? `${pricingScenario.history[0].message} · ${pricingScenario.history[0].actorName} · ${new Date(pricingScenario.history[0].createdAt).toLocaleString('th-TH')}`
                    : 'ยังไม่มีกิจกรรม'}
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="space-y-4">
        <Card
          title={`${selectedCp.name_th} (${selectedCp.id})`}
          subtitle="PDI summary สำหรับตรวจค่าเป้าหมาย, shelf life และกลุ่มกลิ่นหลัก"
        >
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {selectedCp.use_with.map((item) => (
                  <span key={item} className="rounded-full bg-[#edf5e8] px-3 py-1 text-sm font-bold text-[#2D5A27]">
                    {item}
                  </span>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-2xl bg-slate-50 p-4">
                  <div className="text-sm text-slate-500">pH เป้าหมาย</div>
                  <div className="mt-1 text-xl font-black text-slate-900">
                    {selectedCp.target_ph.optimal.toFixed(1)}
                  </div>
                  <div className="text-sm text-slate-500">
                    ช่วง {selectedCp.target_ph.min.toFixed(1)}-{selectedCp.target_ph.max.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 p-4">
                  <div className="text-sm text-slate-500">Brix เป้าหมาย</div>
                  <div className="mt-1 text-xl font-black text-slate-900">
                    {selectedCp.target_brix.optimal.toFixed(1)}
                  </div>
                  <div className="text-sm text-slate-500">
                    ช่วง {selectedCp.target_brix.min.toFixed(1)}-{selectedCp.target_brix.max.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 p-4">
                  <div className="text-sm text-slate-500">Water Activity</div>
                  <div className="mt-1 text-xl font-black text-slate-900">{selectedCp.target_aw.toFixed(2)}</div>
                  <div className="text-sm text-slate-500">Chilled {selectedCp.shelf_life_days_chilled} วัน</div>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 p-4">
                  <div className="text-sm text-slate-500">Base Note</div>
                  <div className="mt-2 text-sm font-bold text-slate-900">
                    {selectedCp.note_classification.base.ingredients.join(', ')}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 p-4">
                  <div className="text-sm text-slate-500">Middle Note</div>
                  <div className="mt-2 text-sm font-bold text-slate-900">
                    {selectedCp.note_classification.middle.ingredients.join(', ')}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 p-4">
                  <div className="text-sm text-slate-500">Top Note</div>
                  <div className="mt-2 text-sm font-bold text-slate-900">
                    {selectedCp.note_classification.top.ingredients.join(', ')}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-[1.5rem] border border-slate-200 bg-[linear-gradient(180deg,#f8faf7_0%,#eef5e8_100%)] p-4">
              <div className="text-sm text-slate-500">สถานะ guardrail</div>
              <div className="mt-1 text-3xl font-black text-slate-900">{selectedCp.target_gp}%</div>
              <div className={`mt-2 text-sm font-bold ${selectedCp.target_gp < 62 ? 'text-red-600' : 'text-emerald-700'}`}>
                {selectedCp.target_gp < 62 ? 'ต่ำกว่าเกณฑ์ 62% ต้อง flag' : 'อยู่ในเกณฑ์พร้อมใช้งาน'}
              </div>

              <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 text-sm text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Yield Index</span>
                  <span className="font-bold text-slate-900">{selectedCp.yield_index}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Frozen Shelf Life</span>
                  <span className="font-bold text-slate-900">{selectedCp.shelf_life_months_frozen} เดือน</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>จำนวนวัตถุดิบ</span>
                  <span className="font-bold text-slate-900">{selectedCp.ingredients.length} รายการ</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>จำนวน CCP</span>
                  <span className="font-bold text-slate-900">{selectedCp.critical_steps.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>ความพร้อมข้อมูลต้นทุน</span>
                  <span className={`font-bold ${selectedPricingMetrics.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {selectedPricingMetrics.completedFields}/3
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>สถานะอนุมัติ</span>
                  <span className={`rounded-full border px-2 py-1 text-xs font-bold ${getApprovalStatusClass(selectedPricingScenario.approvalStatus)}`}>
                    {getApprovalStatusLabel(selectedPricingScenario.approvalStatus)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </Card>

        <Card title="สถานะต้นทุนของสูตรที่เลือก" subtitle="อ่านค่าจาก workbench ต้นทุนในแดชบอร์ดเพื่อช่วยประเมินก่อนตั้งราคา">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <div className="text-sm text-slate-500">ไปกรอกข้อมูลต่อในแดชบอร์ด</div>
              <div className="text-sm font-bold text-slate-900">
                เปิด workbench ของ {selectedCp.id} เพื่อแก้ Raw Cost, ราคาขาย และขนาดต่อหน่วยได้ทันที
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenPricingWorkbench(selectedCp.id)}
              className="rounded-xl bg-[#2D5A27] px-4 py-2 font-bold text-white transition-colors hover:bg-[#23461f]"
            >
              เปิด workbench ของสูตรนี้
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl bg-[#edf5e8] p-4">
              <div className="text-sm text-slate-500">Net Yield</div>
              <div className="mt-1 text-2xl font-black text-[#23461f]">{selectedPricingMetrics.netYieldG.toLocaleString()} g</div>
              <div className="mt-1 text-xs text-slate-500">Raw Weight × yield_index</div>
            </div>
            <div className="rounded-2xl bg-[#fff7ed] p-4">
              <div className="text-sm text-slate-500">True Cost ต่อ batch</div>
              <div className="mt-1 text-2xl font-black text-slate-900">
                {selectedPricingMetrics.batchTrueCost !== null ? formatCurrency(selectedPricingMetrics.batchTrueCost) : 'รอข้อมูล'}
              </div>
              <div className="mt-1 text-xs text-slate-500">Raw Cost ÷ Yield%</div>
            </div>
            <div className="rounded-2xl bg-[#ecf5ff] p-4">
              <div className="text-sm text-slate-500">True Cost ต่อหน่วย</div>
              <div className="mt-1 text-2xl font-black text-slate-900">
                {selectedPricingMetrics.trueCostPerPortion !== null
                  ? formatCurrency(selectedPricingMetrics.trueCostPerPortion, 2)
                  : 'รอข้อมูล'}
              </div>
              <div className="mt-1 text-xs text-slate-500">ต้องมีขนาดต่อหน่วย</div>
            </div>
            <div className="rounded-2xl bg-[#f4f1ff] p-4">
              <div className="text-sm text-slate-500">GP คำนวณจริง</div>
              <div className={`mt-1 text-2xl font-black ${
                selectedPricingMetrics.calculatedGp === null
                  ? 'text-slate-900'
                  : selectedPricingMetrics.calculatedGp < 62
                    ? 'text-red-600'
                    : 'text-emerald-700'
              }`}>
                {selectedPricingMetrics.calculatedGp !== null ? `${selectedPricingMetrics.calculatedGp}%` : 'รอข้อมูล'}
              </div>
              <div className="mt-1 text-xs text-slate-500">ใช้ราคาขายจาก workbench</div>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 p-4">
              <div className="text-sm text-slate-500">ต้นทุนต่อ kg ใช้งานจริง</div>
              <div className="mt-1 text-xl font-black text-slate-900">
                {selectedPricingMetrics.effectiveCostPerKg !== null
                  ? formatCurrency(selectedPricingMetrics.effectiveCostPerKg, 2)
                  : 'รอข้อมูล'}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4">
              <div className="text-sm text-slate-500">จำนวนหน่วยที่ผลิตได้</div>
              <div className="mt-1 text-xl font-black text-slate-900">
                {selectedPricingMetrics.portionCount !== null
                  ? selectedPricingMetrics.portionCount.toFixed(1)
                  : 'รอข้อมูล'}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4">
              <div className="text-sm text-slate-500">คำแนะนำ</div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {selectedPricingMetrics.isReady
                  ? 'ข้อมูลต้นทุนครบแล้ว สามารถใช้ประเมินราคาและ margin ได้ทันที'
                  : 'ไปกรอก Raw Cost, ราคาขาย และขนาดต่อหน่วยในแดชบอร์ดให้ครบก่อน'}
              </div>
              {selectedPricingScenario.reviewNote && (
                <div className="mt-2 text-sm text-slate-500">หมายเหตุ: {selectedPricingScenario.reviewNote}</div>
              )}
            </div>
          </div>
        </Card>

        <Card title="รายการวัตถุดิบหลัก" subtitle="มองที่หน้าที่ของ ingredient และจุดสูญเสียเพื่อใช้คุม yield หน้างาน">
          <div className="grid gap-3 md:grid-cols-2">
            {selectedCp.ingredients.map((ingredient) => (
              <div key={ingredient.name} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900">{ingredient.name}</div>
                    <div className="mt-1 text-sm text-slate-500">{ingredient.note} · {ingredient.weight_g.toLocaleString()} g</div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">
                    สูญเสีย {ingredient.yield_loss_pct}%
                  </span>
                </div>
                <div className="mt-3 text-sm text-slate-700">หน้าที่: {ingredient.function}</div>
                <div className="mt-1 text-sm text-slate-500">Active compound: {ingredient.active_compound}</div>
                {ingredient.shu_range && <div className="mt-1 text-sm text-slate-500">SHU: {ingredient.shu_range}</div>}
              </div>
            ))}
          </div>
        </Card>

        <Card title="Critical Control Points" subtitle="แสดง CCP ที่ผูกกับสูตรนี้โดยตรงเพื่อช่วยกันผิดลำดับหรือผิดอุณหภูมิ">
          <div className="space-y-3">
            {selectedCp.critical_steps.length > 0 ? (
              selectedCp.critical_steps.map((step) => (
                <div key={`${step.type}-${step.description}`} className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <div className="text-sm font-bold text-amber-800">{step.type}</div>
                  <div className="mt-1 font-bold text-slate-900">{step.description}</div>
                  <div className="mt-2 text-sm text-slate-700">ขีดจำกัด: {step.limit}</div>
                  <div className="mt-1 text-sm text-slate-500">Enzyme: {step.enzyme ?? 'ไม่ระบุ'}</div>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                สูตรนี้ยังไม่มี CCP ระบุเพิ่มใน data set ปัจจุบัน
              </div>
            )}
          </div>
        </Card>

        <PricingAuditTimeline
          entries={selectedPricingScenario.history}
          title="Timeline การอนุมัติและต้นทุน"
          subtitle="แสดงประวัติการนำเข้า การเปลี่ยนสถานะ และการแก้หมายเหตุของสูตรนี้"
        />
      </div>
    </div>
  );
}
