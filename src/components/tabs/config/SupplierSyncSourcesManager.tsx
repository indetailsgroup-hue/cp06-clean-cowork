import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ConfigRow, SupplierSyncItem, SupplierSyncSourceConfig } from '../../../types';
import { fetchSupplierSyncPayloadFromSources } from '../../../hooks/supplier-sync/fetchSupplierSyncPayload';
import { useLatestRequestGate } from '../../../hooks/useLatestRequestGate';
import {
  DEFAULT_SUPPLIER_SYNC_SOURCES,
  getSupplierSyncSourceRows,
  type SupplierSyncSourceConfigUpsert,
} from '../../../hooks/supplier-sync/sourceConfigs';
import {
  createEmptySupplierSyncSourceDraft,
  createSupplierSyncSourceDraftFromRow,
  serializeSupplierSyncSourceDraft,
  validateSupplierSyncSourceDraft,
  type SupplierSyncSourceDraft,
} from './supplierSyncSourcesManagerState';

type SupplierSyncSourcesManagerProps = {
  configRows: ConfigRow[];
  onUpsertSupplierSyncSource: (payload: SupplierSyncSourceConfigUpsert) => void;
  onDeleteSupplierSyncSource: (category: string) => void;
};

type SupplierSyncPreviewState =
  | { type: 'idle' }
  | { type: 'loading'; label: string }
  | { type: 'error'; message: string }
  | {
    type: 'success';
    label: string;
    found: number;
    pulled: number;
    pulledUnique: number;
    items: SupplierSyncItem[];
  };

const fieldClassName = 'mt-1 w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none transition focus:border-stone-400';
const textAreaClassName = `${fieldClassName} min-h-24 resize-y`;

function formatCommaList(value: string[] | undefined): string {
  return Array.isArray(value) && value.length > 0 ? value.join(', ') : 'default';
}

function SupplierSyncSourceFormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium text-stone-700">
      {label}
      {children}
    </label>
  );
}

export function SupplierSyncSourcesManager({
  configRows,
  onUpsertSupplierSyncSource,
  onDeleteSupplierSyncSource,
}: SupplierSyncSourcesManagerProps) {
  const [draft, setDraft] = useState<SupplierSyncSourceDraft>(() => createEmptySupplierSyncSourceDraft());
  const [statusMessage, setStatusMessage] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [previewState, setPreviewState] = useState<SupplierSyncPreviewState>({ type: 'idle' });
  const [shouldAutoLoadSavedSource, setShouldAutoLoadSavedSource] = useState(true);
  const previewAbortControllerRef = useRef<AbortController | null>(null);
  const { beginRequest: beginPreviewRequest, invalidateCurrentRequest: invalidatePreviewRequest } = useLatestRequestGate();
  const sourceRows = useMemo(() => getSupplierSyncSourceRows(configRows), [configRows]);
  const validationError = validateSupplierSyncSourceDraft(draft);
  const fallbackSource = DEFAULT_SUPPLIER_SYNC_SOURCES[0] ?? null;

  const cancelPreviewRequest = () => {
    previewAbortControllerRef.current?.abort();
    previewAbortControllerRef.current = null;
    invalidatePreviewRequest();
  };

  useEffect(() => (() => {
    cancelPreviewRequest();
  }), []);

  useEffect(() => {
    if (!shouldAutoLoadSavedSource) {
      return;
    }

    if (sourceRows.length === 0) {
      return;
    }

    const defaultRow = sourceRows.find((entry) => entry.source) ?? sourceRows[0];

    setDraft(createSupplierSyncSourceDraftFromRow(defaultRow));
    setStatusMessage({
      tone: 'info',
      text: defaultRow.source
        ? `โหลด ${defaultRow.source.label} เข้าฟอร์มแล้ว แก้ไขหรือทดสอบได้ทันที`
        : `โหลด row ${defaultRow.row.category} เข้าฟอร์มแล้วเพื่อให้แก้ config ที่ parse ไม่ผ่านได้ทันที`,
    });
    setShouldAutoLoadSavedSource(false);
  }, [shouldAutoLoadSavedSource, sourceRows]);

  const updateDraft = (patch: Partial<SupplierSyncSourceDraft>) => {
    cancelPreviewRequest();
    setShouldAutoLoadSavedSource(false);
    setPreviewState({ type: 'idle' });
    setDraft((currentDraft) => ({ ...currentDraft, ...patch }));
  };

  const resetDraft = () => {
    cancelPreviewRequest();
    setShouldAutoLoadSavedSource(false);
    setDraft(createEmptySupplierSyncSourceDraft());
    setStatusMessage(null);
    setPreviewState({ type: 'idle' });
  };

  const runPreview = async (source: SupplierSyncSourceConfig) => {
    const previewSource = {
      ...source,
      active: true,
    };
    const previewRequest = beginPreviewRequest();
    const previewAbortController = new AbortController();

    previewAbortControllerRef.current?.abort();
    previewAbortControllerRef.current = previewAbortController;

    setPreviewState({ type: 'loading', label: previewSource.label });

    try {
      const { supplierItems, audit } = await fetchSupplierSyncPayloadFromSources({
        sources: [previewSource],
        signal: previewAbortController.signal,
      });

      if (!previewRequest.isCurrent()) {
        return;
      }

      setPreviewState({
        type: 'success',
        label: previewSource.label,
        found: audit.totalFound,
        pulled: audit.pulled,
        pulledUnique: audit.pulledUnique,
        items: supplierItems.slice(0, 5),
      });
    } catch (error) {
      if (!previewRequest.isCurrent()) {
        return;
      }

      if (error instanceof Error && error.name === 'AbortError') {
        setPreviewState({ type: 'idle' });
        return;
      }

      setPreviewState({
        type: 'error',
        message: error instanceof Error ? error.message : 'ไม่สามารถทดสอบ supplier endpoint ได้',
      });
    } finally {
      if (previewAbortControllerRef.current === previewAbortController) {
        previewAbortControllerRef.current = null;
      }
    }
  };

  const handlePreview = async () => {
    if (validationError) {
      cancelPreviewRequest();
      setStatusMessage({ tone: 'danger', text: validationError });
      setPreviewState({ type: 'error', message: validationError });
      return;
    }

    try {
      const payload = serializeSupplierSyncSourceDraft(draft);
      const previewRow = getSupplierSyncSourceRows([payload.nextRow])[0];

      if (!previewRow?.source) {
        throw new Error(previewRow?.error || 'ไม่สามารถ parse draft supplier source เพื่อทดสอบได้');
      }

      await runPreview(previewRow.source);
    } catch (error) {
      cancelPreviewRequest();
      setPreviewState({
        type: 'error',
        message: error instanceof Error ? error.message : 'ไม่สามารถทดสอบ supplier endpoint ได้',
      });
    }
  };

  const handleSubmit = () => {
    if (validationError) {
      setStatusMessage({ tone: 'danger', text: validationError });
      return;
    }

    try {
      onUpsertSupplierSyncSource(serializeSupplierSyncSourceDraft(draft));
      cancelPreviewRequest();
      setShouldAutoLoadSavedSource(false);
      setStatusMessage({
        tone: 'success',
        text: draft.originalCategory ? 'อัปเดต supplier source แล้ว' : 'เพิ่ม supplier source แล้ว',
      });
      setDraft(createEmptySupplierSyncSourceDraft());
      setPreviewState({ type: 'idle' });
    } catch (error) {
      setStatusMessage({
        tone: 'danger',
        text: error instanceof Error ? error.message : 'ไม่สามารถบันทึก supplier source ได้',
      });
    }
  };

  return (
    <section className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Supplier endpoint registry</p>
          <h2 className="mt-2 text-2xl font-black text-stone-800">จัดการ supplier sync sources</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-stone-600">
            procurement เพิ่ม, แก้ไข, และปิดใช้ supplier endpoint ได้จากฟอร์มนี้ โดยระบบจะเขียนกลับเข้า config rows เดิมและใช้ตอนกด Sync ผู้จำหน่าย ทันที โดย browser-managed source จะรับเฉพาะ non-secret config เท่านั้น
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
          Saved sources {sourceRows.length}{sourceRows.length === 0 ? ' · fallback Makro default' : ''}
        </div>
      </div>

      {statusMessage ? (
        <div className={[
          'mt-5 rounded-[1.25rem] border px-4 py-3 text-sm',
          statusMessage.tone === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : statusMessage.tone === 'danger'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-sky-200 bg-sky-50 text-sky-700',
        ].join(' ')}>
          {statusMessage.text}
        </div>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {sourceRows.length === 0 && fallbackSource ? (
            <article className="rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-sm text-stone-600">
              <p className="font-semibold text-stone-800">ยังไม่มี saved supplier source</p>
              <p className="mt-2 leading-relaxed">ตอนนี้ระบบ fallback ไปใช้ {fallbackSource.label} ชั่วคราวจนกว่าจะมีการเพิ่ม source ใหม่จากฟอร์มด้านขวา</p>
              <p className="mt-2 break-all text-xs text-stone-500">{fallbackSource.endpoint}</p>
            </article>
          ) : null}

          {sourceRows.map((entry) => {
            const source = entry.source;

            return (
              <article
                key={entry.row.category}
                className={[
                  'rounded-[1.4rem] border px-4 py-4 shadow-sm',
                  source ? 'border-stone-200 bg-stone-50' : 'border-rose-200 bg-rose-50/70',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{entry.row.category}</span>
                      <span className={[
                        'rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em]',
                        source ? (source.active === false ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700') : 'bg-rose-100 text-rose-700',
                      ].join(' ')}>
                        {source ? (source.active === false ? 'disabled' : 'ready') : 'invalid'}
                      </span>
                    </div>
                    <h3 className="mt-3 text-lg font-black text-stone-800">{source?.label || 'Broken supplier config'}</h3>
                    <p className="mt-1 break-all text-sm text-stone-600">{source?.endpoint || entry.row.value}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {source ? (
                      <button
                        type="button"
                        onClick={() => {
                          void runPreview(source);
                        }}
                        className="rounded-full border border-sky-200 px-4 py-2 text-sm font-semibold text-sky-700 transition hover:border-sky-400"
                      >
                        ทดสอบ source
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        cancelPreviewRequest();
                        setShouldAutoLoadSavedSource(false);
                        setPreviewState({ type: 'idle' });
                        setDraft(createSupplierSyncSourceDraftFromRow(entry));
                        setStatusMessage({
                          tone: 'info',
                          text: source ? `กำลังแก้ไข ${source.label}` : `กำลังแก้ row ที่ parse ไม่ผ่าน: ${entry.row.category}`,
                        });
                      }}
                      className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500"
                    >
                      แก้ไข source
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSupplierSyncSource(entry.row.category);
                        if (draft.originalCategory === entry.row.category) {
                          resetDraft();
                        }
                        setStatusMessage({ tone: 'success', text: `ลบ ${entry.row.category} แล้ว` });
                      }}
                      className="rounded-full border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:border-rose-400"
                    >
                      ลบ source
                    </button>
                  </div>
                </div>

                {source ? (
                  <div className="mt-4 grid gap-3 md:grid-cols-2 text-sm text-stone-600">
                    <p><span className="font-semibold text-stone-800">Method:</span> {source.request?.method || 'POST'}</p>
                    <p><span className="font-semibold text-stone-800">Search query:</span> {String(source.request?.query?.q || source.request?.body?.q || 'default')}</p>
                    <p><span className="font-semibold text-stone-800">Category include:</span> {formatCommaList(source.filters?.includeCategoryKeywords)}</p>
                    <p><span className="font-semibold text-stone-800">Title include:</span> {formatCommaList(source.filters?.includeTitleKeywords)}</p>
                  </div>
                ) : (
                  <p className="mt-4 text-sm leading-relaxed text-rose-700">{entry.error}</p>
                )}
              </article>
            );
          })}
        </div>

        <div className="rounded-[1.4rem] border border-stone-200 bg-stone-50 px-4 py-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Source editor</p>
              <h3 className="mt-2 text-xl font-black text-stone-800">{draft.originalCategory ? 'แก้ไข supplier source' : 'เพิ่ม supplier source'}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">basic fields เหมาะกับ endpoint ทั่วไป ส่วน advanced JSON ใช้เก็บ non-secret headers, query params, หรือ filter พิเศษเพิ่มเติมโดยไม่ต้องแก้โค้ด</p>
              <p className="mt-2 text-sm leading-relaxed text-amber-700">API keys, bearer tokens, cookies, และ credential params ไม่อนุญาตใน browser-managed source; ให้เก็บไว้ฝั่ง server เท่านั้น</p>
              {!draft.originalCategory ? (
                <p className="mt-2 text-sm leading-relaxed text-amber-700">ถ้ายังไม่ได้เลือก source จากการ์ดด้านซ้าย ช่องที่เห็นจะเป็นเพียงตัวอย่าง placeholder ไม่ใช่ค่าจริง กด แก้ไข source หรือกรอกค่าใหม่ก่อนทดสอบ</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={resetDraft}
              className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500"
            >
              ล้างฟอร์ม
            </button>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <SupplierSyncSourceFormField label="Source key">
              <input value={draft.sourceKey} onChange={(event) => updateDraft({ sourceKey: event.target.value })} className={fieldClassName} placeholder="makro_search_api" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Display label">
              <input value={draft.label} onChange={(event) => updateDraft({ label: event.target.value })} className={fieldClassName} placeholder="Makro Search API" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Endpoint URL">
              <input value={draft.endpoint} onChange={(event) => updateDraft({ endpoint: event.target.value })} className={fieldClassName} placeholder="https://supplier.example.com/search" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Method">
              <select value={draft.method} onChange={(event) => updateDraft({ method: event.target.value as 'GET' | 'POST' })} className={fieldClassName}>
                <option value="POST">POST</option>
                <option value="GET">GET</option>
              </select>
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Search query default">
              <input value={draft.searchQuery} onChange={(event) => updateDraft({ searchQuery: event.target.value })} className={fieldClassName} placeholder="ไก่" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Page size / limit">
              <input value={draft.pageSize} onChange={(event) => updateDraft({ pageSize: event.target.value })} className={fieldClassName} placeholder="50" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Max normalized items">
              <input value={draft.maxItems} onChange={(event) => updateDraft({ maxItems: event.target.value })} className={fieldClassName} placeholder="50" />
            </SupplierSyncSourceFormField>

            <label className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700 md:self-end">
              <input type="checkbox" checked={draft.isActive} onChange={(event) => updateDraft({ isActive: event.target.checked })} />
              เปิดใช้งาน source นี้
            </label>

            <SupplierSyncSourceFormField label="Include title keywords">
              <input value={draft.includeTitleKeywords} onChange={(event) => updateDraft({ includeTitleKeywords: event.target.value })} className={fieldClassName} placeholder="ไก่, ปลา" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Include category keywords">
              <input value={draft.includeCategoryKeywords} onChange={(event) => updateDraft({ includeCategoryKeywords: event.target.value })} className={fieldClassName} placeholder="grocery, meat, seafood" />
            </SupplierSyncSourceFormField>

            <SupplierSyncSourceFormField label="Exclude category keywords">
              <input value={draft.excludeCategoryKeywords} onChange={(event) => updateDraft({ excludeCategoryKeywords: event.target.value })} className={fieldClassName} placeholder="office, household, electronics" />
            </SupplierSyncSourceFormField>

            <div className="rounded-2xl border border-stone-200 bg-white px-4 py-4 text-sm text-stone-600">
              <p className="font-semibold text-stone-800">Category key ที่จะบันทึก</p>
              <p className="mt-2 break-all">supplier_sync_source:{draft.sourceKey || '...'}</p>
            </div>

            <div className="md:col-span-2">
              <SupplierSyncSourceFormField label="Advanced JSON override">
                <textarea
                  value={draft.advancedJson}
                  onChange={(event) => updateDraft({ advancedJson: event.target.value })}
                  className={textAreaClassName}
                  placeholder={'{\n  "request": {\n    "headers": {\n      "accept-language": "th-TH"\n    },\n    "query": {\n      "page": 1\n    }\n  },\n  "filters": {\n    "excludeTitleKeywords": ["โปรโมชั่น"]\n  }\n}'}
                />
              </SupplierSyncSourceFormField>
            </div>
          </div>

          {validationError ? (
            <div className="mt-4 rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {validationError}
            </div>
          ) : null}

          <div className="mt-4 rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Endpoint preview</p>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">ทดสอบ draft ปัจจุบันผ่าน supplier proxy เดิมก่อนบันทึก เพื่อดูว่าดึงข้อมูลและ normalize ได้จริงหรือไม่</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void handlePreview();
                }}
                disabled={previewState.type === 'loading'}
                className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {previewState.type === 'loading' ? 'กำลังทดสอบ…' : 'ทดสอบ endpoint'}
              </button>
            </div>

            {previewState.type === 'idle' ? (
              <p className="mt-4 text-sm text-stone-600">ยังไม่ได้ preview draft นี้</p>
            ) : null}

            {previewState.type === 'loading' ? (
              <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-700">
                กำลังทดสอบ {previewState.label} ผ่าน supplier proxy…
              </div>
            ) : null}

            {previewState.type === 'error' ? (
              <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {previewState.message}
              </div>
            ) : null}

            {previewState.type === 'success' ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                  Preview ล่าสุดจาก {previewState.label}
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Found upstream</p>
                    <p className="mt-2 text-2xl font-black text-stone-800">{previewState.found}</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Pulled</p>
                    <p className="mt-2 text-2xl font-black text-stone-800">{previewState.pulled}</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Unique SKU</p>
                    <p className="mt-2 text-2xl font-black text-stone-800">{previewState.pulledUnique}</p>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Sample normalized items</p>
                  {previewState.items.length === 0 ? (
                    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                      endpoint ตอบกลับได้ แต่ไม่มีสินค้าที่ผ่าน filters ปัจจุบัน
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {previewState.items.map((item) => (
                        <article key={item.supplier_sku || item.ingredient_id} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-semibold text-stone-800">{item.name}</p>
                              <p className="mt-1 text-xs text-stone-500">SKU {item.supplier_sku || 'n/a'} · {item.unit || 'unit n/a'}</p>
                            </div>
                            <div className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-700">
                              {item.ap_price ?? 'n/a'}
                            </div>
                          </div>
                          <p className="mt-2 text-xs text-stone-500">{item.taxonomy?.l3 || item.taxonomy?.l2 || item.taxonomy?.l1 || 'taxonomy n/a'}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-4 flex justify-end">
            <button type="button" onClick={handleSubmit} className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700">
              {draft.originalCategory ? 'บันทึกการแก้ไข source' : 'เพิ่ม supplier source'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}