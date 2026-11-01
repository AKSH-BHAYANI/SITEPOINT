import React, { useState } from 'react';
import { Menu, Search, RefreshCw, LogOut, ChevronDown, User, Shield } from 'lucide-react';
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
  onSelectTab?: (tab: WorkspaceTab) => void;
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
  onSelectTab,
}) => {
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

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
    <header className="h-14 bg-white border-b border-[#D5E5E5] sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 shadow-2xs text-[#2C3636]">
      {/* Left: Mobile hamburger & Site Selector */}
      <div className="flex items-center space-x-3 min-w-0">
        <button
          onClick={onOpenMobileNav}
          className="lg:hidden p-1.5 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Site Selector */}
        <div className="min-w-0">
          <SiteSelector />
        </div>
      </div>

      {/* Right side: Search, Notifications, User Avatar, Role & Profile Dropdown */}
      <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
        {/* Search trigger */}
        <button
          type="button"
          className="p-2 rounded-xl text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
          title="Search sites, tasks, materials..."
          aria-label="Search"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Notifications */}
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
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#B0D7D8]' : ''}`} />
        </button>

        {/* User profile dropdown container */}
        <div className="relative pl-2 border-l border-[#D5E5E5]">
          <button
            onClick={() => setProfileDropdownOpen((prev) => !prev)}
            className="flex items-center space-x-2.5 p-1 rounded-xl hover:bg-[#F1F7F7] transition-colors cursor-pointer"
          >
            <div
              className="w-8 h-8 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8] flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs"
            >
              {userName.charAt(0).toUpperCase()}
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
                  <div className="mt-1">
                    <Badge variant={roleBadgeVariant} size="sm">
                      {roleLabel}
                    </Badge>
                  </div>
                </div>

                <div className="py-1">
                  {onSelectTab && (
                    <button
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        onSelectTab('overview');
                      }}
                      className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] rounded-xl transition-colors cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Workspace Security</span>
                    </button>
                  )}
                </div>

                <div className="pt-1 border-t border-[#E5EDED]">
                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center space-x-2 px-3 py-2 text-xs font-semibold text-[#C84B31] hover:bg-[#FCF1F1] rounded-xl transition-colors cursor-pointer"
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
