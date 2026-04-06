import { Leaf } from 'lucide-react';
import type { AppNavItem } from '../../types';

type AppSidebarProps = {
  menuItems: AppNavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onPrefetchTab?: (tabId: string) => void;
};

export function AppSidebar({ menuItems, activeTab, onSelectTab, onPrefetchTab }: AppSidebarProps) {
  return (
    <aside className="w-72 bg-white border-r border-stone-200 flex flex-col z-10 shadow-[4px_0_24px_rgba(0,0,0,0.02)] shrink-0">
      <div className="p-6 flex items-center gap-3 border-b border-stone-100">
        <div className="bg-[#2D5A27] p-2.5 rounded-xl text-white shadow-lg shadow-green-900/20">
          <Leaf size={22} />
        </div>
        <div>
          <h1 className="text-xl font-black tracking-tight text-[#2D5A27]">โคตรไทย 2</h1>
          <p className="text-[9px] uppercase tracking-[0.25em] text-stone-400 font-bold">Master PDI · ERP</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-4 py-3 space-y-0.5 custom-scrollbar">
        {menuItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            onMouseEnter={() => onPrefetchTab?.(item.id)}
            onFocus={() => onPrefetchTab?.(item.id)}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 font-bold ${
              activeTab === item.id
                ? 'bg-[#2D5A27] text-white shadow-md shadow-green-900/10 translate-x-1'
                : 'text-stone-500 hover:bg-stone-50 hover:text-stone-800'
            }`}
          >
            <item.icon size={19} strokeWidth={activeTab === item.id ? 2.5 : 2} />
            <span className="text-sm">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="p-5 border-t border-stone-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#2D5A27] flex items-center justify-center text-white font-black text-sm shadow-md">K2</div>
          <div>
            <p className="text-sm font-bold text-stone-800">Admin User</p>
            <p className="text-xs text-stone-400 font-medium">ผู้จัดการร้าน</p>
          </div>
        </div>
      </div>
    </aside>
  );
}