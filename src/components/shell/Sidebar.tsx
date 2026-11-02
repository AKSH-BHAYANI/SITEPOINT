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
      className={`hidden lg:flex flex-col bg-white border-r border-[#D5E5E5] text-[#2C3636] transition-all duration-200 select-none shrink-0 ${
        collapsed ? 'w-18' : 'w-60'
      }`}
    >
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between shrink-0 bg-white">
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
              <span className="text-[10px] font-black uppercase tracking-wider text-[#5D6B6B] bg-[#E8F4F4] border border-[#B0D7D8] px-1.5 py-0.5 rounded-md">
                2.0
              </span>
            </div>
          )}
        </div>

        {/* Desktop Collapse Toggle */}
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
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
            return <div key={`divider-${index}`} className="my-2 border-t border-[#E5EDED]" />;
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
              className={`w-full flex items-center rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                collapsed
                  ? 'justify-center p-2.5 my-0.5'
                  : 'space-x-2.5 px-3 py-2.5 my-0.5'
              } ${
                isActive
                  ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
              }`}
              title={collapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className={isActive ? 'text-white' : 'text-[#5D6B6B]'}>
                {item.icon}
              </span>
              {!collapsed && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge && (
                    <span className="ml-auto px-1.5 py-0.2 rounded-full bg-[#F7CBCA] text-[#2C3636] font-bold text-[10px]">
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
      <div className="p-3 border-t border-[#D5E5E5] bg-[#FAFCFC] shrink-0">
        {!collapsed ? (
          <div className="p-2.5 rounded-xl border border-[#D5E5E5] bg-white flex items-center space-x-2.5 shadow-2xs">
            <div className="w-8 h-8 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="overflow-hidden min-w-0 flex-1">
              <p className="text-xs font-bold text-[#2C3636] truncate">{companyName}</p>
              <p className="text-[10px] text-[#5D6B6B] truncate font-medium">{roleLabel}</p>
            </div>
            <button
              onClick={onSignOut}
              title="Sign Out"
              className="p-1.5 text-[#5D6B6B] hover:text-[#C84B31] rounded-lg hover:bg-[#F1F7F7] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              onClick={onSignOut}
              title="Sign Out"
              className="p-2 text-[#5D6B6B] hover:text-[#C84B31] rounded-xl hover:bg-[#F1F7F7] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
