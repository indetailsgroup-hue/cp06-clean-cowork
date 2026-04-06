import { useEffect, useMemo, useState } from 'react';
import type { AssemblyPhase, CurryPaste } from '../../../types';
import { Card } from '../../ui/Card';
import {
  getBranchTimeline,
  PRODUCTION_SOUS_VIDE_MATRIX,
  type ProductionManualAudience,
} from '../../../data/master-sauce-science/productionManualData';
import { loadProductionManualBundle } from '../../../data/master-sauce-science/productionManualOverrides';
import {
  buildFallbackProductionManualBundle,
  loadProductionManualReleaseSource,
  type ProductionManualReleaseSource,
} from '../../../data/master-sauce-science/productionManualReleases';
import type { WorkspaceAudience } from '../../../data/workspaceAudience';
import { MasterSauceWorkflowSummary } from './MasterSauceWorkflowSummary';

interface MasterSauceProductionManualSectionProps {
  paste: CurryPaste;
  assemblyPhases: AssemblyPhase[];
  workspaceAudience?: WorkspaceAudience;
  manualVersion?: number;
}

function AudienceToggleButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={[
        'rounded-2xl px-4 py-2 text-sm font-bold transition-colors',
        active
          ? 'bg-stone-900 text-white shadow-sm'
          : 'bg-stone-100 text-stone-600 hover:bg-stone-200',
      ].join(' ')}
    >
      {label}
    </button>
  );
}

export function MasterSauceProductionManualSection({
  paste,
  assemblyPhases,
  workspaceAudience = 'central',
  manualVersion = 0,
}: MasterSauceProductionManualSectionProps) {
  const [audience, setAudience] = useState<ProductionManualAudience>(() => (
    workspaceAudience === 'branch' ? 'branch' : 'central'
  ));
  const fallbackBundle = useMemo(() => buildFallbackProductionManualBundle(paste.id), [paste.id]);
  const [releaseSource, setReleaseSource] = useState<ProductionManualReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: fallbackBundle,
    projectionId: null,
    releasedAt: null,
    detail: 'initial-fallback',
  }));
  const manualBundle = useMemo(
    () => loadProductionManualBundle(paste.id, releaseSource.bundle),
    [manualVersion, paste.id, releaseSource.bundle],
  );
  const principles = manualBundle.principles;
  const modules = manualBundle.modules;
  const branchMenus = manualBundle.branchMenus;
  const [selectedMenuId, setSelectedMenuId] = useState(branchMenus[0]?.id ?? '');
  const audienceLocked = workspaceAudience === 'branch';

  useEffect(() => {
    let cancelled = false;

    setReleaseSource({
      status: 'local-fallback',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'loading-release-source',
    });

    void loadProductionManualReleaseSource(paste.id).then((nextSource) => {
      if (!cancelled) {
        setReleaseSource(nextSource);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [fallbackBundle, paste.id]);

  useEffect(() => {
    if (workspaceAudience === 'branch') {
      setAudience('branch');
    }
  }, [workspaceAudience]);

  useEffect(() => {
    if (!branchMenus.some((menu) => menu.id === selectedMenuId)) {
      setSelectedMenuId(branchMenus[0]?.id ?? '');
    }
  }, [branchMenus, selectedMenuId]);

  const selectedMenu = branchMenus.find((menu) => menu.id === selectedMenuId) ?? branchMenus[0] ?? null;
  const branchTimeline = selectedMenu ? getBranchTimeline(selectedMenu, assemblyPhases) : [];
  const runtimeSourceLabel = releaseSource.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : releaseSource.status === 'supabase-error'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';

  return (
    <section className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.24em] text-stone-400">Thai Curry Production System</p>
            <h3 className="mt-2 text-2xl font-black text-stone-900">Ultimate Master Manual</h3>
            <p className="mt-2 text-sm font-semibold text-stone-500">
              Cloud Kitchen Edition · ABAC Bangna Zone · v3.2 · Bundle ปัจจุบัน {paste.id} · {paste.name_th}
            </p>
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.16em] text-stone-400">{runtimeSourceLabel}</p>
            {releaseSource.status === 'release-projection' && releaseSource.projectionId ? (
              <p className="mt-1 text-xs text-stone-500">Projection {releaseSource.projectionId}</p>
            ) : null}
            <p className="mt-3 max-w-3xl text-sm leading-6 text-stone-600">
              ครัวกลางเห็นทั้ง 3 เอกสารคู่ขนาน: Curry Paste, Master Sauce และ Protein + Vegetable Prep พร้อม chemistry,
              HACCP, troubleshooting และ branch deployment pack ทั้งหมด ส่วนครัวสาขาเห็นเฉพาะ playbook สำหรับ Assembler
              ที่ต้อง reheat + combine + seal ภายใน 5 นาทีโดยไม่ต้องปรุงรสหน้างาน
            </p>
          </div>

          {!audienceLocked && (
            <div className="flex items-center gap-2 rounded-[1.5rem] bg-stone-50 p-2 self-start">
              <AudienceToggleButton active={audience === 'central'} label="ครัวกลาง" onClick={() => setAudience('central')} />
              <AudienceToggleButton active={audience === 'branch'} label="ครัวสาขา" onClick={() => setAudience('branch')} />
            </div>
          )}
        </div>
      </Card>

      {audience === 'central' ? (
        <>
          <MasterSauceWorkflowSummary
            modules={modules}
            branchMenu={branchMenus[0] ?? null}
            description="สรุปว่าครัวกลางต้องเตรียมอะไรในแต่ละเอกสาร และผลลัพธ์สุดท้ายจะถูกส่งไปให้ branch assembly line แบบไหน"
          />

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {principles.map((principle) => (
              <Card key={principle.id} className="space-y-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Central Kitchen Principle</p>
                  <h4 className="mt-2 text-lg font-black text-stone-900">{principle.title}</h4>
                  <p className="mt-2 text-sm leading-6 text-stone-600">{principle.summary}</p>
                </div>
                <div className="space-y-3">
                  {principle.details.map((detail) => (
                    <div key={detail} className="rounded-2xl bg-stone-50 px-4 py-3 text-sm leading-6 text-stone-700">
                      {detail}
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Card>
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Sous Vide Matrix</p>
                <h4 className="mt-2 text-lg font-black text-stone-900">Protein Pre-Cook Reference</h4>
              </div>
              <p className="text-sm font-semibold text-stone-500">ลด cooking loss จากประมาณ 25% เหลือ {'<'} 5% และล็อก yield ก่อนเข้า assembly</p>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="min-w-full text-sm text-left">
                <thead className="text-stone-400 uppercase tracking-[0.14em] text-[11px]">
                  <tr>
                    <th className="pb-3 pr-4">โปรตีน</th>
                    <th className="pb-3 pr-4">SV Temp</th>
                    <th className="pb-3 pr-4">เวลา</th>
                    <th className="pb-3 pr-4">กลไก</th>
                    <th className="pb-3">FDA Internal Temp</th>
                  </tr>
                </thead>
                <tbody>
                  {PRODUCTION_SOUS_VIDE_MATRIX.map((row) => (
                    <tr key={row.protein} className="border-t border-stone-100 align-top">
                      <td className="py-3 pr-4 font-bold text-stone-800">{row.protein}</td>
                      <td className="py-3 pr-4 text-stone-700">{row.temp}</td>
                      <td className="py-3 pr-4 text-stone-700">{row.duration}</td>
                      <td className="py-3 pr-4 text-stone-600">{row.mechanism}</td>
                      <td className="py-3 text-stone-700">{row.internalTemp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {modules.map((module) => (
              <Card key={module.id} className="space-y-5">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Production Module</p>
                  <h4 className="mt-2 text-lg font-black text-stone-900">{module.code} · {module.title}</h4>
                  {module.subtitle && <p className="mt-1 text-sm font-semibold text-stone-500">{module.subtitle}</p>}
                  <p className="mt-3 text-sm leading-6 text-stone-600">{module.mechanism}</p>
                </div>

                <div className="rounded-2xl bg-stone-50 px-4 py-3">
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">Key Compounds</p>
                  <p className="mt-2 text-sm font-semibold text-stone-700">{module.keyCompounds.join(' + ')}</p>
                </div>

                {module.batchLabel && <p className="text-sm font-bold text-stone-700">{module.batchLabel}</p>}

                {module.ingredients && module.ingredients.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-sm font-black text-stone-900">ส่วนผสม</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {module.ingredients.map((ingredient) => (
                        <div key={`${module.id}-${ingredient.name}`} className="rounded-2xl border border-stone-100 px-4 py-3">
                          <p className="font-bold text-stone-800">{ingredient.name}</p>
                          <p className="mt-1 text-sm text-stone-600">{ingredient.amount}</p>
                          {ingredient.note && <p className="mt-2 text-xs text-stone-500">{ingredient.note}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {module.sopSteps && module.sopSteps.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-sm font-black text-stone-900">SOP ขั้นตอน</p>
                    {module.sopSteps.map((step) => (
                      <div key={`${module.id}-${step.label}`} className="rounded-2xl border border-stone-100 px-4 py-4">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-stone-400">
                          <span>Step {step.label}</span>
                          <span>{step.temp}</span>
                          <span>{step.duration}</span>
                        </div>
                        <p className="mt-2 font-bold text-stone-800">{step.action}</p>
                        {step.science && <p className="mt-2 text-sm leading-6 text-stone-600">{step.science}</p>}
                      </div>
                    ))}
                  </div>
                )}

                {module.criticalStep && (
                  <div className="rounded-2xl bg-rose-50 px-4 py-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-rose-500">Critical Step</p>
                    <p className="mt-2 text-sm leading-6 text-rose-700">{module.criticalStep}</p>
                  </div>
                )}

                {module.troubleshooting && module.troubleshooting.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-sm font-black text-stone-900">Troubleshooting</p>
                    {module.troubleshooting.map((item) => (
                      <div key={`${module.id}-${item.issue}`} className="rounded-2xl bg-amber-50 px-4 py-4">
                        <p className="font-bold text-amber-900">{item.issue}</p>
                        <p className="mt-2 text-sm leading-6 text-amber-800">{item.action}</p>
                      </div>
                    ))}
                  </div>
                )}

                {(module.shelfLife || module.note) && (
                  <div className="rounded-2xl bg-stone-50 px-4 py-4 space-y-2">
                    {module.shelfLife && (
                      <p className="text-sm text-stone-700"><span className="font-black text-stone-900">Shelf life:</span> {module.shelfLife}</p>
                    )}
                    {module.note && (
                      <p className="text-sm leading-6 text-stone-700">{module.note}</p>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>

          <Card className="space-y-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Branch Deployment Packs</p>
              <h4 className="mt-2 text-lg font-black text-stone-900">Menu Bundles For {paste.id}</h4>
            </div>

            {branchMenus.length > 0 ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {branchMenus.map((menu) => (
                  <div key={menu.id} className="rounded-2xl border border-stone-100 px-4 py-4">
                    <p className="text-sm font-black text-stone-900">{menu.name}</p>
                    <p className="mt-1 text-sm text-stone-500">Assembly window {menu.assemblyWindow} · {menu.finishStandard}</p>
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {menu.components.map((component) => (
                        <div key={`${menu.id}-${component.slot}`} className="rounded-2xl bg-stone-50 px-3 py-3">
                          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">{component.slot} · {component.label}</p>
                          <p className="mt-2 font-bold text-stone-800">{component.code}</p>
                          <p className="mt-1 text-sm text-stone-600">{component.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-stone-50 px-4 py-4 text-sm leading-6 text-stone-600">
                ยังไม่มี branch deployment pack แบบ menu-specific สำหรับ bundle นี้ในชุดข้อมูลปัจจุบัน
              </div>
            )}
          </Card>
        </>
      ) : (
        <Card className="space-y-5">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Branch Playbook</p>
            <h4 className="mt-2 text-lg font-black text-stone-900">Assembly ภายใน 5 นาที</h4>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              โหมดนี้ซ่อน chemistry, troubleshooting และ batch prep ของครัวกลาง เหลือเฉพาะเอกสาร assembly ของ
              Assembler: reheat + combine + top note + seal ภายใน 5 นาที โดยห้ามปรุงรสหน้างาน
            </p>
          </div>

          {branchMenus.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-2">
                {branchMenus.map((menu) => (
                  <button
                    key={menu.id}
                    type="button"
                    aria-pressed={selectedMenu?.id === menu.id}
                    onClick={() => setSelectedMenuId(menu.id)}
                    className={[
                      'rounded-2xl px-4 py-2 text-sm font-bold transition-colors',
                      selectedMenu?.id === menu.id
                        ? 'bg-emerald-700 text-white'
                        : 'bg-stone-100 text-stone-600 hover:bg-stone-200',
                    ].join(' ')}
                  >
                    {menu.name}
                  </button>
                ))}
              </div>

              {selectedMenu && (
                <>
                  <div className="rounded-[2rem] border border-emerald-100 bg-emerald-50/60 px-5 py-5">
                    <p className="text-sm font-black text-emerald-900">{selectedMenu.name}</p>
                    <p className="mt-2 text-sm leading-6 text-emerald-800">{selectedMenu.serviceGoal}</p>
                    <p className="mt-3 text-sm text-emerald-800">
                      <span className="font-black">Finish standard:</span> {selectedMenu.finishStandard}
                    </p>
                    <p className="mt-1 text-sm text-emerald-800">
                      <span className="font-black">Packaging:</span> {selectedMenu.packaging}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    {selectedMenu.components.map((component) => (
                      <div key={`${selectedMenu.id}-${component.slot}`} className="rounded-2xl border border-stone-100 px-4 py-4">
                        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">{component.slot} · {component.label}</p>
                        <p className="mt-2 font-black text-stone-900">{component.code}</p>
                        <p className="mt-1 text-sm leading-6 text-stone-600">{component.description}</p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3">
                    {branchTimeline.map((step, index) => (
                      <div key={`${selectedMenu.id}-${step.range}`} className="rounded-2xl bg-stone-50 px-4 py-4 flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">Step {index + 1} · {step.range}</p>
                          <p className="mt-2 font-bold text-stone-900">{step.action}</p>
                        </div>
                        <div className="text-sm font-black text-stone-500">{step.temp}</div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-2xl bg-stone-900 px-5 py-5 text-white">
                    <p className="text-sm font-black uppercase tracking-[0.18em] text-white/60">Non-Negotiable Rules</p>
                    <div className="mt-4 space-y-3">
                      {selectedMenu.quickRules.map((rule) => (
                        <p key={rule} className="text-sm leading-6 text-white/90">{rule}</p>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="rounded-2xl bg-stone-50 px-4 py-4 text-sm leading-6 text-stone-600">
              ยังไม่มี menu playbook แบบสาขาสำหรับ {paste.id} ในชุดข้อมูลนี้ ให้ใช้ timer card ด้านขวาเป็นมาตรฐานกลางไปก่อน
            </div>
          )}
        </Card>
      )}
    </section>
  );
}