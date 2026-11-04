import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Calendar, 
  CheckCircle2, 
  Clock, 
  XCircle, 
  AlertCircle, 
  UserPlus, 
  ArrowRightLeft, 
  ChevronLeft, 
  ChevronRight,
  Search,
  HardHat,
  ShieldAlert,
  Building2
} from 'lucide-react';
import { Worker, DailyAttendance, AttendanceStatus, AttendanceSummary, WorkerTrade } from '../../types/resource.ts';
import { Site } from '../../types/site.ts';
import { UserRole } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Select } from '../ui/Select.tsx';
import { CreateWorkerModal } from './CreateWorkerModal.tsx';
import { TransferWorkerModal } from './TransferWorkerModal.tsx';
import { AttendanceCorrectionModal } from './AttendanceCorrectionModal.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface WorkersAttendanceTabProps {
  userRole?: UserRole;
  currentUserId?: string;
  sites: Site[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
}

export const WorkersAttendanceTab: React.FC<WorkersAttendanceTabProps> = ({
  userRole,
  currentUserId,
  sites,
  selectedSiteId,
  onSelectSiteId,
}) => {
  const [currentDate, setCurrentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<DailyAttendance[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [tradeFilter, setTradeFilter] = useState<string>('all');

  // Modals
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [transferWorker, setTransferWorker] = useState<Worker | null>(null);
  const [correctingRecord, setCorrectingRecord] = useState<DailyAttendance | null>(null);

  const isBossOrPM = userRole === 'boss' || userRole === 'project_manager';
  const isAllSites = !selectedSiteId || selectedSiteId === 'all';
  const isUnassigned = selectedSiteId === 'unassigned';
  const isSpecificSite = !isAllSites && !isUnassigned;

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };

      // Build workers query URL
      let workersUrl = '/api/resources/workers';
      if (selectedSiteId && selectedSiteId !== 'all') {
        workersUrl += `?siteId=${encodeURIComponent(selectedSiteId)}`;
      }

      const promises: Promise<Response>[] = [fetch(workersUrl, { headers })];

      if (isSpecificSite) {
        promises.push(
          fetch(`/api/resources/attendance?siteId=${selectedSiteId}&date=${currentDate}`, { headers }),
          fetch(`/api/resources/attendance/summary?siteId=${selectedSiteId}&date=${currentDate}`, { headers })
        );
      }

      const results = await Promise.all(promises);
      const workersRes = results[0];
      const workersData = await workersRes.json();

      if (!workersRes.ok) throw new Error(workersData.error || 'Failed to load workers');
      setWorkers(workersData.workers || []);

      if (isSpecificSite && results[1] && results[2]) {
        const attData = await results[1].json();
        const sumData = await results[2].json();

        if (results[1].ok) setAttendanceRecords(attData.attendance || []);
        if (results[2].ok) setSummary(sumData.summary || null);
      } else {
        setAttendanceRecords([]);
        setSummary(null);
      }
    } catch (err: any) {
      setError(err.message || 'Error loading attendance data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedSiteId, currentDate]);

  const handleStepDate = (days: number) => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + days);
    setCurrentDate(d.toISOString().split('T')[0]);
  };

  const handleSetToday = () => {
    setCurrentDate(new Date().toISOString().split('T')[0]);
  };

  const handleMarkStatus = async (workerId: string, status: AttendanceStatus) => {
    if (!isSpecificSite) {
      setError('Please select a specific jobsite to record daily attendance roll-call.');
      return;
    }

    try {
      setError(null);
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const res = await fetch('/api/resources/attendance/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          siteId: selectedSiteId,
          attendanceDate: currentDate,
          records: [{ workerId, status }],
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record attendance');

      await fetchData();
    } catch (err: any) {
      setError(err.message || 'Error recording status.');
    }
  };

  const handleMarkAllPresent = async () => {
    if (!isSpecificSite) {
      setError('Please select a specific jobsite to record daily attendance roll-call.');
      return;
    }
    if (workers.length === 0) return;

    try {
      setLoading(true);
      setError(null);
      const token = await getValidAuthToken();
      if (!token) throw new Error('Authentication session not found.');

      const records = workers.map((w) => ({
        workerId: w.id,
        status: 'present' as AttendanceStatus,
      }));

      const res = await fetch('/api/resources/attendance/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          siteId: selectedSiteId,
          attendanceDate: currentDate,
          records,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark all present');

      setSuccessMessage(`All ${workers.length} active workers marked Present.`);
      setTimeout(() => setSuccessMessage(null), 3000);
      await fetchData();
    } catch (err: any) {
      setError(err.message || 'Error recording bulk attendance.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCorrection = async (id: string, newStatus: AttendanceStatus, reason: string) => {
    const token = await getValidAuthToken();
    if (!token) throw new Error('Authentication session not found.');

    const res = await fetch(`/api/resources/attendance/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: newStatus, reason }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to correct attendance');

    setSuccessMessage('Attendance correction committed to audit ledger.');
    setTimeout(() => setSuccessMessage(null), 3500);
    await fetchData();
  };

  const handleWorkerCreated = (newWorker?: Worker) => {
    const name = newWorker?.fullName || 'Worker';
    const code = newWorker?.workerCode ? `[${newWorker.workerCode}] ` : '';
    setSuccessMessage(`${code}${name} successfully registered.`);
    setTimeout(() => setSuccessMessage(null), 4000);

    // If worker assigned to a site and user is currently viewing a different specific site,
    // switch to the newly created worker's site so they see the record immediately!
    if (newWorker?.currentSiteId && isSpecificSite && selectedSiteId !== newWorker.currentSiteId) {
      onSelectSiteId(newWorker.currentSiteId);
    } else {
      fetchData();
    }
  };

  // Map attendance record by workerId
  const attendanceMap = new Map<string, DailyAttendance>();
  attendanceRecords.forEach((r) => attendanceMap.set(r.workerId, r));

  const filteredWorkers = workers.filter((w) => {
    const matchesSearch =
      w.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.workerCode.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTrade = tradeFilter === 'all' || w.trade === tradeFilter;
    return matchesSearch && matchesTrade;
  });

  const siteOptions = [
    ...(userRole === 'boss'
      ? [
          { label: 'All Jobsites (Company Roster)', value: '' },
          ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
          { label: 'Unassigned / Central Pool', value: 'unassigned' },
        ]
      : [
          ...(sites.length > 1 ? [{ label: 'All Assigned Jobsites', value: '' }] : []),
          ...sites.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id })),
        ]),
  ];

  const activeSite = sites.find((s) => s.id === selectedSiteId);

  return (
    <div className="space-y-4">
      {/* Top Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Site & Date Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-64">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Active Jobsite
            </label>
            <Select
              value={selectedSiteId}
              onChange={(e) => onSelectSiteId(e.target.value)}
              options={
                siteOptions.length === 0
                  ? [{ label: 'No active jobsites yet', value: '' }]
                  : siteOptions
              }
            />
          </div>

          {isSpecificSite && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Attendance Date
              </label>
              <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1">
                <button
                  onClick={() => handleStepDate(-1)}
                  className="p-1 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                  title="Previous Day"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={currentDate}
                  onChange={(e) => setCurrentDate(e.target.value)}
                  className="text-xs font-semibold text-slate-800 bg-transparent border-none focus:outline-none px-1"
                />
                <button
                  onClick={() => handleStepDate(1)}
                  className="p-1 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                  title="Next Day"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={handleSetToday}
                  className="px-2 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded transition-colors cursor-pointer ml-1"
                >
                  Today
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center space-x-2">
          {isBossOrPM && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRegisterOpen(true)}
              className="flex items-center space-x-1.5"
            >
              <UserPlus className="w-4 h-4 text-slate-600" />
              <span>Register Worker</span>
            </Button>
          )}

          {isSpecificSite && (
            <Button
              variant="primary"
              size="sm"
              onClick={handleMarkAllPresent}
              disabled={loading || workers.length === 0}
              className="flex items-center space-x-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Mark All Present</span>
            </Button>
          )}
        </div>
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

      {/* Summary KPI Strip (Only on specific site attendance view) */}
      {summary && isSpecificSite && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Assigned Crew</span>
            <span className="text-xl font-extrabold text-slate-900 block mt-0.5">{summary.totalWorkers}</span>
            <span className="text-[11px] text-slate-500">Active on site</span>
          </div>

          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 shadow-2xs">
            <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">Present</span>
            <span className="text-xl font-extrabold text-emerald-800 block mt-0.5">{summary.presentCount}</span>
            <span className="text-[11px] text-emerald-600">Full shift</span>
          </div>

          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3 shadow-2xs">
            <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Half-Day</span>
            <span className="text-xl font-extrabold text-amber-800 block mt-0.5">{summary.halfDayCount}</span>
            <span className="text-[11px] text-amber-600">0.5 shift</span>
          </div>

          <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-3 shadow-2xs">
            <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">Absent</span>
            <span className="text-xl font-extrabold text-rose-800 block mt-0.5">{summary.absentCount}</span>
            <span className="text-[11px] text-rose-600">Non-attendance</span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Unmarked</span>
            <span className="text-xl font-extrabold text-slate-700 block mt-0.5">{summary.unmarkedCount}</span>
            <span className="text-[11px] text-slate-400">Pending roll-call</span>
          </div>

          <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3 shadow-2xs">
            <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">Turnout Rate</span>
            <span className="text-xl font-extrabold text-indigo-900 block mt-0.5">{summary.attendanceRate}%</span>
            <span className="text-[11px] text-indigo-600">Effective strength</span>
          </div>
        </div>
      )}

      {/* Roster Table Card */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {/* Table Filter Controls */}
        <div className="p-3.5 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search worker by name or code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white"
              />
            </div>

            <select
              value={tradeFilter}
              onChange={(e) => setTradeFilter(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 px-2 py-1.5 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Crafts</option>
              <option value="mason">Mason</option>
              <option value="electrician">Electrician</option>
              <option value="carpenter">Carpenter</option>
              <option value="plumber">Plumber</option>
              <option value="welder">Welder</option>
              <option value="bar_bender">Bar Bender</option>
              <option value="painter">Painter</option>
              <option value="helper">Helper</option>
              <option value="foreman">Foreman</option>
            </select>
          </div>

          <span className="text-xs text-slate-500">
            Showing <strong>{filteredWorkers.length}</strong> of {workers.length} workers
            {isAllSites ? ' (Company Roster)' : isUnassigned ? ' (Unassigned Pool)' : ` (${activeSite?.code || 'Site'})`}
          </span>
        </div>

        {/* Roll-call / Roster Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Worker Code</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Trade / Craft</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4 text-center">
                  {isSpecificSite ? `Daily Roll-Call (${currentDate})` : 'Site Assignment'}
                </th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredWorkers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <span>
                      {isUnassigned
                        ? 'No unassigned workers in central pool.'
                        : isAllSites
                        ? 'No active workers registered in company roster.'
                        : 'No active workers found on this site.'}
                    </span>
                    {isBossOrPM && (
                      <div className="mt-3">
                        <Button size="sm" variant="outline" onClick={() => setIsRegisterOpen(true)}>
                          Register Worker
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filteredWorkers.map((w) => {
                  const record = attendanceMap.get(w.id);
                  const status = record?.status;

                  return (
                    <tr key={w.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        {w.workerCode}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {w.fullName}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 capitalize">
                          {w.trade.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {w.phone || '—'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isSpecificSite ? (
                          <div className="flex items-center justify-center space-x-1.5">
                            {/* Present Button */}
                            <button
                              type="button"
                              onClick={() => {
                                if (status && status !== 'present') {
                                  setCorrectingRecord(record);
                                } else {
                                  handleMarkStatus(w.id, 'present');
                                }
                              }}
                              className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                                status === 'present'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Present</span>
                            </button>

                            {/* Half Day Button */}
                            <button
                              type="button"
                              onClick={() => {
                                if (status && status !== 'half_day') {
                                  setCorrectingRecord(record);
                                } else {
                                  handleMarkStatus(w.id, 'half_day');
                                }
                              }}
                              className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                                status === 'half_day'
                                  ? 'bg-amber-500 text-white shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>Half Day</span>
                            </button>

                            {/* Absent Button */}
                            <button
                              type="button"
                              onClick={() => {
                                if (status && status !== 'absent') {
                                  setCorrectingRecord(record);
                                } else {
                                  handleMarkStatus(w.id, 'absent');
                                }
                              }}
                              className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                                status === 'absent'
                                  ? 'bg-rose-600 text-white shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Absent</span>
                            </button>
                          </div>
                        ) : (
                          <div>
                            {w.currentSiteName ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                                <Building2 className="w-3 h-3 mr-1 text-slate-400" />
                                {w.currentSiteName}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                Unassigned Pool
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          {record && isSpecificSite && (
                            <button
                              onClick={() => setCorrectingRecord(record)}
                              title="Correct with audit log"
                              className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                            >
                              <ShieldAlert className="w-4 h-4" />
                            </button>
                          )}
                          {isBossOrPM && (
                            <button
                              onClick={() => setTransferWorker(w)}
                              title={w.currentSiteId ? "Transfer to another site" : "Assign to site"}
                              className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                            >
                              <ArrowRightLeft className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <CreateWorkerModal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        sites={sites}
        initialSiteId={selectedSiteId}
        onSuccess={handleWorkerCreated}
      />

      <TransferWorkerModal
        isOpen={!!transferWorker}
        onClose={() => setTransferWorker(null)}
        worker={transferWorker}
        sites={sites}
        onSuccess={fetchData}
      />

      <AttendanceCorrectionModal
        isOpen={!!correctingRecord}
        onClose={() => setCorrectingRecord(null)}
        record={correctingRecord}
        onSave={handleSaveCorrection}
      />
    </div>
  );
};
