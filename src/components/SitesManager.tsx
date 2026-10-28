import React, { useState, useEffect, useMemo } from 'react';
import { 
  Building, 
  Plus, 
  Search, 
  MapPin, 
  Calendar, 
  Archive, 
  Edit3, 
  AlertCircle, 
  CheckCircle2, 
  X, 
  RefreshCw,
  FileText,
  Shield,
  FolderArchive
} from 'lucide-react';
import { Site, SiteStatus, CreateSiteRequest, UpdateSiteRequest } from '../types/site.ts';
import { UserRole } from '../types/auth.ts';
import { getSupabaseClient } from '../lib/supabase.ts';

interface SitesManagerProps {
  userRole?: UserRole;
  companyName?: string;
}

export const SitesManager: React.FC<SitesManagerProps> = ({ 
  userRole = 'boss',
  companyName = 'Company'
}) => {
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [archivingSite, setArchivingSite] = useState<Site | null>(null);

  // Form states
  const [createForm, setCreateForm] = useState<CreateSiteRequest>({
    name: '',
    code: '',
    location: '',
    description: '',
  });
  const [createSubmitting, setCreateSubmitting] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editForm, setEditForm] = useState<UpdateSiteRequest>({
    name: '',
    location: '',
    description: '',
  });
  const [editSubmitting, setEditSubmitting] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [archiveSubmitting, setArchiveSubmitting] = useState<boolean>(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const isBoss = userRole === 'boss';

  // Helper to fetch authorization token from active session
  const getAuthToken = async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  };

  const fetchSites = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError('Authentication session not found.');
        setLoading(false);
        return;
      }

      const res = await fetch('/api/sites', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch construction sites.');
      }

      setSites(data.sites || []);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred while loading sites.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSites();
  }, []);

  // Filtered sites
  const filteredSites = useMemo(() => {
    return sites.filter((site) => {
      const matchesStatus = 
        statusFilter === 'all' ? true : site.status === statusFilter;
      const q = searchQuery.toLowerCase().trim();
      const matchesQuery = 
        !q ||
        site.name.toLowerCase().includes(q) ||
        site.code.toLowerCase().includes(q) ||
        (site.location && site.location.toLowerCase().includes(q));
      return matchesStatus && matchesQuery;
    });
  }, [sites, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = sites.length;
    const active = sites.filter((s) => s.status === 'active').length;
    const archived = sites.filter((s) => s.status === 'archived').length;
    return { total, active, archived };
  }, [sites]);

  // Handle Create
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateSubmitting(true);
    setCreateError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session lost. Please refresh.');

      const res = await fetch('/api/sites', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(createForm),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create construction site.');
      }

      setSuccessMessage(`Site "${data.site.name}" (${data.site.code}) successfully created.`);
      setIsCreateOpen(false);
      setCreateForm({ name: '', code: '', location: '', description: '' });
      await fetchSites();
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create site.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (site: Site) => {
    setEditingSite(site);
    setEditForm({
      name: site.name,
      location: site.location || '',
      description: site.description || '',
    });
    setEditError(null);
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSite) return;

    setEditSubmitting(true);
    setEditError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session lost.');

      const res = await fetch(`/api/sites/${editingSite.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editForm),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update construction site.');
      }

      setSuccessMessage(`Site "${data.site.name}" updated successfully.`);
      setEditingSite(null);
      await fetchSites();
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update site.');
    } finally {
      setEditSubmitting(false);
    }
  };

  // Handle Archive
  const handleArchiveConfirm = async () => {
    if (!archivingSite) return;

    setArchiveSubmitting(true);
    setArchiveError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session lost.');

      const res = await fetch(`/api/sites/${archivingSite.id}/archive`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to archive construction site.');
      }

      setSuccessMessage(`Site "${archivingSite.name}" (${archivingSite.code}) has been archived.`);
      setArchivingSite(null);
      await fetchSites();
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err: any) {
      setArchiveError(err.message || 'Failed to archive site.');
    } finally {
      setArchiveSubmitting(false);
    }
  };

  // Non-Boss Fail-Closed View
  if (!isBoss) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <Building className="w-5 h-5 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Construction Sites Directory
            </h2>
          </div>
          <span className="px-2.5 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
            Phase 3A
          </span>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-5 space-y-3">
          <div className="flex items-start space-x-3">
            <Shield className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">
                Site Assignments Active in Phase 3B
              </p>
              <p className="leading-relaxed">
                You are enrolled in <span className="font-semibold text-slate-900">{companyName}</span> as a{' '}
                <span className="font-semibold uppercase text-amber-900">{userRole.replace('_', ' ')}</span>.
                Under Phase 3A security architecture, site creation and directory management are reserved for the Company Executive.
              </p>
              <p className="text-slate-500 pt-1">
                Once Phase 3B is activated, your individual project site assignments and daily logs will appear directly in this panel.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-6">
      {/* Header & Primary Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center space-x-2">
            <Building className="w-5 h-5 text-amber-500" />
            <h2 className="text-base font-bold text-slate-900">Construction Sites</h2>
            <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
              Phase 3A
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manage company project locations, site identifiers, and operational lifecycle.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={fetchSites}
            disabled={loading}
            title="Refresh sites list"
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>New Site</span>
          </button>
        </div>
      </div>

      {/* Success Notification */}
      {successMessage && (
        <div className="flex items-center space-x-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="font-medium">{successMessage}</span>
        </div>
      )}

      {/* Global Error Notification */}
      {error && (
        <div className="flex items-center space-x-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
          <span className="text-[11px] font-medium text-slate-500 block uppercase">Total Sites</span>
          <span className="text-lg font-extrabold text-slate-900">{stats.total}</span>
        </div>
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50">
          <span className="text-[11px] font-medium text-emerald-700 block uppercase">Active Sites</span>
          <span className="text-lg font-extrabold text-emerald-800">{stats.active}</span>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
          <span className="text-[11px] font-medium text-slate-500 block uppercase">Archived</span>
          <span className="text-lg font-extrabold text-slate-700">{stats.archived}</span>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by site name, code, or location..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
          />
        </div>

        {/* Status Tab Filter */}
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 self-start sm:self-auto">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              statusFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({stats.total})
          </button>
          <button
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              statusFilter === 'active'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active ({stats.active})
          </button>
          <button
            onClick={() => setStatusFilter('archived')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              statusFilter === 'archived'
                ? 'bg-white text-slate-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Archived ({stats.archived})
          </button>
        </div>
      </div>

      {/* Sites List */}
      {loading ? (
        <div className="p-12 text-center">
          <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto mb-2" />
          <p className="text-xs text-slate-500">Loading construction sites...</p>
        </div>
      ) : filteredSites.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-800">No Construction Sites Found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
              {searchQuery || statusFilter !== 'all'
                ? 'No sites match the specified filter or query criteria.'
                : 'Get started by creating your company’s first construction site.'}
            </p>
          </div>
          {!searchQuery && statusFilter === 'all' && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Site</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSites.map((site) => {
            const isArchived = site.status === 'archived';

            return (
              <div
                key={site.id}
                className={`border rounded-xl p-4 transition-all ${
                  isArchived 
                    ? 'border-slate-200 bg-slate-50/70 opacity-80' 
                    : 'border-slate-200 bg-white hover:border-slate-300 shadow-xs'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-amber-300">
                        {site.code}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">
                        {site.name}
                      </h3>
                      <span
                        className={`inline-flex items-center space-x-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                          isArchived
                            ? 'bg-slate-200 text-slate-700 border-slate-300'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {isArchived ? (
                          <>
                            <FolderArchive className="w-3 h-3" />
                            <span>Archived</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Active</span>
                          </>
                        )}
                      </span>
                    </div>

                    {/* Location & Metadata */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-0.5">
                      {site.location && (
                        <div className="flex items-center space-x-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{site.location}</span>
                        </div>
                      )}
                      <div className="flex items-center space-x-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>Created {new Date(site.createdAt).toLocaleDateString()}</span>
                      </div>
                      {site.archivedAt && (
                        <div className="flex items-center space-x-1 text-slate-400">
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archived {new Date(site.archivedAt).toLocaleDateString()}</span>
                        </div>
                      )}
                    </div>

                    {site.description && (
                      <p className="text-xs text-slate-600 pt-1 line-clamp-2">
                        {site.description}
                      </p>
                    )}
                  </div>

                  {/* Actions for Boss */}
                  <div className="flex items-center space-x-2 self-end sm:self-start flex-shrink-0">
                    {!isArchived ? (
                      <>
                        <button
                          onClick={() => openEditModal(site)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => setArchivingSite(site)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-medium transition-colors"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archive</span>
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-400 italic">
                        Record preserved (read-only)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: Create Construction Site */}
      {/* ========================================================================= */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center space-x-2">
                <Building className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900">Create Construction Site</h3>
              </div>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-4 space-y-3.5">
              {createError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Site Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Riverside Tower Phase 1"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Unique Site Code <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. RIV-01"
                  value={createForm.code}
                  onChange={(e) => setCreateForm({ ...createForm, code: e.target.value.toUpperCase() })}
                  className="w-full font-mono uppercase px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Alphanumeric code, dashes, underscores only. Immutable once created.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Address / Location (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 104 Industrial Parkway, Sector 4"
                  value={createForm.location}
                  onChange={(e) => setCreateForm({ ...createForm, location: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Site Description (Optional)
                </label>
                <textarea
                  rows={3}
                  placeholder="Scope of work, key structural milestones, or project overview..."
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50"
                >
                  {createSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <span>Create Site</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: Edit Construction Site */}
      {/* ========================================================================= */}
      {editingSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center space-x-2">
                <Edit3 className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900">Edit Site Details</h3>
              </div>
              <button
                onClick={() => setEditingSite(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-4 space-y-3.5">
              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              {/* Immutable Site Code Badge */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Site Code (Immutable):</span>
                  <span className="font-mono font-bold text-slate-900 bg-slate-200 px-2 py-0.5 rounded">
                    {editingSite.code}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">
                  Site code and tenant association cannot be changed after creation.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Site Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Address / Location (Optional)
                </label>
                <input
                  type="text"
                  value={editForm.location || ''}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={editForm.description || ''}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSite(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50"
                >
                  {editSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: Archive Confirmation */}
      {/* ========================================================================= */}
      {archivingSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-rose-50">
              <div className="flex items-center space-x-2">
                <Archive className="w-4 h-4 text-rose-600" />
                <h3 className="text-sm font-bold text-rose-950">Archive Construction Site</h3>
              </div>
              <button
                onClick={() => setArchivingSite(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5">
              {archiveError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{archiveError}</span>
                </div>
              )}

              <p className="text-xs text-slate-700 leading-relaxed">
                Are you sure you want to archive site{' '}
                <span className="font-bold text-slate-900">"{archivingSite.name}"</span> (
                <span className="font-mono text-amber-800 font-bold">{archivingSite.code}</span>)?
              </p>

              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                <div className="flex items-center space-x-1 font-bold">
                  <Shield className="w-3.5 h-3.5 text-amber-600" />
                  <span>Soft-Delete & Audit Integrity</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  SITEPOINT never hard-deletes construction sites. Archiving freezes the site from active field execution while preserving all historical logs, audits, and compliance records.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setArchivingSite(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleArchiveConfirm}
                  disabled={archiveSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs disabled:opacity-50"
                >
                  {archiveSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Archiving...</span>
                    </>
                  ) : (
                    <span>Confirm Archive</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
