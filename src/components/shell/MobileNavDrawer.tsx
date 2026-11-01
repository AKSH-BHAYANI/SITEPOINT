import React, { useEffect } from 'react';
import { 
  X, 
  HardHat, 
  ClipboardList, 
  Building, 
  UserPlus, 
  ShieldCheck, 
  Building2, 
  LogOut, 
  Boxes,
  BarChart3,
  LayoutDashboard
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Badge } from '../ui/Badge.tsx';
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
}

export const MobileNavDrawer: React.FC<MobileNavDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  companyName = 'Company',
  companySlug = 'workspace',
  userName = 'User',
  userRole = 'site_engineer',
  onSignOut,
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

  const roleBadgeVariant: 'amber' | 'sky' | 'emerald' =
    userRole === 'boss'
      ? 'amber'
      : userRole === 'project_manager'
      ? 'sky'
      : 'emerald';

  const navItems = [
    {
      group: 'Operations',
      items: [
        {
          id: 'dashboard' as WorkspaceTab,
          label: 'Executive Dashboard',
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
        {
          id: 'tasks' as WorkspaceTab,
          label: 'Task Management',
          icon: <ClipboardList className="w-4 h-4" />,
        },
        {
          id: 'sites' as WorkspaceTab,
          label: 'Construction Sites',
          icon: <Building className="w-4 h-4" />,
        },
        {
          id: 'materials' as WorkspaceTab,
          label: 'Materials & Inventory',
          icon: <Boxes className="w-4 h-4" />,
        },
        {
          id: 'resources' as WorkspaceTab,
          label: 'Workforce & Equipment',
          icon: <HardHat className="w-4 h-4" />,
        },
        {
          id: 'analytics' as WorkspaceTab,
          label: 'Performance Analytics',
          icon: <BarChart3 className="w-4 h-4" />,
        },
      ],
    },
    ...(isBoss
      ? [
          {
            group: 'Administration',
            items: [
              {
                id: 'invitations' as WorkspaceTab,
                label: 'Team Invitations',
                icon: <UserPlus className="w-4 h-4" />,
              },
            ],
          },
        ]
      : []),
    {
      group: 'Governance',
      items: [
        {
          id: 'overview' as WorkspaceTab,
          label: 'Workspace & Security',
          icon: <ShieldCheck className="w-4 h-4" />,
        },
      ],
    },
  ];

  const handleItemClick = (tab: WorkspaceTab) => {
    onSelectTab(tab);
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
        className="fixed inset-0 bg-[#0B0F0D]/80 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over panel */}
      <div className="relative w-72 max-w-[80vw] bg-[#1F2A1F] border-r border-[#8CA98C]/20 text-[#F5F2EB] flex flex-col h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200">
        {/* Header */}
        <div className="h-14 border-b border-[#8CA98C]/20 px-4 flex items-center justify-between shrink-0 bg-[#182319]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#3E5A3F] border border-[#B08D57]/40 flex items-center justify-center text-[#D9C7A3]">
              <HardHat className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold text-sm tracking-wider text-[#F5F2EB] block">
                SITEPOINT
              </span>
              <span className="text-[10px] text-[#8CA98C] uppercase tracking-widest font-semibold block">
                Forest & Earth Edition
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#3E5A3F]/50 transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Organization Banner */}
        <div className="p-3 mx-3 mt-3 rounded-lg bg-[#162017] border border-[#8CA98C]/20">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-[#B08D57] shrink-0" />
            <div className="overflow-hidden flex-1">
              <p className="text-xs font-bold text-[#F5F2EB] truncate">{companyName}</p>
              <p className="text-[10px] text-[#D9C7A3] font-mono truncate">{companySlug}</p>
            </div>
          </div>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navItems.map((group) => (
            <div key={group.group} className="space-y-1">
              <h3 className="px-3 text-[10px] font-bold text-[#8CA98C] uppercase tracking-wider">
                {group.group}
              </h3>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        onClick={() => handleItemClick(item.id)}
                        className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-[#3E5A3F] text-[#F5F2EB] font-bold border-l-4 border-[#B08D57] shadow-2xs'
                            : 'text-[#C9D6C9] hover:text-[#F5F2EB] hover:bg-[#3E5A3F]/40 border-l-4 border-transparent'
                        }`}
                      >
                        <span className={isActive ? 'text-[#D9C7A3]' : 'text-[#8CA98C]'}>
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom Profile & Sign Out */}
        <div className="p-4 border-t border-[#8CA98C]/20 bg-[#182319] shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-[#3E5A3F] border border-[#8CA98C]/40 flex items-center justify-center text-xs font-bold text-[#D9C7A3] shrink-0">
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="overflow-hidden">
                <p className="text-xs font-bold text-[#F5F2EB] truncate">{userName}</p>
                <p className="text-[10px] text-[#8CA98C] truncate">{roleLabel}</p>
              </div>
            </div>

            <Badge variant={roleBadgeVariant} size="sm">
              {userRole.toUpperCase()}
            </Badge>
          </div>

          <button
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-lg bg-[#162017] hover:bg-[#4A181A] hover:text-[#FCA5A5] text-[#8CA98C] border border-[#8CA98C]/20 text-xs font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
