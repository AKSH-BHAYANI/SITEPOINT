import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SitepointWordmark3D } from '../SitepointWordmark3D.tsx';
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
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
        >
          {/* Dimmed backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-[#111827]/40 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Slide-over panel */}
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-72 max-w-[80vw] bg-white border-r border-[#EAECEF] text-[#111827] flex flex-col h-full shadow-2xl z-10 font-sans"
          >
        {/* Header */}
        <div className="h-16 border-b border-[#EAECEF] px-4 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center space-x-2.5 py-1">
            <img
              src="/assets/logos/sitepoint-circular.png"
              alt="SITEPOINT"
              className="w-7 h-7 object-contain rounded-full shrink-0"
            />
            <SitepointWordmark3D size="sm" tone="auto" />
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Organization Banner */}
        <div className="p-3 mx-3 mt-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
          <div className="flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#6B7280] shrink-0">
              <Building2 className="w-3.5 h-3.5" />
            </div>
            <div className="overflow-hidden flex-1">
              <p className="text-xs font-bold text-[#111827] truncate">{companyName}</p>
              <p className="text-[10px] text-[#6B7280] font-mono truncate">{companySlug}</p>
            </div>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item, index) => {
            if ('divider' in item && item.divider) {
              return <div key={`divider-${index}`} className="my-2 border-t border-[#EAECEF]" />;
            }

            if ('hide' in item && item.hide) {
              return null;
            }

            const isActive = activeTab === item.id;

            return (
              <button
                key={`${item.id}-${item.label}`}
                onClick={() => handleItemClick(item.id!)}
                className={`w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
                    : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
                }`}
              >
                <span className={isActive ? 'text-white' : 'text-[#6B7280]'}>
                  {item.icon}
                </span>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#FECACA] text-[#111827] font-bold text-[10px]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Profile & Sign Out */}
        <div className="p-4 border-t border-[#EAECEF] bg-[#F6F7F9] shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-[#4F46E5] text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs">
                {userInitials}
              </div>
              <div className="overflow-hidden">
                <p className="text-xs font-bold text-[#111827] truncate">{userName}</p>
                <p className="text-[10px] text-[#6B7280] truncate">{roleLabel}</p>
              </div>
            </div>

            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4F46E5] border border-[#C7D2FE]">
              {roleLabel}
            </span>
          </div>

          <button
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-lg bg-white hover:bg-[#FEF2F2] text-[#B91C1C] border border-[#EAECEF] text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
