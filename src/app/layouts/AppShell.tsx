import React, { useState } from 'react';
import { TopBar } from '../../components/shell/TopBar';
import { SideNav } from '../../components/navigation/SideNav';
import { RightContextPanel } from '../../components/shell/RightContextPanel';
import { UserLevel } from '../../types/user';

interface AppShellProps {
  children: React.ReactNode;
  currentUserLevel?: UserLevel;
}

export const AppShell: React.FC<AppShellProps> = ({ 
  children,
  currentUserLevel = 'L4' 
}) => {
  const [isContextOpen, setIsContextOpen] = useState(true);

  return (
    <div className="flex flex-col h-screen bg-[#0D0D0F] text-neutral-200 font-sans overflow-hidden">
      <TopBar currentUserLevel={currentUserLevel} onToggleContext={() => setIsContextOpen(!isContextOpen)} />
      <div className="flex flex-1 overflow-hidden">
        <SideNav />
        <main className="flex-1 overflow-y-auto bg-[#0a0a0c] p-6">
          {children}
        </main>
        {isContextOpen && <RightContextPanel />}
      </div>
    </div>
  );
};
