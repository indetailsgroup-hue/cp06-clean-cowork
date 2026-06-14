/**
 * @license SPDX-License-Identifier: Apache-2.0
 * โคตรไทย 2 — Master PDI · ERP
 */
import { Suspense, useEffect, useState } from 'react';
import { AppContent } from './components/layout/AppContent';
import { AppHeader } from './components/layout/AppHeader';
import { AppSidebar } from './components/layout/AppSidebar';
import {
  Cp06TriangleTestProtocolPage,
  isCp06TriangleTestProtocolPath,
} from './components/protocols/Cp06TriangleTestProtocolPage';
import { AppCollectionsPreviewModal } from './components/ui/AppCollectionsPreviewModal';
import { SupplierSyncNotice } from './components/ui/SupplierSyncNotice';
import { EXPERIMENTAL_SENSORY_PANEL_CP06_ID } from './data/navigation';
import { useAppController } from './hooks/useAppController';
import { resolvePersonaScreenId } from './persona/config/screenQuadrants';
import { PersonaFAB } from './persona/components/PersonaFAB';
import { LazyAppRecordModal } from './utils/lazyUi';
import { IngredientListScreen } from './features/tcck/ingredients/IngredientListScreen';
import { RecipeDetailScreen } from './features/tcck/recipes/RecipeDetailScreen';
import { OpsDashboardScreen, AICopilotScreen, WorkspaceScreen, GovernanceScreen, AdminScreen, InventoryScreen, MasterSauceScreen, PurchaseOrdersScreen } from './FullSystemScreens';

import { FoundationPreviewRoute } from './components/composition/FoundationPreviewRoute';
import { GovernancePreviewRoute } from './components/composition/GovernancePreviewRoute';
import { EnterpriseStructureScreen } from './features/enterprise-structure/EnterpriseStructureScreen';
import { SecurityAccessFederationScreen } from './features/security-access-federation/SecurityAccessFederationScreen';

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
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const currentPathname = typeof window === 'undefined' ? '/' : window.location.pathname;

  if (currentPathname === '/governance-preview') return <GovernancePreviewRoute />;
  if (currentPathname.startsWith('/foundation-preview')) return <FoundationPreviewRoute />;
  if (currentPathname === '/ingredients') return <IngredientListScreen />;
  if (currentPathname === '/recipes') return <RecipeDetailScreen />;
  if (currentPathname === '/enterprise-structure') return <EnterpriseStructureScreen />;
  if (currentPathname === '/security-access-federation') return <SecurityAccessFederationScreen />;
  if (currentPathname === '/inventory') return <InventoryScreen />;
  if (currentPathname === '/master-sauce') return <MasterSauceScreen />;
  if (currentPathname === '/purchase') return <PurchaseOrdersScreen />;
  if (currentPathname === '/ops') return <OpsDashboardScreen />;
  if (currentPathname === '/ai') return <AICopilotScreen />;
  if (currentPathname === '/workspace') return <WorkspaceScreen />;
  if (currentPathname === '/governance') return <GovernanceScreen />;
  if (currentPathname === '/admin') return <AdminScreen />;
  const isCp06ProtocolPage = isCp06TriangleTestProtocolPath(currentPathname);
  const {
    activeTab,
    sidebarProps,
    headerProps,
    supplierSyncNoticeProps,
    appContentProps,
    snapshotPreviewModalProps,
    modalProps,
  } = useAppController();

  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [activeTab]);

  const handleSelectTab = (tabId: string) => {
    if (tabId === 'enterprise_structure' && typeof window !== 'undefined') {
      window.location.assign('/enterprise-structure');
      return;
    }

    if (tabId === 'security_access_federation' && typeof window !== 'undefined') {
      window.location.assign('/security-access-federation');
      return;
    }

    if (isCp06ProtocolPage && typeof window !== 'undefined') {
      const nextHref = tabId === 'dashboard' ? '/' : `/?tab=${encodeURIComponent(tabId)}`;
      window.location.assign(nextHref);
      return;
    }

    sidebarProps.onSelectTab(tabId);
    setIsMobileSidebarOpen(false);
  };

  const sidebarActiveTab = isCp06ProtocolPage ? EXPERIMENTAL_SENSORY_PANEL_CP06_ID : activeTab;
  const headerTitle = isCp06ProtocolPage ? 'Triangle Test Protocol — CP-06' : headerProps.title;
  const personaScreenId = resolvePersonaScreenId(currentPathname, sidebarActiveTab);

  // ── LAYOUT ──────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#F8F9F5] lg:flex lg:h-screen lg:overflow-hidden">

      {isMobileSidebarOpen ? (
        <button
          type="button"
          aria-label="ปิดเมนูนำทาง"
          onClick={() => setIsMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-stone-950/35 backdrop-blur-[2px] lg:hidden"
        />
      ) : null}

      <AppSidebar
        {...sidebarProps}
        activeTab={sidebarActiveTab}
        onSelectTab={handleSelectTab}
        isMobileOpen={isMobileSidebarOpen}
        onRequestClose={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main */}
      <main className="relative flex min-h-screen min-w-0 flex-1 flex-col overflow-hidden lg:h-screen">
        {/* Ambient blur */}
        <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-green-100/30 rounded-full blur-[120px] -z-10 -mr-40 -mt-40 pointer-events-none"/>

        <AppHeader
          {...headerProps}
          title={headerTitle}
          activeTab={sidebarActiveTab}
          canCreateRecord={isCp06ProtocolPage ? false : headerProps.canCreateRecord}
          isMobileSidebarOpen={isMobileSidebarOpen}
          onToggleSidebar={() => setIsMobileSidebarOpen((currentState) => !currentState)}
        />

        {/* Content */}
        <div className="custom-scrollbar flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:py-8">
          {isCp06ProtocolPage ? null : <SupplierSyncNotice {...supplierSyncNoticeProps} />}
          {isCp06ProtocolPage ? <Cp06TriangleTestProtocolPage /> : <AppContent {...appContentProps} />}
        </div>

        <PersonaFAB screen_id={personaScreenId} />
      </main>

      {/* Modal */}
      {modalProps.isOpen ? (
        <Suspense fallback={<AppModalLoadingState isOpen={modalProps.isOpen} />}>
          <LazyAppRecordModal {...modalProps} />
        </Suspense>
      ) : null}

      <AppCollectionsPreviewModal {...snapshotPreviewModalProps} />
    </div>
  );
}




