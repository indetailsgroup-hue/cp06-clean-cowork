import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AppCollectionsDiffSummary,
  AppCollectionsIngredientTaxonomyComparison,
} from '../../data/appCollectionsStore';

const PREVIEW_GROUP_VISIBLE_LIMIT = 2;

type PreviewFilter = 'all' | 'added' | 'changed' | 'removed';

function matchesPreviewExample(
  query: string,
  example: { identifier: string; title: string; detail: string | null },
  context: { collectionLabel: string; groupLabel: string },
) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return true;
  }

  const searchTokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const searchableText = [
    context.collectionLabel,
    context.groupLabel,
    example.identifier,
    example.title,
    example.detail ?? '',
  ].join(' ').toLocaleLowerCase();

  return searchTokens.every((token) => searchableText.includes(token));
}

type AppCollectionsPreviewModalProps = {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  savedAt: string | null;
  diffSummary: AppCollectionsDiffSummary | null;
  ingredientTaxonomyComparison?: AppCollectionsIngredientTaxonomyComparison | null;
  cancelLabel?: string;
  showCancelButton?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function AppCollectionsPreviewModal({
  isOpen,
  title,
  description,
  confirmLabel,
  savedAt,
  diffSummary,
  ingredientTaxonomyComparison = null,
  cancelLabel = 'ยกเลิก',
  showCancelButton = true,
  onClose,
  onConfirm,
}: AppCollectionsPreviewModalProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedFilter, setSelectedFilter] = useState<PreviewFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setExpandedGroups({});
    setSelectedFilter('all');
    setSearchQuery('');
  }, [diffSummary, isOpen, title]);

  if (!isOpen || !diffSummary) {
    return null;
  }

  const changedCollections = diffSummary.collections.filter((item) => item.added > 0 || item.removed > 0 || item.changed > 0);
  const normalizedSearchQuery = searchQuery.trim();
  const hasActiveSearch = normalizedSearchQuery.length > 0;
  const filteredCollections = changedCollections
    .map((item) => ({
      ...item,
      previewGroups: [
        {
          key: 'added' as const,
          label: 'ตัวอย่างรายการใหม่',
          count: item.added,
          examples: item.addedExamples,
          className: 'border-emerald-200 bg-emerald-50/70',
          titleClassName: 'text-emerald-700',
        },
        {
          key: 'changed' as const,
          label: 'ตัวอย่างรายการที่แก้ไข',
          count: item.changed,
          examples: item.changedExamples,
          className: 'border-amber-200 bg-amber-50/70',
          titleClassName: 'text-amber-700',
        },
        {
          key: 'removed' as const,
          label: 'ตัวอย่างรายการที่ถูกลบ',
          count: item.removed,
          examples: item.removedExamples,
          className: 'border-rose-200 bg-rose-50/70',
          titleClassName: 'text-rose-700',
        },
      ]
        .map((group) => ({
          ...group,
          matchedExamples: group.examples.filter((example) => matchesPreviewExample(normalizedSearchQuery, example, {
            collectionLabel: item.label,
            groupLabel: group.label,
          })),
        }))
        .filter((group) => (
          group.count > 0
          && (selectedFilter === 'all' || selectedFilter === group.key)
          && group.matchedExamples.length > 0
        )),
    }))
    .filter((item) => item.previewGroups.length > 0);
  const filterSummaryCopy = selectedFilter === 'all'
    ? 'กำลังแสดงรายการเปลี่ยนแปลงทุกประเภท'
    : selectedFilter === 'added'
      ? 'กำลังแสดงเฉพาะรายการใหม่ที่จะถูกเพิ่ม'
      : selectedFilter === 'changed'
        ? 'กำลังแสดงเฉพาะรายการเดิมที่มีการแก้ไข'
        : 'กำลังแสดงเฉพาะรายการที่จะถูกลบ';
  const filterOptions: Array<{
    key: PreviewFilter;
    label: string;
    count: number;
    toneClassName: string;
  }> = [
    {
      key: 'all',
      label: 'ทั้งหมด',
      count: diffSummary.totalAdded + diffSummary.totalChanged + diffSummary.totalRemoved,
      toneClassName: 'text-stone-700',
    },
    {
      key: 'added',
      label: 'เพิ่ม',
      count: diffSummary.totalAdded,
      toneClassName: 'text-emerald-700',
    },
    {
      key: 'changed',
      label: 'แก้ไข',
      count: diffSummary.totalChanged,
      toneClassName: 'text-amber-700',
    },
    {
      key: 'removed',
      label: 'ลบ',
      count: diffSummary.totalRemoved,
      toneClassName: 'text-rose-700',
    },
  ];

  const toggleGroupExpansion = (groupKey: string) => {
    setExpandedGroups((currentState) => ({
      ...currentState,
      [groupKey]: !currentState[groupKey],
    }));
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] border border-stone-200 bg-[#FCFBF7] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-stone-200 bg-white/80 px-6 py-5 backdrop-blur-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
                Snapshot Preview
              </div>
              <h3 className="mt-3 text-2xl font-black text-stone-800">{title}</h3>
              <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-stone-500">{description}</p>
              {savedAt && (
                <p className="mt-2 text-xs font-medium text-stone-400">snapshot timestamp: {savedAt}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="ปิด preview"
              onClick={onClose}
              className="rounded-full border border-stone-200 bg-white p-2 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-700"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {ingredientTaxonomyComparison ? (
            <div className={[
              'rounded-[1.5rem] border px-4 py-4 shadow-sm',
              ingredientTaxonomyComparison.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50/80'
                : ingredientTaxonomyComparison.tone === 'warning'
                  ? 'border-amber-200 bg-amber-50/80'
                  : 'border-stone-200 bg-stone-50/90',
            ].join(' ')}>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-stone-500">Ingredient Taxonomy Runtime</p>
              <p className="mt-2 text-sm font-bold text-stone-800">{ingredientTaxonomyComparison.summary}</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-white/80 bg-white/90 px-3 py-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.16em] text-stone-400">Snapshot Authority</p>
                  <p className="mt-2 text-sm font-semibold text-stone-700">
                    {ingredientTaxonomyComparison.snapshotMetadata?.runtimeSourceLabel ?? 'metadata unavailable'}
                  </p>
                  {ingredientTaxonomyComparison.snapshotMetadata?.projectionId ? (
                    <p className="mt-1 text-xs text-stone-500">Projection {ingredientTaxonomyComparison.snapshotMetadata.projectionId}</p>
                  ) : null}
                </div>
                <div className="rounded-2xl border border-white/80 bg-white/90 px-3 py-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.16em] text-stone-400">Current Session Authority</p>
                  <p className="mt-2 text-sm font-semibold text-stone-700">{ingredientTaxonomyComparison.currentMetadata.runtimeSourceLabel}</p>
                  {ingredientTaxonomyComparison.currentMetadata.projectionId ? (
                    <p className="mt-1 text-xs text-stone-500">Projection {ingredientTaxonomyComparison.currentMetadata.projectionId}</p>
                  ) : null}
                </div>
              </div>
              {ingredientTaxonomyComparison.tone !== 'success' ? (
                <p className="mt-3 text-xs font-medium leading-relaxed text-stone-500">
                  เมื่อยืนยัน ระบบจะปรับ ingredient taxonomy ของวัตถุดิบให้ตรงกับ authority ของ session ปัจจุบันก่อนบันทึกลง browser นี้
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3 md:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-stone-400">Tables Changed</p>
              <p className="mt-2 text-2xl font-black text-stone-800">{diffSummary.changedCollectionCount}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-600">Added</p>
              <p className="mt-2 text-2xl font-black text-emerald-700">{diffSummary.totalAdded}</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-600">Updated</p>
              <p className="mt-2 text-2xl font-black text-amber-700">{diffSummary.totalChanged}</p>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-rose-600">Removed</p>
              <p className="mt-2 text-2xl font-black text-rose-700">{diffSummary.totalRemoved}</p>
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4 shadow-sm">
            <h4 className="text-sm font-black text-stone-800">สรุปความต่างรายตาราง</h4>
            <p className="mt-1 text-xs text-stone-500">ตรวจสอบผลกระทบก่อนเขียนทับข้อมูลใน browser นี้</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {filterOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={selectedFilter === option.key}
                  onClick={() => setSelectedFilter(option.key)}
                  className={[
                    'rounded-full border px-3 py-1.5 text-[11px] font-black transition-colors',
                    selectedFilter === option.key
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-500 hover:bg-stone-100',
                  ].join(' ')}
                >
                  <span className={selectedFilter === option.key ? 'text-white' : option.toneClassName}>{option.label}</span> {option.count}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="relative min-w-[18rem] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  aria-label="ค้นหารายการเปลี่ยนแปลง"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="ค้นหาชื่อ รหัส หรือรายละเอียดที่เปลี่ยน..."
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-10 py-2.5 text-sm font-medium text-stone-700 placeholder:text-stone-400 focus:border-stone-400 focus:bg-white focus:outline-none"
                />
              </label>
              {hasActiveSearch ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="rounded-full border border-stone-200 bg-white px-3 py-2 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                >
                  ล้างคำค้น
                </button>
              ) : null}
            </div>
            <p className="mt-3 text-[11px] font-medium text-stone-500">{filterSummaryCopy}</p>
            {filteredCollections.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-5 text-center">
                <p className="text-sm font-bold text-stone-600">{hasActiveSearch ? 'ไม่พบรายการที่ตรงกับคำค้น' : 'ไม่มีรายการในตัวกรองนี้'}</p>
                <p className="mt-1 text-[11px] font-medium text-stone-500">
                  {hasActiveSearch
                    ? 'ลองเปลี่ยนคำค้นหาหรือล้างคำค้นเพื่อกลับไปดูรายการทั้งหมด'
                    : 'ลองสลับกลับไปดูประเภทการเปลี่ยนแปลงอื่นเพื่อทบทวน snapshot ทั้งชุด'}
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {filteredCollections.map((item) => (
                <div key={item.key} className="rounded-2xl border border-stone-200 bg-stone-50/70 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-bold text-stone-700">{item.label}</p>
                    <p className="text-[11px] font-medium text-stone-500">{item.currentCount} -&gt; {item.incomingCount} รายการ</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700">เพิ่ม {item.added}</span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-700">แก้ไข {item.changed}</span>
                    <span className="rounded-full bg-rose-100 px-2.5 py-1 text-rose-700">ลบ {item.removed}</span>
                  </div>
                  <div className="mt-3 grid gap-3 xl:grid-cols-3">
                    {item.previewGroups.map((group) => (
                      <div key={`${item.key}-${group.key}`} className={`rounded-2xl border px-3 py-3 ${group.className}`}>
                        {(() => {
                          const groupKey = `${item.key}-${group.key}`;
                          const isExpanded = expandedGroups[groupKey] ?? false;
                          const visibleExamples = isExpanded
                            ? group.matchedExamples
                            : group.matchedExamples.slice(0, PREVIEW_GROUP_VISIBLE_LIMIT);
                          const hiddenCount = group.matchedExamples.length - visibleExamples.length;

                          return (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <p className={`text-[11px] font-black ${group.titleClassName}`}>{group.label}</p>
                                <p className="text-[10px] font-bold text-stone-500">
                                  {hasActiveSearch ? `${group.matchedExamples.length} จาก ${group.count} รายการ` : `${group.count} รายการ`}
                                </p>
                              </div>
                              {group.matchedExamples.length > PREVIEW_GROUP_VISIBLE_LIMIT ? (
                                <div className="mt-1 flex items-center justify-between gap-2">
                                  <p className="text-[10px] font-medium text-stone-500">
                                    {isExpanded ? 'กำลังแสดงรายการทั้งหมดในกลุ่มนี้' : `แสดง ${visibleExamples.length} จาก ${group.matchedExamples.length} รายการ`}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => toggleGroupExpansion(groupKey)}
                                    className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[10px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                                  >
                                    {isExpanded ? 'ย่อรายการ' : `ดูเพิ่ม ${hiddenCount} รายการ`}
                                  </button>
                                </div>
                              ) : null}
                              <div className="mt-2 space-y-2">
                                {visibleExamples.map((example) => (
                                  <div key={`${item.key}-${group.key}-${example.identifier}`} className="rounded-xl border border-white/80 bg-white/90 px-3 py-2 shadow-sm">
                                    <p className="text-[11px] font-bold text-stone-700">{example.title}</p>
                                    {example.detail ? (
                                      <p className="mt-1 text-[10px] leading-relaxed text-stone-500">{example.detail}</p>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    ))}
                  </div>
                </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-stone-200 bg-white/80 px-6 py-4 backdrop-blur-sm">
          {showCancelButton ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-bold text-stone-600 transition-colors hover:bg-stone-50"
            >
              {cancelLabel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-stone-700"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}