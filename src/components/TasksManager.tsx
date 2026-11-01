import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ClipboardList,
  Plus,
  Search,
  Filter,
  Calendar,
  User,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  RefreshCw,
  Building,
  History,
  ArrowRight,
  ShieldAlert,
  X,
  MessageSquare,
  ChevronDown,
  Layers,
  Flame,
  Check,
  HardHat,
  Briefcase,
  Camera,
  UploadCloud,
  Eye,
  MapPin
} from 'lucide-react';
import { 
  Task, 
  TaskStatus, 
  TaskPriority, 
  TaskStatusHistory, 
  AssignableCrewMember,
  CreateTaskRequest 
} from '../types/task.ts';
import { Site } from '../types/site.ts';
import { UserRole } from '../types/auth.ts';
import { getSupabaseClient } from '../lib/supabase.ts';
import { computeSynchronizedSiteId, resolveAutoSelectedSiteId } from '../lib/task-site-sync.ts';
import { useSiteContext } from '../contexts/SiteContext.tsx';

interface TasksManagerProps {
  userRole?: UserRole;
  currentUserId?: string;
  initialSiteId?: string | null;
  onNavigateSites?: () => void;
}

export const TasksManager: React.FC<TasksManagerProps> = ({
  userRole = 'boss',
  currentUserId,
  initialSiteId,
  onNavigateSites
}) => {
  // Sites state
  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>(initialSiteId || '');
  const [loadingSites, setLoadingSites] = useState<boolean>(true);

  const { selectedSiteId: globalSiteId, setSelectedSiteId: setGlobalSiteId } = useSiteContext();

  // Synchronize with global site context when changed via TopBar
  useEffect(() => {
    if (globalSiteId && globalSiteId !== 'all' && globalSiteId !== selectedSiteId) {
      setSelectedSiteId(globalSiteId);
    }
  }, [globalSiteId, selectedSiteId]);

  // Track initialSiteId prop changes to synchronize without clobbering user selection
  const prevInitialSiteIdRef = useRef<string | null | undefined>(initialSiteId);
  const initialSiteIdRef = useRef<string | null | undefined>(initialSiteId);
  initialSiteIdRef.current = initialSiteId;

  // Tasks state
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadingTasks, setLoadingTasks] = useState<boolean>(false);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [tasksSuccess, setTasksSuccess] = useState<string | null>(null);

  // Crew state for assignment
  const [siteCrew, setSiteCrew] = useState<AssignableCrewMember[]>([]);
  const [loadingCrew, setLoadingCrew] = useState<boolean>(false);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TaskPriority>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createSubmitting, setCreateSubmitting] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<CreateTaskRequest>({
    title: '',
    description: '',
    priority: 'MEDIUM',
    status: 'TODO',
    assignedTo: '',
    dueDate: '',
  });

  // Transition modal state
  const [transitioningTask, setTransitioningTask] = useState<Task | null>(null);
  const [targetStatus, setTargetStatus] = useState<TaskStatus>('IN_PROGRESS');
  const [transitionNote, setTransitionNote] = useState<string>('');
  const [transitionSubmitting, setTransitionSubmitting] = useState<boolean>(false);
  const [transitionError, setTransitionError] = useState<string | null>(null);

  // Evidence upload state for status transition (DONE)
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState<string | null>(null);
  const [evidenceUploadError, setEvidenceUploadError] = useState<string | null>(null);

  // Evidence viewer modal state (lightbox)
  const [viewingEvidenceModal, setViewingEvidenceModal] = useState<{
    isOpen: boolean;
    url: string | null;
    title: string;
    metadata?: any;
    loading: boolean;
    error?: string | null;
  }>({
    isOpen: false,
    url: null,
    title: '',
    loading: false,
  });

  // History modal state
  const [historyTask, setHistoryTask] = useState<Task | null>(null);
  const [taskHistory, setTaskHistory] = useState<TaskStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Get active JWT token
  const getAuthToken = async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  };

  // Find currently selected site
  const selectedSite = useMemo(() => {
    return sites.find(s => s.id === selectedSiteId) || null;
  }, [sites, selectedSiteId]);

  const isSiteArchived = selectedSite?.status === 'archived';

  // 1. Fetch user-accessible sites
  const fetchSites = useCallback(async () => {
    setLoadingSites(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch('/api/sites', {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch sites (${response.status})`);
      }

      const data = await response.json();
      const loadedSites: Site[] = data.sites || [];
      setSites(loadedSites);

      // Auto-select site if none selected yet or if current selection is invalid
      if (loadedSites.length > 0) {
        setSelectedSiteId(prevSelected => {
          return resolveAutoSelectedSiteId(loadedSites, prevSelected, initialSiteIdRef.current);
        });
      }
    } catch (err: any) {
      setTasksError(err.message || 'Failed to load construction sites.');
    } finally {
      setLoadingSites(false);
    }
  }, []);

  // 2. Fetch tasks for selected site
  const fetchTasks = useCallback(async (siteId: string) => {
    if (!siteId) {
      setTasks([]);
      return;
    }

    setLoadingTasks(true);
    setTasksError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch(`/api/sites/${siteId}/tasks`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch tasks (${response.status})`);
      }

      const data = await response.json();
      setTasks(data.tasks || []);
    } catch (err: any) {
      setTasksError(err.message || 'Failed to load tasks for this construction site.');
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  // 3. Fetch assignable crew for selected site
  const fetchCrew = useCallback(async (siteId: string) => {
    if (!siteId) {
      setSiteCrew([]);
      return;
    }

    setLoadingCrew(true);
    try {
      const token = await getAuthToken();
      if (!token) return;

      const response = await fetch(`/api/sites/${siteId}/assignable-crew`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        setSiteCrew(data.crew || []);
      }
    } catch (err) {
      console.warn('Failed to fetch assignable crew:', err);
    } finally {
      setLoadingCrew(false);
    }
  }, []);

  // Synchronize selectedSiteId when initialSiteId prop changes from parent while mounted
  useEffect(() => {
    const sync = computeSynchronizedSiteId({
      prevInitialSiteId: prevInitialSiteIdRef.current,
      currentInitialSiteId: initialSiteId,
      currentSelectedSiteId: selectedSiteId,
      loadedSites: sites,
    });

    if (initialSiteId !== prevInitialSiteIdRef.current) {
      prevInitialSiteIdRef.current = initialSiteId;
    }

    if (sync.shouldUpdate) {
      setSelectedSiteId(sync.nextSelectedSiteId);
    }
  }, [initialSiteId, selectedSiteId, sites]);

  // Initial load of sites (runs once on mount)
  useEffect(() => {
    fetchSites();
  }, [fetchSites]);

  // When selectedSiteId changes, fetch tasks and crew
  useEffect(() => {
    if (selectedSiteId) {
      fetchTasks(selectedSiteId);
      fetchCrew(selectedSiteId);
    }
  }, [selectedSiteId, fetchTasks, fetchCrew]);

  // Filter tasks in memory
  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      // Status filter
      if (statusFilter !== 'ALL' && task.status !== statusFilter) {
        return false;
      }
      // Priority filter
      if (priorityFilter !== 'ALL' && task.priority !== priorityFilter) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = task.title.toLowerCase().includes(q);
        const matchDesc = task.description?.toLowerCase().includes(q) || false;
        const matchAssignee = task.assigneeName?.toLowerCase().includes(q) || false;
        const matchCreator = task.creatorName?.toLowerCase().includes(q) || false;
        if (!matchTitle && !matchDesc && !matchAssignee && !matchCreator) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, statusFilter, priorityFilter, searchQuery]);

  // Task summary statistics
  const stats = useMemo(() => {
    const total = tasks.length;
    const todo = tasks.filter(t => t.status === 'TODO').length;
    const inProgress = tasks.filter(t => t.status === 'IN_PROGRESS').length;
    const blocked = tasks.filter(t => t.status === 'BLOCKED').length;
    const done = tasks.filter(t => t.status === 'DONE').length;
    return { total, todo, inProgress, blocked, done };
  }, [tasks]);

  // Handle Create Task submission
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSiteId) return;

    if (!createForm.title.trim()) {
      setCreateError('Task title is required.');
      return;
    }

    setCreateSubmitting(true);
    setCreateError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const payload: CreateTaskRequest = {
        title: createForm.title.trim(),
        description: createForm.description?.trim() || null,
        priority: createForm.priority,
        status: createForm.status,
        assignedTo: createForm.assignedTo || null,
        dueDate: createForm.dueDate || null,
      };

      const response = await fetch(`/api/sites/${selectedSiteId}/tasks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Failed to create task (${response.status})`);
      }

      setTasksSuccess(`Task "${data.task.title}" created successfully.`);
      setIsCreateOpen(false);
      setCreateForm({
        title: '',
        description: '',
        priority: 'MEDIUM',
        status: 'TODO',
        assignedTo: '',
        dueDate: '',
      });
      // Refresh task list
      await fetchTasks(selectedSiteId);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create task.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  // Helper for human-readable file sizes
  const formatFileSize = (bytes?: number): string => {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  // Open Status Transition Modal
  const handleOpenTransition = (task: Task, nextStatus: TaskStatus) => {
    setTransitioningTask(task);
    setTargetStatus(nextStatus);
    setTransitionNote('');
    setTransitionError(null);
    setEvidenceFile(null);
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
      setEvidencePreviewUrl(null);
    }
    setEvidenceUploadError(null);
  };

  // Handle Evidence Photo File Selection
  const handleEvidenceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEvidenceUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setEvidenceUploadError('Only JPEG, PNG, or WebP images are allowed.');
      return;
    }

    const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
    if (file.size > MAX_SIZE) {
      setEvidenceUploadError('Image size exceeds 5 MB limit.');
      return;
    }

    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
    }

    setEvidenceFile(file);
    setEvidencePreviewUrl(URL.createObjectURL(file));
  };

  // Remove Selected Evidence Photo
  const handleRemoveEvidencePhoto = () => {
    setEvidenceFile(null);
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
      setEvidencePreviewUrl(null);
    }
    setEvidenceUploadError(null);
  };

  // View Task Completion Evidence
  const handleViewTaskEvidence = async (task: Task) => {
    setViewingEvidenceModal({
      isOpen: true,
      url: null,
      title: `Completion Proof: ${task.title}`,
      loading: true,
      error: null,
    });

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch(`/api/tasks/${task.id}/evidence`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch evidence (${response.status})`);
      }

      const data = await response.json();
      setViewingEvidenceModal({
        isOpen: true,
        url: data.signedUrl,
        title: `Completion Proof: ${task.title}`,
        metadata: data.metadata,
        loading: false,
        error: null,
      });
    } catch (err: any) {
      setViewingEvidenceModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load task evidence.',
      }));
    }
  };

  // View Historical Transition Evidence
  const handleViewHistoryEvidence = async (task: Task, historyItem: TaskStatusHistory) => {
    setViewingEvidenceModal({
      isOpen: true,
      url: null,
      title: `Historical Transition Proof (${historyItem.newStatus})`,
      loading: true,
      error: null,
    });

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch(`/api/tasks/${task.id}/evidence?historyId=${historyItem.id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch evidence (${response.status})`);
      }

      const data = await response.json();
      setViewingEvidenceModal({
        isOpen: true,
        url: data.signedUrl,
        title: `Historical Transition Proof (${historyItem.newStatus})`,
        metadata: data.metadata || historyItem.evidenceMetadata,
        loading: false,
        error: null,
      });
    } catch (err: any) {
      setViewingEvidenceModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load history evidence.',
      }));
    }
  };

  // Execute Status Transition with Optimistic Concurrency Guard & Evidence Upload
  const handleExecuteTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transitioningTask) return;

    setTransitionSubmitting(true);
    setTransitionError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      let response: Response;

      if (evidenceFile && targetStatus === 'DONE') {
        const formData = new FormData();
        formData.append('status', targetStatus);
        formData.append('expectedStatus', transitioningTask.status);
        if (transitionNote.trim()) {
          formData.append('changeNote', transitionNote.trim());
        }
        formData.append('evidence', evidenceFile);

        response = await fetch(`/api/tasks/${transitioningTask.id}/status`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });
      } else {
        response = await fetch(`/api/tasks/${transitioningTask.id}/status`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: targetStatus,
            changeNote: transitionNote.trim() || undefined,
            expectedStatus: transitioningTask.status,
          }),
        });
      }

      const data = await response.json();

      if (response.status === 409) {
        setTransitionError('Concurrency Conflict: Another crew member updated this task while you were viewing it. Please refresh to see the latest status.');
        if (selectedSiteId) fetchTasks(selectedSiteId);
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || `Status update failed (${response.status})`);
      }

      setTasksSuccess(`Status for "${transitioningTask.title}" updated to ${targetStatus}${evidenceFile ? ' with photo evidence.' : '.'}`);
      if (evidencePreviewUrl) {
        URL.revokeObjectURL(evidencePreviewUrl);
        setEvidencePreviewUrl(null);
      }
      setEvidenceFile(null);
      setTransitioningTask(null);

      // Reload tasks to reflect new status and updated_at / completed_at / evidence
      if (selectedSiteId) {
        await fetchTasks(selectedSiteId);
      }
    } catch (err: any) {
      setTransitionError(err.message || 'Failed to update task status.');
    } finally {
      setTransitionSubmitting(false);
    }
  };

  // Open Task History Modal
  const handleOpenHistory = async (task: Task) => {
    setHistoryTask(task);
    setTaskHistory([]);
    setLoadingHistory(true);
    setHistoryError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch(`/api/tasks/${task.id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch task history (${response.status})`);
      }

      const data = await response.json();
      setTaskHistory(data.history || []);
    } catch (err: any) {
      setHistoryError(err.message || 'Failed to load status history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  // Helpers for visual badges
  const renderPriorityBadge = (priority: TaskPriority) => {
    switch (priority) {
      case 'HIGH':
        return (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
            <Flame className="w-3 h-3 text-rose-500" />
            <span>High</span>
          </span>
        );
      case 'MEDIUM':
        return (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
            <span>Medium</span>
          </span>
        );
      case 'LOW':
        return (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
            <span>Low</span>
          </span>
        );
    }
  };

  const renderStatusBadge = (status: TaskStatus) => {
    switch (status) {
      case 'TODO':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <Clock className="w-3 h-3 text-slate-500" />
            <span>TODO</span>
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
            <span>IN PROGRESS</span>
          </span>
        );
      case 'BLOCKED':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <AlertOctagon className="w-3 h-3 text-rose-500" />
            <span>BLOCKED</span>
          </span>
        );
      case 'DONE':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            <span>DONE</span>
          </span>
        );
    }
  };

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return null;
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateString;
    }
  };

  const isOverdue = (dueDate?: string | null, status?: TaskStatus) => {
    if (!dueDate || status === 'DONE') return false;
    const due = new Date(dueDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return due < today;
  };

  return (
    <div className="space-y-5">
      {/* Toast Alert Feedback */}
      {tasksSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center justify-between text-xs animate-in fade-in duration-200 shadow-2xs">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{tasksSuccess}</span>
          </div>
          <button 
            onClick={() => setTasksSuccess(null)}
            className="text-emerald-500 hover:text-emerald-700 cursor-pointer p-0.5"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {tasksError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl flex items-center justify-between text-xs animate-in fade-in duration-200 shadow-2xs">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
            <span className="font-medium">{tasksError}</span>
          </div>
          <button 
            onClick={() => setTasksError(null)}
            className="text-rose-500 hover:text-rose-700 cursor-pointer p-0.5"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Construction Site Switcher & Control Header */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-xs text-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Site Context & Selector */}
          <div className="flex-1 space-y-2">
            <div className="flex items-center space-x-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <Building className="w-3.5 h-3.5 text-amber-500" />
              <span>Active Construction Site</span>
            </div>
            
            <div className="flex flex-wrap items-center gap-3">
              {loadingSites ? (
                <div className="flex items-center space-x-2 text-xs text-slate-500 py-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-500" />
                  <span>Loading accessible sites...</span>
                </div>
              ) : sites.length === 0 ? (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                  No construction sites available. Create a site first in the Sites tab.
                </div>
              ) : (
                <div className="relative inline-block w-full sm:w-80">
                  <select
                    value={selectedSiteId}
                    onChange={(e) => setSelectedSiteId(e.target.value)}
                    className="w-full bg-slate-50 hover:bg-slate-100/80 border border-slate-300 text-slate-900 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold appearance-none focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:border-amber-500 pr-9 cursor-pointer transition-colors"
                  >
                    {sites.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.code ? `[${s.code}] ` : ''}{s.name} {s.status === 'archived' ? '(Archived)' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              )}

              {selectedSite && (
                <div className="flex items-center space-x-2 text-xs text-slate-600">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    selectedSite.status === 'active'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}>
                    {selectedSite.status}
                  </span>
                  {selectedSite.location && (
                    <span className="hidden sm:inline-flex items-center space-x-1 text-slate-500">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span>{selectedSite.location}</span>
                    </span>
                  )}
                  {selectedSite.code && (
                    <span className="font-mono text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                      {selectedSite.code}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2.5 self-start lg:self-center shrink-0">
            <button
              onClick={() => {
                if (selectedSiteId) {
                  fetchTasks(selectedSiteId);
                  fetchCrew(selectedSiteId);
                }
              }}
              disabled={loadingTasks || !selectedSiteId}
              title="Refresh task list"
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin text-amber-500' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              onClick={() => {
                setIsCreateOpen(true);
                setCreateError(null);
              }}
              disabled={!selectedSiteId || isSiteArchived}
              title={isSiteArchived ? 'Cannot create tasks on an archived site' : 'Create new site task'}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* Archived Site Warning Banner */}
        {isSiteArchived && (
          <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-center space-x-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Site Archived:</strong> This construction site is marked as archived. All tasks and status logs are in read-only mode to prevent non-compliant alterations.
            </span>
          </div>
        )}
      </div>

      {/* Task Summary Stat Counters (Interactive Filter Buttons) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <button
          onClick={() => setStatusFilter('ALL')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-amber-50/50 border-amber-400 ring-1 ring-amber-400/40 shadow-xs'
              : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
            <span>Total Tasks</span>
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">
            {stats.total}
          </div>
        </button>

        <button
          onClick={() => setStatusFilter('TODO')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'TODO'
              ? 'bg-slate-100 border-slate-400 ring-1 ring-slate-400/40 shadow-xs'
              : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
            <span className="flex items-center space-x-1">
              <Clock className="w-3 h-3 text-slate-400" />
              <span>To Do</span>
            </span>
          </div>
          <div className="text-xl font-extrabold text-slate-800 mt-1">
            {stats.todo}
          </div>
        </button>

        <button
          onClick={() => setStatusFilter('IN_PROGRESS')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'IN_PROGRESS'
              ? 'bg-sky-50 border-sky-400 ring-1 ring-sky-400/40 shadow-xs'
              : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700 flex items-center justify-between">
            <span className="flex items-center space-x-1">
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
              <span>In Progress</span>
            </span>
          </div>
          <div className="text-xl font-extrabold text-sky-800 mt-1">
            {stats.inProgress}
          </div>
        </button>

        <button
          onClick={() => setStatusFilter('BLOCKED')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'BLOCKED'
              ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-400/40 shadow-xs'
              : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 flex items-center justify-between">
            <span className="flex items-center space-x-1">
              <AlertOctagon className="w-3 h-3 text-rose-500" />
              <span>Blocked</span>
            </span>
          </div>
          <div className="text-xl font-extrabold text-rose-800 mt-1">
            {stats.blocked}
          </div>
        </button>

        <button
          onClick={() => setStatusFilter('DONE')}
          className={`p-3 rounded-xl border text-left transition-all col-span-2 sm:col-span-1 cursor-pointer ${
            statusFilter === 'DONE'
              ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400/40 shadow-xs'
              : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center justify-between">
            <span className="flex items-center space-x-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              <span>Done</span>
            </span>
          </div>
          <div className="text-xl font-extrabold text-emerald-800 mt-1">
            {stats.done}
          </div>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-3 sm:p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks by title, description, or personnel..."
              className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:border-amber-500 focus:bg-white transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Priority & Status Controls */}
          <div className="flex items-center space-x-2.5 shrink-0">
            <div className="flex items-center space-x-1.5 text-xs">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                Priority:
              </span>
              <div className="relative">
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | TaskPriority)}
                  className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <span className="text-slate-300 hidden md:inline">|</span>

            <span className="text-[11px] font-medium text-slate-500 hidden md:inline whitespace-nowrap">
              Showing <span className="font-bold text-slate-800">{filteredTasks.length}</span> of {tasks.length}
            </span>
          </div>
        </div>
      </div>

      {/* Task List / Cards */}
      {loadingTasks ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
          <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
          <p className="text-xs font-semibold text-slate-600">Retrieving tasks for selected construction site...</p>
        </div>
      ) : !selectedSiteId ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
          <Building className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">No Construction Site Selected</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Please choose a construction site from the top switcher to inspect or manage tasks.
          </p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
          <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">No Tasks Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchQuery || statusFilter !== 'ALL' || priorityFilter !== 'ALL'
              ? 'No tasks match the selected filters. Try clearing your search or filters.'
              : 'No operational tasks have been scheduled for this construction site yet.'}
          </p>
          {!isSiteArchived && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors mt-2"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Create First Task</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const overdue = isOverdue(task.dueDate, task.status);

            return (
              <div
                key={task.id}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 sm:p-5 shadow-xs transition-colors space-y-3.5"
              >
                {/* Header Row: Title, Priority, Status Badge, Quick Actions */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {renderPriorityBadge(task.priority)}
                      {renderStatusBadge(task.status)}
                      {task.siteCode && (
                        <span className="font-mono text-[11px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {task.siteCode}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight mt-1">
                      {task.title}
                    </h3>
                  </div>

                  {/* Status Transition Quick Actions */}
                  <div className="flex items-center space-x-2 self-start">
                    {!isSiteArchived && (
                      <div className="relative inline-block text-left">
                        <select
                          value={task.status}
                          onChange={(e) => {
                            const newSt = e.target.value as TaskStatus;
                            if (newSt !== task.status) {
                              handleOpenTransition(task, newSt);
                            }
                          }}
                          className="bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer pr-7 transition-colors appearance-none"
                        >
                          <option value="TODO">To Do</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="BLOCKED">Blocked</option>
                          <option value="DONE">Done</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    )}

                    <button
                      onClick={() => handleOpenHistory(task)}
                      title="Inspect append-only status transition history"
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                    >
                      <History className="w-3.5 h-3.5 text-slate-500" />
                      <span className="hidden sm:inline">Audit Trail</span>
                    </button>
                  </div>
                </div>

                {/* Description Body */}
                {task.description && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50/60 p-2.5 rounded-lg border border-slate-100">
                    {task.description}
                  </p>
                )}

                {/* Metadata Row: Zero-pill discipline - clean text with muted separators */}
                <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-xs text-slate-500 pt-1 border-t border-slate-100">
                  {/* Assignee */}
                  <div className="flex items-center space-x-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Assignee:</span>
                    {task.assigneeName ? (
                      <span className="font-semibold text-slate-800 inline-flex items-center space-x-1">
                        <span>{task.assigneeName}</span>
                        {task.assigneeRole && (
                          <span className="text-[10px] font-bold uppercase text-slate-500 bg-slate-100 px-1 rounded">
                            {task.assigneeRole === 'project_manager' ? 'PM' : 'SE'}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="italic text-slate-400">Unassigned</span>
                    )}
                  </div>

                  {/* Due Date */}
                  {task.dueDate && (
                    <div className={`flex items-center space-x-1.5 ${
                      overdue ? 'text-red-600 font-bold' : ''
                    }`}>
                      <Calendar className={`w-3.5 h-3.5 ${overdue ? 'text-red-500' : 'text-slate-400'}`} />
                      <span>Due:</span>
                      <span>{formatDate(task.dueDate)}</span>
                      {overdue && (
                        <span className="text-[10px] uppercase font-extrabold text-red-600 bg-red-50 px-1 py-0.2 rounded border border-red-200">
                          Overdue
                        </span>
                      )}
                    </div>
                  )}

                  {/* Completed At & Photo Proof if DONE */}
                  {task.status === 'DONE' && (
                    <div className="flex flex-wrap items-center gap-2 text-emerald-700">
                      {task.completedAt && (
                        <div className="flex items-center space-x-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Completed:</span>
                          <span className="font-semibold">{formatDate(task.completedAt)}</span>
                        </div>
                      )}
                      {task.completionEvidencePath && (
                        <button
                          type="button"
                          onClick={() => handleViewTaskEvidence(task)}
                          title="View completion photo evidence"
                          className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Photo Proof</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Created By & Date */}
                  <div className="text-[11px] text-slate-400 ml-auto hidden md:block">
                    Logged {formatDate(task.createdAt)} {task.creatorName ? `by ${task.creatorName}` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE TASK MODAL */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">New Construction Task</h3>
                  <p className="text-xs text-slate-500">
                    Target Site: <span className="font-semibold text-slate-800">{selectedSite?.name}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateTask} className="space-y-4">
              {/* Task Title */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Task Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  placeholder="e.g. Inspect foundation rebar placement, grid lines B-D"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white"
                  autoFocus
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Description / Snag Details
                </label>
                <textarea
                  rows={3}
                  value={createForm.description || ''}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  placeholder="Provide precise location, tolerances, materials required, or site instructions..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white"
                />
              </div>

              {/* Priority and Initial Status Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Priority
                  </label>
                  <select
                    value={createForm.priority}
                    onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value as TaskPriority })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High (Urgent)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Initial Status
                  </label>
                  <select
                    value={createForm.status}
                    onChange={(e) => setCreateForm({ ...createForm, status: e.target.value as TaskStatus })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  >
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="BLOCKED">Blocked</option>
                  </select>
                </div>
              </div>

              {/* Assignee & Due Date Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Assigned Crew Member
                  </label>
                  <select
                    value={createForm.assignedTo || ''}
                    onChange={(e) => setCreateForm({ ...createForm, assignedTo: e.target.value || null })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  >
                    <option value="">Unassigned</option>
                    {siteCrew.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.fullName} ({member.role === 'project_manager' ? 'PM' : 'SE'})
                      </option>
                    ))}
                  </select>
                  {siteCrew.length === 0 && !loadingCrew && (
                    <span className="text-[10px] text-slate-400 block">
                      No PM or SE currently assigned to this site.
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={createForm.dueDate || ''}
                    onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value || null })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              {/* Form Buttons */}
              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={createSubmitting}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {createSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Create Task</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STATUS TRANSITION MODAL (Atomic Transition with Optimistic Concurrency Guard) */}
      {transitioningTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Transition Task Status</h3>
              <button
                onClick={() => setTransitioningTask(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1.5">
              <div className="font-semibold text-slate-900">{transitioningTask.title}</div>
              <div className="flex items-center space-x-2 text-slate-500">
                <span>Current: <strong className="text-slate-700">{transitioningTask.status}</strong></span>
                <ArrowRight className="w-3 h-3 text-slate-400" />
                <span>Target: <strong className="text-amber-600">{targetStatus}</strong></span>
              </div>
            </div>

            {transitionError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs space-y-2">
                <div className="flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <span>{transitionError}</span>
                </div>
                {transitionError.includes('Concurrency Conflict') && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransitioningTask(null);
                      if (selectedSiteId) fetchTasks(selectedSiteId);
                    }}
                    className="mt-1 w-full text-center px-3 py-1.5 rounded bg-red-600 text-white font-bold text-xs hover:bg-red-700"
                  >
                    Reload Latest Task State
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleExecuteTransition} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Change Note / Shift Update (Optional)
                </label>
                <textarea
                  rows={2}
                  value={transitionNote}
                  onChange={(e) => setTransitionNote(e.target.value)}
                  placeholder="Add context for this status change (e.g. concrete poured, waiting on crane)..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white"
                  autoFocus
                />
                <span className="text-[10px] text-slate-400 block">
                  Logged permanently to append-only audit trail in PostgreSQL.
                </span>
              </div>

              {/* Completion Photo Evidence (Optional, strictly for DONE status) */}
              {targetStatus === 'DONE' && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center space-x-1.5">
                      <Camera className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Completion Photo Proof (Optional)</span>
                    </label>
                    <span className="text-[10px] text-slate-400">JPEG, PNG, WebP · Max 5MB</span>
                  </div>

                  {evidencePreviewUrl ? (
                    <div className="relative rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex items-center space-x-3">
                      <img
                        src={evidencePreviewUrl}
                        alt="Completion Evidence Preview"
                        className="w-16 h-16 object-cover rounded-md border border-slate-200 flex-shrink-0 bg-slate-100"
                      />
                      <div className="flex-1 min-w-0 text-xs">
                        <p className="font-semibold text-slate-800 truncate" title={evidenceFile?.name}>
                          {evidenceFile?.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {evidenceFile ? formatFileSize(evidenceFile.size) : ''}
                        </p>
                        <span className="inline-block mt-1 text-[10px] text-emerald-600 font-medium bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                          Ready to upload
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveEvidencePhoto}
                        title="Remove photo"
                        className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div>
                      <label className="flex flex-col items-center justify-center p-3.5 border-2 border-dashed border-slate-300 hover:border-amber-500 bg-slate-50 hover:bg-amber-50/20 rounded-lg cursor-pointer transition-colors group">
                        <div className="flex items-center space-x-2 text-slate-600 group-hover:text-amber-700">
                          <UploadCloud className="w-4 h-4 text-slate-400 group-hover:text-amber-600" />
                          <span className="text-xs font-medium">Attach photo proof or capture with camera</span>
                        </div>
                        <span className="text-[10px] text-slate-400 mt-1">Tap to select or take photo</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          onChange={handleEvidenceFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}

                  {evidenceUploadError && (
                    <div className="text-[11px] text-red-600 flex items-center space-x-1.5 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{evidenceUploadError}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveEvidencePhoto();
                    setTransitioningTask(null);
                  }}
                  disabled={transitionSubmitting}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transitionSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {transitionSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <span>Confirm Transition</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TASK AUDIT TRAIL / STATUS HISTORY MODAL */}
      {historyTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4 animate-in fade-in duration-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
              <div className="flex items-center space-x-2">
                <History className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900">Task Audit Trail</h3>
              </div>
              <button
                onClick={() => setHistoryTask(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs flex-shrink-0 space-y-1">
              <div className="font-bold text-slate-900">{historyTask.title}</div>
              <div className="text-slate-500 text-[11px]">
                Created: {formatDate(historyTask.createdAt)} · Current Status: <strong className="text-slate-800">{historyTask.status}</strong>
              </div>
            </div>

            {loadingHistory ? (
              <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center space-x-2">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
                <span>Loading immutable audit records...</span>
              </div>
            ) : historyError ? (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {historyError}
              </div>
            ) : taskHistory.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No status transitions recorded yet.
              </div>
            ) : (
              <div className="overflow-y-auto space-y-3 pr-1">
                {taskHistory.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="relative pl-5 pb-3 border-l-2 border-slate-200 last:border-transparent last:pb-0"
                  >
                    <div className="absolute -left-[5px] top-0 w-2 h-2 rounded-full bg-amber-500" />
                    <div className="text-xs space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-slate-900">
                          {item.oldStatus ? `${item.oldStatus} → ${item.newStatus}` : `Created as ${item.newStatus}`}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {formatDate(item.changedAt)}
                        </span>
                      </div>
                      <div className="text-slate-600 text-[11px]">
                        Changed by: <span className="font-semibold">{item.changerName || 'Authorized User'}</span>
                      </div>
                      {item.changeNote && (
                        <p className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-150 text-[11px] italic mt-1">
                          "{item.changeNote}"
                        </p>
                      )}

                      {/* Photo Evidence in History Trail */}
                      {item.evidencePath && (
                        <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                          <div className="flex items-center space-x-1.5 text-emerald-700 text-[11px]">
                            <Camera className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                            <span>Photo proof recorded</span>
                            {item.evidenceMetadata?.sizeBytes && (
                              <span className="text-slate-400">
                                ({formatFileSize(item.evidenceMetadata.sizeBytes)})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleViewHistoryEvidence(historyTask, item)}
                            className="inline-flex items-center space-x-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Photo</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex justify-end flex-shrink-0">
              <button
                onClick={() => setHistoryTask(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EVIDENCE PHOTO LIGHTBOX MODAL */}
      {viewingEvidenceModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full p-5 space-y-4 animate-in fade-in duration-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
              <div className="flex items-center space-x-2">
                <Camera className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">{viewingEvidenceModal.title}</h3>
              </div>
              <button
                onClick={() => setViewingEvidenceModal({ isOpen: false, url: null, title: '', loading: false })}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center min-h-[260px] bg-slate-950/5 rounded-lg p-3">
              {viewingEvidenceModal.loading ? (
                <div className="flex items-center space-x-2 text-xs text-slate-500 py-12">
                  <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
                  <span>Fetching secure evidence photo...</span>
                </div>
              ) : viewingEvidenceModal.error ? (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{viewingEvidenceModal.error}</span>
                </div>
              ) : viewingEvidenceModal.url ? (
                <img
                  src={viewingEvidenceModal.url}
                  alt="Task Completion Proof"
                  className="max-h-[60vh] w-auto max-w-full rounded-md shadow-sm object-contain"
                />
              ) : null}
            </div>

            {viewingEvidenceModal.metadata && (
              <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-100 flex flex-wrap gap-x-4 gap-y-1 flex-shrink-0">
                {viewingEvidenceModal.metadata.originalName && (
                  <span>File: <strong className="text-slate-700">{viewingEvidenceModal.metadata.originalName}</strong></span>
                )}
                {viewingEvidenceModal.metadata.sizeBytes && (
                  <span>Size: <strong className="text-slate-700">{formatFileSize(viewingEvidenceModal.metadata.sizeBytes)}</strong></span>
                )}
                {viewingEvidenceModal.metadata.uploadedAt && (
                  <span>Uploaded: <strong className="text-slate-700">{formatDate(viewingEvidenceModal.metadata.uploadedAt)}</strong></span>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between flex-shrink-0">
              <span className="text-[10px] text-slate-400">
                Signed link expires in 5 minutes.
              </span>
              <button
                onClick={() => setViewingEvidenceModal({ isOpen: false, url: null, title: '', loading: false })}
                className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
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
