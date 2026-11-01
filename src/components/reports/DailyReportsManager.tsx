import React, { useState, useEffect, useMemo } from 'react';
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
  ChevronRight, 
  Search,
  Filter,
  Check,
  X,
  FileCheck2
} from 'lucide-react';
import { useSiteContext } from '../../contexts/SiteContext.tsx';
import { UserRole } from '../../types/auth.ts';
import { PageHeader } from '../shell/PageHeader.tsx';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/Card.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';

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
  initialSiteId,
  onNavigateTab,
}) => {
  const { sites, selectedSiteId, setSelectedSiteId, isAllSites } = useSiteContext();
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

  // Filtered reports
  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (selectedSiteId && selectedSiteId !== 'all' && r.siteId !== selectedSiteId && r.siteName !== activeSite?.name) {
        // Allow matching by site ID or site name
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

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSummary.trim()) return;

    const targetSite = sites.find((s) => s.id === newSiteId) || sites[0];
    const newReport: DailyReportItem = {
      id: `rep-${Date.now()}`,
      siteId: newSiteId || targetSite?.id || 'site-new',
      siteName: targetSite?.name || 'Selected Jobsite',
      reportDate: selectedDate,
      submittedBy: userName,
      submitterRole: userRole === 'boss' ? 'Company Boss' : userRole === 'project_manager' ? 'Project Manager' : 'Site Engineer',
      weather: newWeather,
      temperature: newTemp,
      workforcePresent: parseInt(newWorkforce, 10) || 0,
      equipmentActive: parseInt(newEquipment, 10) || 0,
      workSummary: newSummary.trim(),
      completedTasks: newTasks ? newTasks.split('\n').filter(t => t.trim()) : ['Daily progress milestone achieved'],
      blockers: newBlockers.trim() || undefined,
      status: 'submitted',
      submittedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setReports([newReport, ...reports]);
    setFormSuccess('Daily field report submitted successfully.');
    setIsSubmitModalOpen(false);
    setNewSummary('');
    setNewTasks('');
    setNewBlockers('');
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
            Daily site execution logs, craft labor attendance tallies, equipment utilization, and blocker tracking.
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
            {filteredReports.reduce((sum, r) => sum + r.workforcePresent, 0)}
          </p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">Active craft workers logged</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5D6B6B]">Fleet Utilization</span>
            <div className="w-7 h-7 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
              <Truck className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-[#2C3636]">
            {filteredReports.reduce((sum, r) => sum + r.equipmentActive, 0)} Units
          </p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">Heavy equipment operating</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#5D6B6B]">Active Blockers</span>
            <div className="w-7 h-7 rounded-lg bg-[#FCF1F1] border border-[#F7CBCA] flex items-center justify-center text-[#C84B31]">
              <AlertTriangle className="w-3.5 h-3.5 text-[#C84B31]" />
            </div>
          </div>
          <p className="text-xl font-black text-[#C84B31]">
            {filteredReports.filter((r) => r.blockers).length}
          </p>
          <span className="text-[11px] text-[#5D6B6B] mt-0.5 block">Issues requiring management</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-2xl bg-white border border-[#D5E5E5] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-2 flex-1 min-w-0">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5D6B6B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reports by site, activity summary, or submitter..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] placeholder-[#5D6B6B] focus:outline-none focus:border-[#5D6B6B]"
            />
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <div className="flex items-center space-x-1 bg-[#F1F7F7] p-0.5 rounded-xl border border-[#D5E5E5] text-xs">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-bold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setStatusFilter('submitted')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                statusFilter === 'submitted'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-bold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              Pending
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

              {/* Work Summary */}
              <div>
                <h4 className="text-xs font-bold text-[#5D6B6B] uppercase tracking-wider mb-1">
                  Executive Work Summary
                </h4>
                <p className="text-xs text-[#2C3636] leading-relaxed font-medium">
                  {report.workSummary}
                </p>
              </div>

              {/* Milestones / Completed Tasks */}
              {report.completedTasks.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-[#5D6B6B] uppercase tracking-wider mb-1.5">
                    Completed Task Items
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {report.completedTasks.map((task, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center space-x-1.5 text-xs bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] px-2.5 py-1 rounded-lg"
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

              {/* Footer stats row */}
              <div className="pt-2 flex items-center justify-between text-xs text-[#5D6B6B]">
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

                {report.status === 'submitted' && (userRole === 'boss' || userRole === 'project_manager') && (
                  <button
                    onClick={() => {
                      setReports((prev) =>
                        prev.map((r) => (r.id === report.id ? { ...r, status: 'approved' } : r))
                      );
                    }}
                    className="inline-flex items-center space-x-1 text-xs font-bold text-[#5D6B6B] hover:text-[#2C3636] px-2 py-1 rounded-lg border border-[#D5E5E5] hover:bg-[#F1F7F7] cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve Report</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal: Submit Daily Report */}
      {isSubmitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2C3636]/40 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-lg bg-white rounded-3xl border border-[#D5E5E5] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-[#D5E5E5] flex items-center justify-between bg-white">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B]">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#2C3636]">New Daily Field Report</h3>
                  <p className="text-xs text-[#5D6B6B]">Record daily site execution and resources</p>
                </div>
              </div>
              <button
                onClick={() => setIsSubmitModalOpen(false)}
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

              <div className="pt-3 border-t border-[#D5E5E5] flex items-center justify-end space-x-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsSubmitModalOpen(false)}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="!bg-[#5D6B6B] hover:!bg-[#4A5757] !text-white font-bold cursor-pointer"
                >
                  Submit Report
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
