import React from 'react';
import { LucideIcon } from 'lucide-react';

interface NavItemProps {
  label: string;
  icon: LucideIcon;
  badge?: string;
  isActive?: boolean;
}

export const NavItem: React.FC<NavItemProps> = ({ label, icon: Icon, badge, isActive }) => {
  return (
    <button 
      className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors ${
        isActive 
          ? 'text-neutral-200 bg-neutral-800' 
          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
      }`}
    >
      <div className="flex items-center gap-3">
        <Icon size={18} />
        <span>{label}</span>
      </div>
      {badge && (
        <span className="text-[10px] uppercase font-bold tracking-wider bg-amber-500/10 text-amber-500 px-1.5 py-0.5 rounded">
          {badge}
        </span>
      )}
    </button>
  );
};
