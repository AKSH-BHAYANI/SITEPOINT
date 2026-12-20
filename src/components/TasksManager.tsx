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
import { getSupabaseClient, getValidAuthToken } from '../lib/supabase.ts';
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
  const isBoss = userRole === 'boss';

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
    return await getValidAuthToken();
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
      
      let imageUrl = data.signedUrl;
      // Stream binary securely with Authorization Bearer header directly (zero query tokens)
      if (data.signedUrl) {
        try {
          const streamRes = await fetch(data.signedUrl, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (streamRes.ok) {
            const blob = await streamRes.blob();
            imageUrl = URL.createObjectURL(blob);
          }
        } catch (streamErr) {
          console.warn('[SITEPOINT_EVIDENCE] Direct stream fetch fallback:', streamErr);
        }
      }

      setViewingEvidenceModal({
        isOpen: true,
        url: imageUrl,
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

  // Helpers for visual badges in soft pastel enterprise palette
  const renderPriorityBadge = (priority: TaskPriority) => {
    switch (priority) {
      case 'HIGH':
        return (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
            <Flame className="w-3 h-3 text-[#B91C1C]" />
            <span>High</span>
          </span>
        );
      case 'MEDIUM':
        return (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA]">
            <span>Medium</span>
          </span>
        );
      case 'LOW':
        return (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F6F7F9] text-[#6B7280] border border-[#EAECEF]">
            <span>Low</span>
          </span>
        );
    }
  };

  const renderStatusBadge = (status: TaskStatus) => {
    switch (status) {
      case 'TODO':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F6F7F9] text-[#6B7280] border border-[#EAECEF]">
            <Clock className="w-3 h-3 text-[#6B7280]" />
            <span>TODO</span>
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA] shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F97316]" />
            <span>IN PROGRESS</span>
          </span>
        );
      case 'BLOCKED':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
            <AlertOctagon className="w-3 h-3 text-[#B91C1C]" />
            <span>BLOCKED</span>
          </span>
        );
      case 'DONE':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
            <CheckCircle2 className="w-3 h-3 text-[#059669]" />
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
    <div className="space-y-4 text-[#111827]">
      {/* Toast Alert Feedback */}
      {tasksSuccess && (
        <div className="bg-[#FFF7ED] border border-[#FED7AA] text-[#111827] px-4 py-2.5 rounded-lg flex items-center justify-between text-xs animate-in fade-in duration-200 shadow-2xs">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-[#6B7280] shrink-0" />
            <span className="font-semibold">{tasksSuccess}</span>
          </div>
          <button 
            onClick={() => setTasksSuccess(null)}
            className="text-[#6B7280] hover:text-[#111827] cursor-pointer p-0.5"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {tasksError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-2.5 rounded-lg flex items-center justify-between text-xs animate-in fade-in duration-200 shadow-2xs">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
            <span className="font-semibold">{tasksError}</span>
          </div>
          <button 
            onClick={() => setTasksError(null)}
            className="text-[#B91C1C] hover:text-[#111827] cursor-pointer p-0.5"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Construction Site Switcher & Control Header */}
      <div className="bg-white border border-[#EAECEF] rounded-lg p-3 sm:p-4 shadow-2xs text-[#111827]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Site Context & Selector */}
          <div className="flex items-center flex-wrap gap-2.5 min-w-0">
            <div className="flex items-center space-x-1.5 text-xs text-[#6B7280] shrink-0">
              <Building className="w-3.5 h-3.5 text-[#6B7280]" />
              <span className="font-bold uppercase tracking-wider text-[10px]">Site:</span>
            </div>

            {loadingSites ? (
              <div className="flex items-center space-x-2 text-xs text-[#6B7280]">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#6B7280]" />
                <span>Loading sites...</span>
              </div>
            ) : sites.length === 0 ? (
              <span className="text-xs text-[#B91C1C]">No accessible sites found.</span>
            ) : (
              <div className="relative inline-block">
                <select
                  value={selectedSiteId}
                  onChange={(e) => setSelectedSiteId(e.target.value)}
                  style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none' }}
                  className="bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#111827] rounded-lg pl-3 pr-8 py-1.5 text-xs font-semibold focus:outline-hidden focus:border-[#F97316] cursor-pointer transition-colors shadow-2xs"
                >
                  {sites.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.code ? `[${s.code}] ` : ''}{s.name} {s.status === 'archived' ? '(Archived)' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {selectedSite && (
              <div className="flex items-center space-x-1.5 text-xs">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  selectedSite.status === 'active'
                    ? 'bg-[#FFF7ED] text-[#F97316] border border-[#FED7AA]'
                    : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                }`}>
                  {selectedSite.status}
                </span>
                {selectedSite.location && (
                  <span className="hidden md:inline-flex items-center space-x-1 text-[11px] text-[#6B7280]">
                    <MapPin className="w-3 h-3 text-[#6B7280]/60" />
                    <span>{selectedSite.location}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2 shrink-0 self-start sm:self-auto">
            <button
              onClick={() => {
                if (selectedSiteId) {
                  fetchTasks(selectedSiteId);
                  fetchCrew(selectedSiteId);
                }
              }}
              disabled={loadingTasks || !selectedSiteId}
              title="Refresh task list"
              className="p-1.5 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] hover:text-[#111827] transition-colors disabled:opacity-40 cursor-pointer shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin text-[#6B7280]' : ''}`} />
            </button>

            <button
              onClick={() => {
                setIsCreateOpen(true);
                setCreateError(null);
              }}
              disabled={!selectedSiteId || isSiteArchived}
              title={isSiteArchived ? 'Cannot create tasks on an archived site' : 'Create new site task'}
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* Archived Site Warning Banner */}
        {isSiteArchived && (
          <div className="mt-3 p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] flex items-center space-x-2 text-xs">
            <ShieldAlert className="w-4 h-4 text-[#B91C1C] shrink-0" />
            <span>
              <strong>Site Archived:</strong> This construction site is marked as archived. All tasks and status logs are in read-only mode to prevent non-compliant alterations.
            </span>
          </div>
        )}
      </div>

      {/* 2. Sleek Task Status Filter Bar & Search Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Segmented Filter Pills */}
        <div className="bg-white p-1 rounded-lg border border-[#EAECEF] flex items-center flex-wrap gap-1 text-xs shadow-2xs">
          <button
            type="button"
            data-solid-active={statusFilter === 'ALL' ? 'true' : 'false'}
            onClick={() => setStatusFilter('ALL')}
            className={`sp-no-hover sp-nav-pill px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center space-x-1.5 ${
              statusFilter === 'ALL'
                ? 'bg-[#F97316] text-white font-semibold shadow-2xs'
                : 'text-[#6B7280]'
            }`}
          >
            <span>All Tasks</span>
            <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
              statusFilter === 'ALL' ? 'bg-white/20 text-white' : 'bg-[#F6F7F9] text-[#6B7280]'
            }`}>
              {stats.total}
            </span>
          </button>

          <button
            type="button"
            data-solid-active={statusFilter === 'TODO' ? 'true' : 'false'}
            onClick={() => setStatusFilter('TODO')}
            className={`sp-no-hover sp-nav-pill px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center space-x-1.5 ${
              statusFilter === 'TODO'
                ? 'bg-[#F97316] text-white font-semibold shadow-2xs'
                : 'text-[#6B7280]'
            }`}
          >
            <span>To Do</span>
            <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
              statusFilter === 'TODO' ? 'bg-white/20 text-white' : 'bg-[#F6F7F9] text-[#6B7280]'
            }`}>
              {stats.todo}
            </span>
          </button>

          <button
            type="button"
            data-solid-active={statusFilter === 'IN_PROGRESS' ? 'true' : 'false'}
            onClick={() => setStatusFilter('IN_PROGRESS')}
            className={`sp-no-hover sp-nav-pill px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center space-x-1.5 ${
              statusFilter === 'IN_PROGRESS'
                ? 'bg-[#F97316] text-white font-semibold shadow-2xs'
                : 'text-[#6B7280]'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusFilter === 'IN_PROGRESS' ? 'bg-white' : 'bg-[#F97316]'}`} />
            <span>In Progress</span>
            <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
              statusFilter === 'IN_PROGRESS' ? 'bg-white/20 text-white' : 'bg-[#F6F7F9] text-[#6B7280]'
            }`}>
              {stats.inProgress}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('BLOCKED')}
            className={`sp-btn-danger px-3 py-1.5 rounded-lg text-xs font-semibold border border-transparent transition-all cursor-pointer flex items-center space-x-1.5 ${
              statusFilter === 'BLOCKED'
                ? 'bg-[#B91C1C] text-white shadow-2xs'
                : 'text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2]'
            }`}
          >
            <AlertOctagon className={`w-3 h-3 ${statusFilter === 'BLOCKED' ? 'text-white' : 'text-[#B91C1C]'}`} />
            <span>Blocked</span>
            <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
              statusFilter === 'BLOCKED'
                ? 'bg-white/20 text-white font-bold'
                : stats.blocked > 0
                ? 'bg-[#FEF2F2] text-[#B91C1C] font-bold'
                : 'bg-[#F6F7F9] text-[#6B7280]'
            }`}>
              {stats.blocked}
            </span>
          </button>

          <button
            type="button"
            data-solid-active={statusFilter === 'DONE' ? 'true' : 'false'}
            onClick={() => setStatusFilter('DONE')}
            className={`sp-no-hover sp-nav-pill px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center space-x-1.5 ${
              statusFilter === 'DONE'
                ? 'bg-[#F97316] text-white font-semibold shadow-2xs'
                : 'text-[#6B7280]'
            }`}
          >
            <CheckCircle2 className={`w-3 h-3 ${statusFilter === 'DONE' ? 'text-white' : 'text-emerald-600'}`} />
            <span>Done</span>
            <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
              statusFilter === 'DONE' ? 'bg-white/20 text-white' : 'bg-[#F6F7F9] text-[#6B7280]'
            }`}>
              {stats.done}
            </span>
          </button>
        </div>

        {/* Search & Priority Controls */}
        <div className="flex items-center space-x-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter tasks..."
              className="bg-white border border-[#EAECEF] hover:border-[#F97316] rounded-lg pl-8 pr-7 py-1.5 text-xs text-[#111827] placeholder:text-[#6B7280]/60 focus:outline-hidden focus:border-[#F97316] transition-colors w-44 sm:w-56 shadow-2xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827] p-0.5 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="relative">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | TaskPriority)}
              style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none' }}
              className="bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] hover:text-[#111827] rounded-lg pl-3 pr-8 py-1.5 text-xs font-semibold focus:outline-hidden focus:border-[#F97316] cursor-pointer transition-colors shadow-2xs"
            >
              <option value="ALL">All Priorities</option>
              <option value="HIGH">High Priority</option>
              <option value="MEDIUM">Medium Priority</option>
              <option value="LOW">Low Priority</option>
            </select>
            <ChevronDown className="w-3 h-3 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* 3. Task Rows List (Linear High Density with Single Arrow Status Select) */}
      {loadingTasks ? (
        <div className="bg-white border border-[#EAECEF] rounded-lg p-10 text-center shadow-2xs space-y-2">
          <RefreshCw className="w-5 h-5 animate-spin text-[#6B7280] mx-auto" />
          <p className="text-xs font-semibold text-[#6B7280]">Loading tasks for selected site...</p>
        </div>
      ) : !selectedSiteId ? (
        <div className="bg-white border border-[#EAECEF] rounded-lg p-10 text-center shadow-2xs space-y-2">
          <Building className="w-8 h-8 text-[#6B7280]/40 mx-auto" />
          <h3 className="text-sm font-bold text-[#111827]">No Construction Site Selected</h3>
          <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
            Choose a construction site from the switcher to view its task schedule.
          </p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white border border-[#EAECEF] rounded-lg p-10 text-center shadow-2xs space-y-3">
          <ClipboardList className="w-8 h-8 text-[#6B7280]/40 mx-auto" />
          <h3 className="text-sm font-bold text-[#111827]">No Tasks Found</h3>
          <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
            {searchQuery || statusFilter !== 'ALL' || priorityFilter !== 'ALL'
              ? 'No tasks match your filters. Try clearing the filter or search query.'
              : 'No operational tasks have been scheduled for this construction site yet.'}
          </p>
          {!isSiteArchived && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-all mt-1 cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Create First Task</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTasks.map((task) => {
            const overdue = isOverdue(task.dueDate, task.status);

            return (
              <div
                key={task.id}
                className={`bg-white border rounded-lg p-3 sm:p-3.5 transition-all shadow-2xs hover:shadow-xs ${
                  task.status === 'BLOCKED'
                    ? 'border-[#FECACA] bg-[#FDF6F6]'
                    : overdue
                    ? 'border-[#FECACA]/60'
                    : 'border-[#EAECEF] hover:border-[#F97316]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Left: Status dropdown + Title + Overdue callout */}
                  <div className="flex items-start sm:items-center space-x-3 min-w-0 flex-1">
                    {/* Status Select Pill with guaranteed single chevron */}
                    {!isSiteArchived ? (
                      <div className="relative shrink-0">
                        <select
                          value={task.status}
                          onChange={(e) => {
                            const newSt = e.target.value as TaskStatus;
                            if (newSt !== task.status) {
                              handleOpenTransition(task, newSt);
                            }
                          }}
                          style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none' }}
                          className={`text-[11px] font-bold rounded-lg pl-2.5 pr-6 py-1 appearance-none cursor-pointer border transition-colors shadow-2xs ${
                            task.status === 'DONE'
                              ? 'bg-[#FFF7ED] text-[#111827] border-[#F97316]'
                              : task.status === 'IN_PROGRESS'
                              ? 'bg-[#FFF7ED] text-[#6B7280] border-[#F97316]'
                              : task.status === 'BLOCKED'
                              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                              : 'bg-[#F6F7F9] text-[#6B7280] border-[#EAECEF]'
                          }`}
                        >
                          <option value="TODO">TODO</option>
                          <option value="IN_PROGRESS">IN PROGRESS</option>
                          <option value="BLOCKED">BLOCKED</option>
                          <option value="DONE">DONE</option>
                        </select>
                        <ChevronDown className="w-3 h-3 text-[#6B7280] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    ) : (
                      <div className="shrink-0">{renderStatusBadge(task.status)}</div>
                    )}

                    {/* Task Title & Description snippet */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center space-x-2">
                        <h4 className="text-xs sm:text-sm font-bold text-[#111827] truncate tracking-tight">
                          {task.title}
                        </h4>
                        {overdue && (
                          <span className="text-[10px] font-extrabold uppercase text-[#B91C1C] bg-[#FEF2F2] px-1.5 py-0.2 rounded-full border border-[#FECACA] shrink-0">
                            Overdue
                          </span>
                        )}
                      </div>
                      {task.description && (
                        <p className="text-[11px] text-[#6B7280] truncate mt-0.5">
                          {task.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Meta (Priority, Assignee, Due Date, Audit / Photo Proof) */}
                  <div className="flex items-center flex-wrap gap-2 sm:gap-3 text-xs shrink-0 self-end sm:self-center">
                    {/* Priority */}
                    {renderPriorityBadge(task.priority)}

                    {/* Assignee */}
                    <div className="flex items-center space-x-1.5 text-[11px] text-[#6B7280]">
                      <User className="w-3 h-3 text-[#6B7280]/60" />
                      <span className="font-semibold text-[#111827] truncate max-w-[110px]">
                        {task.assigneeName || 'Unassigned'}
                      </span>
                    </div>

                    {/* Due Date */}
                    {task.dueDate && (
                      <div className={`flex items-center space-x-1 text-[11px] ${
                        overdue ? 'text-[#B91C1C] font-bold' : 'text-[#6B7280]'
                      }`}>
                        <Calendar className="w-3 h-3" />
                        <span>{formatDate(task.dueDate)}</span>
                      </div>
                    )}

                    {/* Photo Proof Indicator / Trigger (Boss-Only Viewing per Locked Business Permissions) */}
                    {task.completionEvidencePath && (
                      isBoss ? (
                        <button
                          type="button"
                          onClick={() => handleViewTaskEvidence(task)}
                          title="View completion photo proof (Company Boss authorized)"
                          className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold text-[#6B7280] bg-[#FFF7ED] hover:bg-[#EAECEF] border border-[#F97316] transition-colors cursor-pointer"
                        >
                          <Camera className="w-3 h-3 text-[#6B7280]" />
                          <span>Proof</span>
                        </button>
                      ) : (
                        <span
                          title="Completion photo evidence stored in R2 (Viewing restricted to Company Boss)"
                          className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg text-[10px] font-medium text-[#6B7280] bg-[#F6F7F9] border border-[#EAECEF]"
                        >
                          <Camera className="w-3 h-3 text-[#6B7280]/60" />
                          <span>Proof Attached</span>
                        </span>
                      )
                    )}

                    {/* Audit History Trigger */}
                    <button
                      onClick={() => handleOpenHistory(task)}
                      title="Inspect append-only status transition history"
                      className="p-1 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] hover:text-[#111827] transition-colors cursor-pointer shadow-2xs"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE TASK MODAL */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#EAECEF] rounded-lg shadow-2xl max-w-lg w-full p-6 space-y-4 animate-in fade-in duration-200 text-[#111827]">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF]">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center text-[#6B7280]">
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#111827]">New Construction Task</h3>
                  <p className="text-[11px] text-[#6B7280]">
                    Target Site: <strong className="text-[#111827]">{selectedSite?.name}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="text-[#6B7280] hover:text-[#111827] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateTask} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                  Task Title <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  placeholder="e.g. Inspect foundation rebar placement, grid lines B-D"
                  className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] placeholder:text-[#6B7280]/50 focus:outline-hidden focus:border-[#F97316]"
                  autoFocus
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                  Description / Site Instructions
                </label>
                <textarea
                  rows={2}
                  value={createForm.description || ''}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  placeholder="Provide precise location, tolerances, materials required, or instructions..."
                  className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] placeholder:text-[#6B7280]/50 focus:outline-hidden focus:border-[#F97316]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                    Priority
                  </label>
                  <select
                    value={createForm.priority}
                    onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value as TaskPriority })}
                    className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] focus:outline-hidden focus:border-[#F97316]"
                  >
                    <option value="HIGH">High Priority</option>
                    <option value="MEDIUM">Medium Priority</option>
                    <option value="LOW">Low Priority</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                    Initial Status
                  </label>
                  <select
                    value={createForm.status}
                    onChange={(e) => setCreateForm({ ...createForm, status: e.target.value as TaskStatus })}
                    className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] focus:outline-hidden focus:border-[#F97316]"
                  >
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="BLOCKED">Blocked</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                    Assigned Crew Member
                  </label>
                  <select
                    value={createForm.assignedTo || ''}
                    onChange={(e) => setCreateForm({ ...createForm, assignedTo: e.target.value || null })}
                    className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] focus:outline-hidden focus:border-[#F97316]"
                  >
                    <option value="">Unassigned</option>
                    {siteCrew.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.fullName} ({member.role === 'project_manager' ? 'PM' : 'SE'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={createForm.dueDate || ''}
                    onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value || null })}
                    className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] focus:outline-hidden focus:border-[#F97316]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#EAECEF]">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={createSubmitting}
                  className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
                >
                  {createSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Create Task</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STATUS TRANSITION MODAL */}
      {transitioningTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#EAECEF] rounded-lg shadow-2xl max-w-md w-full p-6 space-y-4 animate-in fade-in duration-200 text-[#111827]">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF]">
              <h3 className="text-sm font-bold text-[#111827]">Transition Task Status</h3>
              <button
                onClick={() => setTransitioningTask(null)}
                className="text-[#6B7280] hover:text-[#111827] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F6F7F9] p-3 rounded-lg border border-[#EAECEF] text-xs space-y-1">
              <div className="font-bold text-[#111827]">{transitioningTask.title}</div>
              <div className="flex items-center space-x-2 text-[#6B7280]">
                <span>Current: <strong className="text-[#111827]">{transitioningTask.status}</strong></span>
                <ArrowRight className="w-3 h-3 text-[#6B7280]/60" />
                <span>Target: <strong className="text-[#111827]">{targetStatus}</strong></span>
              </div>
            </div>

            {transitionError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs space-y-2">
                <div className="flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                  <span>{transitionError}</span>
                </div>
                {transitionError.includes('Concurrency Conflict') && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransitioningTask(null);
                      if (selectedSiteId) fetchTasks(selectedSiteId);
                    }}
                    className="mt-1 w-full text-center px-3 py-1.5 rounded-lg bg-[#B91C1C] text-white font-bold text-xs hover:bg-[#b04028] cursor-pointer"
                  >
                    Reload Latest Task State
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleExecuteTransition} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                  Change Note / Shift Update (Optional)
                </label>
                <textarea
                  rows={2}
                  value={transitionNote}
                  onChange={(e) => setTransitionNote(e.target.value)}
                  placeholder="Add context for this status change (e.g. concrete poured, waiting on crane)..."
                  className="w-full bg-[#F6F7F9] border border-[#EAECEF] rounded-lg px-3 py-2 text-xs text-[#111827] placeholder:text-[#6B7280]/50 focus:outline-hidden focus:border-[#F97316]"
                  autoFocus
                />
                <span className="text-[10px] text-[#6B7280] block">
                  Logged permanently to append-only audit trail in PostgreSQL.
                </span>
              </div>

              {/* Completion Photo Evidence */}
              {targetStatus === 'DONE' && (
                <div className="space-y-2 pt-2 border-t border-[#EAECEF]">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider flex items-center space-x-1.5">
                      <Camera className="w-3.5 h-3.5 text-[#6B7280]" />
                      <span>Completion Photo Proof (Optional)</span>
                    </label>
                    <span className="text-[10px] text-[#6B7280]">JPEG, PNG, WebP · Max 5MB</span>
                  </div>

                  {evidencePreviewUrl ? (
                    <div className="relative rounded-lg border border-[#EAECEF] bg-[#F6F7F9] p-2.5 flex items-center space-x-3">
                      <img
                        src={evidencePreviewUrl}
                        alt="Completion Evidence Preview"
                        className="w-14 h-14 object-cover rounded-lg border border-[#EAECEF] shrink-0 bg-white"
                      />
                      <div className="flex-1 min-w-0 text-xs">
                        <p className="font-semibold text-[#111827] truncate" title={evidenceFile?.name}>
                          {evidenceFile?.name}
                        </p>
                        <p className="text-[10px] text-[#6B7280]">
                          {evidenceFile ? formatFileSize(evidenceFile.size) : ''}
                        </p>
                        <span className="inline-block mt-0.5 text-[10px] text-[#111827] font-semibold bg-[#FFF7ED] px-1.5 py-0.2 rounded-full border border-[#F97316]">
                          Ready to upload
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveEvidencePhoto}
                        title="Remove photo"
                        className="p-1 text-[#6B7280] hover:text-[#B91C1C] rounded transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div>
                      <label className="flex flex-col items-center justify-center p-3 border border-dashed border-[#EAECEF] hover:border-[#F97316] bg-[#F6F7F9] rounded-lg cursor-pointer transition-colors group">
                        <div className="flex items-center space-x-2 text-[#6B7280] group-hover:text-[#111827]">
                          <UploadCloud className="w-4 h-4" />
                          <span className="text-xs font-semibold">Attach photo proof or capture with camera</span>
                        </div>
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
                    <div className="text-[11px] text-[#B91C1C] flex items-center space-x-1.5 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{evidenceUploadError}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-[#EAECEF]">
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveEvidencePhoto();
                    setTransitioningTask(null);
                  }}
                  disabled={transitionSubmitting}
                  className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transitionSubmitting}
                  className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
                >
                  {transitionSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Confirm Status Change</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TASK AUDIT TRAIL / STATUS HISTORY MODAL */}
      {historyTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#EAECEF] rounded-lg shadow-2xl max-w-lg w-full p-6 space-y-4 animate-in fade-in duration-200 max-h-[85vh] flex flex-col text-[#111827]">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] shrink-0">
              <div className="flex items-center space-x-2">
                <History className="w-4 h-4 text-[#6B7280]" />
                <h3 className="text-sm font-bold text-[#111827]">Task Audit Trail</h3>
              </div>
              <button
                onClick={() => setHistoryTask(null)}
                className="text-[#6B7280] hover:text-[#111827] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F6F7F9] p-3 rounded-lg border border-[#EAECEF] text-xs shrink-0 space-y-1">
              <div className="font-bold text-[#111827]">{historyTask.title}</div>
              <div className="text-[11px] text-[#6B7280]">
                Created: {formatDate(historyTask.createdAt)} · Current Status: <strong className="text-[#111827]">{historyTask.status}</strong>
              </div>
            </div>

            {loadingHistory ? (
              <div className="py-8 text-center text-xs text-[#6B7280] flex items-center justify-center space-x-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#6B7280]" />
                <span>Loading immutable audit records...</span>
              </div>
            ) : historyError ? (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs">
                {historyError}
              </div>
            ) : taskHistory.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6B7280]">
                No status transitions recorded yet.
              </div>
            ) : (
              <div className="overflow-y-auto space-y-3 pr-1">
                {taskHistory.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="relative pl-5 pb-3 border-l-2 border-[#EAECEF] last:border-transparent last:pb-0"
                  >
                    <div className="absolute -left-[5px] top-0 w-2 h-2 rounded-full bg-[#6B7280]" />
                    <div className="text-xs space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-[#111827]">
                          {item.oldStatus ? `${item.oldStatus} → ${item.newStatus}` : `Created as ${item.newStatus}`}
                        </span>
                        <span className="text-[10px] text-[#6B7280]">
                          {formatDate(item.changedAt)}
                        </span>
                      </div>
                      <div className="text-[#6B7280] text-[11px]">
                        Changed by: <span className="font-semibold text-[#111827]">{item.changerName || 'Authorized User'}</span>
                      </div>
                      {item.changeNote && (
                        <p className="text-[#111827] bg-[#F6F7F9] p-2 rounded-lg border border-[#EAECEF] text-[11px] italic mt-1">
                          "{item.changeNote}"
                        </p>
                      )}

                      {/* Photo Evidence in History Trail */}
                      {item.evidencePath && (
                        <div className="mt-2 pt-2 border-t border-[#EAECEF] flex items-center justify-between">
                          <div className="flex items-center space-x-1.5 text-[#6B7280] text-[11px]">
                            <Camera className="w-3.5 h-3.5 shrink-0" />
                            <span>Photo proof recorded</span>
                            {item.evidenceMetadata?.sizeBytes && (
                              <span className="text-[#6B7280]">
                                ({formatFileSize(item.evidenceMetadata.sizeBytes)})
                              </span>
                            )}
                          </div>
                          {isBoss ? (
                            <button
                              type="button"
                              onClick={() => handleViewHistoryEvidence(historyTask, item)}
                              className="inline-flex items-center space-x-1 text-xs font-semibold text-[#6B7280] hover:text-[#111827] bg-[#FFF7ED] hover:bg-[#EAECEF] px-2 py-0.5 rounded-lg border border-[#F97316] transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Photo</span>
                            </button>
                          ) : (
                            <span className="text-[10px] font-semibold text-[#6B7280] bg-[#F6F7F9] px-2 py-0.5 rounded-lg border border-[#EAECEF]">
                              Boss-Only Access
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-[#EAECEF] flex justify-end shrink-0">
              <button
                onClick={() => setHistoryTask(null)}
                className="px-4 py-1.5 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] hover:text-[#111827] text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EVIDENCE PHOTO LIGHTBOX MODAL */}
      {viewingEvidenceModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#EAECEF] rounded-lg shadow-2xl max-w-2xl w-full p-5 space-y-3 animate-in fade-in duration-200 max-h-[90vh] flex flex-col text-[#111827]">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] shrink-0">
              <div className="flex items-center space-x-2">
                <Camera className="w-4 h-4 text-[#6B7280]" />
                <h3 className="text-sm font-bold text-[#111827]">{viewingEvidenceModal.title}</h3>
              </div>
              <button
                onClick={() => {
                  if (viewingEvidenceModal.url && viewingEvidenceModal.url.startsWith('blob:')) {
                    URL.revokeObjectURL(viewingEvidenceModal.url);
                  }
                  setViewingEvidenceModal({ isOpen: false, url: null, title: '', loading: false });
                }}
                className="text-[#6B7280] hover:text-[#111827] p-1 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center min-h-[260px] bg-[#F6F7F9] rounded-lg p-3 border border-[#EAECEF]">
              {viewingEvidenceModal.loading ? (
                <div className="flex items-center space-x-2 text-xs text-[#6B7280] py-12">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#6B7280]" />
                  <span>Fetching secure evidence photo...</span>
                </div>
              ) : viewingEvidenceModal.error ? (
                <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-[#B91C1C] text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{viewingEvidenceModal.error}</span>
                </div>
              ) : viewingEvidenceModal.url ? (
                <img
                  src={viewingEvidenceModal.url}
                  alt="Task Completion Proof"
                  className="max-h-[60vh] w-auto max-w-full rounded-lg shadow-md object-contain"
                />
              ) : null}
            </div>

            {viewingEvidenceModal.metadata && (
              <div className="text-[11px] text-[#6B7280] bg-[#F6F7F9] p-2.5 rounded-lg border border-[#EAECEF] flex flex-wrap gap-x-4 gap-y-1 shrink-0">
                {viewingEvidenceModal.metadata.originalName && (
                  <span>File: <strong className="text-[#111827]">{viewingEvidenceModal.metadata.originalName}</strong></span>
                )}
                {viewingEvidenceModal.metadata.sizeBytes && (
                  <span>Size: <strong className="text-[#111827]">{formatFileSize(viewingEvidenceModal.metadata.sizeBytes)}</strong></span>
                )}
                {viewingEvidenceModal.metadata.uploadedAt && (
                  <span>Uploaded: <strong className="text-[#111827]">{formatDate(viewingEvidenceModal.metadata.uploadedAt)}</strong></span>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-[#EAECEF] flex items-center justify-between shrink-0">
              <span className="text-[10px] text-[#6B7280]">
                Signed link expires in 5 minutes.
              </span>
              <button
                onClick={() => setViewingEvidenceModal({ isOpen: false, url: null, title: '', loading: false })}
                className="px-4 py-1.5 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] hover:text-[#111827] text-xs font-semibold cursor-pointer shadow-2xs"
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
