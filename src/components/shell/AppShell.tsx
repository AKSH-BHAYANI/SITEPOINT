import React, { useState } from 'react';
import { Sidebar, WorkspaceTab } from './Sidebar.tsx';
import { TopBar } from './TopBar.tsx';
import { MobileNavDrawer } from './MobileNavDrawer.tsx';
import { UserRole } from '../../types/auth.ts';

export interface AppShellProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  companyName?: string;
  companySlug?: string;
  userName?: string;
  userRole?: UserRole;
  onRefreshSession: () => void;
  refreshing: boolean;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  companyName,
  companySlug,
  userName,
  userRole,
  onRefreshSession,
  refreshing,
  onSignOut,
  children,
}) => {
  // Collapsed sidebar state with persistent preference
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('sitepoint_sidebar_collapsed') === 'true';
      } catch {
        return false;
      }
    }
    return false;
  });

  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sitepoint_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-[#F1F7F7] text-[#2C3636] flex font-sans antialiased overflow-x-hidden selection:bg-[#B0D7D8] selection:text-[#2C3636]">
      {/* Desktop Light Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
        companyName={companyName}
        companySlug={companySlug}
        userName={userName}
        userRole={userRole}
        onSignOut={onSignOut}
      />

      {/* Mobile Slide-Over Navigation Drawer */}
      <MobileNavDrawer
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        companyName={companyName}
        companySlug={companySlug}
        userName={userName}
        userRole={userRole}
        onSignOut={onSignOut}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-y-auto bg-[#F1F7F7]">
        {/* Compact Top Header */}
        <TopBar
          companyName={companyName}
          companySlug={companySlug}
          userName={userName}
          userRole={userRole}
          activeTab={activeTab}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onRefreshSession={onRefreshSession}
          refreshing={refreshing}
          onSignOut={onSignOut}
          onSelectTab={onSelectTab}
        />

        {/* Fluid Workspace Body on #F1F7F7 */}
        <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
};
