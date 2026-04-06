/**
 * @license SPDX-License-Identifier: Apache-2.0
 * โคตรไทย 2 — Master PDI · ERP
 */
import { Suspense } from 'react';
import { AppContent } from './components/layout/AppContent';
import { AppHeader } from './components/layout/AppHeader';
import { AppSidebar } from './components/layout/AppSidebar';
import { SupplierSyncNotice } from './components/ui/SupplierSyncNotice';
import { useAppController } from './hooks/useAppController';
import { LazyAppRecordModal } from './utils/lazyUi';

function AppModalLoadingState({ isOpen }: { isOpen: boolean }) {
  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/20 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-[2rem] border border-stone-200 bg-white p-8 shadow-2xl">
        <div className="inline-flex rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
          Loading Form
        </div>
        <h3 className="mt-4 text-2xl font-black text-stone-800">กำลังเตรียมฟอร์มบันทึกข้อมูล</h3>
        <p className="mt-2 text-sm leading-relaxed text-stone-500">
          ระบบกำลังโหลดโมดูลฟอร์มแบบแยกส่วนเพื่อให้หน้าแรกเปิดได้เร็วขึ้น
        </p>
        <div className="mt-6 space-y-3">
          <div className="h-11 animate-pulse rounded-2xl bg-stone-100" />
          <div className="h-11 animate-pulse rounded-2xl bg-stone-100" />
          <div className="h-28 animate-pulse rounded-[1.5rem] bg-stone-100" />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const {
    activeTab,
    sidebarProps,
    headerProps,
    supplierSyncNoticeProps,
    appContentProps,
    modalProps,
  } = useAppController();

  // ── LAYOUT ──────────────────────────────────────────────────
  return (
    <div className="flex h-screen bg-[#F8F9F5] overflow-hidden">

      <AppSidebar {...sidebarProps} />

      {/* Main */}
      <main className="flex-1 flex flex-col h-screen relative overflow-hidden">
        {/* Ambient blur */}
        <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-green-100/30 rounded-full blur-[120px] -z-10 -mr-40 -mt-40 pointer-events-none"/>

        <AppHeader {...headerProps} />

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-10 py-8 custom-scrollbar">
          <SupplierSyncNotice {...supplierSyncNoticeProps} />
          <AppContent {...appContentProps} />
        </div>
      </main>

      {/* Modal */}
      {modalProps.isOpen ? (
        <Suspense fallback={<AppModalLoadingState isOpen={modalProps.isOpen} />}>
          <LazyAppRecordModal {...modalProps} />
        </Suspense>
      ) : null}
    </div>
  );
}




