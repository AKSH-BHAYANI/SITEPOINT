import React, { useState, useEffect, useCallback } from 'react';
import { useSite } from '../../contexts/SiteContext.tsx';
import { UserRole } from '../../types/auth.ts';
import { SiteAnalyticsData, CompanyAnalyticsData, AnalyticsPeriodKey } from '../../types/analytics.ts';
import { SiteAnalyticsDashboard } from './SiteAnalyticsDashboard.tsx';
import { CompanyAnalyticsDashboard } from './CompanyAnalyticsDashboard.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { 
  Building2, 
  BarChart3, 
  AlertCircle, 
  RefreshCw, 
  Layers, 
  Briefcase 
} from 'lucide-react';

export interface AnalyticsManagerProps {
  userRole?: UserRole;
  initialSiteId?: string | null;
  onNavigateTab?: (tab: 'tasks' | 'materials' | 'resources' | 'sites') => void;
}

export const AnalyticsManager: React.FC<AnalyticsManagerProps> = ({
  userRole = 'boss',
  initialSiteId = null,
  onNavigateTab,
}) => {
  const { sites, selectedSiteId, setSelectedSiteId, isAllSites, loading: sitesLoading } = useSite();

  // Mode: 'site' or 'company'
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';
  const canViewCompanyComparison = isBoss || (isPM && sites.length > 1);

  const [viewMode, setViewMode] = useState<'site' | 'company'>(() => {
    if (initialSiteId && initialSiteId !== 'all') return 'site';
    if (isAllSites && canViewCompanyComparison) return 'company';
    return 'site';
  });

  const [activeSiteId, setActiveSiteId] = useState<string | null>(() => {
    if (initialSiteId && initialSiteId !== 'all') return initialSiteId;
    if (selectedSiteId && selectedSiteId !== 'all') return selectedSiteId;
    return sites[0]?.id || null;
  });

  // Period filter state
  const [period, setPeriod] = useState<AnalyticsPeriodKey>('30d');
  const [customStart, setCustomStart] = useState<string | undefined>();
  const [customEnd, setCustomEnd] = useState<string | undefined>();

  // Data states
  const [siteData, setSiteData] = useState<SiteAnalyticsData | null>(null);
  const [companyData, setCompanyData] = useState<CompanyAnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Sync active site if sites load
  useEffect(() => {
    if (!activeSiteId && sites.length > 0) {
      setActiveSiteId(sites[0].id);
    }
  }, [sites, activeSiteId]);

  // Sync when initialSiteId prop changes
  useEffect(() => {
    if (initialSiteId && initialSiteId !== 'all') {
      setActiveSiteId(initialSiteId);
      setViewMode('site');
    }
  }, [initialSiteId]);

  // Helper to fetch authorization bearer token
  const getAuthToken = async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  };

  // Fetch Site Analytics
  const fetchSiteAnalytics = useCallback(async (siteId: string) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError('Authentication session expired. Please sign in again.');
        setLoading(false);
        return;
      }

      let url = `/api/analytics/site/${siteId}?period=${period}`;
      if (period === 'custom' && customStart && customEnd) {
        url += `&startDate=${customStart}&endDate=${customEnd}`;
      }

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}: Failed to fetch site analytics`);
      }

      const data: SiteAnalyticsData = await res.json();
      setSiteData(data);
    } catch (err: any) {
      console.error('[SITEPOINT_ANALYTICS] Error fetching site analytics:', err);
      setError(err?.message || 'Failed to load site analytics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, customStart, customEnd]);

  // Fetch Company Analytics
  const fetchCompanyAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError('Authentication session expired. Please sign in again.');
        setLoading(false);
        return;
      }

      let url = `/api/analytics/company?period=${period}`;
      if (period === 'custom' && customStart && customEnd) {
        url += `&startDate=${customStart}&endDate=${customEnd}`;
      }

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}: Failed to fetch portfolio analytics`);
      }

      const data: CompanyAnalyticsData = await res.json();
      setCompanyData(data);
    } catch (err: any) {
      console.error('[SITEPOINT_ANALYTICS] Error fetching company analytics:', err);
      setError(err?.message || 'Failed to load portfolio analytics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, customStart, customEnd]);

  // Main data load trigger
  useEffect(() => {
    if (viewMode === 'company' && canViewCompanyComparison) {
      fetchCompanyAnalytics();
    } else if (activeSiteId) {
      fetchSiteAnalytics(activeSiteId);
    }
  }, [viewMode, activeSiteId, fetchCompanyAnalytics, fetchSiteAnalytics, canViewCompanyComparison]);

  const handlePeriodChange = (newPeriod: AnalyticsPeriodKey, start?: string, end?: string) => {
    setPeriod(newPeriod);
    setCustomStart(start);
    setCustomEnd(end);
  };

  const handleManualRefresh = () => {
    setRefreshing(true);
    if (viewMode === 'company' && canViewCompanyComparison) {
      fetchCompanyAnalytics();
    } else if (activeSiteId) {
      fetchSiteAnalytics(activeSiteId);
    }
  };

  const handleSelectSiteFromComparison = (siteId: string) => {
    setActiveSiteId(siteId);
    setSelectedSiteId(siteId);
    setViewMode('site');
  };

  return (
    <div className="space-y-6">
      {/* PERSPECTIVE & SCOPE SELECTOR BAR */}
      <div className="p-3 rounded-xl bg-[#1F2A1F] border border-[#8CA98C]/25 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center space-x-2.5">
          <div className="w-7 h-7 rounded-md bg-[#3E5A3F] border border-[#B08D57]/40 flex items-center justify-center text-[#D9C7A3]">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[#8CA98C] font-semibold block text-[11px] uppercase tracking-wider">
              Analytics Intelligence Console
            </span>
            <span className="font-bold text-[#F5F2EB] text-xs">
              {viewMode === 'company' ? 'Company Portfolio Overview' : siteData?.siteInfo.name || 'Site Deep-Dive'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          {canViewCompanyComparison && (
            <div className="flex items-center gap-1 bg-[#141C15] p-1 rounded-lg border border-[#8CA98C]/20">
              <button
                type="button"
                onClick={() => setViewMode('company')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  viewMode === 'company'
                    ? 'bg-[#B08D57] text-[#0B0F0D] font-bold shadow-xs'
                    : 'text-[#8CA98C] hover:text-[#F5F2EB]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Company Portfolio</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('site')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  viewMode === 'site'
                    ? 'bg-[#3E5A3F] text-[#F5F2EB] font-bold border border-[#8CA98C]/40 shadow-xs'
                    : 'text-[#8CA98C] hover:text-[#F5F2EB]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Site Analytics</span>
              </button>
            </div>
          )}

          {/* Active Site Dropdown when in Site mode */}
          {viewMode === 'site' && sites.length > 0 && (
            <div className="flex items-center gap-2 bg-[#141C15] px-2.5 py-1.5 rounded-lg border border-[#8CA98C]/25">
              <span className="text-[#8CA98C] text-[11px] font-medium hidden sm:inline">Active Site:</span>
              <select
                value={activeSiteId || ''}
                onChange={(e) => {
                  const sId = e.target.value;
                  setActiveSiteId(sId);
                  setSelectedSiteId(sId);
                }}
                className="bg-transparent text-xs font-bold text-[#F5F2EB] focus:outline-hidden cursor-pointer"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#1F2A1F] text-[#F5F2EB]">
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* ERROR STATE */}
      {error && (
        <div className="p-4 rounded-xl bg-[#E07A5F]/15 border border-[#E07A5F]/40 text-xs text-[#F5F2EB] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#E07A5F] shrink-0" />
            <div>
              <span className="font-bold block">Analytics Engine Error</span>
              <span className="text-[#8CA98C]">{error}</span>
            </div>
          </div>
          <button
            onClick={handleManualRefresh}
            className="px-3 py-1.5 rounded-md bg-[#243625] text-xs font-semibold hover:bg-[#3E5A3F] border border-[#8CA98C]/30 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* LOADING STATE */}
      {loading && !refreshing && (
        <div className="py-20 flex flex-col items-center justify-center space-y-3">
          <RefreshCw className="w-8 h-8 text-[#B08D57] animate-spin" />
          <div className="text-xs text-[#8CA98C] font-mono">
            Aggregating site operations and telemetry intelligence...
          </div>
        </div>
      )}

      {/* CONTENT: COMPANY DASHBOARD */}
      {!loading && viewMode === 'company' && companyData && (
        <CompanyAnalyticsDashboard
          data={companyData}
          period={period}
          onSelectPeriod={handlePeriodChange}
          onSelectSite={handleSelectSiteFromComparison}
          onRefresh={handleManualRefresh}
          refreshing={refreshing}
        />
      )}

      {/* CONTENT: SITE DASHBOARD */}
      {!loading && viewMode === 'site' && siteData && (
        <SiteAnalyticsDashboard
          data={siteData}
          period={period}
          onSelectPeriod={handlePeriodChange}
          onRefresh={handleManualRefresh}
          refreshing={refreshing}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* NO SITES STATE */}
      {!loading && !error && sites.length === 0 && (
        <div className="p-12 text-center rounded-xl bg-[#1F2A1F] border border-[#8CA98C]/20 space-y-3">
          <Building2 className="w-10 h-10 text-[#8CA98C] mx-auto" />
          <h3 className="text-base font-bold text-[#F5F2EB]">No Construction Sites Available</h3>
          <p className="text-xs text-[#8CA98C] max-w-sm mx-auto">
            {isBoss
              ? 'Create a construction site in the Sites module to unlock real-time site performance intelligence.'
              : 'You are not assigned to any active construction sites. Contact your company administrator.'}
          </p>
          {isBoss && onNavigateTab && (
            <button
              onClick={() => onNavigateTab('sites')}
              className="mt-2 px-4 py-2 rounded-lg bg-[#B08D57] text-[#0B0F0D] text-xs font-bold hover:bg-[#C29E68] cursor-pointer"
            >
              Go to Sites Management
            </button>
          )}
        </div>
      )}
    </div>
  );
};
