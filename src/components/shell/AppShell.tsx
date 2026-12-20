import React, { useState } from 'react';
import { Sidebar, WorkspaceTab } from './Sidebar.tsx';
import { TopBar } from './TopBar.tsx';
import { MobileNavDrawer } from './MobileNavDrawer.tsx';
import { SitepointTopoField3D } from '../SitepointTopoField3D.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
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
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const { isDark } = useTheme();

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex font-sans antialiased overflow-x-hidden selection:bg-[#F97316]/25 selection:text-[#111827]">
      {/* Fixed Professional Desktop Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={onSelectTab}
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

      {/* Main Content Area with Live Universal 3D Topographic Survey Backdrop */}
      <div className="relative flex-1 flex flex-col min-w-0 min-h-screen overflow-y-auto bg-[#F2F4F7]">
        {/* Persistent Interactive 3D Topographic Terrain & LiDAR Survey Field */}
        <div className="fixed inset-0 lg:left-60 z-0 pointer-events-none">
          <SitepointTopoField3D isDark={isDark} className="w-full h-full" />
          {/* Measured readability gradient scrim (no backdrop-blur over WebGL) */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: isDark
                ? 'radial-gradient(ellipse 80% 55% at 50% 0%, rgba(249,115,22,0.08) 0%, rgba(8,9,12,0.18) 52%, rgba(8,9,12,0.68) 100%)'
                : 'radial-gradient(ellipse 80% 55% at 50% 0%, rgba(249,115,22,0.06) 0%, rgba(242,244,247,0.22) 52%, rgba(242,244,247,0.72) 100%)',
            }}
          />
        </div>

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

        {/* Fluid Workspace Body */}
        <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
};
