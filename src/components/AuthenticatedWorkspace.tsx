import React, { useState } from 'react';
import { 
  Building2, 
  ShieldCheck, 
  User, 
  CheckCircle2, 
  Lock,
  KeyRound,
  FileCheck2
} from 'lucide-react';
import { AuthSessionState } from '../types/auth.ts';
import { InvitationsManager } from './InvitationsManager.tsx';
import { SitesManager } from './SitesManager.tsx';
import { TasksManager } from './TasksManager.tsx';
import { MaterialsManager } from './MaterialsManager.tsx';
import { ResourceManager } from './resources/ResourceManager.tsx';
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
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tasks');
  const [selectedTaskSiteId, setSelectedTaskSiteId] = useState<string | null>(null);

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
  const role = authSession.membership?.role;
  const isBoss = role === 'boss';

  const roleTitle = role === 'boss' 
    ? 'Company Executive' 
    : role === 'project_manager' 
    ? 'Project Manager' 
    : 'Site Engineer';

  const roleBadgeVariant: 'amber' | 'sky' | 'emerald' =
    role === 'boss'
      ? 'amber'
      : role === 'project_manager'
      ? 'sky'
      : 'emerald';

  return (
    <SiteProvider
      userRole={role}
      companyId={company?.id}
      userId={user?.id}
    >
      <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      companyName={company?.name}
      companySlug={company?.slug}
      userName={user?.fullName}
      userRole={role}
      onRefreshSession={handleManualRefresh}
      refreshing={refreshing}
      onSignOut={onSignOut}
    >
      {/* 1. Tasks Management View */}
      {activeTab === 'tasks' && (
        <TasksManager
          userRole={role}
          currentUserId={user?.id}
          initialSiteId={selectedTaskSiteId}
          onNavigateSites={() => setActiveTab('sites')}
        />
      )}

      {/* 2. Construction Sites View */}
      {activeTab === 'sites' && (
        <SitesManager
          userRole={role}
          companyName={company?.name || 'Company'}
          onViewTasks={(siteId) => {
            setSelectedTaskSiteId(siteId);
            setActiveTab('tasks');
          }}
        />
      )}

      {/* 3. Materials & Inventory View */}
      {activeTab === 'materials' && (
        <MaterialsManager
          userRole={role}
          currentUserId={user?.id}
          initialSiteId={selectedTaskSiteId}
          onNavigateSites={() => setActiveTab('sites')}
        />
      )}

      {/* 4. Workforce, Attendance & Equipment View */}
      {activeTab === 'resources' && (
        <ResourceManager
          userRole={role}
          currentUserId={user?.id}
          initialSiteId={selectedTaskSiteId}
          onNavigateSites={() => setActiveTab('sites')}
          onNavigateMaterials={() => setActiveTab('materials')}
        />
      )}

      {/* 5. Team Invitations View (Boss Only) */}
      {isBoss && activeTab === 'invitations' && (
        <InvitationsManager
          companySlug={company?.slug || 'company'}
        />
      )}

      {/* 5. Workspace & Security Overview View */}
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
              <CardHeader className="pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <CardTitle>Active Identity & Tenant</CardTitle>
                    <p className="text-xs text-slate-500">Authenticated user profile and company binding</p>
                  </div>
                </div>
                <Badge variant={roleBadgeVariant} size="sm">
                  {roleTitle}
                </Badge>
              </CardHeader>
              <CardContent className="pt-4 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="bg-slate-50/70 rounded-lg p-2.5 border border-slate-100">
                    <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider block">
                      Company Name
                    </span>
                    <span className="font-semibold text-slate-900 text-xs sm:text-sm truncate block mt-0.5">
                      {company?.name || 'Unknown Company'}
                    </span>
                  </div>

                  <div className="bg-slate-50/70 rounded-lg p-2.5 border border-slate-100">
                    <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider block">
                      Organization Slug
                    </span>
                    <span className="font-mono text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 text-xs font-semibold inline-block mt-0.5">
                      {company?.slug || 'unknown'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="bg-slate-50/70 rounded-lg p-2.5 border border-slate-100">
                    <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider block">
                      Full Name
                    </span>
                    <span className="font-semibold text-slate-900 text-xs sm:text-sm truncate block mt-0.5">
                      {user?.fullName}
                    </span>
                  </div>

                  <div className="bg-slate-50/70 rounded-lg p-2.5 border border-slate-100">
                    <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider block">
                      Membership Status
                    </span>
                    <span className="font-semibold text-emerald-700 text-xs inline-flex items-center space-x-1.5 mt-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="capitalize">{authSession.membership?.status || 'Active'}</span>
                    </span>
                  </div>
                </div>

                <div className="bg-slate-50/70 rounded-lg p-2.5 border border-slate-100">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider block">
                      Synthetic Login Identifier
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">system-assigned</span>
                  </div>
                  <span className="font-mono text-slate-800 bg-white px-2 py-1 rounded border border-slate-200 text-xs block break-all select-all shadow-2xs">
                    {user?.loginIdentifier}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Security Architecture Card */}
            <Card>
              <CardHeader className="pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <CardTitle>Multi-Tenant Security Controls</CardTitle>
                    <p className="text-xs text-slate-500">PostgreSQL row-level isolation & cryptographic constraints</p>
                  </div>
                </div>
                <Badge variant="emerald" size="sm">
                  Enforced
                </Badge>
              </CardHeader>
              <CardContent className="pt-4 space-y-2.5 text-xs text-slate-600">
                <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-slate-50/50 border border-slate-100/80">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block text-xs">Single-Active-Boss Constraint</span>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      PostgreSQL partial unique index guarantees strictly one active executive per organization.
                    </p>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-slate-50/50 border border-slate-100/80">
                  <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block text-xs">Cryptographic Single-Use Invitations</span>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      256-bit CSPRNG tokens with SHA-256 digest hashing for secure crew onboarding.
                    </p>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-slate-50/50 border border-slate-100/80">
                  <Lock className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block text-xs">Row-Level Security & Role Escalation Barriers</span>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Strict tenant scoping on all tables; membership creation limited to non-boss operational roles.
                    </p>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5 p-2 rounded-lg bg-slate-50/50 border border-slate-100/80">
                  <FileCheck2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block text-xs">Atomic Concurrency & Task Evidence</span>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      State transitions enforced by atomic database functions, optimistic locking, and signed photo verification.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  </SiteProvider>
);
};
