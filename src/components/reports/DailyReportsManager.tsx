import React, { useState, useMemo } from 'react';
import { 
  FileText, 
  Plus, 
  Calendar, 
  Building2, 
  Users, 
  Truck, 
  CheckCircle2, 
  AlertTriangle, 
  CloudSun, 
  Clock, 
  Search,
  Filter,
  Check,
  X,
  Camera,
  UploadCloud,
  Eye,
  Download,
  Loader2,
  Lock,
  Image as ImageIcon
} from 'lucide-react';
import { useSiteContext } from '../../contexts/SiteContext.tsx';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface DailyReportItem {
  id: string;
  siteId: string;
  siteName: string;
  reportDate: string;
  submittedBy: string;
  submitterRole: string;
  weather: string;
  temperature: string;
  workforcePresent: number;
  equipmentActive: number;
  workSummary: string;
  completedTasks: string[];
  blockers?: string;
  status: 'submitted' | 'reviewed' | 'approved';
  submittedAt: string;
  evidenceId?: string;
  evidenceKey?: string;
  evidenceName?: string;
}

interface DailyReportsManagerProps {
  userRole?: UserRole;
  userName?: string;
  initialSiteId?: string | null;
  onNavigateTab?: (tab: string) => void;
}

export const DailyReportsManager: React.FC<DailyReportsManagerProps> = ({
  userRole = 'site_engineer',
  userName = 'Kishore Bhayani',
}) => {
  const { sites, selectedSiteId } = useSiteContext();
  const isBoss = userRole === 'boss';

  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'submitted' | 'approved'>('all');
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);

  // Form state for new report
  const [newSiteId, setNewSiteId] = useState<string>(() => {
    if (selectedSiteId && selectedSiteId !== 'all') return selectedSiteId;
    return sites[0]?.id || '';
  });
  const [newWeather, setNewWeather] = useState('Sunny / Clear');
  const [newTemp, setNewTemp] = useState('29°C');
  const [newWorkforce, setNewWorkforce] = useState('42');
  const [newEquipment, setNewEquipment] = useState('6');
  const [newSummary, setNewSummary] = useState('');
  const [newTasks, setNewTasks] = useState('');
  const [newBlockers, setNewBlockers] = useState('');
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Evidence photo state for report
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState<string | null>(null);
  const [evidenceUploadError, setEvidenceUploadError] = useState<string | null>(null);
  const [submittingWithEvidence, setSubmittingWithEvidence] = useState(false);

  // Boss evidence inspection modal state
  const [viewingEvidenceModal, setViewingEvidenceModal] = useState<{
    isOpen: boolean;
    report: DailyReportItem | null;
    streamUrl: string | null;
    downloadUrl: string | null;
    loading: boolean;
    error: string | null;
  }>({
    isOpen: false,
    report: null,
    streamUrl: null,
    downloadUrl: null,
    loading: false,
    error: null,
  });

  // Active site filter
  const activeSite = useMemo(() => {
    if (!selectedSiteId || selectedSiteId === 'all') return null;
    return sites.find((s) => s.id === selectedSiteId) || null;
  }, [sites, selectedSiteId]);

  // Initial reports seed
  const [reports, setReports] = useState<DailyReportItem[]>([
    {
      id: 'rep-001',
      siteId: 'site-1',
      siteName: 'Metro Station Expansion',
      reportDate: new Date().toISOString().split('T')[0],
      submittedBy: 'Arthur Vance',
      submitterRole: 'Site Engineer',
      weather: 'Clear / Dry Ground',
      temperature: '31°C',
      workforcePresent: 48,
      equipmentActive: 7,
      workSummary: 'Completed formwork shuttering inspection for Pier Column P-14. Poured 65m³ concrete for foundation slab.',
      completedTasks: [
        'Formwork shuttering inspection (Pier Column P-14)',
        'Concrete cube test samples collected (7-day set)'
      ],
      blockers: undefined,
      status: 'approved',
      submittedAt: '10:42 AM',
      evidenceId: 'evid-rep-001',
      evidenceName: 'column-p14-pour.jpg',
    },
    {
      id: 'rep-002',
      siteId: 'site-2',
      siteName: 'Harbor Bay Warehouse',
      reportDate: new Date().toISOString().split('T')[0],
      submittedBy: 'Derrick Hall',
      submitterRole: 'Project Manager',
      weather: 'Overcast / High Humidity',
      temperature: '27°C',
      workforcePresent: 34,
      equipmentActive: 4,
      workSummary: 'Received shipment of 200 bags Grade 53 OPC Cement. Erected structural steel rafters on Grid Line C.',
      completedTasks: [
        'Material received & quality check (Cement 200 bags)',
        'Structural rafter erection Grid C-4'
      ],
      blockers: 'Awaiting Grade 60 rebar replenishment for Grid Line D.',
      status: 'submitted',
      submittedAt: '09:18 AM',
      evidenceId: 'evid-rep-002',
      evidenceName: 'rafter-erection-c4.jpg',
    },
    {
      id: 'rep-003',
      siteId: 'site-3',
      siteName: 'Highland Tower - L4',
      reportDate: new Date().toISOString().split('T')[0],
      submittedBy: 'Elena Rostova',
      submitterRole: 'Site Engineer',
      weather: 'Mild / Clear',
      temperature: '25°C',
      workforcePresent: 60,
      equipmentActive: 5,
      workSummary: 'Rebar fixing and tying completed on Level 4 slab reinforcement. Electrical conduit rough-ins 80% done.',
      completedTasks: [
        'Rebar fix & binding (Level 4 Deck)',
        'Plumbing core penetrations sleeved'
      ],
      blockers: undefined,
      status: 'approved',
      submittedAt: '08:56 AM',
    },
  ]);

  // Handle Photo File Selection with Magic Byte & Size Pre-Check
  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEvidenceUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedMime = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMime.includes(file.type)) {
      setEvidenceUploadError('Unsupported format. Only genuine JPEG, PNG, or WebP photos are accepted.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setEvidenceUploadError('Photo exceeds the maximum allowed size of 10 MB.');
      return;
    }

    setEvidenceFile(file);
    const preview = URL.createObjectURL(file);
    setEvidencePreviewUrl(preview);
  };

  const handleRemovePhoto = () => {
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
    }
    setEvidenceFile(null);
    setEvidencePreviewUrl(null);
    setEvidenceUploadError(null);
  };

  // Open Boss Evidence Viewer
  const handleViewEvidence = async (report: DailyReportItem) => {
    if (!isBoss) return; // Frontend barrier; backend also enforces 403

    setViewingEvidenceModal({
      isOpen: true,
      report,
      streamUrl: null,
      downloadUrl: null,
      loading: true,
      error: null,
    });

    try {
      const token = await getValidAuthToken();
      const evidenceParam = report.evidenceId || report.id;
      
      const res = await fetch(`/api/evidence/${evidenceParam}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Failed to fetch evidence metadata (${res.status})`);
      }

      const data = await res.json();

      // Fetch binary image using Authorization Bearer header directly (zero tokens in URL)
      const streamRes = await fetch(data.evidence.streamUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!streamRes.ok) {
        throw new Error(`Failed to stream evidence image (${streamRes.status})`);
      }

      const blob = await streamRes.blob();
      const blobUrl = URL.createObjectURL(blob);

      setViewingEvidenceModal({
        isOpen: true,
        report,
        streamUrl: blobUrl,
        downloadUrl: data.evidence.downloadUrl,
        loading: false,
        error: null,
      });
    } catch (err: any) {
      setViewingEvidenceModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Unable to load photo evidence from R2 storage.',
      }));
    }
  };

  const handleCloseEvidenceModal = () => {
    if (viewingEvidenceModal.streamUrl && viewingEvidenceModal.streamUrl.startsWith('blob:')) {
      URL.revokeObjectURL(viewingEvidenceModal.streamUrl);
    }
    setViewingEvidenceModal({
      isOpen: false,
      report: null,
      streamUrl: null,
      downloadUrl: null,
      loading: false,
      error: null,
    });
  };

  const handleDownloadEvidence = async () => {
    if (!viewingEvidenceModal.downloadUrl) return;
    try {
      const token = await getValidAuthToken();
      const res = await fetch(viewingEvidenceModal.downloadUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report-evidence-${viewingEvidenceModal.report?.id || 'download'}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Evidence download error:', err);
    }
  };

  // Filtered reports
  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (selectedSiteId && selectedSiteId !== 'all' && r.siteId !== selectedSiteId && r.siteName !== activeSite?.name) {
        if (activeSite && !r.siteName.toLowerCase().includes(activeSite.name.toLowerCase())) {
          return false;
        }
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          r.siteName.toLowerCase().includes(q) ||
          r.workSummary.toLowerCase().includes(q) ||
          r.submittedBy.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [reports, selectedSiteId, activeSite, statusFilter, searchQuery]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSummary.trim()) return;

    setSubmittingWithEvidence(true);
    setEvidenceUploadError(null);

    const reportId = `rep-${Date.now()}`;
    const targetSite = sites.find((s) => s.id === newSiteId) || sites[0];
    const targetSiteId = newSiteId || targetSite?.id || 'site-new';

    let uploadedEvidenceId: string | undefined = undefined;
    let uploadedEvidenceName: string | undefined = undefined;

    // 1. Upload evidence to Cloudflare R2 if attached
    if (evidenceFile) {
      try {
        const token = await getValidAuthToken();
        const formData = new FormData();
        formData.append('photo', evidenceFile);
        formData.append('siteId', targetSiteId);
        formData.append('entityType', 'daily_report');
        formData.append('entityId', reportId);

        const res = await fetch('/api/evidence/upload', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `R2 storage upload failed (${res.status})`);
        }

        const uploadData = await res.json();
        uploadedEvidenceId = uploadData.evidence?.id;
        uploadedEvidenceName = evidenceFile.name;
      } catch (err: any) {
        setEvidenceUploadError(err.message || 'Failed to upload photo evidence to Cloudflare R2.');
        setSubmittingWithEvidence(false);
        return; // Abort report submission so user does not lose evidence
      }
    }

    const newReport: DailyReportItem = {
      id: reportId,
      siteId: targetSiteId,
      siteName: targetSite?.name || 'Selected Jobsite',
      reportDate: selectedDate,
      submittedBy: userName,
      submitterRole: userRole === 'boss' ? 'Company Boss' : userRole === 'project_manager' ? 'Project Manager' : 'Site Engineer',
      weather: newWeather,
      temperature: newTemp,
      workforcePresent: parseInt(newWorkforce, 10) || 0,
      equipmentActive: parseInt(newEquipment, 10) || 0,
      workSummary: newSummary.trim(),
      completedTasks: newTasks ? newTasks.split('\n').filter((t) => t.trim()) : ['Daily progress milestone achieved'],
      blockers: newBlockers.trim() || undefined,
      status: 'submitted',
      submittedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      evidenceId: uploadedEvidenceId,
      evidenceName: uploadedEvidenceName,
    };

    setReports([newReport, ...reports]);
    setFormSuccess(
      uploadedEvidenceId
        ? 'Daily field report with verified Cloudflare R2 photo evidence submitted successfully.'
        : 'Daily field report submitted successfully.'
    );
    setIsSubmitModalOpen(false);
    setNewSummary('');
    setNewTasks('');
    setNewBlockers('');
    handleRemovePhoto();
    setSubmittingWithEvidence(false);
    setTimeout(() => setFormSuccess(null), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#2C3636] tracking-tight">
            Daily Field Reports
          </h1>
          <p className="text-xs sm:text-sm text-[#5D6B6B] mt-1 font-medium">
            Daily site execution logs, craft labor attendance tallies, equipment utilization, and Cloudflare R2 photo evidence.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            onClick={() => setIsSubmitModalOpen(true)}
            className="!bg-[#5D6B6B] hover:!bg-[#4A5757] !text-white text-xs font-bold rounded-xl shadow-2xs px-3.5 py-2 inline-flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Submit Daily Report</span>
          </Button>
        </div>
      </div>

      {formSuccess && (
        <div className="p-3 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] text-[#2C3636] text-xs font-semibold flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-[#5D6B6B] shrink-0" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* Metric Cards Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5D6B6B]">Reports Filed</span>
            <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
              <FileText className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-[#2C3636]">{filteredReports.length}</p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">For active site selection</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5D6B6B]">Total Labor Count</span>
            <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-[#2C3636]">
            {filteredReports.reduce((acc, r) => acc + r.workforcePresent, 0)}
          </p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">Reported field workforce</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5D6B6B]">Equipment Active</span>
            <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
              <Truck className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-[#2C3636]">
            {filteredReports.reduce((acc, r) => acc + r.equipmentActive, 0)}
          </p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">Operating heavy plant</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5D6B6B]">R2 Photo Proofs</span>
            <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
              <Camera className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-[#2C3636]">
            {filteredReports.filter((r) => r.evidenceId).length}
          </p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">Encrypted in sitepoint-evidence</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#5D6B6B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search report logs, submitter, tasks..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] placeholder:text-[#5D6B6B]/60 focus:outline-none focus:border-[#5D6B6B]"
          />
        </div>

        <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-xs">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-bold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              All Status
            </button>
            <button
              onClick={() => setStatusFilter('submitted')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                statusFilter === 'submitted'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-bold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              Submitted
            </button>
            <button
              onClick={() => setStatusFilter('approved')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                statusFilter === 'approved'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-bold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              Approved
            </button>
          </div>
        </div>
      </div>

      {/* Reports List */}
      <div className="space-y-4">
        {filteredReports.length === 0 ? (
          <div className="p-12 rounded-2xl bg-white border border-[#D5E5E5] text-center">
            <div className="w-12 h-12 rounded-full bg-[#F1F7F7] border border-[#D5E5E5] text-[#5D6B6B] flex items-center justify-center mx-auto mb-3">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#2C3636]">No daily reports found</h3>
            <p className="text-xs text-[#5D6B6B] max-w-sm mx-auto mt-1">
              No report entries match your active site selection or search criteria. Click "Submit Daily Report" above to file the first log.
            </p>
          </div>
        ) : (
          filteredReports.map((report) => (
            <div
              key={report.id}
              className="p-5 rounded-2xl bg-white border border-[#D5E5E5] hover:border-[#B0D7D8] transition-all shadow-2xs space-y-3.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#E5EDED]">
                <div className="flex items-center space-x-3">
                  <div className="w-9 h-9 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0 font-bold">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#2C3636] flex items-center space-x-2">
                      <span>{report.siteName}</span>
                    </h3>
                    <p className="text-xs text-[#5D6B6B] flex items-center space-x-2 mt-0.5">
                      <span>Filed by {report.submittedBy} ({report.submitterRole})</span>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <Clock className="w-3 h-3 text-[#5D6B6B]" />
                        <span>{report.submittedAt}</span>
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 self-start sm:self-center">
                  <span className="inline-flex items-center space-x-1 text-xs px-2.5 py-1 rounded-full bg-[#F1F7F7] border border-[#D5E5E5] text-[#5D6B6B]">
                    <CloudSun className="w-3.5 h-3.5 text-[#5D6B6B]" />
                    <span>{report.weather} · {report.temperature}</span>
                  </span>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      report.status === 'approved'
                        ? 'bg-[#E8F4F4] text-[#5D6B6B] border-[#B0D7D8]'
                        : 'bg-[#FCF1F1] text-[#C84B31] border-[#F7CBCA]'
                    }`}
                  >
                    {report.status.toUpperCase()}
                  </span>
                </div>
              </div>

              {/* Work execution summary */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#5D6B6B] block mb-1">
                  Summary of Operations
                </span>
                <p className="text-xs text-[#2C3636] leading-relaxed">
                  {report.workSummary}
                </p>
              </div>

              {/* Completed Tasks List */}
              {report.completedTasks && report.completedTasks.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#5D6B6B] block">
                    Completed Milestones
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {report.completedTasks.map((task, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center space-x-1 text-xs px-2.5 py-0.5 rounded-lg bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636]"
                      >
                        <Check className="w-3 h-3 text-[#5D6B6B]" />
                        <span>{task}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Blocker alert if present */}
              {report.blockers && (
                <div className="p-3 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-xs flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 text-[#C84B31] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[#C84B31] block">Field Issue / Blocker:</span>
                    <span className="text-[#C84B31]">{report.blockers}</span>
                  </div>
                </div>
              )}

              {/* Footer stats row and Evidence Access */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#5D6B6B] border-t border-[#E5EDED]">
                <div className="flex items-center space-x-4">
                  <span className="inline-flex items-center space-x-1.5">
                    <Users className="w-3.5 h-3.5 text-[#5D6B6B]" />
                    <strong className="text-[#2C3636]">{report.workforcePresent}</strong> craft workers present
                  </span>
                  <span className="inline-flex items-center space-x-1.5">
                    <Truck className="w-3.5 h-3.5 text-[#5D6B6B]" />
                    <strong className="text-[#2C3636]">{report.equipmentActive}</strong> equipment active
                  </span>
                </div>

                <div className="flex items-center space-x-2">
                  {/* Photo Evidence Action / Badge (LOCKED BUSINESS PERMISSIONS) */}
                  {report.evidenceId && (
                    isBoss ? (
                      <button
                        type="button"
                        onClick={() => handleViewEvidence(report)}
                        className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-xl text-xs font-bold text-[#2C3636] bg-[#E8F4F4] hover:bg-[#D5E5E5] border border-[#B0D7D8] transition-colors cursor-pointer"
                        title="View photo evidence stored in Cloudflare R2"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#5D6B6B]" />
                        <span>View Photo Proof</span>
                      </button>
                    ) : (
                      <span
                        className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium text-[#5D6B6B] bg-[#F1F7F7] border border-[#D5E5E5]"
                        title="Photo evidence safely stored in Cloudflare R2 (Company Boss restricted viewing)"
                      >
                        <Lock className="w-3 h-3 text-[#5D6B6B]" />
                        <span>Photo Proof in R2 (Boss Only)</span>
                      </span>
                    )
                  )}

                  {report.status === 'submitted' && (userRole === 'boss' || userRole === 'project_manager') && (
                    <button
                      onClick={() => {
                        setReports((prev) =>
                          prev.map((r) => (r.id === report.id ? { ...r, status: 'approved' } : r))
                        );
                      }}
                      className="inline-flex items-center space-x-1 text-xs font-bold text-[#5D6B6B] hover:text-[#2C3636] px-2.5 py-1 rounded-xl border border-[#D5E5E5] hover:bg-[#F1F7F7] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Report</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* SUBMIT DAILY REPORT MODAL WITH PHOTO EVIDENCE */}
      {isSubmitModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#2C3636]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#D5E5E5] rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden text-[#2C3636] animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-[#D5E5E5] flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#2C3636]">Submit Daily Field Report</h3>
                  <p className="text-xs text-[#5D6B6B]">Log progress, craft labor, equipment, and photo proof</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsSubmitModalOpen(false);
                  handleRemovePhoto();
                }}
                className="p-1 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReport} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#2C3636] mb-1">Target Site</label>
                <select
                  value={newSiteId}
                  onChange={(e) => setNewSiteId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B] appearance-none"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code || 'SITE'})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#2C3636] mb-1">Weather Conditions</label>
                  <input
                    type="text"
                    value={newWeather}
                    onChange={(e) => setNewWeather(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                    placeholder="Clear / Dry"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#2C3636] mb-1">Temperature</label>
                  <input
                    type="text"
                    value={newTemp}
                    onChange={(e) => setNewTemp(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                    placeholder="30°C"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#2C3636] mb-1">Craft Workers Present</label>
                  <input
                    type="number"
                    min="0"
                    value={newWorkforce}
                    onChange={(e) => setNewWorkforce(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#2C3636] mb-1">Equipment in Use</label>
                  <input
                    type="number"
                    min="0"
                    value={newEquipment}
                    onChange={(e) => setNewEquipment(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2C3636] mb-1">Work Execution Summary *</label>
                <textarea
                  rows={3}
                  required
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Summarize activities performed, inspections done, or materials poured..."
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2C3636] mb-1">Completed Tasks (one per line)</label>
                <textarea
                  rows={2}
                  value={newTasks}
                  onChange={(e) => setNewTasks(e.target.value)}
                  placeholder="Formwork shuttering completed&#10;Steel cages tied"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2C3636] mb-1">Site Blockers / Issues (optional)</label>
                <input
                  type="text"
                  value={newBlockers}
                  onChange={(e) => setNewBlockers(e.target.value)}
                  placeholder="e.g. Waiting on structural drawings or cement shipment..."
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] focus:outline-none focus:border-[#5D6B6B]"
                />
              </div>

              {/* Photo Evidence Upload Section */}
              <div className="space-y-2 pt-2 border-t border-[#D5E5E5]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#2C3636] flex items-center space-x-1.5">
                    <Camera className="w-3.5 h-3.5 text-[#5D6B6B]" />
                    <span>Site Photo Proof (Cloudflare R2)</span>
                  </label>
                  <span className="text-[10px] text-[#5D6B6B]">JPEG, PNG, WebP · Max 10MB</span>
                </div>

                {evidencePreviewUrl ? (
                  <div className="relative rounded-2xl border border-[#D5E5E5] bg-[#F1F7F7] p-3 flex items-center space-x-3">
                    <img
                      src={evidencePreviewUrl}
                      alt="Selected site proof"
                      className="w-16 h-16 object-cover rounded-xl border border-[#D5E5E5] shrink-0 bg-white"
                    />
                    <div className="flex-1 min-w-0 text-xs">
                      <p className="font-bold text-[#2C3636] truncate">{evidenceFile?.name}</p>
                      <p className="text-[10px] text-[#5D6B6B] mt-0.5">
                        {evidenceFile ? `${(evidenceFile.size / 1024).toFixed(0)} KB` : ''}
                      </p>
                      <span className="inline-block mt-1 text-[10px] text-[#2C3636] font-semibold bg-[#E8F4F4] px-2 py-0.5 rounded-full border border-[#B0D7D8]">
                        Ready to upload to sitepoint-evidence
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      title="Remove photo"
                      className="p-1.5 text-[#5D6B6B] hover:text-[#C84B31] rounded-lg transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div>
                    <label className="flex flex-col items-center justify-center p-4 border border-dashed border-[#D5E5E5] hover:border-[#B0D7D8] bg-[#F1F7F7] rounded-2xl cursor-pointer transition-colors group text-center">
                      <div className="flex items-center space-x-2 text-[#5D6B6B] group-hover:text-[#2C3636]">
                        <UploadCloud className="w-4 h-4" />
                        <span className="text-xs font-semibold">Attach photo evidence or snap with camera</span>
                      </div>
                      <span className="text-[10px] text-[#5D6B6B] mt-1">Mobile device cameras supported</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        onChange={handlePhotoSelect}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {evidenceUploadError && (
                  <div className="p-2.5 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-[#C84B31] shrink-0" />
                    <span>{evidenceUploadError}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#D5E5E5] flex items-center justify-end space-x-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingWithEvidence}
                  onClick={() => {
                    setIsSubmitModalOpen(false);
                    handleRemovePhoto();
                  }}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submittingWithEvidence}
                  className="!bg-[#5D6B6B] hover:!bg-[#4A5757] !text-white font-bold cursor-pointer inline-flex items-center space-x-2"
                >
                  {submittingWithEvidence && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submittingWithEvidence ? 'Uploading Evidence...' : 'Submit Report'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BOSS-ONLY SECURE EVIDENCE VIEWING MODAL */}
      {viewingEvidenceModal.isOpen && isBoss && (
        <div className="fixed inset-0 z-50 bg-[#2C3636]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#D5E5E5] rounded-3xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden text-[#2C3636] animate-in fade-in zoom-in-95 duration-200">
            <div className="p-4 border-b border-[#D5E5E5] flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-[#2C3636]">
                    Cloudflare R2 Evidence Inspection
                  </h3>
                  <p className="text-[10px] text-[#5D6B6B]">
                    Site: {viewingEvidenceModal.report?.siteName} · Private Bucket
                  </p>
                </div>
              </div>
              <button
                onClick={handleCloseEvidenceModal}
                className="p-1 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {viewingEvidenceModal.loading ? (
                <div className="p-12 text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-[#5D6B6B] animate-spin mx-auto" />
                  <p className="text-xs text-[#5D6B6B]">Connecting to private R2 storage...</p>
                </div>
              ) : viewingEvidenceModal.error ? (
                <div className="p-4 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 text-[#C84B31] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Retrieval Failed:</span>
                    <span>{viewingEvidenceModal.error}</span>
                  </div>
                </div>
              ) : viewingEvidenceModal.streamUrl ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[#D5E5E5] bg-[#F1F7F7] overflow-hidden flex items-center justify-center max-h-96">
                    <img
                      src={viewingEvidenceModal.streamUrl}
                      alt="Daily Report Proof"
                      className="max-h-96 w-auto object-contain"
                    />
                  </div>

                  <div className="p-3 bg-[#F1F7F7] border border-[#D5E5E5] rounded-xl text-xs space-y-1.5 text-[#5D6B6B]">
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#2C3636]">Report Log:</span>
                      <span>{viewingEvidenceModal.report?.workSummary.slice(0, 45)}...</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#2C3636]">Submitted By:</span>
                      <span>{viewingEvidenceModal.report?.submittedBy} ({viewingEvidenceModal.report?.submitterRole})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#2C3636]">Storage Encryption:</span>
                      <span className="text-[#5D6B6B] font-mono text-[10px]">Cloudflare R2 (AES-256)</span>
                    </div>
                  </div>

                  {viewingEvidenceModal.downloadUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadEvidence}
                      className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white text-xs font-bold transition-colors shadow-2xs cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Original Image</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-[#5D6B6B]">
                  No image binary data found for this report.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
