import React from 'react';
import { 
  HardHat, 
  ClipboardList, 
  Building, 
  UserPlus, 
  ShieldCheck, 
  ChevronLeft, 
  ChevronRight,
  LogOut,
  Building2,
  KeyRound,
  Shield,
  Boxes,
  Users
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Badge } from '../ui/Badge.tsx';

export type WorkspaceTab = 'tasks' | 'sites' | 'materials' | 'resources' | 'invitations' | 'overview';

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

  // Navigation items grouped by domain
  const navGroups = [
    {
      title: 'Field Operations',
      items: [
        {
          id: 'tasks' as WorkspaceTab,
          label: 'Task Management',
          shortLabel: 'Tasks',
          icon: <ClipboardList className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'sites' as WorkspaceTab,
          label: 'Construction Sites',
          shortLabel: 'Sites',
          icon: <Building className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'materials' as WorkspaceTab,
          label: 'Materials & Inventory',
          shortLabel: 'Materials',
          icon: <Boxes className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'resources' as WorkspaceTab,
          label: 'Workforce & Equipment',
          shortLabel: 'Resources',
          icon: <Users className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    ...(isBoss
      ? [
          {
            title: 'Administration',
            items: [
              {
                id: 'invitations' as WorkspaceTab,
                label: 'Team Invitations',
                shortLabel: 'Invites',
                icon: <UserPlus className="w-4 h-4 shrink-0" />,
              },
            ],
          },
        ]
      : []),
    {
      title: 'Governance',
      items: [
        {
          id: 'overview' as WorkspaceTab,
          label: 'Workspace & Security',
          shortLabel: 'Security',
          icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
        },
      ],
    },
  ];

  return (
    <aside
      className={`hidden lg:flex flex-col bg-slate-950 border-r border-slate-800 text-slate-300 transition-all duration-200 select-none shrink-0 ${
        collapsed ? 'w-18' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div className="h-14 border-b border-slate-800/80 px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3 overflow-hidden">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <HardHat className="w-4 h-4" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden">
              <span className="font-extrabold text-sm tracking-wider text-white block truncate">
                SITEPOINT
              </span>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold block truncate">
                Construction ERP
              </span>
            </div>
          )}
        </div>

        {/* Desktop Collapse Toggle */}
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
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

      {/* Organization Badge Card */}
      {!collapsed ? (
        <div className="p-3 mx-3 mt-3 rounded-lg bg-slate-900/80 border border-slate-800/80">
          <div className="flex items-center space-x-2 text-xs">
            <Building2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <div className="overflow-hidden flex-1">
              <p className="font-semibold text-slate-200 truncate">{companyName}</p>
              <p className="text-[10px] text-slate-400 font-mono truncate">{companySlug}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-2 mx-auto mt-2 text-center" title={`${companyName} (${companySlug})`}>
          <div className="w-7 h-7 rounded-md bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-400 mx-auto">
            <Building2 className="w-3.5 h-3.5" />
          </div>
        </div>
      )}

      {/* Navigation Groups */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            {!collapsed && (
              <h3 className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider select-none mb-1.5">
                {group.title}
              </h3>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => onSelectTab(item.id)}
                      className={`w-full flex items-center rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        collapsed
                          ? 'justify-center p-2.5'
                          : 'space-x-2.5 px-3 py-2'
                      } ${
                        isActive
                          ? 'bg-amber-500/15 text-amber-300 font-bold border-l-3 border-amber-400 shadow-2xs'
                          : 'text-slate-300 hover:text-white hover:bg-slate-900 border-l-3 border-transparent'
                      }`}
                      title={collapsed ? item.label : undefined}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <span className={isActive ? 'text-amber-400' : 'text-slate-400'}>
                        {item.icon}
                      </span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* User Identity & Sign Out Footer */}
      <div className="p-3 border-t border-slate-800/80 bg-slate-950 shrink-0">
        {!collapsed ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 overflow-hidden">
                <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-amber-400 shrink-0">
                  {userName.charAt(0).toUpperCase()}
                </div>
                <div className="overflow-hidden">
                  <p className="text-xs font-semibold text-white truncate">{userName}</p>
                  <p className="text-[10px] text-slate-400 capitalize truncate">{userRole.replace('_', ' ')}</p>
                </div>
              </div>

              <Badge variant={roleBadgeVariant} size="sm">
                {roleLabel}
              </Badge>
            </div>

            <button
              onClick={onSignOut}
              className="w-full flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 hover:text-rose-400 text-slate-300 border border-slate-800 text-xs font-medium transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center space-y-2">
            <div
              className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-amber-400 cursor-default"
              title={`${userName} (${roleLabel})`}
            >
              {userName.charAt(0).toUpperCase()}
            </div>
            <button
              onClick={onSignOut}
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-900 transition-colors cursor-pointer"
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
