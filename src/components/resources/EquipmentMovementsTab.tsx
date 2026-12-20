import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowRightLeft,
  ArrowRight,
  Building2,
  Search,
  RefreshCw,
  AlertCircle,
  Truck,
  CalendarClock,
  Warehouse,
} from 'lucide-react';
import { EquipmentMovement } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Select } from '../ui/Select.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface EquipmentMovementsTabProps {
  userRole?: UserRole;
  sites: Site[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
}

type DirectionFilter = 'all' | 'site_transfer' | 'depot_delivery' | 'return_to_depot';

function getMovementType(m: EquipmentMovement): Exclude<DirectionFilter, 'all'> {
  if (!m.fromSiteId && m.toSiteId) return 'depot_delivery';
  if (m.fromSiteId && !m.toSiteId) return 'return_to_depot';
  return 'site_transfer';
}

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

export const EquipmentMovementsTab: React.FC<EquipmentMovementsTabProps> = ({
  sites,
  selectedSiteId,
  onSelectSiteId,
}) => {
  const [movements, setMovements] = useState<EquipmentMovement[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');

  const fetchMovements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const url = selectedSiteId
        ? `/api/resources/equipment/movements?siteId=${encodeURIComponent(selectedSiteId)}`
        : '/api/resources/equipment/movements';

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load equipment movements.');
      setMovements(data.movements || []);
    } catch (err: any) {
      setError(err.message || 'Error loading equipment movements.');
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    fetchMovements();
  }, [fetchMovements]);

  const filteredMovements = movements.filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (m.assetCode || '').toLowerCase().includes(q) ||
      (m.equipmentName || '').toLowerCase().includes(q) ||
      (m.fromSiteName || 'central depot').toLowerCase().includes(q) ||
      (m.toSiteName || 'central depot').toLowerCase().includes(q) ||
      (m.dispatchedByName || '').toLowerCase().includes(q) ||
      (m.notes || '').toLowerCase().includes(q);

    const movementType = getMovementType(m);
    const matchesDirection = directionFilter === 'all' || movementType === directionFilter;
    return matchesSearch && matchesDirection;
  });

  const siteTransferCount = movements.filter((m) => getMovementType(m) === 'site_transfer').length;
  const depotDeliveryCount = movements.filter((m) => getMovementType(m) === 'depot_delivery').length;
  const returnToDepotCount = movements.filter((m) => getMovementType(m) === 'return_to_depot').length;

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
              placeholder="Search tag, site, dispatcher, notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-200 pl-8 pr-3 py-2 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white"
            />
          </div>

          <div className="pt-5">
            <select
              value={directionFilter}
              onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Movement Types</option>
              <option value="site_transfer">Site-to-Site Transfer</option>
              <option value="depot_delivery">Depot Delivery</option>
              <option value="return_to_depot">Return to Depot</option>
            </select>
          </div>
        </div>

        <div className="pt-2 sm:pt-0">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchMovements}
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
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Movements</span>
          <span className="text-xl font-extrabold text-slate-900 tabular-nums block mt-0.5">{movements.length}</span>
          <span className="text-[11px] text-slate-500">Logged mobilizations</span>
        </div>

        <div className="bg-orange-50/60 border border-orange-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-orange-600 uppercase tracking-wider block">Site Transfers</span>
          <span className="text-xl font-extrabold text-orange-900 tabular-nums block mt-0.5">{siteTransferCount}</span>
          <span className="text-[11px] text-orange-600">Between jobsites</span>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">Depot Deliveries</span>
          <span className="text-xl font-extrabold text-emerald-800 tabular-nums block mt-0.5">{depotDeliveryCount}</span>
          <span className="text-[11px] text-emerald-600">Dispatched to site</span>
        </div>

        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Returns to Depot</span>
          <span className="text-xl font-extrabold text-amber-800 tabular-nums block mt-0.5">{returnToDepotCount}</span>
          <span className="text-[11px] text-amber-600">Returned to yard</span>
        </div>
      </div>

      {/* Movements Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Equipment</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Movement Route</th>
                <th className="py-3 px-4">Dispatched By</th>
                <th className="py-3 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && movements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 mx-auto mb-2 opacity-40 animate-spin" />
                    <span>Loading equipment movements...</span>
                  </td>
                </tr>
              ) : filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <ArrowRightLeft className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <span className="block font-medium">No equipment movements recorded.</span>
                    <span className="text-[11px] mt-1 block">
                      Movements will appear here whenever equipment is delivered to a site or transferred between jobsites.
                    </span>
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => {
                  const dt = formatDateTime(m.createdAt, m.movementDate);
                  const movementType = getMovementType(m);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-start space-x-1.5">
                          <CalendarClock className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-semibold text-slate-900 tabular-nums block">{dt.date}</span>
                            {dt.time && (
                              <span className="text-[11px] text-slate-500 tabular-nums block">{dt.time}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-start space-x-1.5">
                          <Truck className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-mono font-bold text-slate-900 block">
                              {m.assetCode || '—'}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {m.equipmentName || 'Unknown Equipment'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {movementType === 'depot_delivery' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Depot Delivery
                          </span>
                        ) : movementType === 'return_to_depot' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            Return to Depot
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-orange-50 text-orange-600 border border-orange-200">
                            Site Transfer
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center space-x-1 text-slate-700">
                            {m.fromSiteName ? (
                              <>
                                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="font-medium">{m.fromSiteName}</span>
                              </>
                            ) : (
                              <>
                                <Warehouse className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="italic text-slate-500">Central Depot</span>
                              </>
                            )}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="inline-flex items-center space-x-1 text-slate-900">
                            {m.toSiteName ? (
                              <>
                                <Building2 className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                                <span className="font-semibold">{m.toSiteName}</span>
                              </>
                            ) : (
                              <>
                                <Warehouse className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="italic font-medium text-slate-600">Central Depot</span>
                              </>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        <span className="font-medium block">{m.dispatchedByName || '—'}</span>
                        {m.receivedByName && (
                          <span className="text-[11px] text-slate-500 block">
                            Received by {m.receivedByName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs">
                        {m.notes ? (
                          <span className="block break-words">{m.notes}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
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
