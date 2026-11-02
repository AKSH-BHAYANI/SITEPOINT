import React, { useState, useEffect, useCallback } from 'react';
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
  Settings,
  Database,
  HardDrive,
  Camera,
  FileImage,
  RefreshCw
} from 'lucide-react';
import { AuthSessionState, UserRole } from '../types/auth.ts';
import { InvitationsManager } from './InvitationsManager.tsx';
import { SitesManager } from './SitesManager.tsx';
import { TasksManager } from './TasksManager.tsx';
import { MaterialsManager } from './MaterialsManager.tsx';
import { ResourceManager } from './resources/ResourceManager.tsx';
import { AnalyticsManager } from './analytics/AnalyticsManager.tsx';
import { DailyReportsManager } from './reports/DailyReportsManager.tsx';
import { NotificationsManager } from './notifications/NotificationsManager.tsx';
import { AppShell } from './shell/AppShell.tsx';
import { WorkspaceTab } from './shell/Sidebar.tsx';
import { PageHeader } from './shell/PageHeader.tsx';
import { Card, CardHeader, CardTitle, CardContent } from './ui/Card.tsx';
import { SiteProvider } from '../contexts/SiteContext.tsx';
import { getValidAuthToken } from '../lib/supabase.ts';

interface AuthenticatedWorkspaceProps {
  authSession: AuthSessionState;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
}

const VALID_TABS: WorkspaceTab[] = [
  'dashboard',
  'sites',
  'tasks',
  'materials',
  'resources',
  'reports',
  'analytics',
  'overview',
  'invitations',
  'notifications',
];

export const AuthenticatedWorkspace: React.FC<AuthenticatedWorkspaceProps> = ({
  authSession,
  onRefresh,
  onSignOut,
}) => {
  const [refreshing, setRefreshing] = useState(false);

  // Initialize active tab and subtab from URLSearchParams
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as WorkspaceTab | null;
      if (tabParam && VALID_TABS.includes(tabParam)) {
        return tabParam;
      }
    }
    return 'dashboard';
  });

  const [activeSubtab, setActiveSubtab] = useState<string | undefined>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('subtab') || undefined;
    }
    return undefined;
  });

  const [selectedTaskSiteId, setSelectedTaskSiteId] = useState<string | null>(null);

  // Discreet role preview for verifying Boss, PM, and SE dashboard behaviors
  const baseRole = authSession.membership?.role || 'boss';
  const [activeRoleOverride, setActiveRoleOverride] = useState<UserRole | null>(null);
  const currentRole: UserRole = activeRoleOverride || baseRole;
  const [showDevRolePicker, setShowDevRolePicker] = useState<boolean>(false);

  // Synchronize URL query parameters with activeTab & activeSubtab
  const updateUrl = useCallback((tab: WorkspaceTab, subtab?: string) => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      if (subtab) {
        params.set('subtab', subtab);
      } else {
        params.delete('subtab');
      }
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.pushState({ tab, subtab }, '', newUrl);
    }
  }, []);

  const handleSelectTab = useCallback((tab: WorkspaceTab, subtab?: string) => {
    setActiveTab(tab);
    setActiveSubtab(subtab);
    updateUrl(tab, subtab);
  }, [updateUrl]);

  const handleSubtabChange = useCallback((parentTab: WorkspaceTab, subtab: string) => {
    setActiveSubtab(subtab);
    updateUrl(parentTab, subtab);
  }, [updateUrl]);

  // Support browser back/forward buttons (popstate)
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const tabParam = params.get('tab') as WorkspaceTab | null;
        const subtabParam = params.get('subtab') || undefined;
        if (tabParam && VALID_TABS.includes(tabParam)) {
          setActiveTab(tabParam);
          setActiveSubtab(subtabParam);
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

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

  const [storageUsage, setStorageUsage] = useState<{
    companyId: string;
    totalFiles: number;
    totalSizeBytes: number;
    totalSizeFormatted: string;
    quotaBytes: number;
    quotaFormatted: string;
    percentUsed: number;
    entityBreakdown: {
      tasks: { count: number; totalSizeBytes: number };
      daily_reports: { count: number; totalSizeBytes: number };
      other: { count: number; totalSizeBytes: number };
    };
    bucketName: string;
    storageClass: string;
    encryption: string;
    supportedFormats: string[];
    maxUploadLimitBytes: number;
    maxUploadLimitFormatted: string;
  } | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);

  const fetchStorageUsage = useCallback(async () => {
    if (!isBoss) return;
    const token = await getValidAuthToken();
    if (!token) return;
    setStorageLoading(true);
    try {
      const res = await fetch('/api/evidence/usage', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const body = await res.json();
        if (body.success && body.data) {
          setStorageUsage(body.data);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch storage usage:', err);
    } finally {
      setStorageLoading(false);
    }
  }, [isBoss]);

  useEffect(() => {
    if (activeTab === 'overview' && isBoss) {
      fetchStorageUsage();
    }
  }, [activeTab, isBoss, fetchStorageUsage]);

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
        onSelectTab={handleSelectTab}
        companyName={company?.name}
        companySlug={company?.slug}
        userName={user?.fullName}
        userRole={currentRole}
        onRefreshSession={handleManualRefresh}
        refreshing={refreshing}
        onSignOut={onSignOut}
      >
        {/* 1. Overview / Executive Dashboard View */}
        {activeTab === 'dashboard' && (
          <ExecutiveDashboard
            userRole={currentRole}
            userName={user?.fullName}
            companyName={company?.name}
            onNavigateTab={(tab) => {
              if (tab === 'tasks') handleSelectTab('tasks');
              else if (tab === 'materials') handleSelectTab('materials');
              else if (tab === 'resources') handleSelectTab('resources');
              else if (tab === 'sites') handleSelectTab('sites');
              else if (tab === 'analytics') handleSelectTab('analytics');
              else if (tab === 'invitations') handleSelectTab('invitations');
            }}
            onSelectSite={(siteId) => {
              setSelectedTaskSiteId(siteId);
            }}
          />
        )}

        {/* 2. Construction Sites View */}
        {activeTab === 'sites' && (
          <SitesManager
            userRole={currentRole}
            companyName={company?.name || 'Company'}
            onViewTasks={(siteId) => {
              setSelectedTaskSiteId(siteId);
              handleSelectTab('tasks');
            }}
            onViewAnalytics={(siteId) => {
              setSelectedTaskSiteId(siteId);
              handleSelectTab('analytics');
            }}
          />
        )}

        {/* 3. Tasks Management View */}
        {activeTab === 'tasks' && (
          <TasksManager
            userRole={currentRole}
            currentUserId={user?.id}
            initialSiteId={selectedTaskSiteId}
            onNavigateSites={() => handleSelectTab('sites')}
          />
        )}

        {/* 4. Materials & Inventory (Grouped into ONE destination with 5 subtabs) */}
        {activeTab === 'materials' && (
          <MaterialsManager
            userRole={currentRole}
            currentUserId={user?.id}
            initialSiteId={selectedTaskSiteId}
            initialSubtab={activeSubtab}
            onSubtabChange={(st) => handleSubtabChange('materials', st)}
            onNavigateSites={() => handleSelectTab('sites')}
          />
        )}

        {/* 5. Workforce & Equipment (Grouped into ONE destination with 5 subtabs) */}
        {activeTab === 'resources' && (
          <ResourceManager
            userRole={currentRole}
            currentUserId={user?.id}
            initialSiteId={selectedTaskSiteId}
            initialSubtab={activeSubtab}
            onSubtabChange={(st) => handleSubtabChange('resources', st)}
            onNavigateSites={() => handleSelectTab('sites')}
            onNavigateMaterials={() => handleSelectTab('materials')}
          />
        )}

        {/* 6. Daily Reports View */}
        {activeTab === 'reports' && (
          <DailyReportsManager
            userRole={currentRole}
            userName={user?.fullName}
            initialSiteId={selectedTaskSiteId}
            onNavigateTab={(tab) => handleSelectTab(tab as WorkspaceTab)}
          />
        )}

        {/* 7. Site & Company Performance Analytics */}
        {activeTab === 'analytics' && (
          <AnalyticsManager
            userRole={currentRole}
            initialSiteId={selectedTaskSiteId}
            onNavigateTab={(tab) => {
              if (tab === 'tasks') handleSelectTab('tasks');
              else if (tab === 'materials') handleSelectTab('materials');
              else if (tab === 'resources') handleSelectTab('resources');
              else if (tab === 'sites') handleSelectTab('sites');
            }}
          />
        )}

        {/* 8. Company Governance & Workspace Security View */}
        {activeTab === 'overview' && (
          <div className="space-y-6 font-sans">
            <PageHeader
              title="Company & Security Governance"
              description="Active tenant profile, cryptographic session credentials, and multi-tenant row-level security controls."
              badge={
                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8] text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#5D6B6B]" />
                  <span>Live Tenant Enforced</span>
                </span>
              }
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Identity & Company Card */}
              <div className="rounded-2xl bg-white border border-[#D5E5E5] p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#E5EDED]">
                  <div className="flex items-center space-x-2.5">
                    <img
                      src="/assets/logos/sitepoint-circular.png"
                      alt="SITEPOINT"
                      className="w-8 h-8 object-contain rounded-full shrink-0 shadow-2xs"
                    />
                    <div>
                      <h3 className="text-sm font-extrabold text-[#2C3636]">Active Identity & Tenant</h3>
                      <p className="text-xs text-[#5D6B6B]">Authenticated crew profile and company binding</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                    {currentRole.replace('_', ' ').toUpperCase()}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-[#F1F7F7] rounded-xl p-3 border border-[#D5E5E5]">
                      <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                        Company Name
                      </span>
                      <span className="font-bold text-[#2C3636] text-xs sm:text-sm truncate block mt-0.5">
                        {company?.name || 'Sarjan Construction'}
                      </span>
                    </div>

                    <div className="bg-[#F1F7F7] rounded-xl p-3 border border-[#D5E5E5]">
                      <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                        Organization Slug
                      </span>
                      <span className="font-mono text-[#5D6B6B] bg-white px-2 py-0.5 rounded-md border border-[#D5E5E5] text-xs font-bold inline-block mt-0.5">
                        {company?.slug || 'sarjan'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-[#F1F7F7] rounded-xl p-3 border border-[#D5E5E5]">
                      <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                        Full Name
                      </span>
                      <span className="font-bold text-[#2C3636] text-xs sm:text-sm truncate block mt-0.5">
                        {user?.fullName || 'Kishore Bhayani'}
                      </span>
                    </div>

                    <div className="bg-[#F1F7F7] rounded-xl p-3 border border-[#D5E5E5]">
                      <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                        Membership Status
                      </span>
                      <span className="font-bold text-[#2C3636] text-xs inline-flex items-center space-x-1.5 mt-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0" />
                        <span className="capitalize">{authSession.membership?.status || 'Active'}</span>
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#F1F7F7] rounded-xl p-3 border border-[#D5E5E5]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                        Synthetic Login Identifier
                      </span>
                      <span className="text-[10px] text-[#5D6B6B] font-mono">system-assigned</span>
                    </div>
                    <span className="font-mono text-[#2C3636] bg-white px-2.5 py-1.5 rounded-lg border border-[#D5E5E5] text-xs block break-all select-all shadow-2xs font-semibold">
                      {user?.loginIdentifier || 'boss-kishore@sarjan.sitepoint.internal'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Security Architecture Card */}
              <div className="rounded-2xl bg-white border border-[#D5E5E5] p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#E5EDED]">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#2C3636]">Multi-Tenant Security Architecture</h3>
                      <p className="text-xs text-[#5D6B6B]">PostgreSQL row-level isolation & cryptographic constraints</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                    ENFORCED
                  </span>
                </div>

                <div className="space-y-2.5 text-xs text-[#5D6B6B]">
                  <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                    <CheckCircle2 className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#2C3636] block text-xs">Single-Active-Boss Constraint</span>
                      <p className="text-[11px] text-[#5D6B6B] leading-snug mt-0.5">
                        PostgreSQL partial unique index guarantees strictly one active executive per organization.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                    <KeyRound className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#2C3636] block text-xs">Cryptographic Single-Use Invitations</span>
                      <p className="text-[11px] text-[#5D6B6B] leading-snug mt-0.5">
                        256-bit CSPRNG tokens with SHA-256 digest hashing for secure crew onboarding.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                    <Lock className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#2C3636] block text-xs">Row-Level Security & Role Escalation Barriers</span>
                      <p className="text-[11px] text-[#5D6B6B] leading-snug mt-0.5">
                        Strict tenant scoping on all tables; membership creation limited to non-boss operational roles.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                    <FileCheck2 className="w-4 h-4 text-[#5D6B6B] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#2C3636] block text-xs">Atomic Concurrency & Task Evidence</span>
                      <p className="text-[11px] text-[#5D6B6B] leading-snug mt-0.5">
                        State transitions enforced by atomic database functions, optimistic locking, and signed photo verification.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cloudflare R2 Storage & Quotas Card */}
            <div className="rounded-2xl bg-white border border-[#D5E5E5] p-5 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#E5EDED] gap-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-sm font-extrabold text-[#2C3636]">Cloudflare R2 Evidence Vault</h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                        EVIDENCE_BUCKET
                      </span>
                    </div>
                    <p className="text-xs text-[#5D6B6B]">Private multi-tenant S3-compatible storage with zero egress fees</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={fetchStorageUsage}
                    disabled={storageLoading}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-[#D5E5E5] bg-[#F1F7F7] hover:bg-[#E8F4F4] text-[#5D6B6B] text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    title="Refresh storage metrics"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${storageLoading ? 'animate-spin' : ''}`} />
                    <span>{storageLoading ? 'Refreshing...' : 'Refresh Quota'}</span>
                  </button>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#E8F4F4] text-[#5D6B6B] border border-[#B0D7D8]">
                    AES-256 ENCRYPTED
                  </span>
                </div>
              </div>

              {/* Top 4 Storage Metric Tiles */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                  <div className="flex items-center justify-between text-[#5D6B6B] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Total Evidence</span>
                    <FileImage className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-black text-[#2C3636]">
                    {storageUsage ? storageUsage.totalFiles : '—'}
                  </div>
                  <span className="text-[10px] text-[#5D6B6B]">Signed photos staged</span>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                  <div className="flex items-center justify-between text-[#5D6B6B] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Storage Consumed</span>
                    <HardDrive className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-black text-[#2C3636]">
                    {storageUsage ? storageUsage.totalSizeFormatted : '—'}
                  </div>
                  <span className="text-[10px] text-[#5D6B6B]">Zero egress cost</span>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                  <div className="flex items-center justify-between text-[#5D6B6B] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Account Quota</span>
                    <Database className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-black text-[#2C3636]">
                    {storageUsage ? storageUsage.quotaFormatted : '50.00 GB'}
                  </div>
                  <span className="text-[10px] text-[#5D6B6B]">Tier 1 storage allocation</span>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5]">
                  <div className="flex items-center justify-between text-[#5D6B6B] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Upload Cap</span>
                    <Camera className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-black text-[#2C3636]">
                    {storageUsage ? storageUsage.maxUploadLimitFormatted : '10.00 MB'}
                  </div>
                  <span className="text-[10px] text-[#5D6B6B]">Per-photo ceiling</span>
                </div>
              </div>

              {/* Quota Progress Bar */}
              <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#2C3636]">Capacity Utilization</span>
                  <span className="text-[#5D6B6B] font-mono">
                    {storageUsage ? `${storageUsage.percentUsed}%` : '0.00%'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#E5EDED] overflow-hidden">
                  <div
                    className="h-full bg-[#5D6B6B] rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(storageUsage?.percentUsed || 1, 1)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#5D6B6B]">
                  <span>Bucket: <strong className="text-[#2C3636]">sitepoint-evidence</strong></span>
                  <span>Isolation: <strong className="text-[#2C3636]">Tenant Scoped Object Prefix</strong></span>
                </div>
              </div>

              {/* Sub-grid: Evidence Breakdown & Storage Security Rules */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Entity Breakdown */}
                <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-2.5">
                  <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                    Storage Allocation by Operation
                  </span>
                  
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#D5E5E5] text-xs">
                    <div className="flex items-center space-x-2">
                      <FileCheck2 className="w-4 h-4 text-[#5D6B6B]" />
                      <span className="font-bold text-[#2C3636]">Task Completion Proofs</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-[#2C3636]">
                        {storageUsage?.entityBreakdown.tasks.count ?? 0} photos
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#D5E5E5] text-xs">
                    <div className="flex items-center space-x-2">
                      <Camera className="w-4 h-4 text-[#5D6B6B]" />
                      <span className="font-bold text-[#2C3636]">Daily Field Reports</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-[#2C3636]">
                        {storageUsage?.entityBreakdown.daily_reports.count ?? 0} photos
                      </span>
                    </div>
                  </div>
                </div>

                {/* Storage Security Architecture Rules */}
                <div className="p-3.5 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] space-y-2 text-xs text-[#5D6B6B]">
                  <span className="text-[#5D6B6B] text-[10px] font-bold uppercase tracking-wider block">
                    Locked Storage Security Policy
                  </span>
                  
                  <div className="space-y-1.5 text-[11px] leading-snug">
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0 mt-0.5" />
                      <span><strong>Private Bucket:</strong> No public access or URLs. Media served via authenticated Cloudflare Functions streaming.</span>
                    </div>
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0 mt-0.5" />
                      <span><strong>Role Barriers:</strong> Boss has exclusive view/stream/download rights. PM & SE have blind write-only upload.</span>
                    </div>
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0 mt-0.5" />
                      <span><strong>Binary Magic Bytes:</strong> JPEG, PNG, and WebP signatures checked; spoofed extensions rejected.</span>
                    </div>
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0 mt-0.5" />
                      <span><strong>Zero-Leak Rollback:</strong> Database insertion failure triggers automatic deletion of newly written R2 objects.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 9. Users / Team Invitations View (Boss Only) */}
        {isBoss && activeTab === 'invitations' && (
          <InvitationsManager
            companySlug={company?.slug || 'company'}
          />
        )}

        {/* 10. Persistent Notifications View */}
        {activeTab === 'notifications' && (
          <NotificationsManager
            onNavigateTab={(tab, targetRoute) => {
              handleSelectTab(tab);
            }}
          />
        )}

        {/* Floating Developer Preview Control in Pastel Palette */}
        <div className="fixed bottom-4 right-4 z-40 font-sans">
          {showDevRolePicker ? (
            <div className="bg-white border border-[#D5E5E5] rounded-2xl p-3 shadow-xl flex flex-col gap-2 text-xs animate-in fade-in slide-in-from-bottom-2">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#E5EDED] px-1">
                <span className="text-[10px] font-bold text-[#5D6B6B] uppercase tracking-wider">Role Preview (Dev)</span>
                <button
                  onClick={() => setShowDevRolePicker(false)}
                  className="text-[#5D6B6B] hover:text-[#2C3636] p-0.5 cursor-pointer"
                  title="Close role switcher"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center space-x-1.5">
                <button
                  onClick={() => setActiveRoleOverride('boss')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    currentRole === 'boss'
                      ? 'bg-[#5D6B6B] text-white font-bold shadow-2xs'
                      : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
                  }`}
                >
                  Boss
                </button>
                <button
                  onClick={() => setActiveRoleOverride('project_manager')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    currentRole === 'project_manager'
                      ? 'bg-[#5D6B6B] text-white font-bold shadow-2xs'
                      : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
                  }`}
                >
                  PM
                </button>
                <button
                  onClick={() => setActiveRoleOverride('site_engineer')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    currentRole === 'site_engineer'
                      ? 'bg-[#5D6B6B] text-white font-bold shadow-2xs'
                      : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
                  }`}
                >
                  SE
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowDevRolePicker(true)}
              className="px-3 py-2 rounded-xl bg-white hover:bg-[#F1F7F7] border border-[#D5E5E5] text-[#5D6B6B] hover:text-[#2C3636] text-xs font-semibold shadow-md flex items-center space-x-1.5 transition-all cursor-pointer"
              title="Switch role perspective for preview"
            >
              <Settings className="w-3.5 h-3.5 text-[#5D6B6B]" />
              <span>Preview: <strong className="capitalize text-[#2C3636]">{currentRole.replace('_', ' ')}</strong></span>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </AppShell>
    </SiteProvider>
  );
};
