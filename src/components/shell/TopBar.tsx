import React, { useState } from 'react';
import { SitepointWordmark3D } from '../SitepointWordmark3D.tsx';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, RefreshCw, LogOut, ChevronDown } from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { WorkspaceTab } from './Sidebar.tsx';
import { SiteSelector } from './SiteSelector.tsx';
import { NotificationBell } from '../notifications/NotificationBell.tsx';
import { ThemeToggle } from '../../contexts/ThemeContext.tsx';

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

  const formattedToday = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const tabTitles: Record<WorkspaceTab, string> = {
    dashboard: `Welcome ${userName.split(' ')[0]}!`,
    sites: 'Sites & Projects',
    tasks: 'Tasks & Field Progress',
    materials: 'Materials & Inventory',
    resources: 'Workforce & Equipment',
    reports: 'Daily Reports',
    analytics: 'Operations Analytics',
    overview: 'Company Overview',
    invitations: 'Team & Roles',
    notifications: 'Notifications',
  };

  return (
    <header className="h-16 bg-white/90 border-b border-[#EAECEF] sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 select-none text-[#111827]">
      {/* Left: Mobile hamburger, Greeting/Page Title & Site Selector */}
      <div className="flex items-center space-x-3 sm:space-x-5 min-w-0">
        <button
          onClick={onOpenMobileNav}
          className="lg:hidden p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile brand mark */}
        <div className="lg:hidden flex items-center gap-2 shrink-0">
          <img
            src="/assets/logos/sitepoint-circular.png?v=2"
            alt="SITEPOINT"
            className="w-7 h-7 object-contain rounded-full"
          />
          <span className="hidden sm:inline-flex">
            <SitepointWordmark3D size="sm" tone="auto" />
          </span>
        </div>

        {/* Welcome Greeting / Page Title */}
        <div className="hidden xl:flex flex-col min-w-0">
          <span className="text-[15px] font-semibold text-[#111827] leading-tight truncate">
            {tabTitles[activeTab]}
          </span>
          <span className="text-[11px] text-[#6B7280] leading-tight mt-0.5">
            {activeTab === 'dashboard' ? `Today is ${formattedToday}` : companyName}
          </span>
        </div>

        {/* Global Site Selector */}
        <div className="min-w-0">
          <SiteSelector userRole={userRole} />
        </div>
      </div>

      {/* Right side: Theme Toggle, Notifications, Refresh, User Avatar */}
      <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
        {/* Light / Dark Mode Toggle */}
        <ThemeToggle />

        {/* Notifications */}
        {onSelectTab && (
          <NotificationBell onNavigateTab={onSelectTab} />
        )}

        {/* Refresh Session */}
        <button
          onClick={onRefreshSession}
          disabled={refreshing}
          className="p-2 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors cursor-pointer disabled:opacity-50"
          title="Sync workspace state"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#F97316]' : ''}`} />
        </button>

        {/* User profile dropdown container */}
        <div className="relative pl-2 sm:pl-3 border-l border-[#EAECEF]">
          <button
            onClick={() => setProfileDropdownOpen((prev) => !prev)}
            className="flex items-center space-x-2.5 p-1 rounded-lg hover:bg-[#F9FAFB] transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#EA580C] flex items-center justify-center text-xs font-semibold shrink-0">
              {userInitials}
            </div>

            <div className="hidden md:flex flex-col text-left">
              <span className="text-xs font-semibold text-[#111827] truncate leading-tight">
                {userName}
              </span>
              <span className="text-[11px] text-[#6B7280] leading-tight">
                {roleLabel}
              </span>
            </div>

            <ChevronDown className={`w-3.5 h-3.5 text-[#6B7280] hidden sm:block transition-transform duration-150 ${profileDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          <AnimatePresence>
            {profileDropdownOpen && (
              <>
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="fixed inset-0 z-30" 
                  onClick={() => setProfileDropdownOpen(false)} 
                />
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute right-0 mt-1.5 w-56 rounded-lg bg-white border border-[#EAECEF] shadow-lg p-1.5 z-40 text-[#111827] origin-top-right"
                >
                  <div className="px-3 py-2 border-b border-[#EAECEF]">
                    <p className="text-xs font-semibold text-[#111827] truncate">{userName}</p>
                    <p className="text-[11px] text-[#6B7280] truncate">{companyName}</p>
                    <span className="inline-block mt-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[#6B7280] border border-[#EAECEF]">
                      {roleLabel}
                    </span>
                  </div>

                  <div className="py-1">
                    {onSelectTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          onSelectTab('overview');
                        }}
                        className="sp-no-hover sp-nav-pill w-full flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs text-[#6B7280] cursor-pointer"
                      >
                        <span>Organization Overview</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        onSignOut();
                      }}
                      className="sp-btn-danger w-full flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs text-[#DC2626] border border-transparent hover:bg-[#FEF2F2] transition-colors cursor-pointer font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};
