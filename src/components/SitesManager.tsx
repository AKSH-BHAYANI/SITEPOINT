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
  Shield,
  FolderArchive,
  Users,
  UserCheck,
  UserX,
  HardHat,
  Briefcase,
  ClipboardList,
  BarChart3
} from 'lucide-react';
import { 
  Site, 
  SiteStatus, 
  CreateSiteRequest, 
  UpdateSiteRequest,
  SiteAssignment,
  AssignableMember,
  SiteArchivalBlockers
} from '../types/site.ts';
import { UserRole } from '../types/auth.ts';
import { getSupabaseClient, getValidAuthToken } from '../lib/supabase.ts';

interface SitesManagerProps {
  userRole?: UserRole;
  companyName?: string;
  onViewTasks?: (siteId: string) => void;
  onViewAnalytics?: (siteId: string) => void;
}

export const SitesManager: React.FC<SitesManagerProps> = ({ 
  userRole = 'boss',
  companyName = 'Company',
  onViewTasks,
  onViewAnalytics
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

  // Phase 3B Crew Assignment Modal State
  const [managingCrewSite, setManagingCrewSite] = useState<Site | null>(null);
  const [crewAssignments, setCrewAssignments] = useState<SiteAssignment[]>([]);
  const [assignableMembers, setAssignableMembers] = useState<AssignableMember[]>([]);
  const [loadingCrew, setLoadingCrew] = useState<boolean>(false);
  const [crewError, setCrewError] = useState<string | null>(null);
  const [crewSuccess, setCrewSuccess] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [assignSubmitting, setAssignSubmitting] = useState<boolean>(false);
  const [unassigningId, setUnassigningId] = useState<string | null>(null);
  const [showCrewHistory, setShowCrewHistory] = useState<boolean>(false);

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
  const [archivalBlockers, setArchivalBlockers] = useState<SiteArchivalBlockers | null>(null);
  const [archivalInstructions, setArchivalInstructions] = useState<string[] | null>(null);

  const isBoss = userRole === 'boss';

  // Helper to fetch authorization token from active session
  const getAuthToken = async (): Promise<string | null> => {
    return await getValidAuthToken();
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

      setSuccessMessage(`Site "${data.site.name}" created successfully.`);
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

  // Handle Edit Open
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

  // Handle Archive Confirm
  const handleArchiveConfirm = async () => {
    if (!archivingSite) return;
    setArchiveSubmitting(true);
    setArchiveError(null);
    setArchivalBlockers(null);
    setArchivalInstructions(null);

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
        if (res.status === 409 && data.code === 'SITE_ARCHIVAL_BLOCKED') {
          setArchivalBlockers(data.blockers || null);
          setArchivalInstructions(data.instructions || null);
          setArchiveError(data.error || 'Cannot archive site with active operational dependencies.');
          return;
        }
        throw new Error(data.error || 'Failed to archive construction site.');
      }

      setSuccessMessage(`Site "${data.site.name}" has been safely archived.`);
      setArchivingSite(null);
      setArchivalBlockers(null);
      setArchivalInstructions(null);
      await fetchSites();
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err: any) {
      setArchiveError(err.message || 'Failed to archive site.');
    } finally {
      setArchiveSubmitting(false);
    }
  };

  // =========================================================================
  // Phase 3B: Crew & Assignments Management
  // =========================================================================

  const openCrewModal = async (site: Site) => {
    setManagingCrewSite(site);
    setCrewError(null);
    setCrewSuccess(null);
    setSelectedMemberId('');
    setShowCrewHistory(false);
    await loadCrewData(site.id);
  };

  const loadCrewData = async (siteId: string) => {
    setLoadingCrew(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session lost.');

      // 1. Fetch assignments for this site
      const assignRes = await fetch(`/api/sites/${siteId}/assignments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const assignData = await assignRes.json();
      if (!assignRes.ok) {
        throw new Error(assignData.error || 'Failed to fetch site crew.');
      }
      setCrewAssignments(assignData.assignments || []);

      // 2. If Boss, fetch assignable company members
      if (isBoss) {
        const membersRes = await fetch('/api/company/assignable-members', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const membersData = await membersRes.json();
        if (membersRes.ok) {
          setAssignableMembers(membersData.members || []);
        }
      }
    } catch (err: any) {
      setCrewError(err.message || 'Failed to load site crew.');
    } finally {
      setLoadingCrew(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingCrewSite || !selectedMemberId) return;

    setAssignSubmitting(true);
    setCrewError(null);
    setCrewSuccess(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session lost.');

      const res = await fetch(`/api/sites/${managingCrewSite.id}/assignments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: selectedMemberId }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to assign member to site.');
      }

      setCrewSuccess(data.message || 'Personnel assigned to site successfully.');
      setSelectedMemberId('');
      await loadCrewData(managingCrewSite.id);
    } catch (err: any) {
      setCrewError(err.message || 'Failed to assign personnel.');
    } finally {
      setAssignSubmitting(false);
    }
  };

  const handleUnassignSubmit = async (assignmentId: string) => {
    if (!managingCrewSite) return;

    setUnassigningId(assignmentId);
    setCrewError(null);
    setCrewSuccess(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session lost.');

      const res = await fetch(`/api/sites/${managingCrewSite.id}/assignments/${assignmentId}/unassign`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to unassign personnel.');
      }

      setCrewSuccess('Personnel soft-unassigned; assignment history preserved.');
      await loadCrewData(managingCrewSite.id);
    } catch (err: any) {
      setCrewError(err.message || 'Failed to unassign personnel.');
    } finally {
      setUnassigningId(null);
    }
  };

  // Crew filtering
  const activeCrew = useMemo(() => {
    return crewAssignments.filter((a) => a.status === 'active');
  }, [crewAssignments]);

  const pastCrew = useMemo(() => {
    return crewAssignments.filter((a) => a.status === 'inactive');
  }, [crewAssignments]);

  const unassignedMembers = useMemo(() => {
    const activeUserIds = new Set(activeCrew.map((a) => a.userId));
    return assignableMembers.filter((m) => !activeUserIds.has(m.userId));
  }, [assignableMembers, activeCrew]);

  return (
    <div className="space-y-5">
      {/* Header & Primary Controls */}
      <div className="bg-white border border-slate-200/90 rounded-lg p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Building className="w-5 h-5 text-amber-500" />
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              {isBoss ? 'Construction Sites Directory' : 'Assigned Construction Sites'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-xl leading-relaxed">
            {isBoss 
              ? 'Manage company construction projects, site crew assignments, and operational lifecycle.' 
              : `Active construction sites assigned to your ${userRole.replace('_', ' ')} profile.`}
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={fetchSites}
            disabled={loading}
            title="Refresh sites list"
            className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors disabled:opacity-50 shadow-2xs cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          </button>
          {isBoss && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-medium text-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Site</span>
            </button>
          )}
        </div>
      </div>

      {/* Success Notification */}
      {successMessage && (
        <div className="flex items-center space-x-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs shadow-2xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium">{successMessage}</span>
        </div>
      )}

      {/* Global Error Notification */}
      {error && (
        <div className="flex items-center space-x-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs shadow-2xs">
          <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span className="font-medium">{error}</span>
        </div>
      )}

      {/* Summary KPI Cards (Boss Only) */}
      {isBoss && (
        <div className="grid grid-cols-3 gap-3">
          <div className="p-4 rounded-xl border border-[#EAECEF] bg-white">
            <span className="text-xs font-medium text-[#6B7280] block">Total Sites</span>
            <span className="text-2xl font-semibold tabular-nums text-[#111827] mt-1 block">{stats.total}</span>
          </div>
          <div className="p-4 rounded-xl border border-[#EAECEF] bg-white">
            <span className="text-xs font-medium text-[#6B7280] block">Active Sites</span>
            <span className="text-2xl font-semibold tabular-nums text-[#059669] mt-1 block">{stats.active}</span>
          </div>
          <div className="p-4 rounded-xl border border-[#EAECEF] bg-white">
            <span className="text-xs font-medium text-[#6B7280] block">Archived</span>
            <span className="text-2xl font-semibold tabular-nums text-[#6B7280] mt-1 block">{stats.archived}</span>
          </div>
        </div>
      )}

      {/* Search & Filters Toolbar */}
      <div className="bg-white border border-slate-200/90 rounded-lg p-3 sm:p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by site name, code, or location..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 hover:border-slate-300 bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:border-amber-500 transition-colors"
          />
        </div>

        {/* Status Tab Filter (Boss Only) */}
        {isBoss && (
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 gap-0.5 bg-slate-50 self-start sm:self-auto shrink-0">
            <button
              type="button"
              data-solid-active={statusFilter === 'all' ? 'true' : 'false'}
              onClick={() => setStatusFilter('all')}
              className={`sp-no-hover sp-nav-pill px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                  : 'text-slate-600'
              }`}
            >
              All ({stats.total})
            </button>
            <button
              type="button"
              data-solid-active={statusFilter === 'active' ? 'true' : 'false'}
              onClick={() => setStatusFilter('active')}
              className={`sp-no-hover sp-nav-pill px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                  : 'text-slate-600'
              }`}
            >
              Active ({stats.active})
            </button>
            <button
              type="button"
              data-solid-active={statusFilter === 'archived' ? 'true' : 'false'}
              onClick={() => setStatusFilter('archived')}
              className={`sp-no-hover sp-nav-pill px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                statusFilter === 'archived'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50'
                  : 'text-slate-600'
              }`}
            >
              Archived ({stats.archived})
            </button>
          </div>
        )}
      </div>

      {/* Sites List */}
      {loading ? (
        <div className="p-12 text-center">
          <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto mb-2" />
          <p className="text-xs text-slate-500">Loading construction sites...</p>
        </div>
      ) : filteredSites.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-800">
              {isBoss ? 'No Construction Sites Found' : 'No Active Site Assignments Found'}
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
              {isBoss ? (
                searchQuery || statusFilter !== 'all'
                  ? 'No sites match the specified filter or query criteria.'
                  : 'Get started by creating your company’s first construction site.'
              ) : (
                'You are not currently assigned to any active construction sites. Your Company Executive will assign you to project sites.'
              )}
            </p>
          </div>
          {isBoss && !searchQuery && statusFilter === 'all' && (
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
                className={`border rounded-lg p-4 transition-all ${
                  isArchived 
                    ? 'border-slate-200 bg-slate-50/70 opacity-80' 
                    : 'border-slate-200 bg-white hover:border-slate-300 shadow-xs'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-[#FFF7ED] border border-[#FED7AA] text-[#F97316]">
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

                  {/* Actions */}
                  <div className="flex items-center space-x-2 self-end sm:self-start flex-shrink-0">
                    {/* Tasks Button */}
                    {onViewTasks && (
                      <button
                        onClick={() => onViewTasks(site.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors shadow-2xs"
                      >
                        <ClipboardList className="w-3.5 h-3.5 text-amber-600" />
                        <span>Tasks</span>
                      </button>
                    )}

                    {/* Analytics Button */}
                    {onViewAnalytics && (
                      <button
                        onClick={() => onViewAnalytics(site.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold transition-colors shadow-2xs"
                      >
                        <BarChart3 className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Analytics</span>
                      </button>
                    )}

                    {/* Crew Button for all roles with site access */}
                    <button
                      onClick={() => openCrewModal(site)}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 text-amber-900 text-xs font-semibold transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-amber-700" />
                      <span>{isBoss ? 'Manage Crew' : 'View Crew'}</span>
                    </button>

                    {isBoss && !isArchived && (
                      <>
                        <button
                          onClick={() => openEditModal(site)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => {
                            setArchivingSite(site);
                            setArchiveError(null);
                            setArchivalBlockers(null);
                            setArchivalInstructions(null);
                          }}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-medium transition-colors cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archive</span>
                        </button>
                      </>
                    )}

                    {isBoss && isArchived && (
                      <span className="text-[11px] font-medium text-slate-400 italic">
                        Archived (frozen)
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
          <div className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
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
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Site Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Riverside Commercial Complex"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Site Code * (Unique within company)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., RIV-01"
                  value={createForm.code}
                  onChange={(e) => setCreateForm({ ...createForm, code: e.target.value.toUpperCase() })}
                  className="w-full font-mono uppercase px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Uppercase letters, numbers, hyphens, and underscores only.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Location / Address (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., 100 Waterfront Drive, Sector 4"
                  value={createForm.location}
                  onChange={(e) => setCreateForm({ ...createForm, location: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Project Description (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Brief description of the construction project and scope..."
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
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
          <div className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center space-x-2">
                <Edit3 className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900">Edit Construction Site</h3>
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

              {/* Immutable Site Code Notice */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-xs text-slate-600 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Site Code</span>
                  <span className="font-mono font-bold text-slate-900">{editingSite.code}</span>
                </div>
                <span className="text-[10px] font-semibold text-slate-500 bg-slate-200 px-2 py-0.5 rounded">
                  Immutable
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Site Name *
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Location / Address
                </label>
                <input
                  type="text"
                  placeholder="e.g., 100 Waterfront Drive"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Project Description
                </label>
                <textarea
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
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
          <div className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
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
              {archiveError && !archivalBlockers && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{archiveError}</span>
                </div>
              )}

              {/* R-01 Structured Blocker Alert */}
              {archivalBlockers && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-3.5 space-y-3">
                  <div className="flex items-center space-x-2 text-rose-900 font-bold text-xs">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Archival Blocked — Active Dependencies Detected</span>
                  </div>

                  <p className="text-[11px] text-rose-800 leading-relaxed">
                    This construction site cannot be archived because active resources or unresolved logistics cycles remain tied to it.
                  </p>

                  <div className="space-y-1.5 pt-1">
                    {archivalBlockers.pending_transfers && (
                      <div className="bg-white/80 border border-rose-200 rounded-lg p-2 text-xs flex items-start justify-between gap-2">
                        <div>
                          <span className="font-bold text-rose-900 block">In-Transit Material Transfers</span>
                          <span className="text-[11px] text-rose-700">{archivalBlockers.pending_transfers.message}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-100 text-rose-800 shrink-0">
                          {archivalBlockers.pending_transfers.count} active
                        </span>
                      </div>
                    )}

                    {archivalBlockers.remaining_inventory && (
                      <div className="bg-white/80 border border-rose-200 rounded-lg p-2 text-xs flex items-start justify-between gap-2">
                        <div>
                          <span className="font-bold text-rose-900 block">Remaining Material Stock</span>
                          <span className="text-[11px] text-rose-700">{archivalBlockers.remaining_inventory.message}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-100 text-rose-800 shrink-0">
                          {archivalBlockers.remaining_inventory.count} items
                        </span>
                      </div>
                    )}

                    {archivalBlockers.assigned_workers && (
                      <div className="bg-white/80 border border-rose-200 rounded-lg p-2 text-xs flex items-start justify-between gap-2">
                        <div>
                          <span className="font-bold text-rose-900 block">Assigned Craft Workers</span>
                          <span className="text-[11px] text-rose-700">{archivalBlockers.assigned_workers.message}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-100 text-rose-800 shrink-0">
                          {archivalBlockers.assigned_workers.count} workers
                        </span>
                      </div>
                    )}

                    {archivalBlockers.assigned_equipment && (
                      <div className="bg-white/80 border border-rose-200 rounded-lg p-2 text-xs flex items-start justify-between gap-2">
                        <div>
                          <span className="font-bold text-rose-900 block">Deployed Equipment Assets</span>
                          <span className="text-[11px] text-rose-700">{archivalBlockers.assigned_equipment.message}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-100 text-rose-800 shrink-0">
                          {archivalBlockers.assigned_equipment.count} assets
                        </span>
                      </div>
                    )}
                  </div>

                  {archivalInstructions && archivalInstructions.length > 0 && (
                    <div className="pt-2 border-t border-rose-200/80">
                      <span className="text-[11px] font-bold text-rose-900 block mb-1">Required Action Steps:</span>
                      <ul className="list-disc list-inside space-y-0.5 text-[11px] text-rose-800">
                        {archivalInstructions.map((inst, idx) => (
                          <li key={idx}>{inst}</li>
                        ))}
                      </ul>
                    </div>
                  )}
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
                  SITEPOINT never hard-deletes construction sites. Archiving freezes the site from active field execution while preserving all historical logs, audits, and compliance records. Assigned Project Managers and Site Engineers will lose access to this site immediately upon archiving.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setArchivingSite(null);
                    setArchivalBlockers(null);
                    setArchivalInstructions(null);
                    setArchiveError(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium cursor-pointer"
                >
                  {archivalBlockers ? 'Close' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleArchiveConfirm}
                  disabled={archiveSubmitting || !!archivalBlockers}
                  className={`inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg font-bold text-xs disabled:opacity-50 transition-colors ${
                    archivalBlockers 
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
                  }`}
                >
                  {archiveSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Archiving...</span>
                    </>
                  ) : archivalBlockers ? (
                    <span>Resolve Blockers First</span>
                  ) : (
                    <span>Confirm Archive</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: Site Crew & Assignments Management (Phase 3B) */}
      {/* ========================================================================= */}
      {managingCrewSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-lg max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center space-x-2">
                <Users className="w-4 h-4 text-amber-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isBoss ? 'Site Crew Management' : 'Assigned Site Crew'}
                  </h3>
                  <div className="flex items-center space-x-1.5 text-[11px] text-slate-500">
                    <span className="font-mono text-slate-800 font-bold">{managingCrewSite.code}</span>
                    <span>·</span>
                    <span className="truncate max-w-[220px]">{managingCrewSite.name}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setManagingCrewSite(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {crewSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>{crewSuccess}</span>
                </div>
              )}

              {crewError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  <span>{crewError}</span>
                </div>
              )}

              {/* Assignment Form (Boss Only, Active Sites Only) */}
              {isBoss && managingCrewSite.status === 'active' && (
                <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/40 space-y-2.5">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-900">
                    <UserCheck className="w-4 h-4 text-amber-600" />
                    <span>Assign Company Personnel</span>
                  </div>

                  <form onSubmit={handleAssignSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-amber-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    >
                      <option value="">Select active PM or Site Engineer...</option>
                      {unassignedMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.fullName} ({m.loginIdentifier}) — {m.role === 'project_manager' ? 'Project Manager' : 'Site Engineer'}
                        </option>
                      ))}
                    </select>

                    <button
                      type="submit"
                      disabled={assignSubmitting || !selectedMemberId}
                      className="inline-flex items-center justify-center space-x-1 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50 transition-colors"
                    >
                      {assignSubmitting ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Assigning...</span>
                        </>
                      ) : (
                        <span>Assign to Site</span>
                      )}
                    </button>
                  </form>
                  {unassignedMembers.length === 0 && (
                    <p className="text-[11px] text-amber-700">
                      All active PMs and Site Engineers are currently assigned to this site.
                    </p>
                  )}
                </div>
              )}

              {/* Active Crew Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Active Site Crew ({activeCrew.length})
                  </h4>
                  {pastCrew.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowCrewHistory(!showCrewHistory)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline"
                    >
                      {showCrewHistory ? 'Hide Past Crew' : `View Past Crew (${pastCrew.length})`}
                    </button>
                  )}
                </div>

                {loadingCrew ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    <RefreshCw className="w-4 h-4 animate-spin text-amber-500 mx-auto mb-1.5" />
                    <span>Loading crew assignments...</span>
                  </div>
                ) : activeCrew.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    No active personnel assigned to this site.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeCrew.map((assignment) => {
                      const isPM = assignment.assignedRole === 'project_manager';

                      return (
                        <div
                          key={assignment.id}
                          className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white"
                        >
                          <div className="flex items-center space-x-3">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                              isPM 
                                ? 'bg-sky-50 text-sky-600 border border-sky-200' 
                                : 'bg-amber-50 text-amber-600 border border-amber-200'
                            }`}>
                              {isPM ? <Briefcase className="w-4 h-4" /> : <HardHat className="w-4 h-4" />}
                            </div>
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="text-xs font-bold text-slate-900">
                                  {assignment.userName || 'Personnel Member'}
                                </span>
                                <span className="font-mono text-[10px] text-slate-500">
                                  @{assignment.userLoginIdentifier || 'unknown'}
                                </span>
                              </div>
                              <div className="flex items-center space-x-2 mt-0.5">
                                <span className={`text-[10px] font-bold uppercase px-1.5 py-0.2 rounded border ${
                                  isPM 
                                    ? 'bg-sky-50 text-sky-800 border-sky-200' 
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}>
                                  {isPM ? 'Project Manager' : 'Site Engineer'}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  Assigned {new Date(assignment.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Unassign button (Boss only) */}
                          {isBoss && (
                            <button
                              type="button"
                              onClick={() => handleUnassignSubmit(assignment.id)}
                              disabled={unassigningId === assignment.id}
                              title="Soft-unassign from site"
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-[11px] font-medium transition-colors disabled:opacity-50"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>{unassigningId === assignment.id ? 'Unassigning...' : 'Unassign'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Past Crew History (Preserved History) */}
              {showCrewHistory && pastCrew.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-600">
                    <Shield className="w-3.5 h-3.5 text-slate-400" />
                    <span>Historical / Unassigned Personnel</span>
                  </div>
                  <div className="space-y-1.5">
                    {pastCrew.map((past) => (
                      <div
                        key={past.id}
                        className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 bg-slate-50 text-xs text-slate-600"
                      >
                        <div>
                          <span className="font-semibold text-slate-800">{past.userName || 'Member'}</span>{' '}
                          <span className="text-[10px] uppercase font-bold text-slate-500">
                            ({past.assignedRole.replace('_', ' ')})
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Unassigned {past.unassignedAt ? new Date(past.unassignedAt).toLocaleDateString() : 'Historical'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setManagingCrewSite(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
