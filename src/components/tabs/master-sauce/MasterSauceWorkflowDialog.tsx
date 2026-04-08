import { ClipboardList, Save, Soup, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  getBranchTimeline,
  getBranchMenuManualsForPaste,
  getProductionManualModulesForPaste,
  PRODUCTION_MANUAL_PRINCIPLES,
  type BranchComponentSlot,
  type BranchMenuManual,
  type BranchTimelineStep,
  type ProductionManualIngredient,
  type ProductionManualIssue,
  type ProductionManualModule,
  type ProductionManualPrinciple,
  type ProductionManualStep,
} from '../../../data/master-sauce-science/productionManualData';
import {
  loadProductionManualBundle,
  persistProductionManualBundle,
  type ProductionManualBundle,
} from '../../../data/master-sauce-science/productionManualOverrides';
import type { AssemblyPhase, CurryPaste, FormConfig, FormRecord, IngredientOption, MasterSauceRow } from '../../../types';
import { createEmptyDynamicIngredientRow, parseDynamicIngredients } from '../../../utils/formModal';
import { Card } from '../../ui/Card';
import { DynamicIngredientsField } from '../../ui/DynamicIngredientsField';
import { FormModalField } from '../../ui/FormModalField';
import { useFormModalState } from '../../ui/form-modal/useFormModalState';
import { MasterSauceWorkflowSummary } from './MasterSauceWorkflowSummary';

interface MasterSauceWorkflowDialogProps {
  row: MasterSauceRow;
  paste: CurryPaste | null;
  manualKey: string;
  assemblyPhases: AssemblyPhase[];
  ingredientOptions: IngredientOption[];
  workflowConfig?: FormConfig;
  onClose: () => void;
  onSaveRow: (editId: string, formData: FormRecord) => Promise<string> | string;
  onRowSaved: (nextId: string) => void;
  onManualSaved: () => void;
}

function splitLines(value: string) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitPipeLine(value: string) {
  return value.split('|').map((part) => part.trim());
}

function formatIngredients(items: ProductionManualIngredient[]) {
  return items.map((item) => [item.name, item.amount, item.note || ''].filter((part, index) => index < 2 || part).join(' | ')).join('\n');
}

function parseIngredients(value: string): ProductionManualIngredient[] {
  return splitLines(value)
    .map((line) => {
      const [name = '', amount = '', note = ''] = splitPipeLine(line);
      return note ? { name, amount, note } : { name, amount };
    })
    .filter((item) => item.name || item.amount);
}

function formatSteps(items: ProductionManualStep[]) {
  return items.map((item) => [item.label, item.temp, item.duration, item.action, item.science || ''].filter((part, index) => index < 4 || part).join(' | ')).join('\n');
}

function parseSteps(value: string): ProductionManualStep[] {
  return splitLines(value)
    .map((line) => {
      const [label = '', temp = '', duration = '', action = '', science = ''] = splitPipeLine(line);
      return science ? { label, temp, duration, action, science } : { label, temp, duration, action };
    })
    .filter((item) => item.label || item.action);
}

function formatIssues(items: ProductionManualIssue[]) {
  return items.map((item) => [item.issue, item.action].join(' | ')).join('\n');
}

function parseIssues(value: string): ProductionManualIssue[] {
  return splitLines(value)
    .map((line) => {
      const [issue = '', action = ''] = splitPipeLine(line);
      return { issue, action };
    })
    .filter((item) => item.issue || item.action);
}

function formatBranchComponents(items: BranchComponentSlot[]) {
  return items.map((item) => [item.slot, item.label, item.code, item.description].join(' | ')).join('\n');
}

function parseBranchComponents(value: string): BranchComponentSlot[] {
  return splitLines(value)
    .map((line) => {
      const [slot = 'A', label = '', code = '', description = ''] = splitPipeLine(line);
      return {
        slot: (slot || 'A') as BranchComponentSlot['slot'],
        label,
        code,
        description,
      };
    })
    .filter((item) => item.label || item.code || item.description);
}

function formatBranchTimeline(items: BranchTimelineStep[]) {
  return items.map((item) => [item.range, item.action, item.temp].join(' | ')).join('\n');
}

function parseBranchTimeline(value: string): BranchTimelineStep[] {
  return splitLines(value)
    .map((line) => {
      const [range = '', action = '', temp = ''] = splitPipeLine(line);
      return { range, action, temp };
    })
    .filter((item) => item.range || item.action || item.temp);
}

function buildFallbackModule(row: MasterSauceRow): ProductionManualModule {
  return {
    id: `${row.id.toLowerCase()}-custom-module`,
    code: row.id,
    title: row.name,
    subtitle: 'Custom Workflow Module',
    linkedPasteIds: [],
    keyCompounds: ['Legacy SOP'],
    mechanism: `สูตร ${row.name} ยังไม่มี scientific module แบบเต็มใน library ปัจจุบัน สามารถเติม SOP, chemistry และ troubleshooting เพิ่มใน popup นี้ได้ทันที`,
    note: 'Manual override นี้ถูกเก็บใน browser ปัจจุบันเพื่อใช้ต่อในรอบถัดไป',
  };
}

function buildFallbackBranchMenu(row: MasterSauceRow, assemblyPhases: AssemblyPhase[], pasteId?: string): BranchMenuManual {
  return {
    id: `${row.id.toLowerCase()}-branch-playbook`,
    name: row.name,
    pasteId: pasteId ?? row.id,
    assemblyWindow: '5 นาที',
    serviceGoal: 'Reheat -> Combine -> Top Note -> Seal (Assembler only)',
    finishStandard: 'สูตรต้องจบรสจาก upstream และพร้อม seal โดยไม่ต้องปรุงรสที่สาขา',
    packaging: 'บรรจุร้อนและ seal หลัง QC',
    components: [
      {
        slot: 'A',
        label: 'Base',
        code: row.id,
        description: row.name,
      },
    ],
    timeline: assemblyPhases.map((phase) => ({
      range: phase.range,
      action: phase.action,
      temp: phase.temp,
    })),
    quickRules: ['Assembler ห้ามปรุงรสหน้างาน', 'ห้ามปล่อยสินค้าใน danger zone', 'ตรวจ label และ discard time ก่อน seal'],
  };
}

function buildBaseBundle(row: MasterSauceRow, paste: CurryPaste | null, assemblyPhases: AssemblyPhase[]): ProductionManualBundle {
  const principles = PRODUCTION_MANUAL_PRINCIPLES;

  if (!paste) {
    return {
      principles,
      modules: [buildFallbackModule(row)],
      branchMenus: [buildFallbackBranchMenu(row, assemblyPhases)],
    };
  }

  const modules = getProductionManualModulesForPaste(paste.id);
  const branchMenus = getBranchMenuManualsForPaste(paste.id);

  return {
    principles,
    modules,
    branchMenus: branchMenus.length > 0 ? branchMenus : [buildFallbackBranchMenu(row, assemblyPhases, paste.id)],
  };
}

function WorkflowField({
  label,
  value,
  onChange,
  multiline = false,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
}) {
  const sharedClassName = 'mt-2 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700 outline-none transition-colors focus:border-[#2D5A27]';

  return (
    <label className="block">
      <span className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">{label}</span>
      {multiline ? (
        <textarea
          value={value}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
          className={[sharedClassName, 'resize-y leading-6'].join(' ')}
        />
      ) : (
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={sharedClassName}
        />
      )}
    </label>
  );
}

export function MasterSauceWorkflowDialog({
  row,
  paste,
  manualKey,
  assemblyPhases,
  ingredientOptions,
  workflowConfig,
  onClose,
  onSaveRow,
  onRowSaved,
  onManualSaved,
}: MasterSauceWorkflowDialogProps) {
  const [editId, setEditId] = useState(row.id);
  const baseBundle = useMemo(() => buildBaseBundle(row, paste, assemblyPhases), [assemblyPhases, paste, row]);
  const formulaEditData = useMemo<FormRecord>(() => ({
    name: row.name,
    totalCost: row.totalCost,
    yield: row.yield,
    ingredients: row.ingredients,
  }), [row.ingredients, row.name, row.totalCost, row.yield]);
  const [manualBundle, setManualBundle] = useState<ProductionManualBundle>(() => loadProductionManualBundle(manualKey, baseBundle));
  const [isSavingRow, setIsSavingRow] = useState(false);
  const [isSavingManual, setIsSavingManual] = useState(false);
  const {
    dynIng,
    invalidDynamicRows,
    isSubmitDisabled,
    getValue,
    handleFieldChange,
    handleSubmit,
    setDynIng,
  } = useFormModalState({
    activeTab: 'master_sauce',
    config: workflowConfig,
    editData: formulaEditData,
    ingredientOptions,
    isOpen: true,
    onSubmit: (payload) => {
      void (async () => {
        setIsSavingRow(true);

        try {
          const nextId = await onSaveRow(editId, payload);
          setEditId(nextId);
          onRowSaved(nextId);
        } finally {
          setIsSavingRow(false);
        }
      })();
    },
  });
  const parsedIngredientRows = useMemo(
    () => parseDynamicIngredients(formulaEditData, ingredientOptions),
    [formulaEditData, ingredientOptions],
  );

  useEffect(() => {
    setEditId(row.id);
  }, [row.id]);

  useEffect(() => {
    if (parsedIngredientRows.some((ingredient) => ingredient.ingredient.trim() || ingredient.qty.trim())) {
      setDynIng(parsedIngredientRows);
    }
  }, [parsedIngredientRows, setDynIng]);

  useEffect(() => {
    setManualBundle(loadProductionManualBundle(manualKey, baseBundle));
  }, [baseBundle, manualKey]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const ingredientList = useMemo(() => {
    const sourceRows = dynIng.some((ingredient) => ingredient.ingredient.trim() || ingredient.qty.trim())
      ? dynIng
      : parsedIngredientRows;

    return sourceRows.filter((ingredient) => ingredient.ingredient.trim());
  }, [dynIng, parsedIngredientRows]);

  const handleSaveManual = () => {
    setIsSavingManual(true);

    try {
      persistProductionManualBundle(manualKey, manualBundle);
      onManualSaved();
    } finally {
      setIsSavingManual(false);
    }
  };

  const updatePrinciple = (principleId: string, patch: Partial<ProductionManualPrinciple>) => {
    setManualBundle((current) => ({
      ...current,
      principles: current.principles.map((principle) => principle.id === principleId ? { ...principle, ...patch } : principle),
    }));
  };

  const updateModule = (moduleId: string, patch: Partial<ProductionManualModule>) => {
    setManualBundle((current) => ({
      ...current,
      modules: current.modules.map((module) => module.id === moduleId ? { ...module, ...patch } : module),
    }));
  };

  const updateBranchMenu = (menuId: string, patch: Partial<BranchMenuManual>) => {
    setManualBundle((current) => ({
      ...current,
      branchMenus: current.branchMenus.map((menu) => menu.id === menuId ? { ...menu, ...patch } : menu),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-950/50 p-3 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`workflow-${row.name}`}
        className="mt-3 flex max-h-[96vh] w-full max-w-[1240px] flex-col overflow-hidden rounded-[1.5rem] bg-[#fbf7ef] shadow-[0_40px_100px_rgba(28,25,23,0.35)] ring-1 ring-stone-200 sm:mt-0 sm:max-h-[92vh] sm:rounded-[2rem]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-stone-200 bg-white/80 px-4 py-4 backdrop-blur-sm sm:px-6 sm:py-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.24em] text-stone-400">Master Sauce Workflow Popup</p>
              <h3 className="mt-2 text-xl font-black text-stone-900 sm:text-2xl">{getValue('name') || row.name}</h3>
              <p className="mt-2 text-sm text-stone-500">
                {row.id} · สูตร/BOM/Ultimate Master Manual แก้ได้ในหน้าต่างเดียว
                {paste ? ` · ${paste.id} · ${paste.name_th}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2 self-start">
              <button
                type="button"
                onClick={handleSaveManual}
                disabled={isSavingManual}
                className="inline-flex items-center gap-2 rounded-2xl bg-stone-900 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-400"
              >
                <Save size={16} />
                {isSavingManual ? 'กำลังบันทึก Manual' : 'บันทึก Manual'}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิด popup workflow"
                className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-stone-200 bg-white text-stone-500 transition-colors hover:border-stone-300 hover:text-stone-800"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </div>

        <div className="grid max-h-[calc(96vh-88px)] min-h-0 xl:max-h-[calc(92vh-102px)] xl:grid-cols-[360px_minmax(0,1fr)]">
          <div className="min-h-0 overflow-y-auto border-b border-stone-200 bg-[#f5efe4] p-4 sm:p-5 xl:border-b-0 xl:border-r">
            <div className="space-y-4">
              <Card className="space-y-4 border border-white/60 bg-white/90">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">สูตรหลัก</p>
                  <h4 className="mt-2 flex items-center gap-2 text-lg font-black text-stone-900">
                    <Soup size={18} className="text-[#2D5A27]" />
                    Formula Editor
                  </h4>
                </div>

                <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-3 text-sm text-stone-600">
                  รหัสอ้างอิง: <span className="font-black text-stone-900">{row.id}</span>
                </div>

                {workflowConfig ? (
                  <div className="space-y-5">
                    {workflowConfig.fields.map((field) => (
                      <div key={field.name} className="flex flex-col gap-2">
                        <label className="text-sm font-bold text-stone-700 ml-1">{field.label}</label>
                        {field.type === 'dynamic-ingredients' ? (
                          <DynamicIngredientsField
                            rows={dynIng}
                            ingredientOptions={ingredientOptions}
                            invalidRowCount={invalidDynamicRows}
                            onChange={setDynIng}
                            onResetSingleRow={createEmptyDynamicIngredientRow}
                          />
                        ) : (
                          <FormModalField
                            activeTab="master_sauce"
                            field={field}
                            value={getValue(field.name)}
                            onChange={(value) => handleFieldChange(field.name, value)}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-500">
                    ไม่พบ form config ของ master_sauce สำหรับ popup นี้
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSavingRow || isSubmitDisabled || !workflowConfig}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2D5A27] px-4 py-3 text-sm font-black text-white transition-colors hover:bg-[#23471f] disabled:cursor-not-allowed disabled:bg-emerald-300"
                >
                  <Save size={16} />
                  {isSavingRow ? 'กำลังบันทึกสูตร' : 'บันทึกสูตรจาก Popup'}
                </button>
              </Card>

              <Card className="space-y-4 border border-white/60 bg-white/90">
                <div className="flex items-center gap-2 text-stone-900">
                  <ClipboardList size={18} className="text-[#2D5A27]" />
                  <h4 className="text-lg font-black">BOM Preview</h4>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-stone-50 px-4 py-3">
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">Items</p>
                    <p className="mt-1 text-xl font-black text-stone-900">{ingredientList.length}</p>
                  </div>
                  <div className="rounded-2xl bg-stone-50 px-4 py-3">
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">Cost / g</p>
                    <p className="mt-1 text-xl font-black text-emerald-600">฿{Number(row.costPerUnit || 0).toFixed(4)}</p>
                  </div>
                </div>
                <div className="space-y-2">
                  {ingredientList.map((ingredient, index) => (
                    <div key={`${ingredient.ingredient}-${index}`} className="rounded-2xl bg-stone-50 px-3 py-3 text-sm text-stone-700">
                      <span className="font-black text-stone-500">{index + 1}.</span> {ingredient.ingredient} {ingredient.qty}{ingredient.unit || 'g'}
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="border border-amber-100 bg-amber-50/80 text-sm leading-6 text-amber-900">
                สูตรจะถูกส่งเข้า CRUD ของ master_sauce โดยตรง ส่วน manual จะถูกเก็บเป็น override ใน browser ปัจจุบันเพื่อให้ popup นี้กลับมาใช้ต่อได้
              </Card>
            </div>
          </div>

          <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
            <div className="space-y-5">
              <Card className="space-y-3 border border-stone-200 bg-white/90">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Ultimate Master Manual</p>
                <h4 className="text-xl font-black text-stone-900">Central + Branch Editor</h4>
                <p className="text-sm leading-6 text-stone-600">
                  ปรับ chemistry, SOP, troubleshooting, deployment pack และ branch playbook ได้จาก popup นี้ทันที
                </p>
              </Card>

              <MasterSauceWorkflowSummary
                modules={manualBundle.modules}
                branchMenu={manualBundle.branchMenus[0] ?? null}
                description="สรุป flow แบบย่อจาก module ต้นน้ำจนถึง assembly line เพื่อให้แก้ manual ได้โดยยังเห็นภาพรวมของระบบทั้งชุด"
              />

              <div className="grid gap-4 xl:grid-cols-3">
                {manualBundle.principles.map((principle) => (
                  <Card key={principle.id} className="space-y-4 border border-stone-200 bg-white/90">
                    <WorkflowField
                      label="Principle Title"
                      value={principle.title}
                      onChange={(value) => updatePrinciple(principle.id, { title: value })}
                    />
                    <WorkflowField
                      label="Summary"
                      value={principle.summary}
                      multiline
                      rows={4}
                      onChange={(value) => updatePrinciple(principle.id, { summary: value })}
                    />
                    <WorkflowField
                      label="Details (1 บรรทัดต่อ 1 ข้อ)"
                      value={principle.details.join('\n')}
                      multiline
                      rows={6}
                      onChange={(value) => updatePrinciple(principle.id, { details: splitLines(value) })}
                    />
                  </Card>
                ))}
              </div>

              {manualBundle.modules.map((module) => (
                <Card key={module.id} className="space-y-4 border border-stone-200 bg-white/90">
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Production Module</p>
                      <h4 className="mt-1 text-lg font-black text-stone-900">{module.code}</h4>
                    </div>
                    <p className="text-sm font-semibold text-stone-500">Manual key {manualKey}</p>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-2">
                    <WorkflowField label="Module Title" value={module.title} onChange={(value) => updateModule(module.id, { title: value })} />
                    <WorkflowField label="Subtitle" value={module.subtitle || ''} onChange={(value) => updateModule(module.id, { subtitle: value })} />
                  </div>

                  <WorkflowField
                    label="Key Compounds (คั่นด้วย comma)"
                    value={module.keyCompounds.join(', ')}
                    onChange={(value) => updateModule(module.id, {
                      keyCompounds: value.split(',').map((item) => item.trim()).filter(Boolean),
                    })}
                  />
                  <WorkflowField
                    label="Mechanism"
                    value={module.mechanism}
                    multiline
                    rows={4}
                    onChange={(value) => updateModule(module.id, { mechanism: value })}
                  />
                  <div className="grid gap-4 xl:grid-cols-2">
                    <WorkflowField label="Critical Step" value={module.criticalStep || ''} multiline rows={4} onChange={(value) => updateModule(module.id, { criticalStep: value })} />
                    <WorkflowField label="Shelf Life / Note" value={[module.shelfLife || '', module.note || ''].filter(Boolean).join('\n')} multiline rows={4} onChange={(value) => {
                      const [shelfLife = '', ...noteParts] = value.split('\n');
                      updateModule(module.id, {
                        shelfLife: shelfLife.trim(),
                        note: noteParts.join('\n').trim(),
                      });
                    }} />
                  </div>
                  <WorkflowField
                    label="Ingredients (name | amount | note)"
                    value={formatIngredients(module.ingredients || [])}
                    multiline
                    rows={Math.max((module.ingredients || []).length + 1, 4)}
                    onChange={(value) => updateModule(module.id, { ingredients: parseIngredients(value) })}
                  />
                  <WorkflowField
                    label="SOP Steps (label | temp | duration | action | science)"
                    value={formatSteps(module.sopSteps || [])}
                    multiline
                    rows={Math.max((module.sopSteps || []).length + 1, 5)}
                    onChange={(value) => updateModule(module.id, { sopSteps: parseSteps(value) })}
                  />
                  <WorkflowField
                    label="Troubleshooting (issue | action)"
                    value={formatIssues(module.troubleshooting || [])}
                    multiline
                    rows={Math.max((module.troubleshooting || []).length + 1, 4)}
                    onChange={(value) => updateModule(module.id, { troubleshooting: parseIssues(value) })}
                  />
                </Card>
              ))}

              {manualBundle.branchMenus.map((menu) => (
                <Card key={menu.id} className="space-y-4 border border-emerald-100 bg-white/90">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-600">Branch Playbook</p>
                    <h4 className="mt-1 text-lg font-black text-stone-900">{menu.name}</h4>
                  </div>
                  <div className="grid gap-4 xl:grid-cols-2">
                    <WorkflowField label="Menu Name" value={menu.name} onChange={(value) => updateBranchMenu(menu.id, { name: value })} />
                    <WorkflowField label="Assembly Window" value={menu.assemblyWindow} onChange={(value) => updateBranchMenu(menu.id, { assemblyWindow: value })} />
                  </div>
                  <WorkflowField label="Service Goal" value={menu.serviceGoal} multiline rows={3} onChange={(value) => updateBranchMenu(menu.id, { serviceGoal: value })} />
                  <div className="grid gap-4 xl:grid-cols-2">
                    <WorkflowField label="Finish Standard" value={menu.finishStandard} multiline rows={3} onChange={(value) => updateBranchMenu(menu.id, { finishStandard: value })} />
                    <WorkflowField label="Packaging" value={menu.packaging} multiline rows={3} onChange={(value) => updateBranchMenu(menu.id, { packaging: value })} />
                  </div>
                  <WorkflowField
                    label="Components (slot | label | code | description)"
                    value={formatBranchComponents(menu.components)}
                    multiline
                    rows={Math.max(menu.components.length + 1, 4)}
                    onChange={(value) => updateBranchMenu(menu.id, { components: parseBranchComponents(value) })}
                  />
                  <WorkflowField
                    label="Timeline (range | action | temp)"
                    value={formatBranchTimeline(getBranchTimeline(menu, assemblyPhases))}
                    multiline
                    rows={Math.max(getBranchTimeline(menu, assemblyPhases).length + 1, 5)}
                    onChange={(value) => updateBranchMenu(menu.id, { timeline: parseBranchTimeline(value) })}
                  />
                  <WorkflowField
                    label="Quick Rules (1 บรรทัดต่อ 1 ข้อ)"
                    value={menu.quickRules.join('\n')}
                    multiline
                    rows={Math.max(menu.quickRules.length + 1, 4)}
                    onChange={(value) => updateBranchMenu(menu.id, { quickRules: splitLines(value) })}
                  />
                </Card>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}