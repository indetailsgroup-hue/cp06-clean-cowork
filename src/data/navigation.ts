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
  Package,
  QrCode,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  UtensilsCrossed,
} from 'lucide-react';
import type { AppNavItem } from '../types';
import type { WorkspaceAudience } from './workspaceAudience';

export const menuItems: AppNavItem[] = [
  { id: 'dashboard', icon: LayoutDashboard, label: 'ภาพรวมระบบ' },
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
  { id: 'sales', icon: BadgeDollarSign, label: 'บันทึกรายการขาย' },
  { id: 'expenses', icon: Receipt, label: 'บันทึกค่าใช้จ่าย' },
  { id: 'reports', icon: LineChart, label: 'รายงานสรุป' },
  { id: 'config', icon: Sliders, label: 'ตั้งค่าระบบ (Config)' },
];

export const branchMenuItems: AppNavItem[] = menuItems.filter((item) => item.id === 'master_sauce');

export function getMenuItemsForAudience(audience: WorkspaceAudience) {
  return audience === 'branch' ? branchMenuItems : menuItems;
}

export const getTabTitle = (activeTab: string) =>
  menuItems.find((item) => item.id === activeTab)?.label || 'ระบบจัดการ';