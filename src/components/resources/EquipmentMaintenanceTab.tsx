import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Search,
  RefreshCw,
  AlertCircle,
  Truck,
  Building2,
  CalendarClock,
} from 'lucide-react';
import { EquipmentMaintenanceLog } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface EquipmentMaintenanceTabProps {
  userRole?: UserRole;
  sites: Site[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
}

type LogTypeFilter = 'all' | 'BREAKDOWN_REPAIR' | 'ROUTINE_SERVICE' | 'INSPECTION';

function formatDateTime(isoString?: string | null, fallbackDate?: string | null): { date: string; time: string } {
  if (isoString) {
    const parsed = new Date(isoString);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        date: parsed.toLocaleDateString(undefined, {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        time: parsed.toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
    }
  }
  return {
    date: fallbackDate || '—',
    time: '',
  };
}

export const EquipmentMaintenanceTab: React.FC<EquipmentMaintenanceTabProps> = ({
  sites,
  selectedSiteId,
  onSelectSiteId,
}) => {
  const [logs, setLogs] = useState<EquipmentMaintenanceLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<LogTypeFilter>('all');

  const fetchMaintenanceLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const params = new URLSearchParams();
      if (selectedSiteId) params.set('siteId', selectedSiteId);
      const queryStr = params.toString();
      const url = queryStr
        ? `/api/resources/equipment/maintenance?${queryStr}`
        : '/api/resources/equipment/maintenance';

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load maintenance history.');
      setLogs(data.maintenanceLogs || []);
    } catch (err: any) {
      setError(err.message || 'Error loading maintenance history.');
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    fetchMaintenanceLogs();
  }, [fetchMaintenanceLogs]);

  const filteredLogs = logs.filter((l) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (l.assetCode || '').toLowerCase().includes(q) ||
      (l.equipmentName || '').toLowerCase().includes(q) ||
      (l.issueDescription || '').toLowerCase().includes(q) ||
      (l.actionTaken || '').toLowerCase().includes(q) ||
      (l.servicedBy || '').toLowerCase().includes(q) ||
      (l.reportedByName || '').toLowerCase().includes(q);

    const matchesType = logTypeFilter === 'all' || l.logType === logTypeFilter;
    return matchesSearch && matchesType;
  });

  const breakdownCount = logs.filter((l) => l.logType === 'BREAKDOWN_REPAIR').length;
  const serviceCount = logs.filter((l) => l.logType === 'ROUTINE_SERVICE').length;
  const inspectionCount = logs.filter((l) => l.logType === 'INSPECTION').length;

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
              options={[
                { label: 'All Jobsites (Company Fleet)', value: '' },
                ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
              ]}
            />
          </div>

          <div className="relative w-64 pt-5">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-7.5" />
            <input
              type="text"
              placeholder="Search tag, issue, action, technician..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-200 pl-8 pr-3 py-2 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white"
            />
          </div>

          <div className="pt-5">
            <select
              value={logTypeFilter}
              onChange={(e) => setLogTypeFilter(e.target.value as LogTypeFilter)}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Maintenance Types</option>
              <option value="BREAKDOWN_REPAIR">Breakdown Repair</option>
              <option value="ROUTINE_SERVICE">Routine Service</option>
              <option value="INSPECTION">Inspection</option>
            </select>
          </div>
        </div>

        <div className="pt-2 sm:pt-0">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchMaintenanceLogs}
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

      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Records</span>
          <span className="text-xl font-extrabold text-slate-900 tabular-nums block mt-0.5">{logs.length}</span>
          <span className="text-[11px] text-slate-500">Maintenance entries</span>
        </div>

        <div className="bg-rose-50/60 border border-rose-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">Breakdown Repairs</span>
          <span className="text-xl font-extrabold text-rose-800 tabular-nums block mt-0.5">{breakdownCount}</span>
          <span className="text-[11px] text-rose-600">Defect &amp; repair logs</span>
        </div>

        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Routine Services</span>
          <span className="text-xl font-extrabold text-amber-800 tabular-nums block mt-0.5">{serviceCount}</span>
          <span className="text-[11px] text-amber-600">Scheduled upkeep</span>
        </div>

        <div className="bg-sky-50/60 border border-sky-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider block">Inspections</span>
          <span className="text-xl font-extrabold text-sky-800 tabular-nums block mt-0.5">{inspectionCount}</span>
          <span className="text-[11px] text-sky-700">Safety &amp; checks</span>
        </div>
      </div>

      {/* Maintenance History Table */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Equipment</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Issue &amp; Action Taken</th>
                <th className="py-3 px-4">Serviced / Reported By</th>
                <th className="py-3 px-4">Status After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 mx-auto mb-2 opacity-40 animate-spin" />
                    <span>Loading maintenance history...</span>
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Wrench className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <span className="block font-medium">No maintenance history found.</span>
                    <span className="text-[11px] mt-1 block">
                      Breakdowns, routine servicing, and inspections logged for equipment will appear here with date and time.
                    </span>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => {
                  const dt = formatDateTime(l.createdAt, l.serviceDate);
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-start space-x-1.5">
                          <CalendarClock className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-semibold text-slate-900 tabular-nums block">{dt.date}</span>
                            {dt.time && (
                              <span className="text-[11px] text-slate-500 tabular-nums block">{dt.time}</span>
                            )}
                            {l.serviceDate && (
                              <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                                Service: {l.serviceDate}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-start space-x-1.5">
                          <Truck className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-mono font-bold text-slate-900 block">
                              {l.assetCode || '—'}
                            </span>
                            <span className="text-[11px] text-slate-600 block">
                              {l.equipmentName || 'Unknown Equipment'}
                            </span>
                            {l.currentSiteName && (
                              <span className="inline-flex items-center space-x-1 text-[10px] text-slate-400 mt-0.5">
                                <Building2 className="w-3 h-3 shrink-0" />
                                <span>{l.currentSiteName}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {l.logType === 'BREAKDOWN_REPAIR' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <AlertTriangle className="w-3 h-3 mr-1 text-rose-600" />
                            Breakdown Repair
                          </span>
                        ) : l.logType === 'INSPECTION' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                            <ClipboardCheck className="w-3 h-3 mr-1 text-sky-600" />
                            Inspection
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            <Wrench className="w-3 h-3 mr-1 text-amber-600" />
                            Routine Service
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        {l.issueDescription && (
                          <div className="text-slate-800 break-words">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Issue:</span>
                            <span>{l.issueDescription}</span>
                          </div>
                        )}
                        {l.actionTaken && (
                          <div className="text-slate-600 break-words mt-0.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Action:</span>
                            <span>{l.actionTaken}</span>
                          </div>
                        )}
                        {!l.issueDescription && !l.actionTaken && (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                        {l.servicedBy ? (
                          <span className="font-medium block">{l.servicedBy}</span>
                        ) : (
                          <span className="text-slate-400 block">—</span>
                        )}
                        {l.reportedByName && (
                          <span className="text-[11px] text-slate-500 block">
                            Logged by {l.reportedByName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {l.statusAfter === 'operational' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                            Operational
                          </span>
                        ) : l.statusAfter === 'broken_down' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <AlertTriangle className="w-3 h-3 mr-1 text-rose-600" />
                            Broken Down
                          </span>
                        ) : l.statusAfter === 'under_maintenance' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3 h-3 mr-1 text-amber-600" />
                            In Service
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Decommissioned
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
