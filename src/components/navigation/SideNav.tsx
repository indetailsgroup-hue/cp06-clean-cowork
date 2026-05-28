import React from 'react';
import { LayoutDashboard, FileText, Beaker, Receipt, Cpu, Shield, Settings, AlertTriangle } from 'lucide-react';
import { NavItem } from './NavItem';

export const SideNav: React.FC = () => {
  const navItems = [
    { label: 'Workspace', icon: LayoutDashboard },
    { label: 'Monolith', icon: FileText, isActive: true },
    { label: 'TCCK', icon: Beaker },
    { label: 'Ops', icon: Receipt },
    { label: 'AI', icon: Cpu },
    { label: 'Governance', icon: Shield, badge: '3 pending' },
    { label: 'Security', icon: AlertTriangle },
    { label: 'Admin', icon: Settings },
  ];

  return (
    <nav className="w-64 border-r border-neutral-800 bg-[#0D0D0F] flex flex-col shrink-0">
      <div className="p-4 flex-1 overflow-y-auto">
        <div className="space-y-1">
          {navItems.map((item) => (
            <NavItem 
              key={item.label}
              label={item.label}
              icon={item.icon}
              badge={item.badge}
              isActive={item.isActive}
            />
          ))}
        </div>
      </div>
      <div className="p-4 border-t border-neutral-800">
        <div className="text-xs text-neutral-600">
          TCCK Monolith OS v1.0
        </div>
      </div>
    </nav>
  );
};
