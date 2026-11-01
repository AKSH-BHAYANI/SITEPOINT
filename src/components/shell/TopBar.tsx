import React from 'react';
import { Menu, RefreshCw, LogOut, HardHat, ShieldCheck, Building2 } from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Badge } from '../ui/Badge.tsx';
import { WorkspaceTab } from './Sidebar.tsx';
import { SiteSelector } from './SiteSelector.tsx';
import { NotificationBell } from '../notifications/NotificationBell.tsx';

export interface TopBarProps {
  companyName?: string;
  companySlug?: string;
  userName?: string;
  userRole?: UserRole;
  activeTab: WorkspaceTab;
  onOpenMobileNav: () => void;
  onRefreshSession: () => void;
  refreshing: boolean;
  onSignOut: () => void;
  onNavigateTab: (tab: WorkspaceTab, targetRoute?: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  companyName = 'Company',
  companySlug = 'workspace',
  userName = 'User',
  userRole = 'site_engineer',
  activeTab,
  onOpenMobileNav,
  onRefreshSession,
  refreshing,
  onSignOut,
  onNavigateTab,
}) => {
  const tabTitles: Record<WorkspaceTab, string> = {
    tasks: 'Task Management',
    sites: 'Construction Sites',
    materials: 'Materials & Inventory',
    resources: 'Workforce & Equipment',
    invitations: 'Team Invitations',
    overview: 'Workspace & Security',
  };

  const roleBadgeVariant: 'amber' | 'sky' | 'emerald' =
    userRole === 'boss'
      ? 'amber'
      : userRole === 'project_manager'
      ? 'sky'
      : 'emerald';

  const roleLabel =
    userRole === 'boss'
      ? 'Company Boss'
      : userRole === 'project_manager'
      ? 'Project Manager'
      : 'Site Engineer';

  return (
    <header className="h-14 bg-white border-b border-slate-200/90 sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 shadow-2xs">
      {/* Left: Mobile hamburger & breadcrumbs */}
      <div className="flex items-center space-x-3">
        {/* Mobile menu trigger */}
        <button
          onClick={onOpenMobileNav}
          className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile brand mark */}
        <div className="flex lg:hidden items-center space-x-2">
          <div className="w-7 h-7 rounded-md bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
            <HardHat className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-sm text-slate-900 tracking-wider">
            SITEPOINT
          </span>
        </div>

        {/* Desktop breadcrumb context */}
        <div className="hidden lg:flex items-center space-x-2 text-xs">
          <span className="font-semibold text-slate-600 flex items-center space-x-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span>{companyName}</span>
          </span>
          <span className="text-slate-300">/</span>
          <span className="font-bold text-slate-900">{tabTitles[activeTab]}</span>
        </div>

        {/* Global Site Context Selector */}
        <div className="pl-1 sm:pl-3">
          <SiteSelector userRole={userRole} />
        </div>
      </div>

      {/* Right side: Session Verification, Notifications, Role Badge & User profile */}
      <div className="flex items-center space-x-2 sm:space-x-2.5">
        {/* Persistent In-App Notifications Bell */}
        <NotificationBell onNavigateTab={onNavigateTab} />

        {/* Session Verification Action */}
        <button
          onClick={onRefreshSession}
          disabled={refreshing}
          className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
          title="Verify session state with backend API"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-amber-600' : 'text-slate-500'}`} />
          <span className="hidden sm:inline">Verify Session</span>
        </button>

        {/* Role Badge */}
        <Badge variant={roleBadgeVariant} size="md" className="hidden sm:inline-flex">
          {roleLabel}
        </Badge>

        {/* User initials & Logout */}
        <div className="flex items-center space-x-2 pl-2 border-l border-slate-200">
          <div
            className="w-8 h-8 rounded-full bg-slate-900 text-amber-400 border border-slate-800 flex items-center justify-center text-xs font-bold shrink-0"
            title={`${userName} (${roleLabel})`}
          >
            {userName.charAt(0).toUpperCase()}
          </div>

          <button
            onClick={onSignOut}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            title="Sign out of workspace"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
