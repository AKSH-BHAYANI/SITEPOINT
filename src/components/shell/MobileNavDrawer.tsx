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
  Users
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
      group: 'Field Operations',
      items: [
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
          icon: <Users className="w-4 h-4" />,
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
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over panel */}
      <div className="relative w-72 max-w-[80vw] bg-slate-950 border-r border-slate-800 text-slate-300 flex flex-col h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200">
        {/* Header */}
        <div className="h-14 border-b border-slate-800 px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <HardHat className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold text-sm tracking-wider text-white block">
                SITEPOINT
              </span>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold block">
                Enterprise ERP
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Organization Banner */}
        <div className="p-3 mx-3 mt-3 rounded-lg bg-slate-900 border border-slate-800">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="overflow-hidden flex-1">
              <p className="text-xs font-bold text-white truncate">{companyName}</p>
              <p className="text-[10px] text-slate-400 font-mono truncate">{companySlug}</p>
            </div>
          </div>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navItems.map((group) => (
            <div key={group.group} className="space-y-1">
              <h3 className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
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
                            ? 'bg-amber-500/15 text-amber-300 font-bold border-l-3 border-amber-400 shadow-2xs'
                            : 'text-slate-300 hover:text-white hover:bg-slate-900 border-l-3 border-transparent'
                        }`}
                      >
                        <span className={isActive ? 'text-amber-400' : 'text-slate-400'}>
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
        <div className="p-4 border-t border-slate-800 bg-slate-950 shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-amber-400 shrink-0">
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="overflow-hidden">
                <p className="text-xs font-bold text-white truncate">{userName}</p>
                <p className="text-[10px] text-slate-400 truncate">{roleLabel}</p>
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
            className="w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-lg bg-slate-900 hover:bg-rose-950/40 hover:text-rose-400 text-slate-300 border border-slate-800 text-xs font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
