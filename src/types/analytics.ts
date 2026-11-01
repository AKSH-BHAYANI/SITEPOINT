/**
 * SITEPOINT 2.0 — Analytics & Performance Intelligence Types
 * Enterprise construction site and company-wide business intelligence definitions.
 */

export type AnalyticsPeriodKey = '7d' | '30d' | '90d' | 'this_month' | 'prev_month' | 'custom';

export interface DateRangePeriod {
  key: AnalyticsPeriodKey;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export interface SiteInfoSummary {
  id: string;
  name: string;
  code: string;
  location: string;
  status: 'active' | 'archived';
  createdAt: string;
}

export interface KPISummary {
  overallProgressPct: number;
  totalTasks: number;
  doneTasks: number;
  pendingTasks: number;
  blockedTasks: number;
  overdueTasks: number;
  activeWorkersOnSite: number;
  todayAttendanceRatePct: number;
  lowStockItemsCount: number;
  activeEquipmentCount: number;
  equipmentInDisrepairCount: number;
  openAlertsCount: number;
}

export interface TaskDailyTrend {
  date: string;
  label: string;
  completed: number;
  cumulativeDone: number;
  created: number;
}

export interface ProgressAnalytics {
  statusBreakdown: {
    todo: number;
    inProgress: number;
    blocked: number;
    done: number;
  };
  overdueByPriority: {
    high: number;
    medium: number;
    low: number;
  };
  dailyCompletionTrend: TaskDailyTrend[];
  weeklyProgress: Array<{
    weekLabel: string;
    completed: number;
  }>;
  plannedProgressAvailable: boolean;
  plannedProgressNotice: string;
}

export interface LowStockItem {
  id: string;
  name: string;
  unit: string;
  currentStock: number;
  threshold: number;
  deficit: number;
}

export interface MaterialPerformanceItem {
  id: string;
  name: string;
  unit: string;
  currentStock: number;
  received: number;
  consumed: number;
  reorderThreshold: number | null;
}

export interface MaterialConsumptionTimelinePoint {
  date: string;
  label: string;
  totalTransactions: number;
  [materialName: string]: any;
}

export interface RecentTransferItem {
  id: string;
  transferNumber: string;
  direction: 'inbound' | 'outbound';
  otherSiteName: string;
  status: string;
  date: string;
  itemsCount: number;
}

export interface MaterialAnalytics {
  totalMaterialsTracked: number;
  lowStockAlertsCount: number;
  lowStockItems: LowStockItem[];
  materialPerformance: MaterialPerformanceItem[];
  dailyConsumptionTimeline: MaterialConsumptionTimelinePoint[];
  materialRequestsSummary: {
    total: number;
    pending: number;
    approved: number;
    fulfilled: number;
    rejected: number;
  };
  recentTransfers: RecentTransferItem[];
}

export interface TradeDistributionItem {
  trade: string;
  count: number;
  percentage: number;
}

export interface AttendanceDailyPoint {
  date: string;
  label: string;
  present: number;
  halfDay: number;
  absent: number;
  totalLogged: number;
  ratePct: number;
}

export interface WorkforceAnalytics {
  totalRegisteredWorkers: number;
  activeAssignedWorkers: number;
  averageAttendanceRatePct: number;
  tradeDistribution: TradeDistributionItem[];
  attendanceTrends: AttendanceDailyPoint[];
}

export interface BreakdownRecord {
  id: string;
  equipmentName: string;
  code: string;
  type: string;
  date: string;
  description: string;
  cost?: number;
}

export interface EquipmentMovementItem {
  id: string;
  equipmentName: string;
  code: string;
  fromSiteName: string;
  toSiteName: string;
  date: string;
  direction: 'inbound' | 'outbound';
}

export interface EquipmentAnalytics {
  totalEquipment: number;
  activeEquipment: number;
  maintenanceEquipment: number;
  breakdownEquipment: number;
  decommissionedEquipment: number;
  totalMaintenanceLogs: number;
  recentBreakdowns: BreakdownRecord[];
  recentMovements: EquipmentMovementItem[];
  operatingHoursAvailable: boolean;
  telemetryNotice: string;
}

export interface ActivityCalendarPoint {
  date: string;
  dayOfWeek: string;
  updatesCount: number;
  attendanceLogged: boolean;
  evidenceUploaded: boolean;
  active: boolean;
}

export interface DailyReportAnalytics {
  reportingConsistencyScorePct: number;
  totalStatusUpdates: number;
  photoEvidenceCount: number;
  activityHeatmap: ActivityCalendarPoint[];
  missingReportDates: string[];
}

export interface CriticalIssueItem {
  id: string;
  type: 'blocked_task' | 'overdue_task' | 'low_stock' | 'equipment_down' | 'pending_request';
  title: string;
  subtitle: string;
  severity: 'critical' | 'warning' | 'info';
  linkTab: 'tasks' | 'materials' | 'resources';
  actionText: string;
}

export interface IssuesAndAlertsAnalytics {
  totalOpenIssues: number;
  criticalIssues: CriticalIssueItem[];
  categoryBreakdown: Array<{
    category: string;
    count: number;
    color: string;
  }>;
}

export interface SiteAnalyticsData {
  siteInfo: SiteInfoSummary;
  period: DateRangePeriod;
  lastUpdated: string;
  kpiSummary: KPISummary;
  progressAnalytics: ProgressAnalytics;
  materialAnalytics: MaterialAnalytics;
  workforceAnalytics: WorkforceAnalytics;
  equipmentAnalytics: EquipmentAnalytics;
  dailyReportAnalytics: DailyReportAnalytics;
  issuesAndAlerts: IssuesAndAlertsAnalytics;
}

export interface SiteComparisonItem {
  siteId: string;
  siteName: string;
  siteCode: string;
  status: 'active' | 'archived';
  location: string;
  progressPct: number;
  totalTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  blockedTasks: number;
  overdueTasks: number;
  activeWorkers: number;
  attendanceRatePct: number;
  lowStockCount: number;
  totalEquipment: number;
  activeEquipment: number;
  breakdownEquipment: number;
  pendingRequests: number;
  openIssuesCount: number;
}

export interface CompanySummaryKPIs {
  totalSites: number;
  activeSites: number;
  archivedSites: number;
  companyProgressPct: number;
  totalTasks: number;
  totalDoneTasks: number;
  totalBlockedTasks: number;
  totalWorkersDeployed: number;
  companyAttendanceRatePct: number;
  totalEquipmentFleet: number;
  equipmentInDisrepair: number;
  criticalAlertsCount: number;
}

export interface CompanyAnalyticsData {
  period: DateRangePeriod;
  lastUpdated: string;
  summaryKPIs: CompanySummaryKPIs;
  siteComparisons: SiteComparisonItem[];
  taskCompletionBySite: Array<{
    siteName: string;
    done: number;
    pending: number;
    blocked: number;
  }>;
  attendanceBySite: Array<{
    siteName: string;
    ratePct: number;
    activeWorkers: number;
  }>;
  equipmentHealthBySite: Array<{
    siteName: string;
    active: number;
    breakdown: number;
    maintenance: number;
  }>;
  openIssuesBySite: Array<{
    siteName: string;
    count: number;
    critical: number;
  }>;
}
