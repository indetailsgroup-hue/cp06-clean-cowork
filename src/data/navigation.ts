import {
  LayoutDashboard,
  ShoppingCart,
  BookOpen,
  FlaskConical,
  Carrot,
  BadgeDollarSign,
  Receipt,
  LineChart,
  Sliders,
  ChefHat,
  BrainCircuit,
  Bot,
  ClipboardCheck,
  Layers,
  Network,
  KeyRound,
  Package,
  QrCode,
  ScrollText,
  ShieldCheck,
  TestTubes,
  TriangleAlert,
  UtensilsCrossed,
} from 'lucide-react';
import type { AppNavItem } from '../types';
import type { WorkspaceAudience } from './workspaceAudience';
import { FEATURE_FLAGS } from '../lib/featureFlags';

/**
 * Sidebar entry for the CP-06 citrate experimental overlay. Rendered only when
 * `FEATURE_FLAGS.CP06_CITRATE_OVERLAY` is true (env var
 * `VITE_CP06_CITRATE_OVERLAY="true"`). Branch users never see this tab — it
 * stays out of `branchMenuItems`.
 */
export const EXPERIMENTAL_SENSORY_PANEL_CP06_ID = 'sensory_panel_cp06';

/**
 * Sidebar entry for the Architecture Review dashboard. Rendered only when
 * `FEATURE_FLAGS.ARCHITECTURE_REVIEW_DASHBOARD` is true (env var
 * `VITE_ARCHITECTURE_REVIEW_DASHBOARD="true"`). Branch users never see this
 * tab — it stays out of `branchMenuItems`.
 */
export const ARCHITECTURE_REVIEW_TAB_ID = 'architecture_review';

/**
 * Sidebar entry for the Enterprise Structure & Topology (Module A1) page.
 * Selecting it navigates to the dedicated `/enterprise-structure` route
 * (handled in App.tsx) rather than switching the in-app tab. Governance-only —
 * kept out of `branchMenuItems`.
 */
export const ENTERPRISE_STRUCTURE_TAB_ID = 'enterprise_structure';

/**
 * Sidebar entry for the Security & Access Federation (Module C12) page.
 * Selecting it navigates to the dedicated `/security-access-federation` route
 * (handled in App.tsx) rather than switching the in-app tab. Governance-only —
 * kept out of `branchMenuItems`.
 */
export const SECURITY_ACCESS_FEDERATION_TAB_ID = 'security_access_federation';

export const menuItems: AppNavItem[] = [
  { id: 'dashboard', icon: LayoutDashboard, label: 'ภาพรวมระบบ' },
  { id: ENTERPRISE_STRUCTURE_TAB_ID, icon: Network, label: 'โครงสร้างองค์กร (A1)' },
  { id: SECURITY_ACCESS_FEDERATION_TAB_ID, icon: KeyRound, label: 'การเข้าถึง & สิทธิ์ (C12)' },
  { id: 'ai_agents', icon: Bot, label: 'AI Agents & Control Plane' },
  { id: 'ds01_intake', icon: ScrollText, label: 'DS-01 Intake Workspace' },
  { id: 'ai_sop', icon: BrainCircuit, label: 'SOP & AI Assistant' },
  { id: 'supplier_compliance', icon: ShieldCheck, label: 'Supplier Compliance & COA' },
  { id: 'digital_labels', icon: QrCode, label: 'Digital Labels & QR' },
  { id: 'environmental_checks', icon: ClipboardCheck, label: 'Environmental Checks' },
  { id: 'capa_dashboard', icon: TriangleAlert, label: 'Cross-trigger CAPA Queue' },
  { id: 'lab_analysis', icon: FlaskConical, label: 'Lab Analysis (Yield)' },
  { id: 'ingredients', icon: Carrot, label: 'ฐานข้อมูลวัตถุดิบ' },
  { id: 'inventory', icon: Package, label: 'สต๊อกคงเหลือ & ปรับปรุง' },
  { id: 'purchase', icon: ShoppingCart, label: 'ซื้อวัตถุดิบ/รับเข้า' },
  { id: 'menu', icon: BookOpen, label: 'ฐานข้อมูลเมนู' },
  { id: 'recipe', icon: UtensilsCrossed, label: 'สูตรอาหาร' },
  { id: 'master_sauce', icon: ChefHat, label: 'เครื่องแกง & Master Sauce' },
  {
    id: EXPERIMENTAL_SENSORY_PANEL_CP06_ID,
    icon: TestTubes,
    label: 'Sensory Panel — CP-06 (ทดลอง)',
  },
  {
    id: ARCHITECTURE_REVIEW_TAB_ID,
    icon: Layers,
    label: 'Architecture Review',
  },
  { id: 'sales', icon: BadgeDollarSign, label: 'บันทึกรายการขาย' },
  { id: 'expenses', icon: Receipt, label: 'บันทึกค่าใช้จ่าย' },
  { id: 'reports', icon: LineChart, label: 'รายงานสรุป' },
  { id: 'config', icon: Sliders, label: 'ตั้งค่าระบบ (Config)' },
];

/**
 * Branch audience sees only the master_sauce tab. The experimental sensory
 * panel must never leak to branch users — enforced by the explicit id filter.
 */
export const branchMenuItems: AppNavItem[] = menuItems.filter((item) => item.id === 'master_sauce');

/**
 * Filter the top-level menu for the current audience AND the feature-flag
 * state. When CP06_CITRATE_OVERLAY is OFF, drop the experimental sensory
 * panel so it is fully invisible in the sidebar. Re-evaluated per call so a
 * test that toggles `FEATURE_FLAGS.CP06_CITRATE_OVERLAY` at runtime observes
 * the new array immediately.
 */
export function getMenuItemsForAudience(audience: WorkspaceAudience): AppNavItem[] {
  if (audience === 'branch') {
    return branchMenuItems;
  }

  let items = menuItems;

  // Gate experimental sensory panel
  if (!FEATURE_FLAGS.CP06_CITRATE_OVERLAY) {
    items = items.filter((item) => item.id !== EXPERIMENTAL_SENSORY_PANEL_CP06_ID);
  }

  // Gate architecture review dashboard
  if (!FEATURE_FLAGS.ARCHITECTURE_REVIEW_DASHBOARD) {
    items = items.filter((item) => item.id !== ARCHITECTURE_REVIEW_TAB_ID);
  }

  return items;
}

export const getTabTitle = (activeTab: string) =>
  menuItems.find((item) => item.id === activeTab)?.label || 'ระบบจัดการ';