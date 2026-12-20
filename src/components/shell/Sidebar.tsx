import React from 'react';
import { motion } from 'motion/react';
import {
  LayoutDashboard,
  Building2,
  CheckSquare,
  Boxes,
  Users,
  FileText,
  BarChart3,
  Briefcase,
  UserPlus,
  Bell,
  LogOut,
} from 'lucide-react';
import { SitepointWordmark3D } from '../SitepointWordmark3D.tsx';
import { UserRole } from '../../types/auth.ts';

export type WorkspaceTab =
  | 'dashboard'
  | 'sites'
  | 'tasks'
  | 'materials'
  | 'resources'
  | 'reports'
  | 'analytics'
  | 'overview'
  | 'invitations'
  | 'notifications';

export interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  companyName?: string;
  companySlug?: string;
  userName?: string;
  userRole?: UserRole;
  onSignOut: () => void;
  onOpenNotifications?: () => void;
}

interface NavEntry {
  id: WorkspaceTab;
  label: string;
  icon: React.ReactNode;
  hide?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  companyName = 'Sarjan Construction',
  companySlug = 'workspace',
  userRole = 'boss',
  onSignOut,
  onOpenNotifications,
}) => {
  const isBoss = userRole === 'boss';

  const roleLabel =
    userRole === 'boss'
      ? 'Company Boss'
      : userRole === 'project_manager'
      ? 'Project Manager'
      : 'Site Engineer';

  const operationsNav: NavEntry[] = [
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'sites', label: 'Sites', icon: <Building2 className="w-4 h-4 shrink-0" /> },
    { id: 'tasks', label: 'Tasks', icon: <CheckSquare className="w-4 h-4 shrink-0" /> },
    { id: 'materials', label: 'Materials & Inventory', icon: <Boxes className="w-4 h-4 shrink-0" /> },
    { id: 'resources', label: 'Workforce & Equipment', icon: <Users className="w-4 h-4 shrink-0" /> },
    { id: 'reports', label: 'Daily Reports', icon: <FileText className="w-4 h-4 shrink-0" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
  ];

  const organizationNav: NavEntry[] = [
    { id: 'overview', label: 'Company', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
    { id: 'invitations', label: 'Users', icon: <UserPlus className="w-4 h-4 shrink-0" />, hide: !isBoss },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4 shrink-0" /> },
  ];

  const renderNavItem = (item: NavEntry) => {
    if (item.hide) return null;
    const isActive = item.id === activeTab;

    const handleClick = () => {
      if (item.id === 'notifications' && onOpenNotifications) {
        onOpenNotifications();
      }
      onSelectTab(item.id);
    };

    return (
      <motion.button
        key={item.id}
        type="button"
        whileTap={{ scale: 0.985 }}
        transition={{ duration: 0.14 }}
        onClick={handleClick}
        aria-current={isActive ? 'page' : undefined}
        data-active={isActive ? 'true' : 'false'}
        className={`sp-no-hover sp-nav-pill relative w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-[13px] cursor-pointer group ${
          isActive
            ? 'text-[#111827] dark:text-[#F4F4F5] font-semibold'
            : 'text-[#6B7280] font-medium'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId="sidebar-active-pill"
            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
            aria-hidden="true"
            className="sp-active-pill absolute inset-0 rounded-xl bg-[#FFF7ED] dark:bg-[#F97316]/18 border border-[#FED7AA] dark:border-[#F97316]/50 transition-[border-color,box-shadow,filter] duration-150"
          />
        )}

        <span
          className={`relative z-10 transition-colors ${
            isActive ? 'text-[#EA580C] dark:text-[#FB923C]' : 'text-[#6B7280]'
          }`}
        >
          {item.icon}
        </span>

        <span className="relative z-10 truncate flex-1 text-left">{item.label}</span>
      </motion.button>
    );
  };

  return (
    <aside className="hidden lg:flex flex-col w-60 bg-white border-r border-[#EAECEF] text-[#111827] select-none shrink-0 relative z-20">
      {/* Subtle top amber steel hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F97316]/60 to-transparent"
      />

      {/* Brand Header (Fixed open, zero collapse clutter) */}
      <div className="h-16 px-4 flex items-center justify-between shrink-0 bg-white border-b border-[#F1F3F5]">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className="sp-no-hover flex items-center space-x-2.5 overflow-hidden py-1 cursor-pointer group"
          aria-label="SITEPOINT Overview"
        >
          <img
            src="/assets/logos/sitepoint-circular.png?v=2"
            alt="SITEPOINT"
            className="w-7 h-7 object-contain rounded-full shrink-0 transition-transform duration-200 group-hover:scale-105"
          />
          <SitepointWordmark3D size="sm" tone="auto" />
        </button>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-medium text-[#9CA3AF]">
            Operations
          </p>
          {operationsNav.map(renderNavItem)}
        </div>

        <div className="pt-3 border-t border-[#F1F3F5] space-y-1">
          <p className="px-3 pb-1 text-[11px] font-medium text-[#9CA3AF]">
            Organization
          </p>
          {organizationNav.map(renderNavItem)}
        </div>
      </nav>

      {/* Bottom Fixed Company Badge Card */}
      <div className="p-3 border-t border-[#F1F3F5] bg-white shrink-0 space-y-2.5">
        <div className="p-2.5 rounded-xl border border-[#EAECEF] bg-[#F9FAFB] flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#F97316] text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-[0_4px_12px_-4px_rgba(249,115,22,0.55)]">
            {companyName.slice(0, 1).toUpperCase()}
          </div>
          <div className="overflow-hidden min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#111827] truncate">{companyName}</p>
            <p className="text-[10px] text-[#6B7280] truncate">{roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign Out"
            aria-label="Sign Out"
            className="sp-btn-danger p-1.5 text-[#6B7280] hover:text-[#DC2626] rounded-lg border border-transparent hover:bg-[#FEF2F2] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between px-1 text-[10px] text-[#9CA3AF]">
          <span>© {new Date().getFullYear()} SITEPOINT</span>
          <span className="font-mono truncate max-w-[92px]">{companySlug}</span>
        </div>
      </div>
    </aside>
  );
};
