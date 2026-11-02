import React, { useState } from 'react';
import { Menu, Search, RefreshCw, LogOut, ChevronDown } from 'lucide-react';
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
    <header className="h-16 bg-white border-b border-[#D5E5E5] sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 select-none text-[#2C3636]">
      {/* Left: Mobile hamburger & Site Selector */}
      <div className="flex items-center space-x-3 min-w-0">
        <button
          onClick={onOpenMobileNav}
          className="lg:hidden p-1.5 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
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

      {/* Right side: Search, Notifications, User Avatar */}
      <div className="flex items-center space-x-2 sm:space-x-4 shrink-0">
        {/* Search trigger */}
        <button
          type="button"
          className="p-2 rounded-xl text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
          title="Search sites, tasks, materials..."
          aria-label="Search"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Notifications with pink dot */}
        {onSelectTab && (
          <NotificationBell onNavigateTab={onSelectTab} />
        )}

        {/* Refresh Session */}
        <button
          onClick={onRefreshSession}
          disabled={refreshing}
          className="p-2 rounded-xl text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer disabled:opacity-50"
          title="Sync workspace state"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#5D6B6B]' : ''}`} />
        </button>

        {/* User profile dropdown container */}
        <div className="relative pl-2 sm:pl-3 border-l border-[#D5E5E5]">
          <button
            onClick={() => setProfileDropdownOpen((prev) => !prev)}
            className="flex items-center space-x-2.5 p-1 rounded-xl hover:bg-[#F1F7F7] transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-[#5D6B6B] text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs">
              {userInitials}
            </div>

            <div className="hidden md:flex flex-col text-left">
              <span className="text-xs font-bold text-[#2C3636] truncate leading-tight">
                {userName}
              </span>
              <span className="text-[10px] text-[#5D6B6B] leading-tight">
                {roleLabel}
              </span>
            </div>

            <ChevronDown className="w-3.5 h-3.5 text-[#5D6B6B] hidden sm:block" />
          </button>

          {profileDropdownOpen && (
            <>
              <div 
                className="fixed inset-0 z-30" 
                onClick={() => setProfileDropdownOpen(false)} 
              />
              <div className="absolute right-0 mt-1.5 w-56 rounded-2xl bg-white border border-[#D5E5E5] shadow-lg p-2 z-40 text-[#2C3636] animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="px-3 py-2 border-b border-[#E5EDED]">
                  <p className="text-xs font-bold text-[#2C3636] truncate">{userName}</p>
                  <p className="text-[11px] text-[#5D6B6B] truncate">{companyName}</p>
                  <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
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
                      className="w-full flex items-center space-x-2 px-3 py-2 rounded-xl text-xs text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
                    >
                      <span>Organization Overview</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center space-x-2 px-3 py-2 rounded-xl text-xs text-[#C84B31] hover:bg-[#FCF1F1] transition-colors cursor-pointer font-semibold"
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
