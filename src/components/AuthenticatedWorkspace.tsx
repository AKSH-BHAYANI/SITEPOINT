import React, { useState } from 'react';
import { ExecutiveDashboard } from './dashboard/ExecutiveDashboard.tsx';
import { 
  Building2, 
  ShieldCheck, 
  User, 
  CheckCircle2, 
  Lock,
  KeyRound,
  FileCheck2,
  HardHat,
  Briefcase,
  Users,
  ChevronDown,
  ChevronUp,
  Settings
} from 'lucide-react';
import { AuthSessionState, UserRole } from '../types/auth.ts';
import { InvitationsManager } from './InvitationsManager.tsx';
import { SitesManager } from './SitesManager.tsx';
import { TasksManager } from './TasksManager.tsx';
import { MaterialsManager } from './MaterialsManager.tsx';
import { ResourceManager } from './resources/ResourceManager.tsx';
import { AnalyticsManager } from './analytics/AnalyticsManager.tsx';
import { AppShell } from './shell/AppShell.tsx';
import { WorkspaceTab } from './shell/Sidebar.tsx';
import { PageHeader } from './shell/PageHeader.tsx';
import { Card, CardHeader, CardTitle, CardContent } from './ui/Card.tsx';
import { Badge } from './ui/Badge.tsx';
import { SiteProvider } from '../contexts/SiteContext.tsx';

interface AuthenticatedWorkspaceProps {
  authSession: AuthSessionState;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
}

export const AuthenticatedWorkspace: React.FC<AuthenticatedWorkspaceProps> = ({
  authSession,
  onRefresh,
  onSignOut,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [selectedTaskSiteId, setSelectedTaskSiteId] = useState<string | null>(null);

  // Discreet role preview for verifying Boss, PM, and SE dashboard behaviors
  const baseRole = authSession.membership?.role || 'boss';
  const [activeRoleOverride, setActiveRoleOverride] = useState<UserRole | null>(null);
  const currentRole: UserRole = activeRoleOverride || baseRole;
  const [showDevRolePicker, setShowDevRolePicker] = useState<boolean>(false);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const company = authSession.membership?.company;
  const user = authSession.user;
  const isBoss = currentRole === 'boss';

  const roleTitle = currentRole === 'boss' 
    ? 'Company Boss (Executive Oversight)' 
    : currentRole === 'project_manager' 
    ? 'Project Manager (Coordination)' 
    : 'Site Engineer (Field Execution)';

  const roleBadgeVariant: 'amber' | 'sky' | 'emerald' =
    currentRole === 'boss'
      ? 'amber'
      : currentRole === 'project_manager'
      ? 'sky'
      : 'emerald';

  return (
    <SiteProvider
      userRole={currentRole}
      companyId={company?.id}
      userId={user?.id}
    >
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        companyName={company?.name}
        companySlug={company?.slug}
        userName={user?.fullName}
        userRole={currentRole}
        onRefreshSession={handleManualRefresh}
        refreshing={refreshing}
        onSignOut={onSignOut}
      >
        {/* 0. Executive & Operational Dashboard View */}
        {activeTab === 'dashboard' && (
          <ExecutiveDashboard
            userRole={currentRole}
            userName={user?.fullName}
            companyName={company?.name}
            onNavigateTab={(tab) => {
              if (tab === 'tasks') setActiveTab('tasks');
              else if (tab === 'materials') setActiveTab('materials');
              else if (tab === 'resources') setActiveTab('resources');
              else if (tab === 'sites') setActiveTab('sites');
              else if (tab === 'analytics') setActiveTab('analytics');
              else if (tab === 'invitations') setActiveTab('invitations');
            }}
            onSelectSite={(siteId) => {
              setSelectedTaskSiteId(siteId);
            }}
          />
        )}

        {/* 1. Tasks Management View */}
        {activeTab === 'tasks' && (
          <TasksManager
            userRole={currentRole}
            currentUserId={user?.id}
            initialSiteId={selectedTaskSiteId}
            onNavigateSites={() => setActiveTab('sites')}
          />
        )}

        {/* 2. Construction Sites View */}
        {activeTab === 'sites' && (
          <SitesManager
            userRole={currentRole}
            companyName={company?.name || 'Company'}
            onViewTasks={(siteId) => {
              setSelectedTaskSiteId(siteId);
              setActiveTab('tasks');
            }}
            onViewAnalytics={(siteId) => {
              setSelectedTaskSiteId(siteId);
              setActiveTab('analytics');
            }}
          />
        )}

        {/* 3. Materials & Inventory View */}
        {activeTab === 'materials' && (
          <MaterialsManager
            userRole={currentRole}
            currentUserId={user?.id}
            initialSiteId={selectedTaskSiteId}
            onNavigateSites={() => setActiveTab('sites')}
          />
        )}

        {/* 4. Workforce, Attendance & Equipment View */}
        {activeTab === 'resources' && (
          <ResourceManager
            userRole={currentRole}
            currentUserId={user?.id}
            initialSiteId={selectedTaskSiteId}
            onNavigateSites={() => setActiveTab('sites')}
            onNavigateMaterials={() => setActiveTab('materials')}
          />
        )}

        {/* 5. Site & Company Performance Analytics */}
        {activeTab === 'analytics' && (
          <AnalyticsManager
            userRole={currentRole}
            initialSiteId={selectedTaskSiteId}
            onNavigateTab={(tab) => {
              if (tab === 'tasks') setActiveTab('tasks');
              else if (tab === 'materials') setActiveTab('materials');
              else if (tab === 'resources') setActiveTab('resources');
              else if (tab === 'sites') setActiveTab('sites');
            }}
          />
        )}

        {/* 6. Team Invitations View (Boss Only) */}
        {isBoss && activeTab === 'invitations' && (
          <InvitationsManager
            companySlug={company?.slug || 'company'}
          />
        )}

        {/* 6. Workspace & Security Overview View */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            <PageHeader
              title="Workspace & Security Governance"
              description="Active tenant profile, cryptographic session credentials, and multi-tenant security controls."
              badge={
                <Badge variant="emerald" size="sm" dot>
                  Live Session Verified
                </Badge>
              }
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Identity & Company Card */}
              <Card>
                <CardHeader className="pb-3 border-b border-[#8CA98C]/20 bg-[#182319]">
                  <div className="flex items-center space-x-2">
                    <div className="w-7 h-7 rounded-lg bg-[#3E5A3F] border border-[#8CA98C]/30 flex items-center justify-center text-[#D9C7A3]">
                      <User className="w-4 h-4" />
                    </div>
                    <div>
                      <CardTitle>Active Identity & Tenant</CardTitle>
                      <p className="text-xs text-[#8CA98C]">Authenticated user profile and company binding</p>
                    </div>
                  </div>
                  <Badge variant={roleBadgeVariant} size="sm">
                    {currentRole.replace('_', ' ').toUpperCase()}
                  </Badge>
                </CardHeader>
                <CardContent className="pt-4 space-y-3.5 bg-[#1F2A1F]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="bg-[#162017] rounded-lg p-2.5 border border-[#8CA98C]/20">
                      <span className="text-[#8CA98C] text-[10px] font-semibold uppercase tracking-wider block">
                        Company Name
                      </span>
                      <span className="font-semibold text-[#F5F2EB] text-xs sm:text-sm truncate block mt-0.5">
                        {company?.name || 'Timberline Civil Works'}
                      </span>
                    </div>

                    <div className="bg-[#162017] rounded-lg p-2.5 border border-[#8CA98C]/20">
                      <span className="text-[#8CA98C] text-[10px] font-semibold uppercase tracking-wider block">
                        Organization Slug
                      </span>
                      <span className="font-mono text-[#D9C7A3] bg-[#3E5A3F]/50 px-1.5 py-0.5 rounded border border-[#B08D57]/30 text-xs font-semibold inline-block mt-0.5">
                        {company?.slug || 'timberline'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="bg-[#162017] rounded-lg p-2.5 border border-[#8CA98C]/20">
                      <span className="text-[#8CA98C] text-[10px] font-semibold uppercase tracking-wider block">
                        Full Name
                      </span>
                      <span className="font-semibold text-[#F5F2EB] text-xs sm:text-sm truncate block mt-0.5">
                        {user?.fullName || 'Arthur Vance'}
                      </span>
                    </div>

                    <div className="bg-[#162017] rounded-lg p-2.5 border border-[#8CA98C]/20">
                      <span className="text-[#8CA98C] text-[10px] font-semibold uppercase tracking-wider block">
                        Membership Status
                      </span>
                      <span className="font-semibold text-[#A3D9A5] text-xs inline-flex items-center space-x-1.5 mt-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#A3D9A5] shrink-0" />
                        <span className="capitalize">{authSession.membership?.status || 'Active'}</span>
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#162017] rounded-lg p-2.5 border border-[#8CA98C]/20">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[#8CA98C] text-[10px] font-semibold uppercase tracking-wider block">
                        Synthetic Login Identifier
                      </span>
                      <span className="text-[10px] text-[#8CA98C] font-mono">system-assigned</span>
                    </div>
                    <span className="font-mono text-[#F5F2EB] bg-[#101711] px-2 py-1 rounded border border-[#8CA98C]/30 text-xs block break-all select-all shadow-2xs">
                      {user?.loginIdentifier || 'boss-arthur@timberline.sitepoint.internal'}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Security Architecture Card */}
              <Card>
                <CardHeader className="pb-3 border-b border-[#8CA98C]/20 bg-[#182319]">
                  <div className="flex items-center space-x-2">
                    <div className="w-7 h-7 rounded-lg bg-[#3E5A3F] border border-[#8CA98C]/30 flex items-center justify-center text-[#D9C7A3]">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <CardTitle>Multi-Tenant Security Controls</CardTitle>
                      <p className="text-xs text-[#8CA98C]">PostgreSQL row-level isolation & cryptographic constraints</p>
                    </div>
                  </div>
                  <Badge variant="emerald" size="sm">
                    Enforced
                  </Badge>
                </CardHeader>
                <CardContent className="pt-4 space-y-2.5 text-xs text-[#C9D6C9] bg-[#1F2A1F]">
                  <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-[#162017] border border-[#8CA98C]/20">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#A3D9A5] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F5F2EB] block text-xs">Single-Active-Boss Constraint</span>
                      <p className="text-[11px] text-[#8CA98C] leading-snug">
                        PostgreSQL partial unique index guarantees strictly one active executive per organization.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-[#162017] border border-[#8CA98C]/20">
                    <KeyRound className="w-3.5 h-3.5 text-[#B08D57] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F5F2EB] block text-xs">Cryptographic Single-Use Invitations</span>
                      <p className="text-[11px] text-[#8CA98C] leading-snug">
                        256-bit CSPRNG tokens with SHA-256 digest hashing for secure crew onboarding.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-[#162017] border border-[#8CA98C]/20">
                    <Lock className="w-3.5 h-3.5 text-[#D9C7A3] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F5F2EB] block text-xs">Row-Level Security & Role Escalation Barriers</span>
                      <p className="text-[11px] text-[#8CA98C] leading-snug">
                        Strict tenant scoping on all tables; membership creation limited to non-boss operational roles.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-[#162017] border border-[#8CA98C]/20">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#8CA98C] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F5F2EB] block text-xs">Atomic Concurrency & Task Evidence</span>
                      <p className="text-[11px] text-[#8CA98C] leading-snug">
                        State transitions enforced by atomic database functions, optimistic locking, and signed photo verification.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Floating Developer Preview Control (Collapsible, unpolluted production UI) */}
        <div className="fixed bottom-4 right-4 z-40">
          {showDevRolePicker ? (
            <div className="bg-[#111613] border border-[#8CA98C]/30 rounded-xl p-2.5 shadow-2xl flex flex-col gap-1.5 text-xs animate-in fade-in slide-in-from-bottom-2">
              <div className="flex items-center justify-between pb-1 border-b border-[#8CA98C]/15 px-1">
                <span className="text-[10px] font-bold text-[#8CA98C] uppercase tracking-wider">Role Preview (Dev)</span>
                <button
                  onClick={() => setShowDevRolePicker(false)}
                  className="text-[#8CA98C] hover:text-[#F5F2EB] p-0.5 cursor-pointer"
                  title="Close role switcher"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center space-x-1">
                <button
                  onClick={() => setActiveRoleOverride('boss')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    currentRole === 'boss'
                      ? 'bg-[#B08D57] text-[#0B0F0D] font-bold shadow-xs'
                      : 'text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#182319]'
                  }`}
                >
                  Boss
                </button>
                <button
                  onClick={() => setActiveRoleOverride('project_manager')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    currentRole === 'project_manager'
                      ? 'bg-[#3E5A3F] text-[#F5F2EB] font-bold shadow-xs'
                      : 'text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#182319]'
                  }`}
                >
                  PM
                </button>
                <button
                  onClick={() => setActiveRoleOverride('site_engineer')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    currentRole === 'site_engineer'
                      ? 'bg-[#243625] text-[#A3D9A5] font-bold shadow-xs'
                      : 'text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#182319]'
                  }`}
                >
                  SE
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowDevRolePicker(true)}
              className="px-2.5 py-1.5 rounded-lg bg-[#111613]/90 hover:bg-[#182319] border border-[#8CA98C]/25 text-[#8CA98C] hover:text-[#D9C7A3] text-[11px] font-semibold shadow-lg backdrop-blur-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              title="Switch role perspective for preview"
            >
              <Settings className="w-3 h-3 text-[#B08D57]" />
              <span>Preview: <strong className="capitalize text-[#F5F2EB]">{currentRole.replace('_', ' ')}</strong></span>
              <ChevronUp className="w-3 h-3" />
            </button>
          )}
        </div>
      </AppShell>
    </SiteProvider>
  );
};
