import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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

  // Authenticated user role strictly derived from verified session membership
  const currentRole: UserRole = authSession.membership?.role || 'site_engineer';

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
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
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
              else if (tab === 'reports') handleSelectTab('reports');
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
                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA] text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>Live Tenant Enforced</span>
                </span>
              }
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Identity & Company Card */}
              <div className="rounded-lg bg-white border border-[#EAECEF] p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF]">
                  <div className="flex items-center space-x-2.5">
                    <img
                      src="/assets/logos/sitepoint-circular.png?v=2"
                      alt="SITEPOINT"
                      className="w-8 h-8 object-contain rounded-full shrink-0 shadow-2xs"
                    />
                    <div>
                      <h3 className="text-sm font-extrabold text-[#111827]">Active Identity & Tenant</h3>
                      <p className="text-xs text-[#6B7280]">Authenticated crew profile and company binding</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA]">
                    {currentRole.replace('_', ' ').toUpperCase()}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-[#F6F7F9] rounded-lg p-3 border border-[#EAECEF]">
                      <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                        Company Name
                      </span>
                      <span className="font-bold text-[#111827] text-xs sm:text-sm truncate block mt-0.5">
                        {company?.name || 'Sarjan Construction'}
                      </span>
                    </div>

                    <div className="bg-[#F6F7F9] rounded-lg p-3 border border-[#EAECEF]">
                      <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                        Organization Slug
                      </span>
                      <span className="font-mono text-[#6B7280] bg-white px-2 py-0.5 rounded-md border border-[#EAECEF] text-xs font-bold inline-block mt-0.5">
                        {company?.slug || 'sarjan'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-[#F6F7F9] rounded-lg p-3 border border-[#EAECEF]">
                      <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                        Full Name
                      </span>
                      <span className="font-bold text-[#111827] text-xs sm:text-sm truncate block mt-0.5">
                        {user?.fullName || 'Kishore Bhayani'}
                      </span>
                    </div>

                    <div className="bg-[#F6F7F9] rounded-lg p-3 border border-[#EAECEF]">
                      <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                        Membership Status
                      </span>
                      <span className="font-bold text-[#111827] text-xs inline-flex items-center space-x-1.5 mt-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                        <span className="capitalize">{authSession.membership?.status || 'Active'}</span>
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#F6F7F9] rounded-lg p-3 border border-[#EAECEF]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                        Synthetic Login Identifier
                      </span>
                      <span className="text-[10px] text-[#6B7280] font-mono">system-assigned</span>
                    </div>
                    <span className="font-mono text-[#111827] bg-white px-2.5 py-1.5 rounded-lg border border-[#EAECEF] text-xs block break-all select-all shadow-2xs font-semibold">
                      {user?.loginIdentifier || 'boss-kishore@sarjan.sitepoint.internal'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Security Architecture Card */}
              <div className="rounded-lg bg-white border border-[#EAECEF] p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF]">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center text-[#6B7280]">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#111827]">Multi-Tenant Security Architecture</h3>
                      <p className="text-xs text-[#6B7280]">PostgreSQL row-level isolation & cryptographic constraints</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA]">
                    ENFORCED
                  </span>
                </div>

                <div className="space-y-2.5 text-xs text-[#6B7280]">
                  <div className="flex items-start space-x-2.5 p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                    <CheckCircle2 className="w-4 h-4 text-[#6B7280] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#111827] block text-xs">Single-Active-Boss Constraint</span>
                      <p className="text-[11px] text-[#6B7280] leading-snug mt-0.5">
                        PostgreSQL partial unique index guarantees strictly one active executive per organization.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                    <KeyRound className="w-4 h-4 text-[#6B7280] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#111827] block text-xs">Cryptographic Single-Use Invitations</span>
                      <p className="text-[11px] text-[#6B7280] leading-snug mt-0.5">
                        256-bit CSPRNG tokens with SHA-256 digest hashing for secure crew onboarding.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                    <Lock className="w-4 h-4 text-[#6B7280] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#111827] block text-xs">Row-Level Security & Role Escalation Barriers</span>
                      <p className="text-[11px] text-[#6B7280] leading-snug mt-0.5">
                        Strict tenant scoping on all tables; membership creation limited to non-boss operational roles.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5 p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                    <FileCheck2 className="w-4 h-4 text-[#6B7280] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#111827] block text-xs">Atomic Concurrency & Task Evidence</span>
                      <p className="text-[11px] text-[#6B7280] leading-snug mt-0.5">
                        State transitions enforced by atomic database functions, optimistic locking, and signed photo verification.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cloudflare R2 Storage & Quotas Card */}
            <div className="rounded-lg bg-white border border-[#EAECEF] p-5 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#EAECEF] gap-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center text-[#6B7280]">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-sm font-extrabold text-[#111827]">Cloudflare R2 Evidence Vault</h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA]">
                        EVIDENCE_BUCKET
                      </span>
                    </div>
                    <p className="text-xs text-[#6B7280]">Private multi-tenant S3-compatible storage with zero egress fees</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={fetchStorageUsage}
                    disabled={storageLoading}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-[#F6F7F9] hover:bg-[#FFF7ED] text-[#6B7280] text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    title="Refresh storage metrics"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${storageLoading ? 'animate-spin' : ''}`} />
                    <span>{storageLoading ? 'Refreshing...' : 'Refresh Quota'}</span>
                  </button>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA]">
                    AES-256 ENCRYPTED
                  </span>
                </div>
              </div>

              {/* Top 4 Storage Metric Tiles */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                  <div className="flex items-center justify-between text-[#6B7280] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Total Evidence</span>
                    <FileImage className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-semibold tabular-nums text-[#111827]">
                    {storageUsage ? storageUsage.totalFiles : '—'}
                  </div>
                  <span className="text-[10px] text-[#6B7280]">Signed photos staged</span>
                </div>

                <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                  <div className="flex items-center justify-between text-[#6B7280] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Storage Consumed</span>
                    <HardDrive className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-semibold tabular-nums text-[#111827]">
                    {storageUsage ? storageUsage.totalSizeFormatted : '—'}
                  </div>
                  <span className="text-[10px] text-[#6B7280]">Zero egress cost</span>
                </div>

                <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                  <div className="flex items-center justify-between text-[#6B7280] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Account Quota</span>
                    <Database className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-semibold tabular-nums text-[#111827]">
                    {storageUsage ? storageUsage.quotaFormatted : '50.00 GB'}
                  </div>
                  <span className="text-[10px] text-[#6B7280]">Tier 1 storage allocation</span>
                </div>

                <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF]">
                  <div className="flex items-center justify-between text-[#6B7280] mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider">Upload Cap</span>
                    <Camera className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-lg font-semibold tabular-nums text-[#111827]">
                    {storageUsage ? storageUsage.maxUploadLimitFormatted : '10.00 MB'}
                  </div>
                  <span className="text-[10px] text-[#6B7280]">Per-photo ceiling</span>
                </div>
              </div>

              {/* Quota Progress Bar */}
              <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#111827]">Capacity Utilization</span>
                  <span className="text-[#6B7280] font-mono">
                    {storageUsage ? `${storageUsage.percentUsed}%` : '0.00%'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#EAECEF] overflow-hidden">
                  <div
                    className="h-full bg-[#6B7280] rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(storageUsage?.percentUsed || 1, 1)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#6B7280]">
                  <span>Bucket: <strong className="text-[#111827]">sitepoint-evidence</strong></span>
                  <span>Isolation: <strong className="text-[#111827]">Tenant Scoped Object Prefix</strong></span>
                </div>
              </div>

              {/* Sub-grid: Evidence Breakdown & Storage Security Rules */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Entity Breakdown */}
                <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-2.5">
                  <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                    Storage Allocation by Operation
                  </span>
                  
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EAECEF] text-xs">
                    <div className="flex items-center space-x-2">
                      <FileCheck2 className="w-4 h-4 text-[#6B7280]" />
                      <span className="font-bold text-[#111827]">Task Completion Proofs</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-[#111827]">
                        {storageUsage?.entityBreakdown.tasks.count ?? 0} photos
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EAECEF] text-xs">
                    <div className="flex items-center space-x-2">
                      <Camera className="w-4 h-4 text-[#6B7280]" />
                      <span className="font-bold text-[#111827]">Daily Field Reports</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-[#111827]">
                        {storageUsage?.entityBreakdown.daily_reports.count ?? 0} photos
                      </span>
                    </div>
                  </div>
                </div>

                {/* Storage Security Architecture Rules */}
                <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-2 text-xs text-[#6B7280]">
                  <span className="text-[#6B7280] text-[10px] font-bold uppercase tracking-wider block">
                    Locked Storage Security Policy
                  </span>
                  
                  <div className="space-y-1.5 text-[11px] leading-snug">
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
                      <span><strong>Private Bucket:</strong> No public access or URLs. Media served via authenticated Cloudflare Functions streaming.</span>
                    </div>
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
                      <span><strong>Role Barriers:</strong> Boss has exclusive view/stream/download rights. PM & SE have blind write-only upload.</span>
                    </div>
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
                      <span><strong>Binary Magic Bytes:</strong> JPEG, PNG, and WebP signatures checked; spoofed extensions rejected.</span>
                    </div>
                    <div className="flex items-start space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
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
          </motion.div>
        </AnimatePresence>
      </AppShell>
    </SiteProvider>
  );
};
