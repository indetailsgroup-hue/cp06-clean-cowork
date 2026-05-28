import React from 'react';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { RoleBadge } from './RoleBadge';
import { Search, Bell, PanelRight } from 'lucide-react';
import { UserLevel } from '../../types/user';

interface TopBarProps {
  currentUserLevel: UserLevel;
  onToggleContext?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ currentUserLevel, onToggleContext }) => {
  return (
    <header className="h-14 border-b border-neutral-800 bg-[#0D0D0F] flex items-center justify-between px-4 shrink-0">
      <div className="flex items-center gap-4">
        <WorkspaceSwitcher />
      </div>
      
      <div className="flex-1 max-w-xl px-6">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input 
            type="text" 
            placeholder="Search artifacts, evidence, gates..." 
            className="w-full bg-neutral-900 border border-neutral-800 rounded-md py-1.5 pl-9 pr-4 text-sm text-neutral-300 focus:outline-none focus:border-neutral-600"
          />
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button className="text-neutral-400 hover:text-neutral-200">
          <Bell size={18} />
        </button>
        <button onClick={onToggleContext} className="text-neutral-400 hover:text-neutral-200">
          <PanelRight size={18} />
        </button>
        <RoleBadge level={currentUserLevel} />
        <div className="w-8 h-8 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center text-sm font-medium">
          TH
        </div>
      </div>
    </header>
  );
};
