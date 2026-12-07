import React, { useState, useEffect, useCallback } from 'react';
import { 
  Truck, 
  Plus, 
  Search, 
  RefreshCw, 
  ArrowRight, 
  ChevronDown, 
  CheckCircle2, 
  AlertTriangle, 
  Eye, 
  Clock, 
  PackageCheck,
  ShieldCheck,
  Lock
} from 'lucide-react';
import { MaterialTransfer, MaterialTransferStatus, MaterialItem } from '../../types/material.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Badge, BadgeVariant } from '../ui/Badge.tsx';
import { CreateTransferModal } from './CreateTransferModal.tsx';
import { DispatchTransferModal } from './DispatchTransferModal.tsx';
import { ReceiveTruckModal } from './ReceiveTruckModal.tsx';
import { TransferDetailsModal } from './TransferDetailsModal.tsx';

interface MaterialTransfersTabProps {
  userRole: UserRole;
  currentUserId?: string;
  sites: Site[];
  materials: MaterialItem[];
  getAuthToken: () => Promise<string | null>;
}

export const MaterialTransfersTab: React.FC<MaterialTransfersTabProps> = ({
  userRole,
  currentUserId,
  sites,
  materials,
  getAuthToken,
}) => {
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';
  const canCreateTransfer = isBoss || isPM;

  const [transfers, setTransfers] = useState<MaterialTransfer[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sourceSiteFilter, setSourceSiteFilter] = useState<string>('ALL');
  const [destSiteFilter, setDestSiteFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [activeTransferId, setActiveTransferId] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);
  const [dispatchTargetTransfer, setDispatchTargetTransfer] = useState<any | null>(null);
  const [receiveTargetTransfer, setReceiveTargetTransfer] = useState<any | null>(null);

  // Fetch Transfers
  const fetchTransfers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      let url = '/api/materials/transfers?limit=100';
      if (sourceSiteFilter !== 'ALL') {
        url += `&sourceSiteId=${encodeURIComponent(sourceSiteFilter)}`;
      }
      if (destSiteFilter !== 'ALL') {
        url += `&destinationSiteId=${encodeURIComponent(destSiteFilter)}`;
      }
      if (statusFilter !== 'ALL') {
        url += `&status=${encodeURIComponent(statusFilter)}`;
      }

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load material transfers.');
      }

      setTransfers(data.transfers || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load material transfers.');
    } finally {
      setLoading(false);
    }
  }, [sourceSiteFilter, destSiteFilter, statusFilter, getAuthToken]);

  useEffect(() => {
    fetchTransfers();
  }, [fetchTransfers]);

  // Client-side search filtering
  const filteredTransfers = transfers.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const num = (t.transferNumber || (t as any).transfer_number || '').toLowerCase();
    const src = sites.find((s) => s.id === (t.sourceSiteId || (t as any).source_site_id))?.name.toLowerCase() || '';
    const dst = sites.find((s) => s.id === (t.destinationSiteId || (t as any).destination_site_id))?.name.toLowerCase() || '';
    const notes = (t.notes || '').toLowerCase();
    return num.includes(q) || src.includes(q) || dst.includes(q) || notes.includes(q);
  });

  const getStatusBadge = (status: MaterialTransferStatus | string) => {
    const map: Record<string, { variant: BadgeVariant; label: string }> = {
      DRAFT: { variant: 'slate', label: 'Draft' },
      PENDING_DISPATCH: { variant: 'amber', label: 'Pending Dispatch' },
      PARTIALLY_DISPATCHED: { variant: 'sky', label: 'Partially Dispatched' },
      DISPATCHED: { variant: 'sky', label: 'In Transit' },
      PARTIALLY_RECEIVED: { variant: 'amber', label: 'Partially Received' },
      COMPLETED: { variant: 'emerald', label: 'Completed' },
      CANCELLED: { variant: 'slate', label: 'Cancelled' },
    };
    const s = map[status] || { variant: 'slate', label: status };
    return <Badge variant={s.variant} size="sm">{s.label}</Badge>;
  };

  return (
    <div className="space-y-4">
      {/* Notifications */}
      {successNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            onClick={() => setSuccessNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-rose-700 hover:text-rose-900 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Control Bar & Actions */}
      <div className="bg-white border border-slate-200/90 rounded-lg p-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-700 shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Inter-Site Logistics & Transfers</h3>
              <p className="text-[11px] text-slate-500">
                Track material relocations, multiple truck dispatches, and jobsite receiving events
              </p>
            </div>
          </div>

          <div>
            {canCreateTransfer ? (
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => setIsCreateOpen(true)}
              >
                New Inter-Site Transfer
              </Button>
            ) : (
              <span className="text-[11px] text-slate-500 italic bg-slate-50 border border-slate-200 rounded px-2.5 py-1">
                Transfers require PM or Boss authorization
              </span>
            )}
          </div>
        </div>

        {/* Filters Toolbar */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-64">
            {/* Search */}
            <div className="relative flex-1 min-w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search transfer #, origin, destination..."
                className="w-full bg-slate-50 hover:bg-slate-100/70 border border-slate-200 text-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-xs focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Source Site Filter */}
            <div className="relative min-w-36">
              <select
                value={sourceSiteFilter}
                onChange={(e) => setSourceSiteFilter(e.target.value)}
                className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:ring-1 focus:ring-amber-500 appearance-none cursor-pointer"
              >
                <option value="ALL">All Origins</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    From: {s.code}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Destination Site Filter */}
            <div className="relative min-w-36">
              <select
                value={destSiteFilter}
                onChange={(e) => setDestSiteFilter(e.target.value)}
                className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:ring-1 focus:ring-amber-500 appearance-none cursor-pointer"
              >
                <option value="ALL">All Destinations</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    To: {s.code}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Status Filter */}
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:ring-1 focus:ring-amber-500 appearance-none cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="DISPATCHED">In Transit (Dispatched)</option>
                <option value="PARTIALLY_RECEIVED">Partially Received</option>
                <option value="COMPLETED">Completed</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => fetchTransfers()}
          >
            Reload
          </Button>
        </div>
      </div>

      {/* Transfers Table */}
      <div className="bg-white border border-slate-200/90 rounded-lg overflow-hidden shadow-2xs">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center space-y-2 text-slate-500">
            <Clock className="w-6 h-6 animate-spin text-amber-600" />
            <span className="text-xs">Loading material transfers...</span>
          </div>
        ) : filteredTransfers.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-800">No Material Transfers Found</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {searchQuery || statusFilter !== 'ALL'
                  ? 'No transfers match your current filter criteria.'
                  : 'Create an inter-site transfer to move materials between active projects.'}
              </p>
            </div>
            {canCreateTransfer && (
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => setIsCreateOpen(true)}
              >
                Create Transfer
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Transfer #</th>
                  <th className="px-4 py-3">Route (Origin → Destination)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Trucks</th>
                  <th className="px-4 py-3">Items Summary</th>
                  <th className="px-4 py-3">Created / Dispatched</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransfers.map((trf) => {
                  const trfAny = trf as any;
                  const srcSite = sites.find((s) => s.id === (trf.sourceSiteId || trfAny.source_site_id));
                  const dstSite = sites.find((s) => s.id === (trf.destinationSiteId || trfAny.destination_site_id));
                  const trucks = trfAny.material_transfer_trucks || trf.trucks || [];
                  const items = trfAny.material_transfer_items || trf.items || [];
                  const status = trf.status || trfAny.status;

                  return (
                    <tr key={trf.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-amber-900">
                        {trf.transferNumber || trfAny.transfer_number}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center space-x-1.5 font-semibold text-slate-800">
                          <span>{srcSite ? srcSite.code : 'SRC'}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{dstSite ? dstSite.code : 'DST'}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-52">
                          {srcSite?.name} → {dstSite?.name}
                        </div>
                      </td>

                      <td className="px-4 py-3">{getStatusBadge(status)}</td>

                      <td className="px-4 py-3">
                        <span className="font-bold text-slate-800">
                          {trucks.length} truck{trucks.length === 1 ? '' : 's'}
                        </span>
                        {trucks.length > 0 && (
                          <span className="block text-[10px] text-slate-500 font-mono">
                            {trucks.map((t: any) => t.truck_number || t.truckNumber).join(', ')}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        <div className="truncate max-w-44 font-medium">
                          {items.length} line item{items.length === 1 ? '' : 's'}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-slate-500 text-[11px]">
                        <div>Created: {new Date(trf.createdAt || trfAny.created_at).toLocaleDateString()}</div>
                        {trfAny.dispatched_at && (
                          <div className="text-[10px] text-slate-400">
                            Dispatched: {new Date(trfAny.dispatched_at).toLocaleDateString()}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end space-x-1">
                          {/* Dispatch action for DRAFT if Boss or PM */}
                          {status === 'DRAFT' && canCreateTransfer && (
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Truck className="w-3 h-3 text-amber-600" />}
                              onClick={() => setDispatchTargetTransfer(trf)}
                              title="Dispatch trucks for this transfer"
                            >
                              Dispatch
                            </Button>
                          )}

                          {/* Receive action for DISPATCHED / PARTIALLY_RECEIVED */}
                          {(status === 'DISPATCHED' || status === 'PARTIALLY_RECEIVED') && (
                            <Button
                              variant="primary"
                              size="sm"
                              icon={<PackageCheck className="w-3 h-3" />}
                              onClick={() => setReceiveTargetTransfer(trf)}
                              title="Receive truck shipment at destination site"
                            >
                              Receive
                            </Button>
                          )}

                          {/* View details */}
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Eye className="w-3 h-3" />}
                            onClick={() => {
                              setActiveTransferId(trf.id);
                              setIsDetailsOpen(true);
                            }}
                          >
                            Details
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {isCreateOpen && (
        <CreateTransferModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          sites={sites}
          materials={materials}
          getAuthToken={getAuthToken}
          onSuccess={(newId) => {
            setSuccessNotice('Transfer created successfully.');
            fetchTransfers();
            setActiveTransferId(newId);
            setIsDetailsOpen(true);
          }}
        />
      )}

      {dispatchTargetTransfer && (
        <DispatchTransferModal
          isOpen={Boolean(dispatchTargetTransfer)}
          onClose={() => setDispatchTargetTransfer(null)}
          transfer={dispatchTargetTransfer}
          getAuthToken={getAuthToken}
          onSuccess={() => {
            setSuccessNotice('Trucks successfully dispatched! Inventory deducted from source site.');
            fetchTransfers();
          }}
        />
      )}

      {receiveTargetTransfer && (
        <ReceiveTruckModal
          isOpen={Boolean(receiveTargetTransfer)}
          onClose={() => setReceiveTargetTransfer(null)}
          transfer={receiveTargetTransfer}
          userRole={userRole}
          getAuthToken={getAuthToken}
          onSuccess={() => {
            setSuccessNotice('Shipment receipt recorded! Inventory credited to destination site.');
            fetchTransfers();
          }}
        />
      )}

      {isDetailsOpen && activeTransferId && (
        <TransferDetailsModal
          isOpen={isDetailsOpen}
          onClose={() => {
            setIsDetailsOpen(false);
            setActiveTransferId(null);
          }}
          transferId={activeTransferId}
          userRole={userRole}
          getAuthToken={getAuthToken}
          onOpenDispatch={(trf) => setDispatchTargetTransfer(trf)}
          onOpenReceive={(trf) => setReceiveTargetTransfer(trf)}
        />
      )}
    </div>
  );
};
