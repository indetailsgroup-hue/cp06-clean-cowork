import { ClipboardList, Coins, Search, Soup } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { FormConfig, IngredientOption } from '../../../types';
import type { AssemblyPhase, CurryPaste, FormRecord, MasterSauceRow } from '../../../types';
import { Card } from '../../ui/Card';
import { DataTableRowActions } from '../DataTableRowActions';
import { MasterSauceWorkflowDialog } from './MasterSauceWorkflowDialog';
import {
  getMasterSauceManualKey,
  getUnifiedMasterSauceRow,
  isDirectMasterSaucePasteRow,
  resolveMasterSaucePaste,
} from './masterSauceWorkflowUtils';

interface MasterSauceCatalogSectionProps {
  cpDatabase: Record<string, CurryPaste>;
  selectedPasteId?: string;
  assemblyPhases: AssemblyPhase[];
  ingredientOptions: IngredientOption[];
  workflowConfig?: FormConfig;
  rows: MasterSauceRow[];
  editRowIdx: number | null;
  deleteConfirmIdx: number | null;
  onEditRow: (index: number, rawData: FormRecord[]) => void;
  onSaveRow: (editId: string, formData: FormRecord) => Promise<string>;
  onManualSaved: () => void;
  onDeleteRequest: (index: number) => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: (rawData: FormRecord[]) => void;
}

function normalizeSearchText(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[()\[\]{}.,;:_/\\-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function splitIngredients(value: string) {
  return value
    .split(/,|\n|;/)
    .map((item) => item.trim())
    .filter(Boolean);
}

interface CatalogRowView {
  row: MasterSauceRow;
  effectiveRow: MasterSauceRow;
  linkedPaste: CurryPaste | null;
  displayName: string;
  directPasteMatch: boolean;
  secondaryName: string | null;
  searchText: string;
  ingredientsList: string[];
}

export function MasterSauceCatalogSection({
  cpDatabase,
  selectedPasteId,
  assemblyPhases,
  ingredientOptions,
  workflowConfig,
  rows,
  editRowIdx,
  deleteConfirmIdx,
  onEditRow,
  onSaveRow,
  onManualSaved,
  onDeleteRequest,
  onDeleteCancel,
  onDeleteConfirm,
}: MasterSauceCatalogSectionProps) {
  const [query, setQuery] = useState('');
  const [selectedRowId, setSelectedRowId] = useState(() => rows[0]?.id ?? '');
  const [workflowRowId, setWorkflowRowId] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);
  const catalogRows = useMemo<CatalogRowView[]>(() => rows.map((row) => {
    const linkedPaste = resolveMasterSaucePaste(row, cpDatabase);
    const effectiveRow = getUnifiedMasterSauceRow(row, linkedPaste);
    const directPasteMatch = isDirectMasterSaucePasteRow(row, linkedPaste);
    const displayName = effectiveRow.name;
    const secondaryName = directPasteMatch && linkedPaste && normalizeSearchText(effectiveRow.name) !== normalizeSearchText(row.name)
      ? row.name
      : null;
    const ingredientsList = splitIngredients(effectiveRow.ingredients);

    return {
      row,
      effectiveRow,
      linkedPaste,
      displayName,
      directPasteMatch,
      secondaryName,
      ingredientsList,
      searchText: normalizeSearchText([
        row.id,
        row.name,
        row.ingredients,
        effectiveRow.name,
        effectiveRow.ingredients,
        linkedPaste?.id ?? '',
        linkedPaste?.name_th ?? '',
        linkedPaste?.name_en ?? '',
        ...(linkedPaste?.use_with ?? []),
      ].join(' ')),
    };
  }), [cpDatabase, rows]);

  const filteredRows = useMemo(() => {
    const search = normalizeSearchText(deferredQuery);
    if (!search) return catalogRows;

    const exactRows = catalogRows.filter((catalogRow) => {
      const exactCandidates = [
        catalogRow.displayName,
        catalogRow.row.name,
        catalogRow.directPasteMatch ? catalogRow.linkedPaste?.name_th ?? '' : '',
      ].map(normalizeSearchText);

      return exactCandidates.some((candidate) => candidate && candidate === search);
    });

    if (exactRows.length > 0) {
      return exactRows;
    }

    return catalogRows.filter((catalogRow) => catalogRow.searchText.includes(search));
  }, [catalogRows, deferredQuery]);

  useEffect(() => {
    if (normalizeSearchText(deferredQuery) || !selectedPasteId) {
      return;
    }

    const linkedRow = [...catalogRows]
      .filter((catalogRow) => catalogRow.linkedPaste?.id === selectedPasteId)
      .sort((left, right) => Number(right.directPasteMatch) - Number(left.directPasteMatch))[0];

    if (linkedRow && linkedRow.row.id !== selectedRowId) {
      setSelectedRowId(linkedRow.row.id);
    }
  }, [catalogRows, deferredQuery, selectedPasteId, selectedRowId]);

  useEffect(() => {
    if (!filteredRows.some((catalogRow) => catalogRow.row.id === selectedRowId)) {
      setSelectedRowId(filteredRows[0]?.row.id ?? '');
    }
  }, [filteredRows, selectedRowId]);

  useEffect(() => {
    if (workflowRowId && !rows.some((row) => row.id === workflowRowId)) {
      setWorkflowRowId(null);
    }
  }, [rows, workflowRowId]);

  const rawData = useMemo<FormRecord[]>(() => filteredRows.map((row) => ({
    id: row.effectiveRow.id,
    name: row.effectiveRow.name,
    totalCost: row.effectiveRow.totalCost,
    yield: row.effectiveRow.yield,
    targetCost: row.effectiveRow.costPerUnit,
    ingredientCount: row.ingredientsList.length,
    ingredients: row.effectiveRow.ingredients,
  })), [filteredRows]);

  const totalIngredientCount = useMemo(
    () => filteredRows.reduce((sum, row) => sum + row.ingredientsList.length, 0),
    [filteredRows],
  );

  const averageCostPerUnit = useMemo(() => {
    if (filteredRows.length === 0) return 0;
    return filteredRows.reduce((sum, row) => sum + Number(row.effectiveRow.costPerUnit || 0), 0) / filteredRows.length;
  }, [filteredRows]);

  const selectedRow = filteredRows.find((row) => row.row.id === selectedRowId) ?? filteredRows[0] ?? null;
  const selectedIngredients = selectedRow?.ingredientsList ?? [];
  const workflowRow = workflowRowId
    ? catalogRows.find((row) => row.row.id === workflowRowId) ?? null
    : null;
  const workflowPaste = workflowRow?.linkedPaste ?? null;
  const workflowManualKey = workflowRow ? getMasterSauceManualKey(workflowRow.row, workflowPaste) : null;

  const openWorkflow = (rowId: string) => {
    setSelectedRowId(rowId);
    setWorkflowRowId(rowId);
  };

  return (
    <>
      <Card className="p-0 overflow-hidden">
      <div className="border-b border-stone-100 px-5 py-5 md:px-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h3 className="text-lg font-black text-stone-800 flex items-center gap-2">
              <Soup size={20} className="text-[#2D5A27]" /> สูตรเครื่องแกง & Master Sauce
            </h3>
            <p className="text-sm text-stone-500 mt-1">
              ดูรายการแบบตาราง แก้ไขสูตร ไล่ BOM และคลิกชื่อสูตรเพื่อเปิด popup workflow แบบ Ultimate Master Manual
            </p>
          </div>

          <div className="relative w-full xl:w-[340px]">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ค้นหาชื่อซอส เครื่องแกง หรือส่วนผสม"
              className="w-full rounded-2xl border border-stone-200 bg-stone-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-[#2D5A27] focus:bg-white"
            />
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone-400">Visible Recipes</p>
            <p className="mt-1 text-xl font-black text-stone-800">{filteredRows.length}</p>
          </div>
          <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone-400">BOM Items</p>
            <p className="mt-1 text-xl font-black text-stone-800">{totalIngredientCount}</p>
          </div>
          <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone-400">Avg Cost / g</p>
            <p className="mt-1 text-xl font-black text-emerald-600">฿{averageCostPerUnit.toFixed(4)}</p>
          </div>
        </div>
      </div>

      {filteredRows.length > 0 ? (
        <div className="grid xl:grid-cols-[minmax(0,1.7fr)_360px]">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="min-w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50/80">
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">รหัส</th>
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">สูตร</th>
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">วัตถุดิบ</th>
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">Yield</th>
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">ต้นทุนรวม</th>
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">ต้นทุน/g</th>
                  <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((catalogRow, rowIndex) => {
                  const ingredientCount = catalogRow.ingredientsList.length;
                  const isSelected = catalogRow.row.id === selectedRowId;

                  return (
                    <tr
                      key={catalogRow.row.id}
                      className={[
                        'border-b border-stone-100/80 transition-colors',
                        isSelected ? 'bg-amber-50/60' : 'hover:bg-stone-50/70',
                        editRowIdx === rowIndex ? 'ring-1 ring-inset ring-emerald-200' : '',
                      ].join(' ')}
                    >
                      <td className="px-4 py-4 align-top">
                        <button
                          type="button"
                          onClick={() => openWorkflow(catalogRow.row.id)}
                          className="text-xs font-black uppercase tracking-[0.18em] text-stone-500 hover:text-stone-800"
                        >
                          {catalogRow.row.id}
                        </button>
                        {catalogRow.linkedPaste && catalogRow.linkedPaste.id !== catalogRow.row.id && (
                          <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-700">
                            linked {catalogRow.linkedPaste.id}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 align-top">
                        <button
                          type="button"
                          onClick={() => openWorkflow(catalogRow.row.id)}
                          className="text-left"
                        >
                          <span className="block text-sm font-black text-stone-800">{catalogRow.displayName}</span>
                          {catalogRow.secondaryName && (
                            <span className="mt-1 block text-xs font-semibold text-amber-700">
                              สูตรใน catalog: {catalogRow.secondaryName}
                            </span>
                          )}
                          <span className="mt-1 block max-w-[28rem] text-xs leading-5 text-stone-500">{catalogRow.row.ingredients}</span>
                        </button>
                      </td>
                      <td className="px-4 py-4 align-top text-sm font-bold text-stone-700">{ingredientCount}</td>
                      <td className="px-4 py-4 align-top text-sm font-bold text-stone-700">{catalogRow.effectiveRow.yield}</td>
                      <td className="px-4 py-4 align-top text-sm font-black text-stone-800">฿{Number(catalogRow.effectiveRow.totalCost || 0).toFixed(3)}</td>
                      <td className="px-4 py-4 align-top text-sm font-black text-emerald-600">฿{Number(catalogRow.effectiveRow.costPerUnit || 0).toFixed(4)}</td>
                      <td className="px-4 py-4 align-top">
                        <DataTableRowActions
                          rowIndex={rowIndex}
                          isDeleteConfirming={deleteConfirmIdx === rowIndex}
                          onEditRow={(index) => onEditRow(index, rawData)}
                          showEditButton={false}
                          onDeleteRequest={onDeleteRequest}
                          onDeleteCancel={onDeleteCancel}
                          onDeleteConfirm={() => onDeleteConfirm(rawData)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-stone-100 bg-stone-50/70 p-5 xl:border-l xl:border-t-0 xl:p-6">
            {selectedRow ? (
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Kitchen Sheet</p>
                    <h4 className="mt-2 text-xl font-black text-stone-800">{selectedRow.displayName}</h4>
                    <p className="mt-1 text-sm text-stone-500">
                      {selectedRow.effectiveRow.id}
                      {selectedRow.linkedPaste ? ` · linked ${selectedRow.linkedPaste.id}` : ''}
                    </p>
                    {selectedRow.secondaryName && (
                      <p className="mt-1 text-xs font-semibold text-amber-700">สูตรใน catalog: {selectedRow.secondaryName}</p>
                    )}
                  </div>
                  <div className="rounded-2xl bg-white px-3 py-2 text-right shadow-sm ring-1 ring-stone-100">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone-400">ต้นทุน/g</p>
                    <p className="mt-1 text-lg font-black text-emerald-600">฿{Number(selectedRow.effectiveRow.costPerUnit || 0).toFixed(4)}</p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
                  <div className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-stone-100">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone-400">ผลผลิตรวม</p>
                    <p className="mt-1 text-base font-black text-stone-800">{selectedRow.effectiveRow.yield}</p>
                  </div>
                  <div className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-stone-100">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone-400">ต้นทุนรวม</p>
                    <p className="mt-1 text-base font-black text-stone-800">฿{Number(selectedRow.effectiveRow.totalCost || 0).toFixed(3)}</p>
                  </div>
                  <div className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-stone-100">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone-400">จำนวนวัตถุดิบ</p>
                    <p className="mt-1 text-base font-black text-stone-800">{selectedIngredients.length}</p>
                  </div>
                </div>

                <div className="mt-5 rounded-[1.5rem] bg-white p-4 shadow-sm ring-1 ring-stone-100">
                  <div className="flex items-center gap-2 text-stone-800">
                    <ClipboardList size={16} className="text-[#2D5A27]" />
                    <p className="text-sm font-black">BOM แบบครัว</p>
                  </div>
                  <div className="mt-4 space-y-2">
                    {selectedIngredients.map((ingredient, index) => (
                      <div key={`${selectedRow.effectiveRow.id}-${index}`} className="flex items-start gap-3 rounded-2xl bg-stone-50 px-3 py-2">
                        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-black text-stone-500 ring-1 ring-stone-200">
                          {index + 1}
                        </span>
                        <span className="text-sm leading-6 text-stone-700">{ingredient}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <Coins size={16} className="shrink-0" />
                  คลิกที่รหัสหรือชื่อสูตรจากตารางด้านซ้ายเพื่อเปิด popup workflow เต็มรูปแบบ แล้วแก้ทั้งสูตรกับ production manual ได้ในหน้าต่างเดียว
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="px-5 py-8 md:px-6">
          <div className="rounded-[1.5rem] border border-dashed border-stone-200 bg-stone-50 p-8 text-center">
            <p className="font-bold text-stone-700">ไม่พบรายการที่ตรงกับคำค้นหา</p>
            <p className="text-sm text-stone-500 mt-1">ลองค้นหาด้วยชื่อซอส ชื่อเครื่องแกง หรือชื่อวัตถุดิบหลัก</p>
          </div>
        </div>
      )}
      </Card>

      {workflowRow && workflowManualKey ? (
        <MasterSauceWorkflowDialog
          row={workflowRow.effectiveRow}
          paste={workflowPaste}
          manualKey={workflowManualKey}
          assemblyPhases={assemblyPhases}
          ingredientOptions={ingredientOptions}
          workflowConfig={workflowConfig}
          onClose={() => setWorkflowRowId(null)}
          onSaveRow={onSaveRow}
          onRowSaved={(nextId) => {
            setSelectedRowId(nextId);
            setWorkflowRowId(nextId);
          }}
          onManualSaved={onManualSaved}
        />
      ) : null}
    </>
  );
}