import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Users, 
  Truck, 
  Boxes, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowUpRight, 
  AlertCircle,
  RefreshCw
} from 'lucide-react';
import { SiteResourceOverview } from '../../types/resource.ts';
import { Button } from '../ui/Button.tsx';
import { Badge } from '../ui/Badge.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface ResourceOverviewTabProps {
  onSelectSite: (siteId: string, subTab?: 'attendance' | 'equipment') => void;
  onNavigateMaterials?: () => void;
}

export const ResourceOverviewTab: React.FC<ResourceOverviewTabProps> = ({
  onSelectSite,
  onNavigateMaterials,
}) => {
  const [siteFilter, setSiteFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [overviews, setOverviews] = useState<SiteResourceOverview[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = async (filter = siteFilter) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const res = await fetch(`/api/resources/overview?status=${filter}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch resource overview');
      setOverviews(data.overviews || []);
    } catch (err: any) {
      setError(err.message || 'Error loading resource overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview(siteFilter);
  }, [siteFilter]);

  // Aggregated totals across active operational sites (R-04: archived sites excluded from active operational metrics)
  const activeOverviews = overviews.filter((o) => o.siteStatus === 'active');
  const totalAssignedWorkers = activeOverviews.reduce((acc, o) => acc + o.assignedWorkersCount, 0);
  const totalPresentToday = activeOverviews.reduce((acc, o) => acc + o.todayAttendance.present, 0);
  const totalEquipment = activeOverviews.reduce((acc, o) => acc + o.totalEquipmentCount, 0);
  const totalBreakdowns = activeOverviews.reduce((acc, o) => acc + o.breakdownCount, 0);
  const totalZeroStock = activeOverviews.reduce((acc, o) => acc + o.zeroStockItemsCount, 0);

  return (
    <div className="space-y-4">
      {/* Overview Metric Banner (Active Operations Only) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Workforce</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <span className="text-2xl font-semibold tabular-nums text-slate-900 block mt-1">{totalAssignedWorkers}</span>
          <span className="text-xs text-emerald-600 font-semibold">{totalPresentToday} present on active sites today</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Fleet</span>
            <Truck className="w-4 h-4 text-slate-400" />
          </div>
          <span className="text-2xl font-semibold tabular-nums text-slate-900 block mt-1">{totalEquipment}</span>
          <span className="text-xs text-slate-500 font-medium">Deployed across active sites</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Breakdowns</span>
            <AlertTriangle className={`w-4 h-4 ${totalBreakdowns > 0 ? 'text-rose-500' : 'text-slate-400'}`} />
          </div>
          <span className={`text-2xl font-semibold tabular-nums block mt-1 ${totalBreakdowns > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {totalBreakdowns}
          </span>
          <span className="text-xs text-slate-500 font-medium">Requiring field repair</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Stock Depletions</span>
            <Boxes className={`w-4 h-4 ${totalZeroStock > 0 ? 'text-amber-500' : 'text-slate-400'}`} />
          </div>
          <span className={`text-2xl font-semibold tabular-nums block mt-1 ${totalZeroStock > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
            {totalZeroStock}
          </span>
          <span className="text-xs text-slate-500 font-medium">Active materials at 0 balance</span>
        </div>
      </div>

      {/* Filter Bar & Controls */}
      <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 gap-0.5 text-xs">
          <button
            type="button"
            data-solid-active={siteFilter === 'active' ? 'true' : 'false'}
            onClick={() => setSiteFilter('active')}
            className={`sp-no-hover sp-nav-pill px-3 py-1 font-semibold rounded-md cursor-pointer ${
              siteFilter === 'active'
                ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                : 'text-slate-600'
            }`}
          >
            Active Sites ({activeOverviews.length})
          </button>
          <button
            type="button"
            data-solid-active={siteFilter === 'all' ? 'true' : 'false'}
            onClick={() => setSiteFilter('all')}
            className={`sp-no-hover sp-nav-pill px-3 py-1 font-semibold rounded-md cursor-pointer ${
              siteFilter === 'all'
                ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                : 'text-slate-600'
            }`}
          >
            All Sites
          </button>
          <button
            type="button"
            data-solid-active={siteFilter === 'archived' ? 'true' : 'false'}
            onClick={() => setSiteFilter('archived')}
            className={`sp-no-hover sp-nav-pill px-3 py-1 font-semibold rounded-md cursor-pointer ${
              siteFilter === 'archived'
                ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                : 'text-slate-600'
            }`}
          >
            Archived Sites
          </button>
        </div>

        <button
          type="button"
          onClick={() => fetchOverview(siteFilter)}
          disabled={loading}
          className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty State */}
      {!loading && overviews.length === 0 && (
        <div className="p-8 text-center bg-white border border-slate-200 rounded-lg">
          <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <h4 className="text-sm font-bold text-slate-800">No project sites found</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {siteFilter === 'archived'
              ? 'No archived construction projects exist in this company.'
              : 'No active project sites currently available.'}
          </p>
        </div>
      )}

      {/* Site Resource Overview Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {overviews.map((site) => (
          <div key={site.siteId} className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs hover:border-slate-300 transition-all">
            {/* Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-mono text-xs font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    {site.siteCode}
                  </span>
                  <h3 className="font-bold text-sm text-slate-900">{site.siteName}</h3>
                </div>
                <span className="text-xs text-slate-500 block mt-1">{site.location}</span>
              </div>
              <Badge variant={site.siteStatus === 'active' ? 'emerald' : 'slate'} size="sm">
                {site.siteStatus}
              </Badge>
            </div>

            {/* Metrics Breakdown */}
            <div className="mt-3.5 space-y-3">
              {/* Workforce & Roll-call */}
              <div className="p-3 bg-slate-50 rounded-lg">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-1.5 font-semibold text-slate-800">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    <span>Labor Turnout Today</span>
                  </div>
                  <span className="font-bold text-slate-900">
                    {site.todayAttendance.present} / {site.assignedWorkersCount} ({site.todayAttendance.rate}%)
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-1.5 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(site.todayAttendance.rate, 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2">
                  <span>Half-Day: {site.todayAttendance.halfDay}</span>
                  <span>Absent: {site.todayAttendance.absent}</span>
                  <span>Unmarked: {site.todayAttendance.unmarked}</span>
                </div>
              </div>

              {/* Machinery & Equipment */}
              <div className="p-3 bg-slate-50 rounded-lg flex items-center justify-between text-xs">
                <div className="flex items-center space-x-1.5 font-semibold text-slate-800">
                  <Truck className="w-3.5 h-3.5 text-slate-500" />
                  <span>Equipment on Site</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-slate-900">{site.totalEquipmentCount} Assets</span>
                  {site.breakdownCount > 0 ? (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                      {site.breakdownCount} Broken
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                      100% Operational
                    </span>
                  )}
                </div>
              </div>

              {/* Material Stock Health */}
              <div className="p-3 bg-slate-50 rounded-lg flex items-center justify-between text-xs">
                <div className="flex items-center space-x-1.5 font-semibold text-slate-800">
                  <Boxes className="w-3.5 h-3.5 text-slate-500" />
                  <span>Material Inventory</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-slate-900">{site.materialItemsCount} catalog items</span>
                  {site.zeroStockItemsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                      {site.zeroStockItemsCount} Out of Stock
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Actions Footer */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSelectSite(site.siteId, 'attendance')}
                className="flex items-center space-x-1"
              >
                <span>Attendance</span>
                <ArrowUpRight className="w-3 h-3" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSelectSite(site.siteId, 'equipment')}
                className="flex items-center space-x-1"
              >
                <span>Equipment</span>
                <ArrowUpRight className="w-3 h-3" />
              </Button>
              {onNavigateMaterials && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onNavigateMaterials}
                  className="flex items-center space-x-1"
                >
                  <span>Materials</span>
                  <ArrowUpRight className="w-3 h-3" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
