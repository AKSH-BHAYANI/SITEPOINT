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
  Sparkles
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Badge } from '../ui/Badge.tsx';

export type WorkspaceTab = 'dashboard' | 'tasks' | 'sites' | 'materials' | 'resources' | 'analytics' | 'invitations' | 'overview';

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
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  companyName = 'Company',
  companySlug = 'workspace',
  userName = 'User',
  userRole = 'site_engineer',
  onSignOut,
}) => {
  const isBoss = userRole === 'boss';

  const roleBadgeVariant: 'amber' | 'sky' | 'emerald' =
    userRole === 'boss'
      ? 'amber'
      : userRole === 'project_manager'
      ? 'sky'
      : 'emerald';

  const roleLabel =
    userRole === 'boss'
      ? 'Boss'
      : userRole === 'project_manager'
      ? 'PM'
      : 'SE';

  // Complete list of navigation items as specified in reference layout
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
      label: 'Materials',
      icon: <Boxes className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'materials' as WorkspaceTab,
      virtualId: 'inventory',
      label: 'Inventory',
      icon: <Layers className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'resources' as WorkspaceTab,
      virtualId: 'workforce',
      label: 'Workforce',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'resources' as WorkspaceTab,
      virtualId: 'equipment',
      label: 'Equipment',
      icon: <Truck className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'analytics' as WorkspaceTab,
      virtualId: 'reports',
      label: 'Daily Reports',
      icon: <FileText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'analytics' as WorkspaceTab,
      label: 'Analytics',
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'overview' as WorkspaceTab,
      label: 'Company',
      icon: <Briefcase className="w-4 h-4 shrink-0" />,
    },
    ...(isBoss
      ? [
          {
            id: 'invitations' as WorkspaceTab,
            label: 'Users',
            icon: <UserPlus className="w-4 h-4 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'overview' as WorkspaceTab,
      virtualId: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <aside
      className={`hidden lg:flex flex-col bg-white border-r border-[#D5E5E5] text-[#2C3636] transition-all duration-200 select-none shrink-0 ${
        collapsed ? 'w-18' : 'w-60'
      }`}
    >
      {/* Brand Header */}
      <div className="h-14 border-b border-[#D5E5E5] px-4 flex items-center justify-between shrink-0 bg-white">
        <div className="flex items-center space-x-2.5 overflow-hidden">
          <div className="w-8 h-8 rounded-xl bg-[#B0D7D8]/30 border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0 font-black text-sm">
            SP
          </div>
          {!collapsed && (
            <div className="overflow-hidden flex items-baseline space-x-1.5">
              <span className="font-extrabold text-sm tracking-tight text-[#2C3636] truncate">
                SITEPOINT
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#E8F4F4] text-[#5D6B6B] border border-[#D5E5E5]">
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
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item, index) => {
          // Check if active: exact match if no virtualId, or activeTab matches item.id
          const isActive = (!item.virtualId && activeTab === item.id) ||
            (item.virtualId === 'inventory' && activeTab === 'materials') ||
            (item.virtualId === 'workforce' && activeTab === 'resources') ||
            (item.virtualId === 'reports' && activeTab === 'analytics' && index === 7);

          return (
            <button
              key={`${item.id}-${item.label}`}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center rounded-xl text-xs font-medium transition-all cursor-pointer ${
                collapsed
                  ? 'justify-center p-2.5 my-0.5'
                  : 'space-x-2.5 px-3 py-2 my-0.5'
              } ${
                isActive
                  ? 'bg-[#B0D7D8]/20 text-[#2C3636] font-bold border border-[#B0D7D8]/60 shadow-2xs'
                  : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] border border-transparent'
              }`}
              title={collapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className={isActive ? 'text-[#5D6B6B]' : 'text-[#5D6B6B]/80'}>
                {item.icon}
              </span>
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* User Identity & Company Identity Card at the Bottom */}
      <div className="p-3 border-t border-[#D5E5E5] bg-[#FAFCFC] shrink-0">
        {!collapsed ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 overflow-hidden">
                <div className="w-8 h-8 rounded-full bg-[#E8F4F4] border border-[#D5E5E5] flex items-center justify-center text-xs font-bold text-[#5D6B6B] shrink-0">
                  {userName.charAt(0).toUpperCase()}
                </div>
                <div className="overflow-hidden">
                  <p className="text-xs font-bold text-[#2C3636] truncate">{userName}</p>
                  <p className="text-[10px] text-[#5D6B6B] truncate font-medium">{companyName}</p>
                </div>
              </div>

              <Badge variant={roleBadgeVariant} size="sm">
                {roleLabel}
              </Badge>
            </div>

            <button
              onClick={onSignOut}
              className="w-full flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#FCF1F1] hover:text-[#C84B31] text-[#5D6B6B] border border-[#D5E5E5] text-xs font-medium transition-colors cursor-pointer shadow-2xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center space-y-2">
            <div
              className="w-8 h-8 rounded-full bg-[#E8F4F4] border border-[#D5E5E5] flex items-center justify-center text-xs font-bold text-[#5D6B6B] cursor-default"
              title={`${userName} (${companyName} · ${roleLabel})`}
            >
              {userName.charAt(0).toUpperCase()}
            </div>
            <button
              onClick={onSignOut}
              className="p-1.5 rounded-lg text-[#5D6B6B] hover:text-[#C84B31] hover:bg-[#FCF1F1] transition-colors cursor-pointer"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
