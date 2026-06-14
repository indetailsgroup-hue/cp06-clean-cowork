// src/features/security-access-federation/SecurityAccessFederationScreen.tsx
// Top-level page that composes the Security & Access Federation (Module C12)
// components behind a single route (/security-access-federation). Self-contained:
// provides its own React Query client so it works without app-wide providers.

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { MyAccessPanel } from './components/MyAccessPanel';
import { AppRoleList } from './components/AppRoleList';
import { CapabilityMatrixEditor } from './components/CapabilityMatrixEditor';
import {
  CapabilityMatrixGrid,
  RESOURCE_CLASS_LABELS,
} from './components/CapabilityMatrixGrid';
import { GrantFilters, type GrantFilterValues } from './components/GrantFilters';
import { GrantList } from './components/GrantList';
import { GrantRequestForm } from './components/GrantRequestForm';
import { GrantRequestList } from './components/GrantRequestList';
import { GrantApprovalPanel } from './components/GrantApprovalPanel';
import { AccessReviewForm } from './components/AccessReviewForm';
import { AccessReviewBoard } from './components/AccessReviewBoard';
import { PrincipalAccessSummary } from './components/PrincipalAccessSummary';
import { FederationAuditViewer } from './components/FederationAuditViewer';
import type { RoleKey } from './types/federation';

// Module-level client so navigating between tabs keeps the cache warm.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

type TabId =
  | 'my_access'
  | 'roles'
  | 'grants'
  | 'grant_requests'
  | 'access_reviews'
  | 'principal_summary'
  | 'audit';

const TABS: { id: TabId; label: string }[] = [
  { id: 'my_access', label: 'สิทธิ์ของฉัน' },
  { id: 'roles', label: 'บทบาท & Capability' },
  { id: 'grants', label: 'Grants' },
  { id: 'grant_requests', label: 'คำขอ Grant' },
  { id: 'access_reviews', label: 'รอบทบทวนสิทธิ์' },
  { id: 'principal_summary', label: 'สรุปสิทธิ์รายบุคคล' },
  { id: 'audit', label: 'Audit Trail' },
];

const ROLE_KEY_OPTIONS: { value: RoleKey; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'operations', label: 'Operations' },
  { value: 'finance', label: 'Finance' },
  { value: 'executive_owner', label: 'Executive Owner' },
  { value: 'branch_manager', label: 'Branch Manager' },
  { value: 'branch_operator', label: 'Branch Operator' },
  { value: 'security_admin', label: 'Security Admin' },
];

const cardClass =
  'bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm';

// ── Roles & Capability tab ────────────────────────────────────────────────
function RolesTabPanel() {
  // Drives the read-only CapabilityMatrixGrid preview alongside the editor.
  const [previewRole, setPreviewRole] = useState<RoleKey | ''>('');

  return (
    <div className="space-y-6">
      <AppRoleList />
      <CapabilityMatrixEditor />
      <div className={cardClass}>
        <h2 className="text-lg font-bold text-stone-800 mb-4">
          ดูเมทริกซ์สิทธิ์ (อ่านอย่างเดียว)
        </h2>
        <div className="mb-4 max-w-sm">
          <label
            htmlFor="capability-preview-role"
            className="block text-sm font-medium text-stone-700 mb-1.5"
          >
            เลือกบทบาทเพื่อดูเมทริกซ์
          </label>
          <select
            id="capability-preview-role"
            value={previewRole}
            onChange={(e) => setPreviewRole(e.target.value as RoleKey | '')}
            className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
          >
            <option value="">-- เลือกบทบาท --</option>
            {ROLE_KEY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        {previewRole ? (
          <CapabilityMatrixGrid roleKey={previewRole} />
        ) : (
          <p className="text-sm text-stone-500">
            เลือกบทบาทเพื่อดูระดับสิทธิ์ของแต่ละ Resource Class (
            {Object.values(RESOURCE_CLASS_LABELS).length} รายการ)
          </p>
        )}
      </div>
    </div>
  );
}

// ── Grants tab ────────────────────────────────────────────────────────────
function GrantsTabPanel() {
  // GrantList owns its own filter state internally, but we expose a standalone
  // GrantFilters control as a quick-reference summary of the active filters.
  const [filters, setFilters] = useState<GrantFilterValues>({});

  return (
    <div className="space-y-6">
      <div className={cardClass}>
        <h2 className="text-lg font-bold text-stone-800 mb-4">ตัวกรอง Grant</h2>
        <GrantFilters value={filters} onChange={setFilters} />
      </div>
      <div className={cardClass}>
        <GrantList />
      </div>
    </div>
  );
}

// ── Grant Requests tab ────────────────────────────────────────────────────
function GrantRequestsTabPanel() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <GrantRequestForm />
        <GrantRequestList />
      </div>
      <GrantApprovalPanel />
    </div>
  );
}

// ── Access Reviews tab ────────────────────────────────────────────────────
function AccessReviewsTabPanel() {
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className={cardClass}>
        <h2 className="text-lg font-bold text-stone-800 mb-4">เปิดรอบทบทวนสิทธิ์</h2>
        <AccessReviewForm onSuccess={(reviewId) => setActiveReviewId(reviewId)} />
      </div>
      <div className={cardClass}>
        <h2 className="text-lg font-bold text-stone-800 mb-4">บอร์ดรอบทบทวนสิทธิ์</h2>
        {activeReviewId ? (
          <AccessReviewBoard
            reviewId={activeReviewId}
            onCompleted={() => setActiveReviewId(null)}
          />
        ) : (
          <p className="text-sm text-stone-500">
            เปิดรอบทบทวนใหม่ด้านบนเพื่อเริ่มตัดสินสิทธิ์ในรอบนั้น
          </p>
        )}
      </div>
    </div>
  );
}

// ── Principal Summary tab ─────────────────────────────────────────────────
function PrincipalSummaryTabPanel() {
  const [principalInput, setPrincipalInput] = useState('');
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className={cardClass}>
        <h2 className="text-lg font-bold text-stone-800 mb-4">ค้นหาสิทธิ์รายบุคคล</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSubmittedId(principalInput.trim() || null);
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[260px]">
            <label
              htmlFor="principal-summary-id"
              className="block text-sm font-medium text-stone-700 mb-1.5"
            >
              Principal ID (auth.users.id)
            </label>
            <input
              id="principal-summary-id"
              type="text"
              value={principalInput}
              onChange={(e) => setPrincipalInput(e.target.value)}
              placeholder="UUID เช่น 123e4567-e89b-12d3-a456-426614174000"
              className="w-full border border-stone-200 rounded-xl p-3 font-mono text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#2D5A27] px-6 py-3 text-sm font-medium text-white hover:bg-[#234a1f] transition-colors"
          >
            ค้นหา
          </button>
        </form>
      </div>
      <div className={cardClass}>
        {submittedId ? (
          <PrincipalAccessSummary principalId={submittedId} />
        ) : (
          <p className="text-sm text-stone-500">
            กรอก Principal ID ด้านบนเพื่อดูสิทธิ์ที่ใช้งานอยู่ การฉายข้อมูล และผลทบทวนล่าสุด
          </p>
        )}
      </div>
    </div>
  );
}

function TabPanel({ activeTab }: { activeTab: TabId }) {
  switch (activeTab) {
    case 'my_access':
      return <MyAccessPanel />;
    case 'roles':
      return <RolesTabPanel />;
    case 'grants':
      return <GrantsTabPanel />;
    case 'grant_requests':
      return <GrantRequestsTabPanel />;
    case 'access_reviews':
      return <AccessReviewsTabPanel />;
    case 'principal_summary':
      return <PrincipalSummaryTabPanel />;
    case 'audit':
      return <FederationAuditViewer />;
    default:
      return null;
  }
}

export function SecurityAccessFederationScreen() {
  const [activeTab, setActiveTab] = useState<TabId>('my_access');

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
            Module C12
          </p>
          <h1 className="mt-3 text-2xl font-black text-stone-800">
            Security &amp; Access Federation
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            กำกับดูแลการเข้าถึง บทบาท และการให้สิทธิ์ (grant) ทั่วทั้งองค์กร —
            คำขอ การอนุมัติ การทบทวน และร่องรอยการตรวจสอบ
          </p>
        </header>

        {/* Tab navigation */}
        <nav
          className="mb-6 flex flex-wrap gap-2 border-b border-stone-200 pb-2"
          aria-label="Security access federation sections"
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

export default SecurityAccessFederationScreen;
