import { AlertTriangle, ChefHat, ShoppingCart, UtensilsCrossed } from 'lucide-react';
import type { CurryPaste, InventoryRow, MenuLinkedRow, RecipeLinkedRow } from '../../../types';
import { Card } from '../../ui/Card';
import { deriveDashboardPortfolioSnapshot } from './dashboardPortfolioSnapshot';

const GP_GUARDRAIL = 62;

interface DashboardQuickActionsCardProps {
  inventoryData: InventoryRow[];
  mainMenuRows: MenuLinkedRow[];
  recipeLinkedData: RecipeLinkedRow[];
  cpDatabase: Record<string, Pick<CurryPaste, 'id' | 'target_gp'>>;
  setActiveTab: (tab: string) => void;
}

function getActionTone(hasWork: boolean) {
  return hasWork
    ? 'border-stone-200 bg-white text-stone-800 hover:border-[#2D5A27] hover:shadow-md'
    : 'border-stone-100 bg-stone-50 text-stone-500 hover:border-stone-200';
}

export function DashboardQuickActionsCard({
  inventoryData,
  mainMenuRows,
  recipeLinkedData,
  cpDatabase,
  setActiveTab,
}: DashboardQuickActionsCardProps) {
  const portfolioSnapshot = deriveDashboardPortfolioSnapshot(mainMenuRows, recipeLinkedData);
  const criticalStockCount = inventoryData.filter((item) => item.status === 'critical').length;
  const flaggedCpCount = Object.values(cpDatabase).filter((cp) => Number(cp.target_gp || 0) < GP_GUARDRAIL).length;
  const recipeGapCount = portfolioSnapshot.missingRecipeCount + portfolioSnapshot.orphanRecipeCount;

  const actions = [
    {
      id: 'purchase',
      title: 'ซื้อด่วนจากสต๊อกวิกฤต',
      subtitle: criticalStockCount > 0 ? `${criticalStockCount} SKU ต่ำกว่า minimum` : 'ไม่มี SKU วิกฤตในรอบนี้',
      tab: 'purchase',
      countLabel: `${criticalStockCount}`,
      helper: criticalStockCount > 0 ? 'เปิดรับเข้า/PO ทันทีจากหน้า purchase' : 'สต๊อกพร้อมใช้งาน',
      Icon: ShoppingCart,
      hasWork: criticalStockCount > 0,
    },
    {
      id: 'menu',
      title: 'ไล่เก็บเมนู GP เสี่ยง',
      subtitle: portfolioSnapshot.atRiskCount > 0 ? `${portfolioSnapshot.atRiskCount} เมนูต่ำกว่า ${GP_GUARDRAIL}%` : 'ไม่มีเมนูต่ำกว่า guardrail',
      tab: 'menu',
      countLabel: `${portfolioSnapshot.atRiskCount}`,
      helper: portfolioSnapshot.atRiskCount > 0 ? 'เปิดฐานข้อมูลเมนูเพื่อรีวิวราคาและ margin' : 'ภาพรวม GP เมนูอยู่ในเกณฑ์',
      Icon: AlertTriangle,
      hasWork: portfolioSnapshot.atRiskCount > 0,
    },
    {
      id: 'recipe',
      title: 'ปิดช่องว่างสูตรอาหาร',
      subtitle: recipeGapCount > 0
        ? `เมนูไม่เชื่อม ${portfolioSnapshot.missingRecipeCount} · สูตร orphan ${portfolioSnapshot.orphanRecipeCount}`
        : 'เมนูและสูตรเชื่อมครบ',
      tab: 'recipe',
      countLabel: `${recipeGapCount}`,
      helper: recipeGapCount > 0 ? 'เปิดแท็บสูตรอาหารเพื่อลิงก์ menu/recipe ให้ครบ' : 'ไม่พบ recipe gap',
      Icon: UtensilsCrossed,
      hasWork: recipeGapCount > 0,
    },
    {
      id: 'master_sauce',
      title: 'ทบทวน Master Sauce / CP',
      subtitle: flaggedCpCount > 0 ? `${flaggedCpCount} CP ต่ำกว่า target ${GP_GUARDRAIL}%` : 'ทุก CP ผ่าน target GP',
      tab: 'master_sauce',
      countLabel: `${flaggedCpCount}`,
      helper: flaggedCpCount > 0 ? 'เปิด PDI Hub เพื่อตรวจ target GP และ release status' : 'สถานะ CP พร้อมใช้งาน',
      Icon: ChefHat,
      hasWork: flaggedCpCount > 0,
    },
  ];

  return (
    <Card className="col-span-12 lg:col-span-4 overflow-hidden border border-stone-200 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,250,252,0.98)_100%)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-stone-500">Action Queue</p>
          <h4 className="mt-2 text-xl font-black text-stone-900">Quick Actions from live data</h4>
          <p className="mt-2 text-sm text-stone-500">สรุปงานที่ควรเปิดทำต่อทันทีจากสถานะสต๊อก, GP เมนู, recipe linkage และ master sauce target</p>
        </div>
        <div className="rounded-2xl bg-[#2D5A27] px-3 py-2 text-xs font-bold text-white shadow-lg shadow-green-900/10">
          {actions.filter((action) => action.hasWork).length} queues active
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        {actions.map(({ id, title, subtitle, tab, countLabel, helper, Icon, hasWork }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={[
              'group rounded-[1.35rem] border p-4 text-left transition-all',
              getActionTone(hasWork),
            ].join(' ')}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className={[
                  'rounded-2xl p-3 shadow-sm transition-transform group-hover:-translate-y-0.5',
                  hasWork ? 'bg-[#2D5A27] text-white' : 'bg-white text-stone-400',
                ].join(' ')}>
                  <Icon size={18} />
                </div>
                <div>
                  <p className="text-sm font-black text-current">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-500">{subtitle}</p>
                </div>
              </div>
              <div className={[
                'rounded-full px-3 py-1 text-xs font-black',
                hasWork ? 'bg-stone-900 text-white' : 'bg-stone-200 text-stone-600',
              ].join(' ')}>
                {countLabel}
              </div>
            </div>
            <p className="mt-3 text-xs font-medium text-stone-500">{helper}</p>
          </button>
        ))}
      </div>
    </Card>
  );
}