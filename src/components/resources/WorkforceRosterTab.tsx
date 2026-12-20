import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  AlertCircle,
  Building2,
  Phone,
  CheckCircle2,
  UserX,
  HardHat,
} from 'lucide-react';
import { Worker } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface WorkforceRosterTabProps {
  userRole?: UserRole;
  sites: Site[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
}

function formatDate(isoString?: string | null): string {
  if (!isoString) return '—';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTradeLabel(trade: string): string {
  return trade.replace(/_/g, ' ');
}

export const WorkforceRosterTab: React.FC<WorkforceRosterTabProps> = ({
  userRole,
  sites,
  selectedSiteId,
  onSelectSiteId,
}) => {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [tradeFilter, setTradeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const isAllSites = !selectedSiteId || selectedSiteId === 'all';
  const isUnassigned = selectedSiteId === 'unassigned';
  const activeSite = sites.find((s) => s.id === selectedSiteId);

  const fetchWorkers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const params = new URLSearchParams();
      if (selectedSiteId && selectedSiteId !== 'all') {
        params.set('siteId', selectedSiteId);
      }

      const queryString = params.toString();
      const url = `/api/resources/workers${queryString ? `?${queryString}` : ''}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to load workforce details.');
      }

      setWorkers(data.workers || []);
    } catch (err: any) {
      setError(err.message || 'Error loading workforce details.');
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    fetchWorkers();
  }, [fetchWorkers]);

  const filteredWorkers = workers.filter((w) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      w.fullName.toLowerCase().includes(q) ||
      w.workerCode.toLowerCase().includes(q) ||
      (w.phone || '').toLowerCase().includes(q) ||
      (w.currentSiteName || '').toLowerCase().includes(q) ||
      formatTradeLabel(w.trade).toLowerCase().includes(q);

    const matchesTrade = tradeFilter === 'all' || w.trade === tradeFilter;
    const matchesStatus = statusFilter === 'all' || w.status === statusFilter;
    return matchesSearch && matchesTrade && matchesStatus;
  });

  const activeCount = workers.filter((w) => w.status === 'active').length;
  const assignedCount = workers.filter((w) => Boolean(w.currentSiteId)).length;
  const distinctTradesCount = new Set(workers.map((w) => w.trade)).size;

  const siteOptions = [
    ...(userRole === 'boss'
      ? [
          { label: 'All Jobsites (Company Roster)', value: '' },
          ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
          { label: 'Unassigned / Central Pool', value: 'unassigned' },
        ]
      : [
          ...(sites.length > 1 ? [{ label: 'All Assigned Jobsites', value: '' }] : []),
          ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
        ]),
  ];

  return (
    <div className="space-y-4">
      {/* Top Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-64">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Filter by Site
            </label>
            <Select
              value={selectedSiteId}
              onChange={(e) => onSelectSiteId(e.target.value)}
              options={
                siteOptions.length === 0
                  ? [{ label: 'No active jobsites yet', value: '' }]
                  : siteOptions
              }
            />
          </div>

          <div className="relative w-64 pt-5">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-7.5" />
            <input
              type="text"
              placeholder="Search name, code, trade, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-200 pl-8 pr-3 py-2 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white"
            />
          </div>

          <div className="pt-5">
            <select
              value={tradeFilter}
              onChange={(e) => setTradeFilter(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Crafts</option>
              <option value="mason">Mason</option>
              <option value="electrician">Electrician</option>
              <option value="carpenter">Carpenter</option>
              <option value="plumber">Plumber</option>
              <option value="welder">Welder</option>
              <option value="bar_bender">Bar Bender</option>
              <option value="painter">Painter</option>
              <option value="helper">Helper</option>
              <option value="foreman">Foreman</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="pt-5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div className="pt-2 sm:pt-0">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchWorkers}
            disabled={loading}
            className="flex items-center space-x-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Workforce Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Total Workforce
          </span>
          <span className="text-xl font-extrabold text-slate-900 tabular-nums block mt-0.5">
            {workers.length}
          </span>
          <span className="text-[11px] text-slate-500">Registered workers</span>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
            Active Roster
          </span>
          <span className="text-xl font-extrabold text-emerald-800 tabular-nums block mt-0.5">
            {activeCount}
          </span>
          <span className="text-[11px] text-emerald-600">Currently active</span>
        </div>

        <div className="bg-orange-50/60 border border-orange-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-orange-600 uppercase tracking-wider block">
            Assigned to Sites
          </span>
          <span className="text-xl font-extrabold text-orange-900 tabular-nums block mt-0.5">
            {assignedCount}
          </span>
          <span className="text-[11px] text-orange-600">Placed on active jobsites</span>
        </div>

        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">
            Trades / Crafts
          </span>
          <span className="text-xl font-extrabold text-amber-800 tabular-nums block mt-0.5">
            {distinctTradesCount}
          </span>
          <span className="text-[11px] text-amber-600">Distinct skill groups</span>
        </div>
      </div>

      {/* Workforce Details Table (Read-only roster details) */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600 flex items-center space-x-1.5">
            <HardHat className="w-3.5 h-3.5 text-slate-400" />
            <span>Workforce Directory</span>
          </span>
          <span className="text-xs text-slate-500">
            Showing <strong>{filteredWorkers.length}</strong> of {workers.length} workers
            {isAllSites
              ? ' (Company Roster)'
              : isUnassigned
              ? ' (Unassigned Pool)'
              : ` (${activeSite?.code || 'Site'})`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Worker Code</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Trade / Craft</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Assigned Jobsite</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Registered On</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && workers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 mx-auto mb-2 opacity-40 animate-spin" />
                    <span>Loading workforce details...</span>
                  </td>
                </tr>
              ) : filteredWorkers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <span>
                      {isUnassigned
                        ? 'No unassigned workers in central pool.'
                        : isAllSites
                        ? 'No workers match the current filters.'
                        : 'No workers found on this jobsite.'}
                    </span>
                  </td>
                </tr>
              ) : (
                filteredWorkers.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {w.workerCode}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {w.fullName}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 capitalize">
                        {formatTradeLabel(w.trade)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                      {w.phone ? (
                        <span className="inline-flex items-center space-x-1.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{w.phone}</span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {w.currentSiteName ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                          <Building2 className="w-3 h-3 mr-1 text-slate-400 shrink-0" />
                          <span>{w.currentSiteName}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          Unassigned Pool
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {w.status === 'active' ? (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          <UserX className="w-3 h-3" />
                          <span>Inactive</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDate(w.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
