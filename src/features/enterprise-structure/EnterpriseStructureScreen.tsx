// src/features/enterprise-structure/EnterpriseStructureScreen.tsx
// Top-level page that composes the Enterprise Structure & Topology (Module A1)
// components behind a single route (/enterprise-structure). Self-contained:
// provides its own React Query client so it works without app-wide providers.

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CompanyForm } from './components/CompanyForm';
import { CompanyList } from './components/CompanyList';
import { BrandForm } from './components/BrandForm';
import { BrandList } from './components/BrandList';
import { LocationForm } from './components/LocationForm';
import { LocationList } from './components/LocationList';
import { KitchenNodeForm } from './components/KitchenNodeForm';
import { KitchenNodeList } from './components/KitchenNodeList';
import { BrandLocationAssignmentForm } from './components/BrandLocationAssignmentForm';
import { CostCenterForm } from './components/CostCenterForm';
import { ProfitCenterForm } from './components/ProfitCenterForm';
import { LocationHierarchyTree } from './components/LocationHierarchyTree';
import { TopologyDashboard } from './components/TopologyDashboard';
import { AuditTrailViewer } from './components/AuditTrailViewer';

// Module-level client so navigating between tabs keeps the cache warm.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

type TabId =
  | 'dashboard'
  | 'companies'
  | 'brands'
  | 'locations'
  | 'kitchen_nodes'
  | 'assignments'
  | 'finance'
  | 'hierarchy'
  | 'audit';

const TABS: { id: TabId; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'companies', label: 'บริษัท' },
  { id: 'brands', label: 'แบรนด์' },
  { id: 'locations', label: 'สถานที่' },
  { id: 'kitchen_nodes', label: 'Kitchen Nodes' },
  { id: 'assignments', label: 'Brand–Location' },
  { id: 'finance', label: 'Cost / Profit' },
  { id: 'hierarchy', label: 'ลำดับชั้น' },
  { id: 'audit', label: 'Audit Trail' },
];

function TabPanel({ activeTab }: { activeTab: TabId }) {
  switch (activeTab) {
    case 'dashboard':
      return <TopologyDashboard />;
    case 'companies':
      return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <CompanyForm />
          <CompanyList />
        </div>
      );
    case 'brands':
      return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
            <h2 className="text-lg font-bold text-stone-800 mb-4">สร้างแบรนด์ใหม่</h2>
            <BrandForm />
          </div>
          <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
            <h2 className="text-lg font-bold text-stone-800 mb-4">รายการแบรนด์</h2>
            <BrandList />
          </div>
        </div>
      );
    case 'locations':
      return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
            <LocationForm />
          </div>
          <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
            <LocationList />
          </div>
        </div>
      );
    case 'kitchen_nodes':
      return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <KitchenNodeForm />
          <KitchenNodeList />
        </div>
      );
    case 'assignments':
      return (
        <div className="max-w-xl">
          <BrandLocationAssignmentForm />
        </div>
      );
    case 'finance':
      return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <CostCenterForm />
          <ProfitCenterForm />
        </div>
      );
    case 'hierarchy':
      return (
        <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
          <LocationHierarchyTree />
        </div>
      );
    case 'audit':
      return <AuditTrailViewer />;
    default:
      return null;
  }
}

export function EnterpriseStructureScreen() {
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-[#F8F9F5] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <header className="mb-6">
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-stone-500 hover:text-stone-700"
          >
            ← กลับสู่ระบบหลัก
          </button>
          <p className="inline-flex rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
            Module A1
          </p>
          <h1 className="mt-3 text-2xl font-black text-stone-800">
            Enterprise Structure &amp; Topology
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            จัดการบริษัท แบรนด์ สาขา ครัวกลาง คลัง และโครงสร้างลำดับชั้นขององค์กร
          </p>
        </header>

        {/* Tab navigation */}
        <nav
          className="mb-6 flex flex-wrap gap-2 border-b border-stone-200 pb-2"
          aria-label="Enterprise structure sections"
        >
          {TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#2D5A27] text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <TabPanel activeTab={activeTab} />
      </div>
    </QueryClientProvider>
  );
}

export default EnterpriseStructureScreen;
