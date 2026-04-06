import { useState } from 'react';
import { Card } from './Card';
import { downloadTextFile } from '../lib/pricing';
import type { PricingAuditEntry } from '../types/pricing';

interface PricingAuditTimelineProps {
  entries: PricingAuditEntry[];
  title?: string;
  subtitle?: string;
  className?: string;
  onImportEntries?: (entries: PricingAuditEntry[], fileName: string, mode: 'merge' | 'replace') => void;
}

type TimelineFilter = 'all' | PricingAuditEntry['action'];

interface PendingImportState {
  fileName: string;
  entries: PricingAuditEntry[];
  newEntriesCount: number;
  duplicateEntriesCount: number;
  newEntries: PricingAuditEntry[];
  duplicateEntries: PricingAuditEntry[];
  mode: 'merge' | 'replace';
}

function getAuditBadgeClass(action: PricingAuditEntry['action']): string {
  if (action === 'status-changed') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }

  if (action === 'imported') {
    return 'border-sky-200 bg-sky-50 text-sky-800';
  }

  if (action === 'field-updated') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }

  if (action === 'note-updated') {
    return 'border-violet-200 bg-violet-50 text-violet-800';
  }

  return 'border-slate-200 bg-slate-50 text-slate-700';
}

function getAuditLabel(action: PricingAuditEntry['action']): string {
  if (action === 'status-changed') {
    return 'เปลี่ยนสถานะ';
  }

  if (action === 'imported') {
    return 'นำเข้าไฟล์';
  }

  if (action === 'field-updated') {
    return 'แก้ข้อมูลต้นทุน';
  }

  if (action === 'note-updated') {
    return 'แก้หมายเหตุ';
  }

  return 'สร้างรายการ';
}

function createAuditFileName(extension: 'json' | 'csv'): string {
  const timestamp = new Date().toISOString().replace(/[:]/g, '-').slice(0, 19);
  return `pricing-audit-${timestamp}.${extension}`;
}

function createAuditCsv(entries: PricingAuditEntry[]): string {
  const headers = ['id', 'action', 'label', 'message', 'createdAt', 'actorName'];

  const escapeCsvValue = (value: string): string => {
    if (/[",\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }

    return value;
  };

  const rows = entries.map((entry) => [
    entry.id,
    entry.action,
    getAuditLabel(entry.action),
    entry.message,
    entry.createdAt,
    entry.actorName,
  ].map(escapeCsvValue).join(','));

  return [headers.join(','), ...rows].join('\n');
}

export function PricingAuditTimeline({
  entries,
  title = 'Audit Timeline',
  subtitle = 'ประวัติการเปลี่ยนแปลงล่าสุดของสูตรนี้',
  className = '',
  onImportEntries,
}: PricingAuditTimelineProps) {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [query, setQuery] = useState<string>('');
  const [importMessage, setImportMessage] = useState<string>('');
  const [fileInputKey, setFileInputKey] = useState<number>(0);
  const [pendingImport, setPendingImport] = useState<PendingImportState | null>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredEntries = entries.filter((entry) => {
    const matchesFilter = filter === 'all' || entry.action === filter;
    const matchesQuery =
      normalizedQuery.length === 0 ||
      entry.message.toLowerCase().includes(normalizedQuery) ||
      getAuditLabel(entry.action).toLowerCase().includes(normalizedQuery) ||
      entry.actorName.toLowerCase().includes(normalizedQuery);

    return matchesFilter && matchesQuery;
  });

  function exportTimelineAsJson(): void {
    const payload = {
      exportedAt: new Date().toISOString(),
      entries: filteredEntries,
    };

    downloadTextFile(
      JSON.stringify(payload, null, 2),
      createAuditFileName('json'),
      'application/json;charset=utf-8',
    );
  }

  function exportTimelineAsCsv(): void {
    downloadTextFile(
      createAuditCsv(filteredEntries),
      createAuditFileName('csv'),
      'text/csv;charset=utf-8',
    );
  }

  function parseAuditCsv(content: string): PricingAuditEntry[] {
    const lines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length < 2) {
      return [];
    }

    const rows = lines.slice(1);
    return rows.map((line) => {
      const values: string[] = [];
      let current = '';
      let insideQuotes = false;

      for (let index = 0; index < line.length; index += 1) {
        const character = line[index];
        const nextCharacter = line[index + 1];

        if (character === '"') {
          if (insideQuotes && nextCharacter === '"') {
            current += '"';
            index += 1;
          } else {
            insideQuotes = !insideQuotes;
          }
        } else if (character === ',' && !insideQuotes) {
          values.push(current);
          current = '';
        } else {
          current += character;
        }
      }

      values.push(current);

      return {
        id: values[0] ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        action: (values[1] as PricingAuditEntry['action']) ?? 'created',
        message: values[3] ?? '',
        createdAt: values[4] ?? new Date().toISOString(),
        actorName: values[5] ?? 'ไม่ระบุผู้แก้ไข',
      };
    });
  }

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];

    if (!file || !onImportEntries) {
      return;
    }

    try {
      const content = await file.text();
      let importedEntries: PricingAuditEntry[] = [];

      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(content) as { entries?: PricingAuditEntry[] } | PricingAuditEntry[];
        importedEntries = Array.isArray(parsed) ? parsed : parsed.entries ?? [];
      } else if (file.name.toLowerCase().endsWith('.csv')) {
        importedEntries = parseAuditCsv(content);
      } else {
        throw new Error('invalid file');
      }

      const currentIds = new Set(entries.map((entry) => entry.id));
      const newEntries = importedEntries.filter((entry) => !currentIds.has(entry.id));
      const duplicateEntries = importedEntries.filter((entry) => currentIds.has(entry.id));
      const newEntriesCount = newEntries.length;
      const duplicateEntriesCount = duplicateEntries.length;

      setPendingImport({
        fileName: file.name,
        entries: importedEntries,
        newEntriesCount,
        duplicateEntriesCount,
        newEntries,
        duplicateEntries,
        mode: 'merge',
      });
      setImportMessage('');
      setFileInputKey((current) => current + 1);
    } catch {
      setPendingImport(null);
      setImportMessage('นำเข้า timeline ไม่สำเร็จ กรุณาใช้ไฟล์ JSON หรือ CSV จากระบบ');
    }
  }

  function confirmImport(): void {
    if (!pendingImport || !onImportEntries) {
      return;
    }

    onImportEntries(pendingImport.entries, pendingImport.fileName, pendingImport.mode);
    setImportMessage(`นำเข้า timeline สำเร็จจาก ${pendingImport.fileName}`);
    setPendingImport(null);
  }

  function cancelImport(): void {
    setPendingImport(null);
    setImportMessage('ยกเลิกการนำเข้า timeline');
  }

  return (
    <Card title={title} subtitle={subtitle} className={className}>
      <div className="space-y-3">
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'created', label: 'สร้าง' },
              { id: 'imported', label: 'นำเข้า' },
              { id: 'status-changed', label: 'เปลี่ยนสถานะ' },
              { id: 'field-updated', label: 'แก้ข้อมูลต้นทุน' },
              { id: 'note-updated', label: 'แก้หมายเหตุ' },
            ].map((item) => {
              const isActive = filter === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id as TimelineFilter)}
                  className={`rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
                    isActive
                      ? 'bg-[#2D5A27] text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-1 flex-col gap-2 md:flex-row md:items-center">
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ค้นหาจากข้อความกิจกรรม"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
              />
              <button
                type="button"
                onClick={exportTimelineAsJson}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Export JSON
              </button>
              <button
                type="button"
                onClick={exportTimelineAsCsv}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Export CSV
              </button>
              {onImportEntries && (
                <>
                  <input
                    key={fileInputKey}
                    type="file"
                    accept=".json,.csv"
                    onChange={(event) => {
                      void handleImportFile(event);
                    }}
                    className="hidden"
                    id={`audit-import-${title}`}
                  />
                  <label
                    htmlFor={`audit-import-${title}`}
                    className="cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    Import Timeline
                  </label>
                </>
              )}
            </div>
            <div className="text-sm text-slate-500">แสดง {filteredEntries.length} จาก {entries.length} รายการ</div>
          </div>
          {pendingImport && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-sm font-bold text-amber-800">ตัวอย่างก่อน merge timeline</div>
              <div className="mt-2 text-sm text-slate-700">ไฟล์: {pendingImport.fileName}</div>
              <div className="mt-1 text-sm text-slate-700">รายการใหม่: {pendingImport.newEntriesCount}</div>
              <div className="mt-1 text-sm text-slate-700">รายการซ้ำ: {pendingImport.duplicateEntriesCount}</div>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white/80 p-3 lg:col-span-2">
                  <div className="text-sm font-bold text-slate-900">โหมดการนำเข้า</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingImport((current) => (current ? { ...current, mode: 'merge' } : current))}
                      className={`rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
                        pendingImport.mode === 'merge'
                          ? 'bg-[#2D5A27] text-white'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      เพิ่มเฉพาะรายการใหม่
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImport((current) => (current ? { ...current, mode: 'replace' } : current))}
                      className={`rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
                        pendingImport.mode === 'replace'
                          ? 'bg-[#7c2d12] text-white'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      แทนที่ timeline เดิม
                    </button>
                  </div>
                  <div className="mt-2 text-sm text-slate-600">
                    {pendingImport.mode === 'merge'
                      ? 'ระบบจะคงประวัติเดิมไว้และเพิ่มเฉพาะ event ใหม่ที่ยังไม่มี'
                      : 'ระบบจะใช้รายการจากไฟล์เป็นฐานใหม่ แล้วบันทึก event การนำเข้าเพิ่มท้ายสุด'}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-white/80 p-3">
                  <div className="text-sm font-bold text-emerald-700">รายการที่จะเพิ่ม</div>
                  <div className="mt-2 space-y-2">
                    {pendingImport.newEntries.length > 0 ? (
                      pendingImport.newEntries.slice(0, 5).map((entry) => (
                        <div key={entry.id} className="rounded-lg bg-emerald-50 p-2 text-sm text-slate-700">
                          <div className="font-bold text-slate-900">{getAuditLabel(entry.action)}</div>
                          <div>{entry.message}</div>
                          <div className="text-xs text-slate-500">{entry.actorName} · {new Date(entry.createdAt).toLocaleString('th-TH')}</div>
                        </div>
                      ))
                    ) : (
                      <div className="text-sm text-slate-500">ไม่มีรายการใหม่</div>
                    )}
                    {pendingImport.newEntries.length > 5 && (
                      <div className="text-xs text-slate-500">
                        และอีก {pendingImport.newEntries.length - 5} รายการ
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white/80 p-3">
                  <div className="text-sm font-bold text-slate-700">รายการที่ระบบมองว่าซ้ำ</div>
                  <div className="mt-2 space-y-2">
                    {pendingImport.duplicateEntries.length > 0 ? (
                      pendingImport.duplicateEntries.slice(0, 5).map((entry) => (
                        <div key={entry.id} className="rounded-lg bg-slate-100 p-2 text-sm text-slate-700">
                          <div className="font-bold text-slate-900">{getAuditLabel(entry.action)}</div>
                          <div>{entry.message}</div>
                          <div className="text-xs text-slate-500">{entry.actorName} · {new Date(entry.createdAt).toLocaleString('th-TH')}</div>
                        </div>
                      ))
                    ) : (
                      <div className="text-sm text-slate-500">ไม่มีรายการซ้ำ</div>
                    )}
                    {pendingImport.duplicateEntries.length > 5 && (
                      <div className="text-xs text-slate-500">
                        และอีก {pendingImport.duplicateEntries.length - 5} รายการ
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={confirmImport}
                  className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f]"
                >
                  ยืนยัน merge
                </button>
                <button
                  type="button"
                  onClick={cancelImport}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
          {importMessage && <div className="text-sm font-bold text-[#2D5A27]">{importMessage}</div>}
        </div>

        {filteredEntries.length > 0 ? (
          filteredEntries.map((entry, index) => (
            <div key={entry.id} className="flex gap-3">
              <div className="flex w-8 flex-col items-center">
                <div className="h-3 w-3 rounded-full bg-[#2D5A27]" />
                {index < filteredEntries.length - 1 && <div className="mt-1 h-full w-px bg-slate-200" />}
              </div>

              <div className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className={`rounded-full border px-2 py-1 text-xs font-bold ${getAuditBadgeClass(entry.action)}`}>
                    {getAuditLabel(entry.action)}
                  </div>
                  <div className="text-xs text-slate-500">{new Date(entry.createdAt).toLocaleString('th-TH')}</div>
                </div>
                <div className="mt-2 text-sm font-bold text-slate-900">{entry.message}</div>
                <div className="mt-1 text-xs text-slate-500">ผู้ดำเนินการ: {entry.actorName}</div>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            ไม่พบกิจกรรมที่ตรงกับเงื่อนไขที่เลือก
          </div>
        )}
      </div>
    </Card>
  );
}