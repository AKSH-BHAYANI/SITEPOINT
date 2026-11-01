import React, { useEffect } from 'react';
import { 
  X, 
  Building, 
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
  LayoutDashboard
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { WorkspaceTab } from './Sidebar.tsx';

export interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  companyName?: string;
  companySlug?: string;
  userName?: string;
  userRole?: UserRole;
  onSignOut: () => void;
  onOpenNotifications?: () => void;
}

export const MobileNavDrawer: React.FC<MobileNavDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  companyName = 'Sarjan Construction',
  companySlug = 'workspace',
  userName = 'Kishore Bhayani',
  userRole = 'boss',
  onSignOut,
  onOpenNotifications,
}) => {
  const isBoss = userRole === 'boss';

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll while drawer is open
  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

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

  // Exactly 10 primary destinations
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

  const handleItemClick = (id: WorkspaceTab) => {
    if (id === 'notifications') {
      if (onOpenNotifications) {
        onOpenNotifications();
      }
      onSelectTab('notifications');
    } else {
      onSelectTab(id);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden flex"
      role="dialog"
      aria-modal="true"
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-[#2C3636]/40 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over panel */}
      <div className="relative w-72 max-w-[80vw] bg-white border-r border-[#D5E5E5] text-[#2C3636] flex flex-col h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200 font-sans">
        {/* Header */}
        <div className="h-16 border-b border-[#D5E5E5] px-4 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
              <Building className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div>
              <span className="font-extrabold text-sm tracking-tight text-[#2C3636] block">
                SITEPOINT 2.0
              </span>
              <span className="text-[10px] text-[#5D6B6B] font-semibold block">
                Construction Management
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Organization Banner */}
        <div className="p-3 mx-3 mt-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
          <div className="flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0">
              <Building2 className="w-3.5 h-3.5" />
            </div>
            <div className="overflow-hidden flex-1">
              <p className="text-xs font-bold text-[#2C3636] truncate">{companyName}</p>
              <p className="text-[10px] text-[#5D6B6B] font-mono truncate">{companySlug}</p>
            </div>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item, index) => {
            if ('divider' in item && item.divider) {
              return <div key={`divider-${index}`} className="my-2 border-t border-[#E5EDED]" />;
            }

            if ('hide' in item && item.hide) {
              return null;
            }

            const isActive = activeTab === item.id;

            return (
              <button
                key={`${item.id}-${item.label}`}
                onClick={() => handleItemClick(item.id!)}
                className={`w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
                    : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
                }`}
              >
                <span className={isActive ? 'text-white' : 'text-[#5D6B6B]'}>
                  {item.icon}
                </span>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#F7CBCA] text-[#2C3636] font-bold text-[10px]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Profile & Sign Out */}
        <div className="p-4 border-t border-[#D5E5E5] bg-[#FAFCFC] shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-[#5D6B6B] text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs">
                {userInitials}
              </div>
              <div className="overflow-hidden">
                <p className="text-xs font-bold text-[#2C3636] truncate">{userName}</p>
                <p className="text-[10px] text-[#5D6B6B] truncate">{roleLabel}</p>
              </div>
            </div>

            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
              {roleLabel}
            </span>
          </div>

          <button
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-xl bg-white hover:bg-[#FCF1F1] text-[#C84B31] border border-[#D5E5E5] text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
