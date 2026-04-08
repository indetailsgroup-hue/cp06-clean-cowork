import { Leaf, X } from 'lucide-react';
import type { AppNavItem } from '../../types';

type AppSidebarProps = {
  menuItems: AppNavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onPrefetchTab?: (tabId: string) => void;
  isMobileOpen?: boolean;
  onRequestClose?: () => void;
};

export function AppSidebar({
  menuItems,
  activeTab,
  onSelectTab,
  onPrefetchTab,
  isMobileOpen = true,
  onRequestClose,
}: AppSidebarProps) {
  return (
    <aside className={[
      'fixed inset-y-0 left-0 z-40 flex w-[17.5rem] max-w-[86vw] shrink-0 flex-col border-r border-stone-200 bg-white shadow-[4px_0_24px_rgba(0,0,0,0.08)] transition-transform duration-300 ease-out lg:static lg:z-10 lg:w-72 lg:max-w-none lg:translate-x-0 lg:shadow-[4px_0_24px_rgba(0,0,0,0.02)]',
      isMobileOpen ? 'translate-x-0' : '-translate-x-full',
    ].join(' ')}>
      <div className="flex items-center gap-3 border-b border-stone-100 p-5 lg:p-6">
        <div className="bg-[#2D5A27] p-2.5 rounded-xl text-white shadow-lg shadow-green-900/20">
          <Leaf size={22} />
        </div>
        <div>
          <h1 className="text-xl font-black tracking-tight text-[#2D5A27]">โคตรไทย 2</h1>
          <p className="text-[9px] uppercase tracking-[0.25em] text-stone-400 font-bold">Master PDI · ERP</p>
        </div>
        {onRequestClose ? (
          <button
            type="button"
            aria-label="ปิดเมนูนำทาง"
            onClick={onRequestClose}
            className="ml-auto rounded-xl border border-stone-200 bg-white p-2 text-stone-500 transition-colors hover:bg-stone-50 hover:text-stone-800 lg:hidden"
          >
            <X size={18} />
          </button>
        ) : null}
      </div>

      <nav className="custom-scrollbar flex-1 overflow-y-auto px-3 py-3 lg:px-4 space-y-0.5">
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

      <div className="border-t border-stone-100 p-4 lg:p-5">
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