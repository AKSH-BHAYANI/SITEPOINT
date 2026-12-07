import React, { useState } from 'react';
import { Menu, RefreshCw, LogOut, ChevronDown } from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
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
  onSelectTab?: (tab: WorkspaceTab) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  companyName = 'Sarjan Construction',
  companySlug = 'workspace',
  userName = 'Kishore Bhayani',
  userRole = 'boss',
  activeTab,
  onOpenMobileNav,
  onRefreshSession,
  refreshing,
  onSignOut,
  onSelectTab,
}) => {
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  const roleLabel =
    userRole === 'boss'
      ? 'Company Boss'
      : userRole === 'project_manager'
      ? 'Project Manager'
      : 'Site Engineer';

  const userInitials = userName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'KB';

  return (
    <header className="h-14 bg-white border-b border-[#E2E8F0] sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 select-none text-[#0F172A]">
      {/* Left: Mobile hamburger & Site Selector */}
      <div className="flex items-center space-x-3 min-w-0">
        <button
          onClick={onOpenMobileNav}
          className="lg:hidden p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile brand mark */}
        <div className="lg:hidden flex items-center shrink-0">
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT"
            className="w-7 h-7 object-contain rounded-full shadow-2xs"
          />
        </div>

        {/* Global Site Selector */}
        <div className="min-w-0">
          <SiteSelector userRole={userRole} />
        </div>
      </div>

      {/* Right side: Notifications, Refresh, User Avatar */}
      <div className="flex items-center space-x-2 sm:space-x-4 shrink-0">
        {/* Notifications with pink dot */}
        {onSelectTab && (
          <NotificationBell onNavigateTab={onSelectTab} />
        )}

        {/* Refresh Session */}
        <button
          onClick={onRefreshSession}
          disabled={refreshing}
          className="p-2 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer disabled:opacity-50"
          title="Sync workspace state"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#1D4ED8]' : ''}`} />
        </button>

        {/* User profile dropdown container */}
        <div className="relative pl-2 sm:pl-3 border-l border-[#E2E8F0]">
          <button
            onClick={() => setProfileDropdownOpen((prev) => !prev)}
            className="flex items-center space-x-2.5 p-1 rounded-lg hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-md bg-[#0F172A] text-white flex items-center justify-center text-xs font-semibold shrink-0">
              {userInitials}
            </div>

            <div className="hidden md:flex flex-col text-left">
              <span className="text-xs font-semibold text-[#0F172A] truncate leading-tight">
                {userName}
              </span>
              <span className="text-[10px] text-[#64748B] leading-tight">
                {roleLabel}
              </span>
            </div>

            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] hidden sm:block" />
          </button>

          {profileDropdownOpen && (
            <>
              <div 
                className="fixed inset-0 z-30" 
                onClick={() => setProfileDropdownOpen(false)} 
              />
              <div className="absolute right-0 mt-1.5 w-56 rounded-lg bg-white border border-[#E2E8F0] shadow-lg p-1.5 z-40 text-[#0F172A]">
                <div className="px-3 py-2 border-b border-[#E2E8F0]">
                  <p className="text-xs font-semibold text-[#0F172A] truncate">{userName}</p>
                  <p className="text-[11px] text-[#64748B] truncate">{companyName}</p>
                  <span className="inline-block mt-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                    {roleLabel}
                  </span>
                </div>

                <div className="py-1">
                  {onSelectTab && (
                    <button
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        onSelectTab('overview');
                      }}
                      className="w-full flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      <span>Organization Overview</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer font-medium"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
