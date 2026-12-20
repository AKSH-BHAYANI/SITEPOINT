export type WorkerTrade =
  | 'mason'
  | 'electrician'
  | 'carpenter'
  | 'plumber'
  | 'welder'
  | 'bar_bender'
  | 'painter'
  | 'helper'
  | 'foreman'
  | 'other';

export interface Worker {
  id: string;
  companyId: string;
  workerCode: string;
  fullName: string;
  trade: WorkerTrade;
  phone: string | null;
  status: 'active' | 'inactive';
  currentSiteId: string | null;
  currentSiteName?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkerSiteHistory {
  id: string;
  companyId: string;
  workerId: string;
  fromSiteId: string | null;
  fromSiteName?: string;
  toSiteId: string | null;
  toSiteName?: string;
  transferredBy: string;
  transferredByName?: string;
  reason: string | null;
  transferredAt: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'half_day';

export interface DailyAttendance {
  id: string;
  companyId: string;
  siteId: string;
  workerId: string;
  workerName?: string;
  workerCode?: string;
  workerTrade?: WorkerTrade;
  attendanceDate: string; // YYYY-MM-DD
  status: AttendanceStatus;
  recordedBy: string;
  recordedByName?: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceAuditLog {
  id: string;
  companyId: string;
  attendanceId: string;
  workerId: string;
  workerName?: string;
  attendanceDate: string;
  previousStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  changedBy: string;
  changedByName?: string;
  reason: string;
  createdAt: string;
}

export interface AttendanceSummary {
  totalWorkers: number;
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  unmarkedCount: number;
  attendanceRate: number; // percentage (0 - 100)
}

export type EquipmentOwnership = 'owned' | 'rented' | 'leased';
export type EquipmentStatus = 'operational' | 'under_maintenance' | 'broken_down' | 'decommissioned';

export interface Equipment {
  id: string;
  companyId: string;
  assetCode: string;
  name: string;
  category: string;
  serialNumber: string | null;
  ownershipType: EquipmentOwnership;
  currentSiteId: string | null;
  currentSiteName?: string;
  operationalStatus: EquipmentStatus;
  nextMaintenanceDue: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EquipmentMovement {
  id: string;
  companyId: string;
  equipmentId: string;
  equipmentName?: string;
  assetCode?: string;
  fromSiteId: string | null;
  fromSiteName?: string;
  toSiteId: string | null;
  toSiteName?: string;
  dispatchedBy: string;
  dispatchedByName?: string;
  receivedBy: string | null;
  receivedByName?: string;
  movementDate: string;
  notes: string | null;
  createdAt: string;
}

export interface EquipmentMaintenanceLog {
  id: string;
  companyId: string;
  equipmentId: string;
  equipmentName?: string;
  assetCode?: string;
  currentSiteId?: string | null;
  currentSiteName?: string;
  logType: 'ROUTINE_SERVICE' | 'BREAKDOWN_REPAIR' | 'INSPECTION';
  reportedBy: string;
  reportedByName?: string;
  serviceDate: string;
  issueDescription: string | null;
  actionTaken: string | null;
  servicedBy: string | null;
  statusAfter: EquipmentStatus;
  createdAt: string;
}

export interface SiteResourceOverview {
  siteId: string;
  siteName: string;
  siteCode: string;
  siteStatus: 'active' | 'archived';
  location: string;
  assignedWorkersCount: number;
  todayAttendance: {
    total: number;
    present: number;
    halfDay: number;
    absent: number;
    unmarked: number;
    rate: number;
  };
  totalEquipmentCount: number;
  operationalEquipmentCount: number;
  breakdownCount: number;
  underMaintenanceCount: number;
  materialItemsCount: number;
  zeroStockItemsCount: number;
}
