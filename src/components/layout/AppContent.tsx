import { Suspense } from 'react';
import { createDataTableTabProps } from './app-content/createDataTableTabProps';
import { renderSpecialTabContent } from './app-content/renderSpecialTabContent';
import type { AppContentProps } from './appContentTypes';
import { LazyDataTableTab } from '../../utils/lazyTabs';

export type { AppContentProps } from './appContentTypes';

function AppContentLoadingState({ activeTab }: { activeTab: string }) {
  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-8 shadow-sm">
      <div className="inline-flex rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
        Loading Tab
      </div>
      <h3 className="mt-4 text-2xl font-black text-stone-800">กำลังเตรียมหน้าจอ {activeTab}</h3>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-500">
        ระบบกำลังโหลดโมดูลของแท็บนี้แบบแยกส่วนเพื่อลดขนาด bundle เริ่มต้นและให้หน้าแรกเปิดได้ไวขึ้น
      </p>
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div key={item} className="h-28 animate-pulse rounded-[1.5rem] border border-stone-100 bg-stone-50" />
        ))}
      </div>
    </div>
  );
}

export function AppContent({
  view,
  data,
  catalog,
  handlers,
}: AppContentProps) {
  const specialTabContent = renderSpecialTabContent({ view, data, handlers });

  if (specialTabContent) {
    return <Suspense fallback={<AppContentLoadingState activeTab={view.activeTab} />}>{specialTabContent}</Suspense>;
  }

  const dataTableProps = createDataTableTabProps({ view, data, catalog, handlers });

  return (
    <Suspense fallback={<AppContentLoadingState activeTab={view.activeTab} />}>
      <LazyDataTableTab {...dataTableProps} />
    </Suspense>
  );
}