import React, { useState, useEffect } from 'react';
import { 
  Wrench, 
  Truck, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Search, 
  Filter, 
  Plus, 
  ArrowRightLeft, 
  FileText, 
  Building2,
  AlertCircle
} from 'lucide-react';
import { Equipment, EquipmentStatus, EquipmentOwnership } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Select } from '../ui/Select.tsx';
import { CreateEquipmentModal } from './CreateEquipmentModal.tsx';
import { TransferEquipmentModal } from './TransferEquipmentModal.tsx';
import { ReportBreakdownModal } from './ReportBreakdownModal.tsx';
import { LogMaintenanceModal } from './LogMaintenanceModal.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface EquipmentRegisterTabProps {
  userRole?: UserRole;
  sites: Site[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
}

export const EquipmentRegisterTab: React.FC<EquipmentRegisterTabProps> = ({
  userRole,
  sites,
  selectedSiteId,
  onSelectSiteId,
}) => {
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Modals
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [transferringEquipment, setTransferringEquipment] = useState<Equipment | null>(null);
  const [breakdownEquipment, setBreakdownEquipment] = useState<Equipment | null>(null);
  const [maintenanceEquipment, setMaintenanceEquipment] = useState<Equipment | null>(null);

  const isBossOrPM = userRole === 'boss' || userRole === 'project_manager';

  const fetchEquipment = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const url = selectedSiteId
        ? `/api/resources/equipment?siteId=${selectedSiteId}`
        : '/api/resources/equipment';
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch equipment');
      setEquipmentList(data.equipment || []);
    } catch (err: any) {
      setError(err.message || 'Error loading equipment register.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEquipment();
  }, [selectedSiteId]);

  const filteredEquipment = equipmentList.filter((e) => {
    const matchesSearch =
      e.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.assetCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.serialNumber && e.serialNumber.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesStatus = statusFilter === 'all' || e.operationalStatus === statusFilter;
    const matchesCategory = categoryFilter === 'all' || e.category === categoryFilter;
    return matchesSearch && matchesStatus && matchesCategory;
  });

  const operationalCount = equipmentList.filter((e) => e.operationalStatus === 'operational').length;
  const breakdownCount = equipmentList.filter((e) => e.operationalStatus === 'broken_down').length;
  const maintenanceCount = equipmentList.filter((e) => e.operationalStatus === 'under_maintenance').length;

  const categories = Array.from(new Set(equipmentList.map((e) => e.category)));

  return (
    <div className="space-y-4">
      {/* Top Filter & Action Bar */}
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
              placeholder="Search tag, name, or serial..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-200 pl-8 pr-3 py-2 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white"
            />
          </div>

          <div className="pt-5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Operational Statuses</option>
              <option value="operational">Operational</option>
              <option value="broken_down">Broken Down</option>
              <option value="under_maintenance">Under Maintenance</option>
              <option value="decommissioned">Decommissioned</option>
            </select>
          </div>
        </div>

        {isBossOrPM && (
          <div className="pt-2 sm:pt-0">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsRegisterOpen(true)}
              className="flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Register Equipment</span>
            </Button>
          </div>
        )}
      </div>

      {/* Notifications */}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}
      {successMessage && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Fleet</span>
          <span className="text-xl font-extrabold text-slate-900 block mt-0.5">{equipmentList.length}</span>
          <span className="text-[11px] text-slate-500">Registered machines</span>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">Operational</span>
          <span className="text-xl font-extrabold text-emerald-800 block mt-0.5">{operationalCount}</span>
          <span className="text-[11px] text-emerald-600">Fit for duty</span>
        </div>

        <div className="bg-rose-50/60 border border-rose-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">Broken Down</span>
          <span className="text-xl font-extrabold text-rose-800 block mt-0.5">{breakdownCount}</span>
          <span className="text-[11px] text-rose-600">Requires repair</span>
        </div>

        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Under Maintenance</span>
          <span className="text-xl font-extrabold text-amber-800 block mt-0.5">{maintenanceCount}</span>
          <span className="text-[11px] text-amber-600">In service</span>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Asset Tag</th>
                <th className="py-3 px-4">Name & Specs</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Current Site</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Next Inspection</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredEquipment.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Truck className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <span>No equipment items found matching criteria.</span>
                  </td>
                </tr>
              ) : (
                filteredEquipment.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {e.assetCode}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-900 block">{e.name}</span>
                      {e.serialNumber && (
                        <span className="text-[11px] font-mono text-slate-400">S/N: {e.serialNumber}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {e.category}
                    </td>
                    <td className="py-3 px-4">
                      {e.currentSiteName ? (
                        <span className="inline-flex items-center space-x-1 font-medium text-slate-800">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{e.currentSiteName}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Central Depot</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {e.operationalStatus === 'operational' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                          Operational
                        </span>
                      ) : e.operationalStatus === 'broken_down' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="w-3 h-3 mr-1 text-rose-600" />
                          Broken Down
                        </span>
                      ) : e.operationalStatus === 'under_maintenance' ? (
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
                    <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                      {e.nextMaintenanceDue || '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end space-x-2">
                        {/* Breakdown Report (SE, PM, Boss) */}
                        {e.operationalStatus !== 'broken_down' && (
                          <button
                            onClick={() => setBreakdownEquipment(e)}
                            title="Report Breakdown / Defect"
                            className="px-2 py-1 rounded text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer flex items-center space-x-1"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Report Defect</span>
                          </button>
                        )}

                        {/* Service / Maintenance Log (PM, Boss) */}
                        {isBossOrPM && (
                          <button
                            onClick={() => setMaintenanceEquipment(e)}
                            title="Log Service / Repair"
                            className="px-2 py-1 rounded text-xs font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer flex items-center space-x-1"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>Service</span>
                          </button>
                        )}

                        {/* Transfer Machine (PM, Boss) */}
                        {isBossOrPM && (
                          <button
                            onClick={() => setTransferringEquipment(e)}
                            title="Mobilize to another site"
                            className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                          >
                            <ArrowRightLeft className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <CreateEquipmentModal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        sites={sites}
        initialSiteId={selectedSiteId}
        onSuccess={fetchEquipment}
      />

      <TransferEquipmentModal
        isOpen={!!transferringEquipment}
        onClose={() => setTransferringEquipment(null)}
        equipment={transferringEquipment}
        sites={sites}
        onSuccess={fetchEquipment}
      />

      <ReportBreakdownModal
        isOpen={!!breakdownEquipment}
        onClose={() => setBreakdownEquipment(null)}
        equipment={breakdownEquipment}
        onSuccess={fetchEquipment}
      />

      <LogMaintenanceModal
        isOpen={!!maintenanceEquipment}
        onClose={() => setMaintenanceEquipment(null)}
        equipment={maintenanceEquipment}
        onSuccess={fetchEquipment}
      />
    </div>
  );
};
