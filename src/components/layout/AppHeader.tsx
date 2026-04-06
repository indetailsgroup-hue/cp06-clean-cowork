import { Plus, RotateCcw, Search } from 'lucide-react';
import type { WorkspaceAudience } from '../../data/workspaceAudience';

type AppHeaderProps = {
  title: string;
  workspaceAudience: WorkspaceAudience;
  workspaceAudienceLabel: string;
  activeTab: string;
  isSupplierSyncing: boolean;
  canCreateRecord: boolean;
  onWorkspaceAudienceChange: (audience: WorkspaceAudience) => void;
  onSupplierSync: () => void;
  onOpenCreateModal: () => void;
  onPrefetchCreateModal?: () => void;
};

export function AppHeader({
  title,
  workspaceAudience,
  workspaceAudienceLabel,
  activeTab,
  isSupplierSyncing,
  canCreateRecord,
  onWorkspaceAudienceChange,
  onSupplierSync,
  onOpenCreateModal,
  onPrefetchCreateModal,
}: AppHeaderProps) {
  return (
    <header className="px-10 py-7 flex justify-between items-end shrink-0 border-b border-stone-100/60">
      <div>
        <h2 className="text-3xl font-black text-stone-800 tracking-tight">{title}</h2>
        <p className="text-stone-400 mt-1 font-medium text-sm">
          อัปเดตล่าสุด: {new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        <div className="flex items-center gap-2 rounded-[1.25rem] border border-stone-200 bg-white px-2 py-2 shadow-sm">
          <div className="px-2">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-stone-400">Workspace Mode</p>
            <p className="text-xs font-bold text-stone-500">กำลังใช้งาน: {workspaceAudienceLabel}</p>
          </div>
          <button
            type="button"
            aria-pressed={workspaceAudience === 'central'}
            onClick={() => onWorkspaceAudienceChange('central')}
            className={[
              'rounded-xl px-3 py-2 text-xs font-black transition-colors',
              workspaceAudience === 'central'
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-500 hover:bg-stone-200',
            ].join(' ')}
          >
            ครัวกลาง
          </button>
          <button
            type="button"
            aria-pressed={workspaceAudience === 'branch'}
            onClick={() => onWorkspaceAudienceChange('branch')}
            className={[
              'rounded-xl px-3 py-2 text-xs font-black transition-colors',
              workspaceAudience === 'branch'
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-100 text-stone-500 hover:bg-stone-200',
            ].join(' ')}
          >
            ครัวสาขา
          </button>
        </div>
        <div className="relative group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 group-focus-within:text-[#2D5A27] transition-colors" size={16} />
          <input
            type="text"
            placeholder="ค้นหาในหน้านี้..."
            className="pl-10 pr-4 py-2.5 bg-white border border-stone-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-green-500/10 focus:border-[#2D5A27] transition-all w-64 text-sm font-medium shadow-sm"
          />
        </div>
        {activeTab === 'ingredients' && (
          <button
            onClick={onSupplierSync}
            disabled={isSupplierSyncing}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-200 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-xl flex items-center gap-2 font-bold transition-all shadow-md active:scale-95 text-sm"
          >
            <RotateCcw size={16} className={isSupplierSyncing ? 'animate-spin' : ''} /> {isSupplierSyncing ? 'กำลัง Sync...' : 'Sync ผู้จำหน่าย'}
          </button>
        )}
        {canCreateRecord && (
          <button
            type="button"
            onClick={onOpenCreateModal}
            onMouseEnter={onPrefetchCreateModal}
            onFocus={onPrefetchCreateModal}
            className="bg-[#2D5A27] hover:bg-[#1f3f1b] text-white px-5 py-2.5 rounded-xl flex items-center gap-2 font-bold transition-all shadow-lg shadow-green-900/20 active:scale-95 text-sm"
          >
            <Plus size={18} strokeWidth={2.5} /> เพิ่มข้อมูล
          </button>
        )}
      </div>
    </header>
  );
}