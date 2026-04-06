import { AlertTriangle, ShoppingCart } from 'lucide-react';
import type { InventoryRow } from '../../../types';
import { Card } from '../../ui/Card';

type DashboardStockAlertsCardProps = {
  inventoryData: InventoryRow[];
  setActiveTab: (tab: string) => void;
};

export function DashboardStockAlertsCard({ inventoryData, setActiveTab }: DashboardStockAlertsCardProps) {
  return (
    <Card className="col-span-12 lg:col-span-4 flex flex-col">
      <h4 className="text-base font-bold mb-5 flex items-center gap-2 text-stone-800">
        แจ้งเตือนสต๊อก <span className="bg-red-100 text-red-600 text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">วิกฤต</span>
      </h4>
      <div className="space-y-3 flex-1 overflow-y-auto custom-scrollbar">
        {inventoryData.filter((item) => item.status === 'critical').map((item) => (
          <div key={item.id} className="flex items-center justify-between p-4 bg-stone-50 rounded-2xl border border-stone-100 hover:border-red-200 hover:bg-red-50/40 transition-colors">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white shadow-sm flex items-center justify-center text-red-500"><AlertTriangle size={16} /></div>
              <div>
                <p className="font-bold text-sm text-stone-800">{item.name}</p>
                <p className="text-xs text-stone-400 font-medium">ขั้นต่ำ: {item.min} {item.unit}</p>
              </div>
            </div>
            <p className="font-black text-red-600 text-lg">{item.qty} <span className="text-xs font-medium">{item.unit}</span></p>
          </div>
        ))}
      </div>
      <button
        onClick={() => setActiveTab('purchase')}
        className="w-full mt-4 py-3.5 bg-stone-800 hover:bg-stone-700 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-stone-900/10"
      >
        <ShoppingCart size={15} /> สร้างใบสั่งซื้อด่วน
      </button>
    </Card>
  );
}