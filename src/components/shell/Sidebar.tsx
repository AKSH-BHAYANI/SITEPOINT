import React from 'react';
import { 
  LayoutDashboard,
  Building2, 
  CheckSquare, 
  Boxes,
  Layers,
  Users,
  Truck,
  FileText,
  BarChart3,
  Briefcase,
  UserPlus,
  Bell,
  ChevronLeft, 
  ChevronRight, 
  LogOut,
  Building
} from 'lucide-react';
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
  collapsed: boolean;
  onToggleCollapse: () => void;
  companyName?: string;
  companySlug?: string;
  userName?: string;
  userRole?: UserRole;
  onSignOut: () => void;
  onOpenNotifications?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  companyName = 'Sarjan Construction',
  companySlug = 'workspace',
  userName = 'Kishore Bhayani',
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

  // Navigation items matching exact 10 primary destinations
  const navItems = [
    {
      id: 'dashboard' as WorkspaceTab,
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'sites' as WorkspaceTab,
      label: 'Sites',
      icon: <Building2 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'tasks' as WorkspaceTab,
      label: 'Tasks',
      icon: <CheckSquare className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'materials' as WorkspaceTab,
      label: 'Materials & Inventory',
      icon: <Boxes className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'resources' as WorkspaceTab,
      label: 'Workforce & Equipment',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'reports' as WorkspaceTab,
      label: 'Daily Reports',
      icon: <FileText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'analytics' as WorkspaceTab,
      label: 'Analytics',
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
    },
    {
      divider: true,
    },
    {
      id: 'overview' as WorkspaceTab,
      label: 'Company',
      icon: <Briefcase className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'invitations' as WorkspaceTab,
      label: 'Users',
      icon: <UserPlus className="w-4 h-4 shrink-0" />,
      hide: !isBoss,
    },
    {
      id: 'notifications' as WorkspaceTab,
      label: 'Notifications',
      icon: <Bell className="w-4 h-4 shrink-0" />,
      badge: '3',
    },
  ];

  return (
    <aside
      className={`hidden lg:flex flex-col bg-white border-r border-[#E2E8F0] text-[#0F172A] transition-all duration-200 select-none shrink-0 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center justify-between shrink-0 bg-white border-b border-[#E2E8F0]">
        <div className="flex items-center min-w-0 overflow-hidden">
          {collapsed ? (
            <div className="w-full flex justify-center py-1">
              <img
                src="/assets/logos/sitepoint-circular.png"
                alt="SITEPOINT"
                className="w-9 h-9 object-contain rounded-full shadow-2xs shrink-0"
              />
            </div>
          ) : (
            <div className="flex items-center space-x-2 overflow-hidden py-1">
              <img
                src="/assets/logos/sitepoint-horizontal.png"
                alt="SITEPOINT"
                className="h-8 w-auto max-w-[145px] object-contain shrink-0"
              />
            </div>
          )}
        </div>

        {/* Desktop Collapse Toggle */}
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Navigation Items */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {navItems.map((item, index) => {
          if ('divider' in item && item.divider) {
            return <div key={`divider-${index}`} className="my-2 border-t border-[#E2E8F0]" />;
          }

          if ('hide' in item && item.hide) {
            return null;
          }

          const isActive = item.id === activeTab;

          const handleClick = () => {
            if (item.id === 'notifications' && onOpenNotifications) {
              onOpenNotifications();
            }
            if (item.id) {
              onSelectTab(item.id);
            }
          };

          return (
            <button
              key={`${item.id}-${item.label}`}
              onClick={handleClick}
              className={`w-full flex items-center rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                collapsed
                  ? 'justify-center p-2 my-0.5'
                  : 'space-x-2.5 px-3 py-2 my-0.5'
              } ${
                isActive
                  ? 'bg-[#0F172A] text-white font-semibold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
              title={collapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className={isActive ? 'text-white' : 'text-[#64748B]'}>
                {item.icon}
              </span>
              {!collapsed && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge && (
                    <span className={`ml-auto px-1.5 py-0.2 rounded-md font-semibold text-[10px] tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Company Badge Card */}
      <div className="p-3 border-t border-[#E2E8F0] bg-[#F8FAFC] shrink-0">
        {!collapsed ? (
          <div className="p-2 rounded-lg border border-[#E2E8F0] bg-white flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-md bg-[#F1F5F9] border border-[#E2E8F0] flex items-center justify-center text-[#0F172A] shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="overflow-hidden min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#0F172A] truncate">{companyName}</p>
              <p className="text-[10px] text-[#64748B] truncate font-medium">{roleLabel}</p>
            </div>
            <button
              onClick={onSignOut}
              title="Sign Out"
              className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded-md hover:bg-[#FEF2F2] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              onClick={onSignOut}
              title="Sign Out"
              className="p-2 text-[#64748B] hover:text-[#DC2626] rounded-lg hover:bg-[#FEF2F2] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
