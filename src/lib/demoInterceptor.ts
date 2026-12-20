/**
 * SITEPOINT — Isolated In-Memory Demo Fetch Interceptor
 *
 * Allows the REAL <AuthenticatedWorkspace /> and every operational tab
 * (Executive Dashboard Overview, Sites, Tasks, Materials & Inventory,
 * Workforce & Equipment, Daily Reports, Analytics, Company, Users, Notifications)
 * to run identically to a real login using realistic, interactive sample data.
 *
 * SECURITY BOUNDARIES:
 * - Zero real user credentials, zero real passwords, zero real accounts.
 * - Intercepts ALL /api/* requests while active so zero demo traffic hits the backend.
 * - Cleanly restores native window.fetch immediately when exiting Demo Mode.
 */

import type { AuthSessionState, InvitationListItem, UserRole } from '../types/auth.ts';
import type { Site, SiteAssignment, AssignableMember } from '../types/site.ts';
import type { Task, TaskPriority, TaskStatus, TaskStatusHistory } from '../types/task.ts';
import type {
  MaterialItem,
  MaterialRequest,
  MaterialTransfer,
  SiteStock,
  StockTransaction,
} from '../types/material.ts';
import type {
  DailyAttendance,
  Equipment,
  EquipmentMaintenanceLog,
  EquipmentMovement,
  SiteResourceOverview,
  Worker,
} from '../types/resource.ts';
import type { AppNotification } from '../types/notification.ts';
import type {
  CompanyAnalyticsData,
  SiteAnalyticsData,
  SiteComparisonItem,
} from '../types/analytics.ts';

const DEMO_COMPANY_ID = 'demo-company-apex-001';
const DEMO_COMPANY_NAME = 'Apex BuildCorp (Demo)';
const DEMO_COMPANY_SLUG = 'apex-demo';

const DEMO_USERS: Record<
  UserRole,
  { id: string; fullName: string; loginIdentifier: string; email: string; phoneNumber: string }
> = {
  boss: {
    id: 'demo-user-boss-001',
    fullName: 'Arjun Mehta',
    loginIdentifier: 'arjun.apex-demo',
    email: 'demo-boss@sitepoint.example',
    phoneNumber: '+91 98000 10001',
  },
  project_manager: {
    id: 'demo-user-pm-001',
    fullName: 'Priya Nair',
    loginIdentifier: 'priya.apex-demo',
    email: 'demo-pm@sitepoint.example',
    phoneNumber: '+91 98000 10002',
  },
  site_engineer: {
    id: 'demo-user-se-001',
    fullName: 'Rohan Desai',
    loginIdentifier: 'rohan.apex-demo',
    email: 'demo-se@sitepoint.example',
    phoneNumber: '+91 98000 10003',
  },
};

export function getDemoAuthSession(role: UserRole = 'boss'): AuthSessionState {
  const user = DEMO_USERS[role];
  const now = new Date().toISOString();
  return {
    authenticated: true,
    authMethod: 'supabase_jwt',
    sessionExpiresAt: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
    companyAccessBlocked: false,
    user: {
      id: user.id,
      email: user.email,
      loginIdentifier: user.loginIdentifier,
      fullName: user.fullName,
      phoneNumber: user.phoneNumber,
    },
    membership: {
      role,
      status: 'active',
      company: {
        id: DEMO_COMPANY_ID,
        name: DEMO_COMPANY_NAME,
        slug: DEMO_COMPANY_SLUG,
        status: 'active',
        statusReason: null,
        statusUpdatedAt: now,
        archivedAt: null,
        archiveReason: null,
      },
    },
  };
}

function isoDaysOffset(days: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function dateDaysOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeDemoEvidenceDataUrl(title: string, subtitle: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#18181B"/>
        <stop offset="100%" stop-color="#27272A"/>
      </linearGradient>
    </defs>
    <rect width="960" height="540" fill="url(#bg)"/>
    <rect x="44" y="44" width="872" height="452" rx="18" fill="#1F1F23" stroke="#F97316" stroke-opacity="0.45" stroke-width="2"/>
    <circle cx="480" cy="210" r="46" fill="#F97316" fill-opacity="0.16" stroke="#F97316" stroke-width="2"/>
    <path d="M460 218l12-16 10 12 10-14 14 18z" fill="#F97316"/>
    <text x="480" y="305" text-anchor="middle" fill="#FAFAFA" font-family="system-ui, sans-serif" font-size="28" font-weight="700">${title.replace(/[<>&'"]/g, '')}</text>
    <text x="480" y="342" text-anchor="middle" fill="#A1A1AA" font-family="system-ui, sans-serif" font-size="16">${subtitle.replace(/[<>&'"]/g, '')}</text>
    <text x="480" y="405" text-anchor="middle" fill="#FB923C" font-family="monospace" font-size="13">SITEPOINT DEMO SAMPLE EVIDENCE</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface DemoStore {
  activeRole: UserRole;
  sites: Site[];
  assignments: SiteAssignment[];
  assignableMembers: AssignableMember[];
  tasks: Task[];
  taskHistory: TaskStatusHistory[];
  materials: MaterialItem[];
  stock: SiteStock[];
  transactions: StockTransaction[];
  materialRequests: MaterialRequest[];
  materialTransfers: MaterialTransfer[];
  workers: Worker[];
  attendance: DailyAttendance[];
  equipment: Equipment[];
  equipmentMovements: EquipmentMovement[];
  maintenanceLogs: EquipmentMaintenanceLog[];
  notifications: AppNotification[];
  invitations: InvitationListItem[];
}

function createInitialStore(): DemoStore {
  const today = dateDaysOffset(0);
  const now = new Date().toISOString();

  const sites: Site[] = [
    {
      id: 'demo-site-harborline',
      companyId: DEMO_COMPANY_ID,
      name: 'Harborline Tower A',
      code: 'HLT-01',
      location: 'Marine Drive Sector 4, Mumbai',
      description: '32-story mixed-use commercial tower with dual basement parking and rooftop solar canopy.',
      status: 'active',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-95),
      updatedAt: isoDaysOffset(-1),
    },
    {
      id: 'demo-site-viaduct',
      companyId: DEMO_COMPANY_ID,
      name: 'Metro West Viaduct',
      code: 'MWV-02',
      location: 'Ring Road Corridor, Pune',
      description: '4.2 km elevated transit viaduct covering pier caps, precast girders, and drainage channels.',
      status: 'active',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-74),
      updatedAt: isoDaysOffset(-2),
    },
    {
      id: 'demo-site-solstice',
      companyId: DEMO_COMPANY_ID,
      name: 'Solstice Logistics Park',
      code: 'SLP-03',
      location: 'Sanand Industrial Belt, Ahmedabad',
      description: 'Grade-A warehousing complex with post-tensioned slabs, loading bays, and fire ring main.',
      status: 'active',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-52),
      updatedAt: isoDaysOffset(-1),
    },
  ];

  const assignableMembers: AssignableMember[] = [
    {
      userId: DEMO_USERS.project_manager.id,
      fullName: DEMO_USERS.project_manager.fullName,
      loginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      role: 'project_manager',
    },
    {
      userId: DEMO_USERS.site_engineer.id,
      fullName: DEMO_USERS.site_engineer.fullName,
      loginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
      role: 'site_engineer',
    },
    {
      userId: 'demo-user-se-002',
      fullName: 'Meera Kulkarni',
      loginIdentifier: 'meera.apex-demo',
      role: 'site_engineer',
    },
  ];

  const assignments: SiteAssignment[] = [
    {
      id: 'demo-asgn-1',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      userId: DEMO_USERS.project_manager.id,
      assignedRole: 'project_manager',
      assignedBy: DEMO_USERS.boss.id,
      status: 'active',
      createdAt: isoDaysOffset(-90),
      unassignedAt: null,
      userName: DEMO_USERS.project_manager.fullName,
      userLoginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-asgn-2',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      userId: DEMO_USERS.site_engineer.id,
      assignedRole: 'site_engineer',
      assignedBy: DEMO_USERS.boss.id,
      status: 'active',
      createdAt: isoDaysOffset(-88),
      unassignedAt: null,
      userName: DEMO_USERS.site_engineer.fullName,
      userLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-asgn-3',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[1].id,
      userId: 'demo-user-se-002',
      assignedRole: 'site_engineer',
      assignedBy: DEMO_USERS.boss.id,
      status: 'active',
      createdAt: isoDaysOffset(-70),
      unassignedAt: null,
      userName: 'Meera Kulkarni',
      userLoginIdentifier: 'meera.apex-demo',
      siteName: sites[1].name,
      siteCode: sites[1].code,
    },
    {
      id: 'demo-asgn-4',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[2].id,
      userId: DEMO_USERS.project_manager.id,
      assignedRole: 'project_manager',
      assignedBy: DEMO_USERS.boss.id,
      status: 'active',
      createdAt: isoDaysOffset(-50),
      unassignedAt: null,
      userName: DEMO_USERS.project_manager.fullName,
      userLoginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      siteName: sites[2].name,
      siteCode: sites[2].code,
    },
  ];

  const tasks: Task[] = [
    {
      id: 'demo-task-1',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      title: 'Level 14 post-tension slab pour',
      description: 'Complete M40 concrete pour and tendon stressing checks for east wing.',
      status: 'DONE',
      priority: 'HIGH',
      assignedTo: DEMO_USERS.site_engineer.id,
      dueDate: dateDaysOffset(-3),
      createdBy: DEMO_USERS.project_manager.id,
      createdAt: isoDaysOffset(-14),
      updatedAt: isoDaysOffset(-3),
      completedAt: isoDaysOffset(-3),
      assigneeName: DEMO_USERS.site_engineer.fullName,
      assigneeLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.project_manager.fullName,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-task-2',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      title: 'Facade curtain-wall bracket QA',
      description: 'Verify torque logs and waterproofing gaskets across floors 9 to 12.',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      assignedTo: DEMO_USERS.site_engineer.id,
      dueDate: dateDaysOffset(4),
      createdBy: DEMO_USERS.project_manager.id,
      createdAt: isoDaysOffset(-9),
      updatedAt: isoDaysOffset(-1),
      completedAt: null,
      assigneeName: DEMO_USERS.site_engineer.fullName,
      assigneeLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.project_manager.fullName,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-task-3',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      title: 'Basement fire hydrant riser pressure test',
      description: 'Awaiting calibrated gauge replacement from vendor before sign-off.',
      status: 'BLOCKED',
      priority: 'HIGH',
      assignedTo: DEMO_USERS.site_engineer.id,
      dueDate: dateDaysOffset(-1),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-11),
      updatedAt: isoDaysOffset(-1),
      completedAt: null,
      assigneeName: DEMO_USERS.site_engineer.fullName,
      assigneeLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-task-4',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      title: 'MEP riser shaft core cutting',
      description: 'Core cutting for HVAC ducts on levels 6 through 10.',
      status: 'DONE',
      priority: 'MEDIUM',
      assignedTo: DEMO_USERS.project_manager.id,
      dueDate: dateDaysOffset(-6),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-18),
      updatedAt: isoDaysOffset(-6),
      completedAt: isoDaysOffset(-6),
      assigneeName: DEMO_USERS.project_manager.fullName,
      assigneeLoginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      assigneeRole: 'project_manager',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-task-5',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      title: 'Level 15 rebar cage tying & inspection',
      description: 'Prepare shear wall rebar cages ahead of shuttering crew mobilization.',
      status: 'TODO',
      priority: 'MEDIUM',
      assignedTo: DEMO_USERS.site_engineer.id,
      dueDate: dateDaysOffset(7),
      createdBy: DEMO_USERS.project_manager.id,
      createdAt: isoDaysOffset(-4),
      updatedAt: isoDaysOffset(-4),
      completedAt: null,
      assigneeName: DEMO_USERS.site_engineer.fullName,
      assigneeLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.project_manager.fullName,
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'demo-task-6',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[1].id,
      title: 'Pier P-14 cap shuttering alignment',
      description: 'Laser check plumb and elevation prior to concrete pour permit.',
      status: 'DONE',
      priority: 'HIGH',
      assignedTo: 'demo-user-se-002',
      dueDate: dateDaysOffset(-2),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-12),
      updatedAt: isoDaysOffset(-2),
      completedAt: isoDaysOffset(-2),
      assigneeName: 'Meera Kulkarni',
      assigneeLoginIdentifier: 'meera.apex-demo',
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[1].name,
      siteCode: sites[1].code,
    },
    {
      id: 'demo-task-7',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[1].id,
      title: 'Precast girder launching Span 7',
      description: 'Night shift traffic diversion coordinated with municipal authority.',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      assignedTo: 'demo-user-se-002',
      dueDate: dateDaysOffset(3),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-8),
      updatedAt: isoDaysOffset(0),
      completedAt: null,
      assigneeName: 'Meera Kulkarni',
      assigneeLoginIdentifier: 'meera.apex-demo',
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[1].name,
      siteCode: sites[1].code,
    },
    {
      id: 'demo-task-8',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[1].id,
      title: 'Stormwater culvert curing logs',
      description: 'Daily moisture readings for 14-day curing compliance certificate.',
      status: 'DONE',
      priority: 'LOW',
      assignedTo: 'demo-user-se-002',
      dueDate: dateDaysOffset(-5),
      createdBy: DEMO_USERS.project_manager.id,
      createdAt: isoDaysOffset(-15),
      updatedAt: isoDaysOffset(-5),
      completedAt: isoDaysOffset(-5),
      assigneeName: 'Meera Kulkarni',
      assigneeLoginIdentifier: 'meera.apex-demo',
      assigneeRole: 'site_engineer',
      creatorName: DEMO_USERS.project_manager.fullName,
      siteName: sites[1].name,
      siteCode: sites[1].code,
    },
    {
      id: 'demo-task-9',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[2].id,
      title: 'Warehouse Bay 2 slab laser screed',
      description: 'High-tolerance FM2 industrial floor finish across 3,800 sq.m.',
      status: 'DONE',
      priority: 'HIGH',
      assignedTo: DEMO_USERS.project_manager.id,
      dueDate: dateDaysOffset(-4),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-16),
      updatedAt: isoDaysOffset(-4),
      completedAt: isoDaysOffset(-4),
      assigneeName: DEMO_USERS.project_manager.fullName,
      assigneeLoginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      assigneeRole: 'project_manager',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[2].name,
      siteCode: sites[2].code,
    },
    {
      id: 'demo-task-10',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[2].id,
      title: 'Loading dock leveler anchor grouting',
      description: 'Install non-shrink epoxy grout beneath dock plates 4 through 9.',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      assignedTo: DEMO_USERS.project_manager.id,
      dueDate: dateDaysOffset(5),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-6),
      updatedAt: isoDaysOffset(-1),
      completedAt: null,
      assigneeName: DEMO_USERS.project_manager.fullName,
      assigneeLoginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      assigneeRole: 'project_manager',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[2].name,
      siteCode: sites[2].code,
    },
    {
      id: 'demo-task-11',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[2].id,
      title: 'Perimeter fire ring main hydrostatic test',
      description: 'Verify zero pressure drop over 4-hour test window.',
      status: 'DONE',
      priority: 'HIGH',
      assignedTo: DEMO_USERS.project_manager.id,
      dueDate: dateDaysOffset(-8),
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-21),
      updatedAt: isoDaysOffset(-8),
      completedAt: isoDaysOffset(-8),
      assigneeName: DEMO_USERS.project_manager.fullName,
      assigneeLoginIdentifier: DEMO_USERS.project_manager.loginIdentifier,
      assigneeRole: 'project_manager',
      creatorName: DEMO_USERS.boss.fullName,
      siteName: sites[2].name,
      siteCode: sites[2].code,
    },
  ];

  const taskHistory: TaskStatusHistory[] = [
    {
      id: 'demo-hist-1',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      taskId: tasks[0].id,
      oldStatus: 'IN_PROGRESS',
      newStatus: 'DONE',
      changedBy: DEMO_USERS.site_engineer.id,
      changedAt: isoDaysOffset(-3),
      changeNote: 'Concrete slump test passed at 140mm. Pour completed on schedule.',
      evidencePath: 'demo/evidence/level14-slab-pour.jpg',
      evidenceMetadata: {
        originalName: 'level14-slab-pour.jpg',
        sizeBytes: 248320,
        mimeType: 'image/jpeg',
        uploadedAt: isoDaysOffset(-3),
      },
      changerName: DEMO_USERS.site_engineer.fullName,
      changerLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
    },
    {
      id: 'demo-hist-2',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      taskId: tasks[2].id,
      oldStatus: 'IN_PROGRESS',
      newStatus: 'BLOCKED',
      changedBy: DEMO_USERS.site_engineer.id,
      changedAt: isoDaysOffset(-1),
      changeNote: 'Waiting on calibrated pressure gauge delivery from safety vendor.',
      changerName: DEMO_USERS.site_engineer.fullName,
      changerLoginIdentifier: DEMO_USERS.site_engineer.loginIdentifier,
    },
  ];

  const materials: MaterialItem[] = [
    {
      id: 'demo-mat-cement',
      companyId: DEMO_COMPANY_ID,
      materialCode: 'CEM-OPC53',
      name: 'OPC 53 Grade Cement',
      category: 'Cement & Concrete',
      unit: 'BAG',
      description: '50kg structural grade Portland cement bags for slabs and columns.',
      status: 'active',
      createdBy: DEMO_USERS.boss.id,
      creatorName: DEMO_USERS.boss.fullName,
      createdAt: isoDaysOffset(-90),
      updatedAt: isoDaysOffset(-2),
    },
    {
      id: 'demo-mat-rebar',
      companyId: DEMO_COMPANY_ID,
      materialCode: 'STL-TMT16',
      name: 'Fe550D TMT Rebar (16mm)',
      category: 'Steel & Rebar',
      unit: 'TONNE',
      description: 'High-ductility deformed steel reinforcement bars.',
      status: 'active',
      createdBy: DEMO_USERS.boss.id,
      creatorName: DEMO_USERS.boss.fullName,
      createdAt: isoDaysOffset(-88),
      updatedAt: isoDaysOffset(-4),
    },
    {
      id: 'demo-mat-sand',
      companyId: DEMO_COMPANY_ID,
      materialCode: 'AGG-MSAND',
      name: 'Washed M-Sand',
      category: 'Aggregates & Sand',
      unit: 'M3',
      description: 'Manufactured concrete sand graded for structural mix design.',
      status: 'active',
      createdBy: DEMO_USERS.boss.id,
      creatorName: DEMO_USERS.boss.fullName,
      createdAt: isoDaysOffset(-85),
      updatedAt: isoDaysOffset(-3),
    },
    {
      id: 'demo-mat-grout',
      companyId: DEMO_COMPANY_ID,
      materialCode: 'CHM-EPOXY',
      name: 'Non-Shrink Epoxy Grout',
      category: 'Hardware & Fasteners',
      unit: 'KG',
      description: 'High-strength precision grouting compound for anchor plates.',
      status: 'active',
      createdBy: DEMO_USERS.project_manager.id,
      creatorName: DEMO_USERS.project_manager.fullName,
      createdAt: isoDaysOffset(-60),
      updatedAt: isoDaysOffset(-1),
    },
    {
      id: 'demo-mat-conduit',
      companyId: DEMO_COMPANY_ID,
      materialCode: 'ELC-PVC25',
      name: 'Heavy Duty PVC Conduit (25mm)',
      category: 'Electrical & Conduits',
      unit: 'M',
      description: 'Flame-retardant concealed wiring conduit.',
      status: 'active',
      createdBy: DEMO_USERS.project_manager.id,
      creatorName: DEMO_USERS.project_manager.fullName,
      createdAt: isoDaysOffset(-55),
      updatedAt: isoDaysOffset(-2),
    },
  ];

  const stock: SiteStock[] = [
    { id: 'stk-1', companyId: DEMO_COMPANY_ID, siteId: sites[0].id, materialItemId: materials[0].id, quantity: 320, updatedAt: isoDaysOffset(-1), material: materials[0] },
    { id: 'stk-2', companyId: DEMO_COMPANY_ID, siteId: sites[0].id, materialItemId: materials[1].id, quantity: 6, updatedAt: isoDaysOffset(-1), material: materials[1] }, // Low stock alert
    { id: 'stk-3', companyId: DEMO_COMPANY_ID, siteId: sites[0].id, materialItemId: materials[2].id, quantity: 84, updatedAt: isoDaysOffset(-2), material: materials[2] },
    { id: 'stk-4', companyId: DEMO_COMPANY_ID, siteId: sites[0].id, materialItemId: materials[4].id, quantity: 410, updatedAt: isoDaysOffset(-2), material: materials[4] },
    { id: 'stk-5', companyId: DEMO_COMPANY_ID, siteId: sites[1].id, materialItemId: materials[0].id, quantity: 580, updatedAt: isoDaysOffset(-1), material: materials[0] },
    { id: 'stk-6', companyId: DEMO_COMPANY_ID, siteId: sites[1].id, materialItemId: materials[1].id, quantity: 24, updatedAt: isoDaysOffset(-1), material: materials[1] },
    { id: 'stk-7', companyId: DEMO_COMPANY_ID, siteId: sites[1].id, materialItemId: materials[2].id, quantity: 42, updatedAt: isoDaysOffset(-2), material: materials[2] },
    { id: 'stk-8', companyId: DEMO_COMPANY_ID, siteId: sites[2].id, materialItemId: materials[0].id, quantity: 140, updatedAt: isoDaysOffset(-1), material: materials[0] },
    { id: 'stk-9', companyId: DEMO_COMPANY_ID, siteId: sites[2].id, materialItemId: materials[3].id, quantity: 18, updatedAt: isoDaysOffset(-1), material: materials[3] },
  ];

  const transactions: StockTransaction[] = [
    {
      id: 'txn-1',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      materialItemId: materials[0].id,
      transactionType: 'RECEIPT',
      quantity: 200,
      balanceAfter: 320,
      reference: 'PO-2026-1184',
      notes: 'Morning batch delivered by UltraTech distributor.',
      performedBy: DEMO_USERS.site_engineer.id,
      performerName: DEMO_USERS.site_engineer.fullName,
      idempotencyKey: null,
      createdAt: isoDaysOffset(-1, 9),
      material: materials[0],
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'txn-2',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[0].id,
      materialItemId: materials[1].id,
      transactionType: 'CONSUMPTION',
      quantity: 8,
      balanceAfter: 6,
      reference: 'TASK-L14-SLAB',
      notes: 'Issued for Level 14 east wing slab reinforcement.',
      performedBy: DEMO_USERS.site_engineer.id,
      performerName: DEMO_USERS.site_engineer.fullName,
      idempotencyKey: null,
      createdAt: isoDaysOffset(-2, 15),
      material: materials[1],
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'txn-3',
      companyId: DEMO_COMPANY_ID,
      siteId: sites[1].id,
      materialItemId: materials[0].id,
      transactionType: 'RECEIPT',
      quantity: 300,
      balanceAfter: 580,
      reference: 'PO-2026-1179',
      notes: 'Pier cap batch reserve.',
      performedBy: 'demo-user-se-002',
      performerName: 'Meera Kulkarni',
      idempotencyKey: null,
      createdAt: isoDaysOffset(-3, 11),
      material: materials[0],
      siteName: sites[1].name,
      siteCode: sites[1].code,
    },
  ];

  const materialRequests: MaterialRequest[] = [
    {
      id: 'req-1',
      companyId: DEMO_COMPANY_ID,
      requestNumber: 'MR-2026-041',
      siteId: sites[0].id,
      status: 'SUBMITTED',
      urgency: 'URGENT',
      requiredByDate: dateDaysOffset(2),
      notes: 'Needed for Level 15 shear wall rebar cages before weekend pour.',
      createdBy: DEMO_USERS.site_engineer.id,
      creatorName: DEMO_USERS.site_engineer.fullName,
      submittedAt: isoDaysOffset(-1, 14),
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      rejectedAt: null,
      archivedAt: null,
      archivedBy: null,
      createdAt: isoDaysOffset(-1, 13),
      updatedAt: isoDaysOffset(-1, 14),
      siteName: sites[0].name,
      siteCode: sites[0].code,
      items: [
        {
          id: 'req-item-1',
          companyId: DEMO_COMPANY_ID,
          requestId: 'req-1',
          materialItemId: materials[1].id,
          requestedQuantity: 12,
          approvedQuantity: 0,
          reservedInFlightQuantity: 0,
          fulfilledQuantity: 0,
          createdAt: isoDaysOffset(-1, 13),
          updatedAt: isoDaysOffset(-1, 13),
          material: materials[1],
        },
      ],
      activities: [
        {
          id: 'req-act-1',
          companyId: DEMO_COMPANY_ID,
          requestId: 'req-1',
          actorId: DEMO_USERS.site_engineer.id,
          actorName: DEMO_USERS.site_engineer.fullName,
          eventType: 'SUBMITTED',
          eventPayload: { note: 'Submitted for PM/Boss approval.' },
          createdAt: isoDaysOffset(-1, 14),
        },
      ],
    },
    {
      id: 'req-2',
      companyId: DEMO_COMPANY_ID,
      requestNumber: 'MR-2026-038',
      siteId: sites[2].id,
      status: 'APPROVED',
      urgency: 'ROUTINE',
      requiredByDate: dateDaysOffset(4),
      notes: 'Loading dock leveler grouting batch.',
      createdBy: DEMO_USERS.project_manager.id,
      creatorName: DEMO_USERS.project_manager.fullName,
      submittedAt: isoDaysOffset(-3, 10),
      approvedBy: DEMO_USERS.boss.id,
      approverName: DEMO_USERS.boss.fullName,
      approvedAt: isoDaysOffset(-2, 16),
      rejectedBy: null,
      rejectionReason: null,
      rejectedAt: null,
      archivedAt: null,
      archivedBy: null,
      createdAt: isoDaysOffset(-3, 9),
      updatedAt: isoDaysOffset(-2, 16),
      siteName: sites[2].name,
      siteCode: sites[2].code,
      items: [
        {
          id: 'req-item-2',
          companyId: DEMO_COMPANY_ID,
          requestId: 'req-2',
          materialItemId: materials[3].id,
          requestedQuantity: 180,
          approvedQuantity: 180,
          reservedInFlightQuantity: 0,
          fulfilledQuantity: 0,
          createdAt: isoDaysOffset(-3, 9),
          updatedAt: isoDaysOffset(-2, 16),
          material: materials[3],
        },
      ],
    },
  ];

  const materialTransfers: MaterialTransfer[] = [
    {
      id: 'trf-1',
      companyId: DEMO_COMPANY_ID,
      transferNumber: 'TRF-2026-019',
      sourceRequestId: null,
      sourceSiteId: sites[1].id,
      destinationSiteId: sites[0].id,
      status: 'DISPATCHED',
      notes: 'Inter-site surplus cement transfer to keep Tower A slab schedule moving.',
      createdBy: DEMO_USERS.project_manager.id,
      creatorName: DEMO_USERS.project_manager.fullName,
      dispatchedBy: DEMO_USERS.project_manager.id,
      dispatchedAt: isoDaysOffset(0, 7),
      completedAt: null,
      createdAt: isoDaysOffset(-1, 16),
      updatedAt: isoDaysOffset(0, 7),
      sourceSiteName: sites[1].name,
      sourceSiteCode: sites[1].code,
      destinationSiteName: sites[0].name,
      destinationSiteCode: sites[0].code,
      items: [
        {
          id: 'trf-item-1',
          companyId: DEMO_COMPANY_ID,
          transferId: 'trf-1',
          requestItemId: null,
          materialItemId: materials[0].id,
          requestedQuantity: 120,
          dispatchedQuantity: 120,
          receivedQuantity: 0,
          varianceQuantity: 0,
          createdAt: isoDaysOffset(-1, 16),
          updatedAt: isoDaysOffset(0, 7),
          material: materials[0],
        },
      ],
      trucks: [
        {
          id: 'trk-1',
          companyId: DEMO_COMPANY_ID,
          transferId: 'trf-1',
          truckNumber: 'MH-12-TR-4821',
          driverName: 'Suresh Yadav',
          driverContact: '+91 98220 44110',
          status: 'IN_TRANSIT',
          waybillEvidenceId: null,
          dispatchedAt: isoDaysOffset(0, 7),
          completedAt: null,
          createdAt: isoDaysOffset(0, 7),
          updatedAt: isoDaysOffset(0, 7),
          items: [
            {
              id: 'trki-1',
              companyId: DEMO_COMPANY_ID,
              truckId: 'trk-1',
              transferItemId: 'trf-item-1',
              dispatchedQuantity: 120,
              receivedQuantity: 0,
              varianceQuantity: 0,
              returnedQuantity: 0,
              createdAt: isoDaysOffset(0, 7),
              updatedAt: isoDaysOffset(0, 7),
            },
          ],
        },
      ],
    },
  ];

  const workers: Worker[] = [
    { id: 'wrk-1', companyId: DEMO_COMPANY_ID, workerCode: 'W-101', fullName: 'Ramesh Verma', trade: 'foreman', phone: '+91 98001 11001', status: 'active', currentSiteId: sites[0].id, currentSiteName: sites[0].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-80), updatedAt: now },
    { id: 'wrk-2', companyId: DEMO_COMPANY_ID, workerCode: 'W-102', fullName: 'Vikram Solanki', trade: 'mason', phone: '+91 98001 11002', status: 'active', currentSiteId: sites[0].id, currentSiteName: sites[0].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-80), updatedAt: now },
    { id: 'wrk-3', companyId: DEMO_COMPANY_ID, workerCode: 'W-103', fullName: 'Deepak Sharma', trade: 'bar_bender', phone: '+91 98001 11003', status: 'active', currentSiteId: sites[0].id, currentSiteName: sites[0].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-75), updatedAt: now },
    { id: 'wrk-4', companyId: DEMO_COMPANY_ID, workerCode: 'W-104', fullName: 'Imran Shaikh', trade: 'electrician', phone: '+91 98001 11004', status: 'active', currentSiteId: sites[0].id, currentSiteName: sites[0].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-70), updatedAt: now },
    { id: 'wrk-5', companyId: DEMO_COMPANY_ID, workerCode: 'W-105', fullName: 'Mahesh Patel', trade: 'welder', phone: '+91 98001 11005', status: 'active', currentSiteId: sites[1].id, currentSiteName: sites[1].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-68), updatedAt: now },
    { id: 'wrk-6', companyId: DEMO_COMPANY_ID, workerCode: 'W-106', fullName: 'Sanjay Pawar', trade: 'carpenter', phone: '+91 98001 11006', status: 'active', currentSiteId: sites[1].id, currentSiteName: sites[1].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-64), updatedAt: now },
    { id: 'wrk-7', companyId: DEMO_COMPANY_ID, workerCode: 'W-107', fullName: 'Kiran Rathod', trade: 'mason', phone: '+91 98001 11007', status: 'active', currentSiteId: sites[1].id, currentSiteName: sites[1].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-60), updatedAt: now },
    { id: 'wrk-8', companyId: DEMO_COMPANY_ID, workerCode: 'W-108', fullName: 'Anil Kumar', trade: 'plumber', phone: '+91 98001 11008', status: 'active', currentSiteId: sites[2].id, currentSiteName: sites[2].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-50), updatedAt: now },
    { id: 'wrk-9', companyId: DEMO_COMPANY_ID, workerCode: 'W-109', fullName: 'Harish Chauhan', trade: 'helper', phone: '+91 98001 11009', status: 'active', currentSiteId: sites[2].id, currentSiteName: sites[2].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-48), updatedAt: now },
    { id: 'wrk-10', companyId: DEMO_COMPANY_ID, workerCode: 'W-110', fullName: 'Prakash More', trade: 'painter', phone: '+91 98001 11010', status: 'active', currentSiteId: sites[2].id, currentSiteName: sites[2].name, createdBy: DEMO_USERS.boss.id, createdAt: isoDaysOffset(-45), updatedAt: now },
  ];

  const attendance: DailyAttendance[] = workers.map((w, idx) => ({
    id: `att-${w.id}-${today}`,
    companyId: DEMO_COMPANY_ID,
    siteId: w.currentSiteId || sites[0].id,
    workerId: w.id,
    workerName: w.fullName,
    workerCode: w.workerCode,
    workerTrade: w.trade,
    attendanceDate: today,
    status: idx === 6 ? 'half_day' : 'present',
    recordedBy: DEMO_USERS.site_engineer.id,
    recordedByName: DEMO_USERS.site_engineer.fullName,
    notes: idx === 6 ? 'Joined afternoon curing shift.' : null,
    createdAt: isoDaysOffset(0, 8),
    updatedAt: isoDaysOffset(0, 8),
  }));

  const equipment: Equipment[] = [
    {
      id: 'eq-1',
      companyId: DEMO_COMPANY_ID,
      assetCode: 'EQ-TC-01',
      name: 'Potain Tower Crane MC-85',
      category: 'Heavy Lifting',
      serialNumber: 'PTN-85-2024-441',
      ownershipType: 'owned',
      currentSiteId: sites[0].id,
      currentSiteName: sites[0].name,
      operationalStatus: 'operational',
      nextMaintenanceDue: dateDaysOffset(18),
      notes: 'Operator shift log verified daily.',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-92),
      updatedAt: isoDaysOffset(-1),
    },
    {
      id: 'eq-2',
      companyId: DEMO_COMPANY_ID,
      assetCode: 'EQ-CP-04',
      name: 'Schwing Concrete Boom Pump',
      category: 'Concreting',
      serialNumber: 'SCH-BP-3602',
      ownershipType: 'rented',
      currentSiteId: sites[0].id,
      currentSiteName: sites[0].name,
      operationalStatus: 'broken_down',
      nextMaintenanceDue: dateDaysOffset(-1),
      notes: 'Hydraulic seal leak reported on boom cylinder 2.',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-78),
      updatedAt: isoDaysOffset(0),
    },
    {
      id: 'eq-3',
      companyId: DEMO_COMPANY_ID,
      assetCode: 'EQ-EX-02',
      name: 'CAT 320D Hydraulic Excavator',
      category: 'Earthmoving',
      serialNumber: 'CAT320D-9914',
      ownershipType: 'owned',
      currentSiteId: sites[1].id,
      currentSiteName: sites[1].name,
      operationalStatus: 'operational',
      nextMaintenanceDue: dateDaysOffset(22),
      notes: 'Assigned to pier trench excavation.',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-72),
      updatedAt: isoDaysOffset(-2),
    },
    {
      id: 'eq-4',
      companyId: DEMO_COMPANY_ID,
      assetCode: 'EQ-DG-03',
      name: 'Cummins 250kVA Generator',
      category: 'Power Generation',
      serialNumber: 'CMN-250-7712',
      ownershipType: 'owned',
      currentSiteId: sites[1].id,
      currentSiteName: sites[1].name,
      operationalStatus: 'under_maintenance',
      nextMaintenanceDue: dateDaysOffset(1),
      notes: 'Scheduled oil filter and alternator belt replacement.',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-66),
      updatedAt: isoDaysOffset(-1),
    },
    {
      id: 'eq-5',
      companyId: DEMO_COMPANY_ID,
      assetCode: 'EQ-SC-01',
      name: 'Laser Screed S-485',
      category: 'Flooring',
      serialNumber: 'LS-485-2108',
      ownershipType: 'leased',
      currentSiteId: sites[2].id,
      currentSiteName: sites[2].name,
      operationalStatus: 'operational',
      nextMaintenanceDue: dateDaysOffset(30),
      notes: 'Calibrated for FM2 industrial tolerance.',
      createdBy: DEMO_USERS.boss.id,
      createdAt: isoDaysOffset(-49),
      updatedAt: isoDaysOffset(-3),
    },
  ];

  const equipmentMovements: EquipmentMovement[] = [
    {
      id: 'mov-1',
      companyId: DEMO_COMPANY_ID,
      equipmentId: equipment[4].id,
      equipmentName: equipment[4].name,
      assetCode: equipment[4].assetCode,
      fromSiteId: sites[0].id,
      fromSiteName: sites[0].name,
      toSiteId: sites[2].id,
      toSiteName: sites[2].name,
      dispatchedBy: DEMO_USERS.project_manager.id,
      dispatchedByName: DEMO_USERS.project_manager.fullName,
      receivedBy: DEMO_USERS.project_manager.id,
      receivedByName: DEMO_USERS.project_manager.fullName,
      movementDate: isoDaysOffset(-6),
      notes: 'Mobilized for Warehouse Bay 2 slab pour.',
      createdAt: isoDaysOffset(-6),
    },
  ];

  const maintenanceLogs: EquipmentMaintenanceLog[] = [
    {
      id: 'mnt-1',
      companyId: DEMO_COMPANY_ID,
      equipmentId: equipment[1].id,
      equipmentName: equipment[1].name,
      assetCode: equipment[1].assetCode,
      currentSiteId: sites[0].id,
      currentSiteName: sites[0].name,
      logType: 'BREAKDOWN_REPAIR',
      reportedBy: DEMO_USERS.site_engineer.id,
      reportedByName: DEMO_USERS.site_engineer.fullName,
      serviceDate: dateDaysOffset(0),
      issueDescription: 'Hydraulic seal leak observed on boom cylinder 2 during pressure hold.',
      actionTaken: 'Isolated machine; service technician scheduled for seal kit swap.',
      servicedBy: 'Schwing Field Support',
      statusAfter: 'broken_down',
      createdAt: isoDaysOffset(0, 9),
    },
    {
      id: 'mnt-2',
      companyId: DEMO_COMPANY_ID,
      equipmentId: equipment[3].id,
      equipmentName: equipment[3].name,
      assetCode: equipment[3].assetCode,
      currentSiteId: sites[1].id,
      currentSiteName: sites[1].name,
      logType: 'ROUTINE_SERVICE',
      reportedBy: 'demo-user-se-002',
      reportedByName: 'Meera Kulkarni',
      serviceDate: dateDaysOffset(-1),
      issueDescription: '250-hour scheduled preventive service interval.',
      actionTaken: 'Drained lube oil, replaced primary fuel filter.',
      servicedBy: 'Apex Internal Workshop',
      statusAfter: 'under_maintenance',
      createdAt: isoDaysOffset(-1, 15),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'ntf-1',
      companyId: DEMO_COMPANY_ID,
      recipientUserId: DEMO_USERS.boss.id,
      siteId: sites[0].id,
      eventType: 'EQUIPMENT_BREAKDOWN',
      title: 'Equipment breakdown reported',
      message: 'Schwing Concrete Boom Pump (EQ-CP-04) flagged hydraulic seal leak at Harborline Tower A.',
      entityType: 'equipment',
      entityId: equipment[1].id,
      targetRoute: '/?tab=resources',
      isRead: false,
      createdAt: isoDaysOffset(0, 9),
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'ntf-2',
      companyId: DEMO_COMPANY_ID,
      recipientUserId: DEMO_USERS.boss.id,
      siteId: sites[0].id,
      eventType: 'MATERIAL_REQUEST_SUBMITTED',
      title: 'Urgent material request awaiting approval',
      message: 'MR-2026-041 requests 12 TONNE Fe550D TMT Rebar for Harborline Tower A.',
      entityType: 'material_request',
      entityId: materialRequests[0].id,
      targetRoute: '/?tab=materials',
      isRead: false,
      createdAt: isoDaysOffset(-1, 14),
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'ntf-3',
      companyId: DEMO_COMPANY_ID,
      recipientUserId: DEMO_USERS.boss.id,
      siteId: sites[0].id,
      eventType: 'TRANSFER_DISPATCHED',
      title: 'Truck dispatched from Metro West Viaduct',
      message: 'MH-12-TR-4821 carrying 120 BAG OPC 53 Cement is en route to Harborline Tower A.',
      entityType: 'material_transfer',
      entityId: materialTransfers[0].id,
      targetRoute: '/?tab=materials',
      isRead: false,
      createdAt: isoDaysOffset(0, 7),
      siteName: sites[0].name,
      siteCode: sites[0].code,
    },
    {
      id: 'ntf-4',
      companyId: DEMO_COMPANY_ID,
      recipientUserId: DEMO_USERS.boss.id,
      siteId: sites[2].id,
      eventType: 'TASK_COMPLETED',
      title: 'Slab laser screed completed',
      message: 'Warehouse Bay 2 slab laser screed marked DONE at Solstice Logistics Park.',
      entityType: 'task',
      entityId: tasks[8].id,
      targetRoute: '/?tab=tasks',
      isRead: true,
      readAt: isoDaysOffset(-3, 18),
      createdAt: isoDaysOffset(-4, 17),
      siteName: sites[2].name,
      siteCode: sites[2].code,
    },
  ];

  const invitations: InvitationListItem[] = [
    {
      id: 'inv-1',
      loginIdentifier: 'priya.apex-demo',
      assignedRole: 'project_manager',
      status: 'accepted',
      expiresAt: isoDaysOffset(-20),
      createdAt: isoDaysOffset(-27),
      acceptedAt: isoDaysOffset(-26),
    },
    {
      id: 'inv-2',
      loginIdentifier: 'siddharth.apex-demo',
      assignedRole: 'site_engineer',
      status: 'pending',
      expiresAt: isoDaysOffset(6),
      createdAt: isoDaysOffset(-1),
      acceptedAt: null,
    },
  ];

  return {
    activeRole: 'boss',
    sites,
    assignments,
    assignableMembers,
    tasks,
    taskHistory,
    materials,
    stock,
    transactions,
    materialRequests,
    materialTransfers,
    workers,
    attendance,
    equipment,
    equipmentMovements,
    maintenanceLogs,
    notifications,
    invitations,
  };
}

let store: DemoStore = createInitialStore();
let originalFetch: typeof window.fetch | null = null;

export function setDemoActiveRole(role: UserRole): void {
  store.activeRole = role;
}

export function resetDemoStore(): void {
  const prevRole = store.activeRole;
  store = createInitialStore();
  store.activeRole = prevRole;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function parseJsonBody(init?: RequestInit): Promise<Record<string, any>> {
  if (!init?.body) return {};
  if (typeof init.body === 'string') {
    try {
      return JSON.parse(init.body);
    } catch {
      return {};
    }
  }
  return {};
}

function computeSiteSummary(site: Site): SiteComparisonItem {
  const siteTasks = store.tasks.filter((t) => t.siteId === site.id);
  const doneTasks = siteTasks.filter((t) => t.status === 'DONE').length;
  const inProgressTasks = siteTasks.filter((t) => t.status === 'IN_PROGRESS').length;
  const blockedTasks = siteTasks.filter((t) => t.status === 'BLOCKED').length;
  const today = dateDaysOffset(0);
  const overdueTasks = siteTasks.filter((t) => t.status !== 'DONE' && t.dueDate && t.dueDate < today).length;
  const siteWorkers = store.workers.filter((w) => w.currentSiteId === site.id && w.status === 'active');
  const siteAtt = store.attendance.filter((a) => a.siteId === site.id && a.attendanceDate === today);
  const presentUnits = siteAtt.reduce((sum, a) => sum + (a.status === 'present' ? 1 : a.status === 'half_day' ? 0.5 : 0), 0);
  const attendanceRatePct = siteWorkers.length > 0 ? Math.round((presentUnits / siteWorkers.length) * 1000) / 10 : 0;
  const siteStock = store.stock.filter((s) => s.siteId === site.id);
  const lowStockCount = siteStock.filter((s) => s.quantity <= 10).length;
  const siteEq = store.equipment.filter((e) => e.currentSiteId === site.id);
  const activeEquipment = siteEq.filter((e) => e.operationalStatus === 'operational').length;
  const breakdownEquipment = siteEq.filter((e) => e.operationalStatus === 'broken_down').length;
  const pendingRequests = store.materialRequests.filter((r) => r.siteId === site.id && r.status === 'SUBMITTED').length;
  const progressPct = siteTasks.length > 0 ? Math.round(((doneTasks + inProgressTasks * 0.45) / siteTasks.length) * 100) : 0;

  return {
    siteId: site.id,
    siteName: site.name,
    siteCode: site.code,
    status: site.status,
    location: site.location || '',
    progressPct,
    totalTasks: siteTasks.length,
    doneTasks,
    inProgressTasks,
    blockedTasks,
    overdueTasks,
    activeWorkers: siteWorkers.length,
    attendanceRatePct,
    lowStockCount,
    totalEquipment: siteEq.length,
    activeEquipment,
    breakdownEquipment,
    pendingRequests,
    openIssuesCount: blockedTasks + lowStockCount + breakdownEquipment,
  };
}

function buildCompanyAnalytics(period: string): CompanyAnalyticsData {
  const activeSites = store.sites.filter((s) => s.status === 'active');
  const archivedSites = store.sites.filter((s) => s.status === 'archived');
  const comparisons = activeSites.map(computeSiteSummary);

  const totalTasks = comparisons.reduce((acc, s) => acc + s.totalTasks, 0);
  const totalDoneTasks = comparisons.reduce((acc, s) => acc + s.doneTasks, 0);
  const totalBlockedTasks = comparisons.reduce((acc, s) => acc + s.blockedTasks, 0);
  const totalWorkersDeployed = comparisons.reduce((acc, s) => acc + s.activeWorkers, 0);
  const avgAttendance =
    comparisons.length > 0
      ? Math.round((comparisons.reduce((acc, s) => acc + s.attendanceRatePct, 0) / comparisons.length) * 10) / 10
      : 0;
  const totalEquipmentFleet = comparisons.reduce((acc, s) => acc + s.totalEquipment, 0);
  const equipmentInDisrepair = comparisons.reduce((acc, s) => acc + s.breakdownEquipment, 0);
  const criticalAlertsCount = comparisons.reduce((acc, s) => acc + s.openIssuesCount, 0);
  const companyProgressPct =
    comparisons.length > 0
      ? Math.round(comparisons.reduce((acc, s) => acc + s.progressPct, 0) / comparisons.length)
      : 0;

  return {
    period: {
      key: (period as any) || '30d',
      label: period === '7d' ? 'Last 7 days' : period === '90d' ? 'Last 90 days' : 'Last 30 days',
      startDate: dateDaysOffset(period === '7d' ? -7 : period === '90d' ? -90 : -30),
      endDate: dateDaysOffset(0),
    },
    lastUpdated: new Date().toISOString(),
    summaryKPIs: {
      totalSites: store.sites.length,
      activeSites: activeSites.length,
      archivedSites: archivedSites.length,
      companyProgressPct,
      totalTasks,
      totalDoneTasks,
      totalBlockedTasks,
      totalWorkersDeployed,
      companyAttendanceRatePct: avgAttendance,
      totalEquipmentFleet,
      equipmentInDisrepair,
      criticalAlertsCount,
    },
    siteComparisons: comparisons,
    taskCompletionBySite: comparisons.map((s) => ({
      siteName: s.siteName,
      done: s.doneTasks,
      pending: Math.max(0, s.totalTasks - s.doneTasks - s.blockedTasks),
      blocked: s.blockedTasks,
    })),
    attendanceBySite: comparisons.map((s) => ({
      siteName: s.siteName,
      ratePct: s.attendanceRatePct,
      activeWorkers: s.activeWorkers,
    })),
    equipmentHealthBySite: comparisons.map((s) => ({
      siteName: s.siteName,
      active: s.activeEquipment,
      breakdown: s.breakdownEquipment,
      maintenance: Math.max(0, s.totalEquipment - s.activeEquipment - s.breakdownEquipment),
    })),
    openIssuesBySite: comparisons.map((s) => ({
      siteName: s.siteName,
      count: s.openIssuesCount,
      critical: s.blockedTasks + s.breakdownEquipment,
    })),
  };
}

function buildSiteAnalytics(siteId: string, period: string): SiteAnalyticsData | null {
  const site = store.sites.find((s) => s.id === siteId) || store.sites[0];
  if (!site) return null;

  const summary = computeSiteSummary(site);
  const siteTasks = store.tasks.filter((t) => t.siteId === site.id);
  const todoCount = siteTasks.filter((t) => t.status === 'TODO').length;
  const inProgressCount = siteTasks.filter((t) => t.status === 'IN_PROGRESS').length;
  const blockedCount = siteTasks.filter((t) => t.status === 'BLOCKED').length;
  const doneCount = siteTasks.filter((t) => t.status === 'DONE').length;

  const siteStock = store.stock.filter((s) => s.siteId === site.id);
  const lowStockItems = siteStock
    .filter((s) => s.quantity <= 10)
    .map((s) => ({
      id: s.materialItemId,
      name: s.material?.name || 'Material',
      unit: s.material?.unit || 'UNIT',
      currentStock: s.quantity,
      threshold: 12,
      deficit: Math.max(0, 12 - s.quantity),
    }));

  const siteEq = store.equipment.filter((e) => e.currentSiteId === site.id);
  const siteBreakdowns = store.maintenanceLogs.filter(
    (m) => m.currentSiteId === site.id && m.statusAfter !== 'operational'
  );

  const siteWorkers = store.workers.filter((w) => w.currentSiteId === site.id);
  const tradeMap = new Map<string, number>();
  siteWorkers.forEach((w) => tradeMap.set(w.trade, (tradeMap.get(w.trade) || 0) + 1));

  const trendLabels = ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'];
  const dailyCompletionTrend = trendLabels.map((label, i) => ({
    date: dateDaysOffset(-(5 - i) * 5),
    label,
    completed: i === 5 ? doneCount : Math.max(0, Math.round((doneCount * (i + 1)) / 6)),
    cumulativeDone: Math.min(100, Math.round(summary.progressPct * (0.28 + i * 0.144))),
    created: i + 1,
  }));

  const criticalIssues = [
    ...siteTasks
      .filter((t) => t.status === 'BLOCKED')
      .map((t) => ({
        id: `ci-task-${t.id}`,
        type: 'blocked_task' as const,
        title: t.title,
        subtitle: `Blocked · Due ${t.dueDate || 'TBD'}`,
        severity: 'critical' as const,
        linkTab: 'tasks' as const,
        actionText: 'Open Tasks',
      })),
    ...lowStockItems.map((item) => ({
      id: `ci-mat-${item.id}`,
      type: 'low_stock' as const,
      title: `Low stock: ${item.name}`,
      subtitle: `${item.currentStock} ${item.unit} remaining`,
      severity: 'warning' as const,
      linkTab: 'materials' as const,
      actionText: 'Restock',
    })),
    ...siteEq
      .filter((e) => e.operationalStatus === 'broken_down')
      .map((e) => ({
        id: `ci-eq-${e.id}`,
        type: 'equipment_down' as const,
        title: `${e.name} down`,
        subtitle: `${e.assetCode} · Awaiting repair`,
        severity: 'critical' as const,
        linkTab: 'resources' as const,
        actionText: 'Inspect',
      })),
  ];

  return {
    siteInfo: {
      id: site.id,
      name: site.name,
      code: site.code,
      location: site.location || '',
      status: site.status,
      createdAt: site.createdAt,
    },
    period: {
      key: (period as any) || '30d',
      label: period === '7d' ? 'Last 7 days' : period === '90d' ? 'Last 90 days' : 'Last 30 days',
      startDate: dateDaysOffset(period === '7d' ? -7 : period === '90d' ? -90 : -30),
      endDate: dateDaysOffset(0),
    },
    lastUpdated: new Date().toISOString(),
    kpiSummary: {
      overallProgressPct: summary.progressPct,
      totalTasks: siteTasks.length,
      doneTasks: doneCount,
      pendingTasks: todoCount + inProgressCount,
      blockedTasks: blockedCount,
      overdueTasks: summary.overdueTasks,
      activeWorkersOnSite: siteWorkers.length,
      todayAttendanceRatePct: summary.attendanceRatePct,
      lowStockItemsCount: lowStockItems.length,
      activeEquipmentCount: summary.activeEquipment,
      equipmentInDisrepairCount: summary.breakdownEquipment,
      openAlertsCount: criticalIssues.length,
    },
    progressAnalytics: {
      statusBreakdown: {
        todo: todoCount,
        inProgress: inProgressCount,
        blocked: blockedCount,
        done: doneCount,
      },
      overdueByPriority: {
        high: siteTasks.filter((t) => t.priority === 'HIGH' && t.status !== 'DONE').length,
        medium: siteTasks.filter((t) => t.priority === 'MEDIUM' && t.status !== 'DONE').length,
        low: siteTasks.filter((t) => t.priority === 'LOW' && t.status !== 'DONE').length,
      },
      dailyCompletionTrend,
      weeklyProgress: [
        { weekLabel: 'Wk 1', completed: Math.max(1, Math.floor(doneCount * 0.3)) },
        { weekLabel: 'Wk 2', completed: Math.max(1, Math.floor(doneCount * 0.6)) },
        { weekLabel: 'Wk 3', completed: Math.max(1, doneCount) },
      ],
      plannedProgressAvailable: false,
      plannedProgressNotice: 'Demo baseline computed from live task milestones.',
    },
    materialAnalytics: {
      totalMaterialsTracked: siteStock.length,
      lowStockAlertsCount: lowStockItems.length,
      lowStockItems,
      materialPerformance: siteStock.map((s) => ({
        id: s.materialItemId,
        name: s.material?.name || 'Material',
        unit: s.material?.unit || 'UNIT',
        currentStock: s.quantity,
        received: Math.round(s.quantity * 1.6),
        consumed: Math.round(s.quantity * 0.6),
        reorderThreshold: 12,
      })),
      dailyConsumptionTimeline: trendLabels.map((label, i) => ({
        date: dateDaysOffset(-(5 - i) * 4),
        label,
        totalTransactions: 2 + (i % 3),
      })),
      materialRequestsSummary: {
        total: store.materialRequests.filter((r) => r.siteId === site.id).length,
        pending: store.materialRequests.filter((r) => r.siteId === site.id && r.status === 'SUBMITTED').length,
        approved: store.materialRequests.filter((r) => r.siteId === site.id && r.status === 'APPROVED').length,
        fulfilled: 1,
        rejected: 0,
      },
      recentTransfers: store.materialTransfers
        .filter((tr) => tr.sourceSiteId === site.id || tr.destinationSiteId === site.id)
        .map((tr) => ({
          id: tr.id,
          transferNumber: tr.transferNumber,
          direction: tr.destinationSiteId === site.id ? 'inbound' : 'outbound',
          otherSiteName:
            tr.destinationSiteId === site.id
              ? tr.sourceSiteName || 'Source Site'
              : tr.destinationSiteName || 'Destination Site',
          status: tr.status,
          date: tr.createdAt.split('T')[0],
          itemsCount: tr.items?.length || 1,
        })),
    },
    workforceAnalytics: {
      totalRegisteredWorkers: store.workers.length,
      activeAssignedWorkers: siteWorkers.length,
      averageAttendanceRatePct: summary.attendanceRatePct,
      tradeDistribution: Array.from(tradeMap.entries()).map(([trade, count]) => ({
        trade,
        count,
        percentage: siteWorkers.length > 0 ? Math.round((count / siteWorkers.length) * 100) : 0,
      })),
      attendanceTrends: trendLabels.map((label, i) => ({
        date: dateDaysOffset(-(5 - i)),
        label,
        present: Math.max(0, siteWorkers.length - (i % 2 === 0 ? 0 : 1)),
        halfDay: i % 2 === 0 ? 0 : 1,
        absent: 0,
        totalLogged: siteWorkers.length,
        ratePct: i % 2 === 0 ? 100 : 88,
      })),
    },
    equipmentAnalytics: {
      totalEquipment: siteEq.length,
      activeEquipment: summary.activeEquipment,
      maintenanceEquipment: siteEq.filter((e) => e.operationalStatus === 'under_maintenance').length,
      breakdownEquipment: summary.breakdownEquipment,
      decommissionedEquipment: 0,
      totalMaintenanceLogs: store.maintenanceLogs.filter((m) => m.currentSiteId === site.id).length,
      recentBreakdowns: siteBreakdowns.map((b) => ({
        id: b.id,
        equipmentName: b.equipmentName || 'Asset',
        code: b.assetCode || '',
        type: b.logType,
        date: b.serviceDate,
        description: b.issueDescription || '',
      })),
      recentMovements: store.equipmentMovements
        .filter((m) => m.fromSiteId === site.id || m.toSiteId === site.id)
        .map((m) => ({
          id: m.id,
          equipmentName: m.equipmentName || 'Asset',
          code: m.assetCode || '',
          fromSiteName: m.fromSiteName || 'Yard',
          toSiteName: m.toSiteName || 'Site',
          date: m.movementDate.split('T')[0],
          direction: m.toSiteId === site.id ? 'inbound' : 'outbound',
        })),
      operatingHoursAvailable: false,
      telemetryNotice: 'Live demo asset telemetry simulated from maintenance logs.',
    },
    dailyReportAnalytics: {
      reportingConsistencyScorePct: 92,
      totalStatusUpdates: store.taskHistory.filter((h) => h.siteId === site.id).length + 6,
      photoEvidenceCount: 4,
      activityHeatmap: Array.from({ length: 7 }).map((_, i) => ({
        date: dateDaysOffset(-(6 - i)),
        dayOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i % 7],
        updatesCount: 1 + (i % 3),
        attendanceLogged: true,
        evidenceUploaded: i % 2 === 0,
        active: true,
      })),
      missingReportDates: [],
    },
    issuesAndAlerts: {
      totalOpenIssues: criticalIssues.length,
      criticalIssues,
      categoryBreakdown: [
        { category: 'Tasks', count: blockedCount, color: '#DC2626' },
        { category: 'Inventory', count: lowStockItems.length, color: '#F59E0B' },
        { category: 'Equipment', count: summary.breakdownEquipment, color: '#EA580C' },
      ],
    },
  };
}

function buildResourceOverviews(statusFilter: string): SiteResourceOverview[] {
  const today = dateDaysOffset(0);
  return store.sites
    .filter((s) => statusFilter === 'all' || s.status === statusFilter)
    .map((site) => {
      const siteWorkers = store.workers.filter((w) => w.currentSiteId === site.id && w.status === 'active');
      const siteAtt = store.attendance.filter((a) => a.siteId === site.id && a.attendanceDate === today);
      const present = siteAtt.filter((a) => a.status === 'present').length;
      const halfDay = siteAtt.filter((a) => a.status === 'half_day').length;
      const absent = siteAtt.filter((a) => a.status === 'absent').length;
      const unmarked = Math.max(0, siteWorkers.length - siteAtt.length);
      const rate =
        siteWorkers.length > 0 ? Math.round(((present + halfDay * 0.5) / siteWorkers.length) * 100) : 0;

      const siteEq = store.equipment.filter((e) => e.currentSiteId === site.id);
      const siteStock = store.stock.filter((s) => s.siteId === site.id);

      return {
        siteId: site.id,
        siteName: site.name,
        siteCode: site.code,
        siteStatus: site.status,
        location: site.location || '',
        assignedWorkersCount: siteWorkers.length,
        todayAttendance: {
          total: siteWorkers.length,
          present,
          halfDay,
          absent,
          unmarked,
          rate,
        },
        totalEquipmentCount: siteEq.length,
        operationalEquipmentCount: siteEq.filter((e) => e.operationalStatus === 'operational').length,
        breakdownCount: siteEq.filter((e) => e.operationalStatus === 'broken_down').length,
        underMaintenanceCount: siteEq.filter((e) => e.operationalStatus === 'under_maintenance').length,
        materialItemsCount: siteStock.length,
        zeroStockItemsCount: siteStock.filter((s) => s.quantity <= 0).length,
      };
    });
}

async function handleDemoApiRequest(url: URL, init?: RequestInit): Promise<Response> {
  const path = url.pathname;
  const method = (init?.method || 'GET').toUpperCase();
  const currentUser = DEMO_USERS[store.activeRole];
  const now = new Date().toISOString();

  // Evidence usage & mock evidence viewer
  if (path === '/api/evidence/usage' && method === 'GET') {
    return jsonResponse({
      success: true,
      data: {
        companyId: DEMO_COMPANY_ID,
        totalFiles: 14,
        totalSizeBytes: 18423910,
        totalSizeFormatted: '17.6 MB',
        quotaBytes: 5 * 1024 * 1024 * 1024,
        quotaFormatted: '5.0 GB',
        percentUsed: 0.35,
        entityBreakdown: {
          tasks: { count: 9, totalSizeBytes: 11200400 },
          daily_reports: { count: 5, totalSizeBytes: 7223510 },
          other: { count: 0, totalSizeBytes: 0 },
        },
        bucketName: 'sitepoint-demo-evidence',
        storageClass: 'STANDARD (In-Memory Demo)',
        encryption: 'AES-256 (Demo Simulation)',
        supportedFormats: ['image/jpeg', 'image/png', 'image/webp'],
        maxUploadLimitBytes: 10 * 1024 * 1024,
        maxUploadLimitFormatted: '10 MB',
      },
    });
  }

  if (path === '/api/evidence/upload' && method === 'POST') {
    const id = uid('evd');
    return jsonResponse({
      success: true,
      evidence: {
        id,
        key: `demo/${id}.jpg`,
        originalName: 'demo-site-photo.jpg',
      },
      data: { id, key: `demo/${id}.jpg` },
    });
  }

  if (path.startsWith('/api/evidence/') && method === 'GET') {
    const demoUrl = makeDemoEvidenceDataUrl('Field Evidence Snapshot', 'Apex BuildCorp (Demo)');
    return jsonResponse({
      success: true,
      evidence: {
        streamUrl: demoUrl,
        downloadUrl: demoUrl,
        mimeType: 'image/svg+xml',
        originalName: 'demo-evidence.svg',
      },
    });
  }

  // Analytics
  if (path === '/api/analytics/company' && method === 'GET') {
    return jsonResponse(buildCompanyAnalytics(url.searchParams.get('period') || '30d'));
  }

  const siteAnalyticsMatch = path.match(/^\/api\/analytics\/site\/([^/]+)$/);
  if (siteAnalyticsMatch && method === 'GET') {
    const data = buildSiteAnalytics(siteAnalyticsMatch[1], url.searchParams.get('period') || '30d');
    if (!data) return jsonResponse({ error: 'Site not found' }, 404);
    return jsonResponse(data);
  }

  // Sites & Assignments
  if (path === '/api/sites' && method === 'GET') {
    return jsonResponse({ success: true, sites: store.sites });
  }

  if (path === '/api/sites' && method === 'POST') {
    const body = await parseJsonBody(init);
    const newSite: Site = {
      id: uid('demo-site'),
      companyId: DEMO_COMPANY_ID,
      name: String(body.name || 'New Demo Site').trim(),
      code: String(body.code || `SITE-${store.sites.length + 1}`).trim().toUpperCase(),
      location: body.location ? String(body.location).trim() : null,
      description: body.description ? String(body.description).trim() : null,
      status: 'active',
      createdBy: currentUser.id,
      createdAt: now,
      updatedAt: now,
    };
    store.sites.unshift(newSite);
    return jsonResponse({ success: true, message: 'Demo site created.', site: newSite }, 201);
  }

  const siteArchiveMatch = path.match(/^\/api\/sites\/([^/]+)\/archive$/);
  if (siteArchiveMatch && method === 'POST') {
    const site = store.sites.find((s) => s.id === siteArchiveMatch[1]);
    if (!site) return jsonResponse({ error: 'Site not found' }, 404);
    site.status = 'archived';
    site.archivedAt = now;
    site.updatedAt = now;
    return jsonResponse({ success: true, message: 'Demo site archived.', site });
  }

  const siteAssignmentsMatch = path.match(/^\/api\/sites\/([^/]+)\/assignments$/);
  if (siteAssignmentsMatch) {
    const siteId = siteAssignmentsMatch[1];
    if (method === 'GET') {
      return jsonResponse({
        success: true,
        assignments: store.assignments.filter((a) => a.siteId === siteId && a.status === 'active'),
      });
    }
    if (method === 'POST') {
      const body = await parseJsonBody(init);
      const member = store.assignableMembers.find((m) => m.userId === body.userId);
      const site = store.sites.find((s) => s.id === siteId);
      const newAsgn: SiteAssignment = {
        id: uid('demo-asgn'),
        companyId: DEMO_COMPANY_ID,
        siteId,
        userId: String(body.userId || ''),
        assignedRole: body.assignedRole || member?.role || 'site_engineer',
        assignedBy: currentUser.id,
        status: 'active',
        createdAt: now,
        unassignedAt: null,
        userName: member?.fullName || 'Team Member',
        userLoginIdentifier: member?.loginIdentifier || 'member.apex-demo',
        siteName: site?.name,
        siteCode: site?.code,
      };
      store.assignments.push(newAsgn);
      return jsonResponse({ success: true, assignment: newAsgn }, 201);
    }
  }

  const unassignMatch = path.match(/^\/api\/sites\/([^/]+)\/assignments\/([^/]+)\/unassign$/);
  if (unassignMatch && method === 'POST') {
    const asgn = store.assignments.find((a) => a.id === unassignMatch[2]);
    if (asgn) {
      asgn.status = 'inactive';
      asgn.unassignedAt = now;
    }
    return jsonResponse({ success: true });
  }

  if (path === '/api/company/assignable-members' && method === 'GET') {
    return jsonResponse({ success: true, members: store.assignableMembers });
  }

  // Site Tasks
  const siteTasksMatch = path.match(/^\/api\/sites\/([^/]+)\/tasks$/);
  if (siteTasksMatch) {
    const siteId = siteTasksMatch[1];
    if (method === 'GET') {
      return jsonResponse({
        success: true,
        tasks: store.tasks.filter((t) => t.siteId === siteId),
      });
    }
    if (method === 'POST') {
      const body = await parseJsonBody(init);
      const site = store.sites.find((s) => s.id === siteId);
      const assignee = store.assignableMembers.find((m) => m.userId === body.assignedTo);
      const newTask: Task = {
        id: uid('demo-task'),
        companyId: DEMO_COMPANY_ID,
        siteId,
        title: String(body.title || 'New field task').trim(),
        description: body.description ? String(body.description) : null,
        status: (body.status || 'TODO') as TaskStatus,
        priority: (body.priority || 'MEDIUM') as TaskPriority,
        assignedTo: body.assignedTo || null,
        dueDate: body.dueDate || dateDaysOffset(7),
        createdBy: currentUser.id,
        createdAt: now,
        updatedAt: now,
        completedAt: body.status === 'DONE' ? now : null,
        assigneeName: assignee?.fullName,
        assigneeLoginIdentifier: assignee?.loginIdentifier,
        assigneeRole: assignee?.role,
        creatorName: currentUser.fullName,
        siteName: site?.name,
        siteCode: site?.code,
      };
      store.tasks.unshift(newTask);
      return jsonResponse({ success: true, task: newTask }, 201);
    }
  }

  const siteCrewMatch = path.match(/^\/api\/sites\/([^/]+)\/assignable-crew$/);
  if (siteCrewMatch && method === 'GET') {
    return jsonResponse({
      success: true,
      crew: store.assignableMembers.map((m) => ({
        userId: m.userId,
        fullName: m.fullName,
        loginIdentifier: m.loginIdentifier,
        role: m.role,
      })),
    });
  }

  const taskStatusMatch = path.match(/^\/api\/tasks\/([^/]+)\/status$/);
  if (taskStatusMatch && (method === 'PATCH' || method === 'POST')) {
    const task = store.tasks.find((t) => t.id === taskStatusMatch[1]);
    if (!task) return jsonResponse({ error: 'Task not found' }, 404);
    const body = init?.body instanceof FormData
      ? { status: String(init.body.get('status') || 'DONE'), changeNote: String(init.body.get('changeNote') || '') }
      : await parseJsonBody(init);
    const oldStatus = task.status;
    task.status = (body.status || task.status) as TaskStatus;
    task.updatedAt = now;
    if (task.status === 'DONE') task.completedAt = now;
    store.taskHistory.unshift({
      id: uid('demo-hist'),
      companyId: DEMO_COMPANY_ID,
      siteId: task.siteId,
      taskId: task.id,
      oldStatus,
      newStatus: task.status,
      changedBy: currentUser.id,
      changedAt: now,
      changeNote: body.changeNote || null,
      changerName: currentUser.fullName,
      changerLoginIdentifier: currentUser.loginIdentifier,
    });
    return jsonResponse({ success: true, task });
  }

  const taskEvidenceMatch = path.match(/^\/api\/tasks\/([^/]+)\/evidence$/);
  if (taskEvidenceMatch && method === 'GET') {
    const demoUrl = makeDemoEvidenceDataUrl('Task Completion Evidence', 'Apex BuildCorp (Demo)');
    return jsonResponse({ success: true, signedUrl: demoUrl, evidenceUrl: demoUrl });
  }

  const singleTaskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
  if (singleTaskMatch) {
    const task = store.tasks.find((t) => t.id === singleTaskMatch[1]);
    if (!task) return jsonResponse({ error: 'Task not found' }, 404);
    if (method === 'GET') {
      return jsonResponse({
        success: true,
        task,
        history: store.taskHistory.filter((h) => h.taskId === task.id),
      });
    }
    if (method === 'PATCH' || method === 'PUT') {
      const body = await parseJsonBody(init);
      if (body.title) task.title = String(body.title);
      if (body.description !== undefined) task.description = body.description;
      if (body.priority) task.priority = body.priority;
      if (body.dueDate !== undefined) task.dueDate = body.dueDate;
      task.updatedAt = now;
      return jsonResponse({ success: true, task });
    }
  }

  const singleSiteMatch = path.match(/^\/api\/sites\/([^/]+)$/);
  if (singleSiteMatch && (method === 'PATCH' || method === 'PUT')) {
    const site = store.sites.find((s) => s.id === singleSiteMatch[1]);
    if (!site) return jsonResponse({ error: 'Site not found' }, 404);
    const body = await parseJsonBody(init);
    if (body.name) site.name = String(body.name);
    if (body.location !== undefined) site.location = body.location;
    if (body.description !== undefined) site.description = body.description;
    site.updatedAt = now;
    return jsonResponse({ success: true, site });
  }

  // Materials & Inventory
  if (path === '/api/materials' && method === 'GET') {
    const status = url.searchParams.get('status');
    const materials = status && status !== 'all'
      ? store.materials.filter((m) => m.status === status)
      : store.materials;
    return jsonResponse({ success: true, materials });
  }

  if (path === '/api/materials' && method === 'POST') {
    const body = await parseJsonBody(init);
    const item: MaterialItem = {
      id: uid('demo-mat'),
      companyId: DEMO_COMPANY_ID,
      materialCode: String(body.materialCode || `MAT-${store.materials.length + 1}`).toUpperCase(),
      name: String(body.name || 'New Material'),
      category: String(body.category || 'Other'),
      unit: String(body.unit || 'PCS').toUpperCase(),
      description: body.description || null,
      status: 'active',
      createdBy: currentUser.id,
      creatorName: currentUser.fullName,
      createdAt: now,
      updatedAt: now,
    };
    store.materials.unshift(item);
    return jsonResponse({ success: true, material: item }, 201);
  }

  const updateMatMatch = path.match(/^\/api\/materials\/([^/]+)$/);
  if (updateMatMatch && (method === 'PUT' || method === 'PATCH') && !['stock', 'requests', 'transfers'].includes(updateMatMatch[1])) {
    const item = store.materials.find((m) => m.id === updateMatMatch[1]);
    if (!item) return jsonResponse({ error: 'Material not found' }, 404);
    const body = await parseJsonBody(init);
    Object.assign(item, body, { updatedAt: now });
    return jsonResponse({ success: true, material: item });
  }

  if (path === '/api/materials/stock' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const stockList = siteId ? store.stock.filter((s) => s.siteId === siteId) : store.stock;
    return jsonResponse({
      success: true,
      stock: stockList.map((s) => ({
        ...s,
        material: store.materials.find((m) => m.id === s.materialItemId) || s.material,
      })),
    });
  }

  const stockOpMatch = path.match(/^\/api\/materials\/stock\/(receive|consume|adjust)$/);
  if (stockOpMatch && method === 'POST') {
    const op = stockOpMatch[1];
    const body = await parseJsonBody(init);
    const qty = Number(body.quantity || 0);
    let entry = store.stock.find(
      (s) => s.siteId === body.siteId && s.materialItemId === body.materialItemId
    );
    const mat = store.materials.find((m) => m.id === body.materialItemId);
    const site = store.sites.find((s) => s.id === body.siteId);
    if (!entry) {
      entry = {
        id: uid('stk'),
        companyId: DEMO_COMPANY_ID,
        siteId: body.siteId,
        materialItemId: body.materialItemId,
        quantity: 0,
        updatedAt: now,
        material: mat,
      };
      store.stock.push(entry);
    }
    if (op === 'receive') entry.quantity += qty;
    else if (op === 'consume') entry.quantity = Math.max(0, entry.quantity - qty);
    else entry.quantity = body.adjustmentMode === 'DEDUCT' ? Math.max(0, entry.quantity - qty) : entry.quantity + qty;
    entry.updatedAt = now;

    const txn: StockTransaction = {
      id: uid('txn'),
      companyId: DEMO_COMPANY_ID,
      siteId: body.siteId,
      materialItemId: body.materialItemId,
      transactionType: op === 'receive' ? 'RECEIPT' : op === 'consume' ? 'CONSUMPTION' : 'ADJUSTMENT',
      quantity: qty,
      balanceAfter: entry.quantity,
      reference: body.reference || 'DEMO-OP',
      notes: body.notes || null,
      performedBy: currentUser.id,
      performerName: currentUser.fullName,
      idempotencyKey: null,
      createdAt: now,
      material: mat,
      siteName: site?.name,
      siteCode: site?.code,
    };
    store.transactions.unshift(txn);
    return jsonResponse({ success: true, stock: entry, transaction: txn });
  }

  if (path === '/api/materials/transactions' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const type = url.searchParams.get('transactionType');
    const matId = url.searchParams.get('materialItemId');
    let list = [...store.transactions];
    if (siteId) list = list.filter((t) => t.siteId === siteId);
    if (type) list = list.filter((t) => t.transactionType === type);
    if (matId) list = list.filter((t) => t.materialItemId === matId);
    return jsonResponse({ success: true, transactions: list });
  }

  if (path === '/api/materials/requests' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const status = url.searchParams.get('status');
    const urgency = url.searchParams.get('urgency');
    let list = [...store.materialRequests];
    if (siteId) list = list.filter((r) => r.siteId === siteId);
    if (status) list = list.filter((r) => r.status === status);
    if (urgency) list = list.filter((r) => r.urgency === urgency);
    return jsonResponse({ success: true, requests: list });
  }

  if (path === '/api/materials/requests' && method === 'POST') {
    const body = await parseJsonBody(init);
    const site = store.sites.find((s) => s.id === body.siteId);
    const reqId = uid('req');
    const newReq: MaterialRequest = {
      id: reqId,
      companyId: DEMO_COMPANY_ID,
      requestNumber: `MR-2026-${String(42 + store.materialRequests.length).padStart(3, '0')}`,
      siteId: body.siteId,
      status: 'DRAFT',
      urgency: body.urgency || 'ROUTINE',
      requiredByDate: body.requiredByDate || dateDaysOffset(5),
      notes: body.notes || null,
      createdBy: currentUser.id,
      creatorName: currentUser.fullName,
      submittedAt: null,
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      rejectedAt: null,
      archivedAt: null,
      archivedBy: null,
      createdAt: now,
      updatedAt: now,
      siteName: site?.name,
      siteCode: site?.code,
      items: (body.items || []).map((it: any) => ({
        id: uid('req-item'),
        companyId: DEMO_COMPANY_ID,
        requestId: reqId,
        materialItemId: it.materialItemId,
        requestedQuantity: Number(it.requestedQuantity || 0),
        approvedQuantity: 0,
        reservedInFlightQuantity: 0,
        fulfilledQuantity: 0,
        createdAt: now,
        updatedAt: now,
        material: store.materials.find((m) => m.id === it.materialItemId),
      })),
    };
    store.materialRequests.unshift(newReq);
    return jsonResponse({ success: true, request: newReq }, 201);
  }

  const reqActionMatch = path.match(/^\/api\/materials\/requests\/([^/]+)(?:\/(submit|approve|reject|restore))?$/);
  if (reqActionMatch) {
    const req = store.materialRequests.find((r) => r.id === reqActionMatch[1]);
    if (!req) return jsonResponse({ error: 'Request not found' }, 404);
    const action = reqActionMatch[2];
    if (!action && method === 'GET') return jsonResponse({ success: true, request: req });
    if (action === 'submit') { req.status = 'SUBMITTED'; req.submittedAt = now; }
    if (action === 'approve') { req.status = 'APPROVED'; req.approvedBy = currentUser.id; req.approvedAt = now; req.approverName = currentUser.fullName; }
    if (action === 'reject') { req.status = 'REJECTED'; req.rejectedBy = currentUser.id; req.rejectedAt = now; }
    if (action === 'restore') { req.status = 'DRAFT'; req.archivedAt = null; }
    req.updatedAt = now;
    return jsonResponse({ success: true, request: req });
  }

  if (path === '/api/materials/transfers' && method === 'GET') {
    return jsonResponse({ success: true, transfers: store.materialTransfers });
  }

  const transferMatch = path.match(/^\/api\/materials\/transfers\/([^/]+)(?:\/(dispatch|receive))?$/);
  if (transferMatch) {
    const trf = store.materialTransfers.find((t) => t.id === transferMatch[1]);
    if (!trf) return jsonResponse({ error: 'Transfer not found' }, 404);
    if (!transferMatch[2] && method === 'GET') return jsonResponse({ success: true, transfer: trf });
    if (transferMatch[2] === 'dispatch') trf.status = 'DISPATCHED';
    if (transferMatch[2] === 'receive') { trf.status = 'COMPLETED'; trf.completedAt = now; }
    trf.updatedAt = now;
    return jsonResponse({ success: true, transfer: trf });
  }

  if (path === '/api/materials/evidence/stage' && method === 'POST') {
    return jsonResponse({ success: true, evidenceId: uid('mevd') });
  }

  // Workforce & Equipment Resources
  if (path === '/api/resources/overview' && method === 'GET') {
    return jsonResponse({
      success: true,
      overviews: buildResourceOverviews(url.searchParams.get('status') || 'active'),
    });
  }

  if (path === '/api/resources/workers' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    let list = [...store.workers];
    if (siteId === 'unassigned') list = list.filter((w) => !w.currentSiteId);
    else if (siteId && siteId !== 'all') list = list.filter((w) => w.currentSiteId === siteId);
    return jsonResponse({ success: true, workers: list });
  }

  if (path === '/api/resources/workers' && method === 'POST') {
    const body = await parseJsonBody(init);
    const site = store.sites.find((s) => s.id === body.currentSiteId);
    const worker: Worker = {
      id: uid('wrk'),
      companyId: DEMO_COMPANY_ID,
      workerCode: String(body.workerCode || `W-${110 + store.workers.length}`),
      fullName: String(body.fullName || 'New Worker'),
      trade: body.trade || 'helper',
      phone: body.phone || null,
      status: 'active',
      currentSiteId: body.currentSiteId || null,
      currentSiteName: site?.name,
      createdBy: currentUser.id,
      createdAt: now,
      updatedAt: now,
    };
    store.workers.unshift(worker);
    return jsonResponse({ success: true, worker }, 201);
  }

  const workerTransferMatch = path.match(/^\/api\/resources\/workers\/([^/]+)\/transfer$/);
  if (workerTransferMatch && method === 'POST') {
    const worker = store.workers.find((w) => w.id === workerTransferMatch[1]);
    if (!worker) return jsonResponse({ error: 'Worker not found' }, 404);
    const body = await parseJsonBody(init);
    const targetSite = store.sites.find((s) => s.id === body.toSiteId);
    worker.currentSiteId = body.toSiteId || null;
    worker.currentSiteName = targetSite?.name;
    worker.updatedAt = now;
    return jsonResponse({ success: true, worker });
  }

  if (path === '/api/resources/attendance' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const date = url.searchParams.get('date') || dateDaysOffset(0);
    return jsonResponse({
      success: true,
      attendance: store.attendance.filter((a) => (!siteId || a.siteId === siteId) && a.attendanceDate === date),
    });
  }

  if (path === '/api/resources/attendance/summary' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const date = url.searchParams.get('date') || dateDaysOffset(0);
    const siteWorkers = store.workers.filter((w) => !siteId || w.currentSiteId === siteId);
    const recs = store.attendance.filter((a) => (!siteId || a.siteId === siteId) && a.attendanceDate === date);
    const presentCount = recs.filter((r) => r.status === 'present').length;
    const halfDayCount = recs.filter((r) => r.status === 'half_day').length;
    const absentCount = recs.filter((r) => r.status === 'absent').length;
    const unmarkedCount = Math.max(0, siteWorkers.length - recs.length);
    const attendanceRate =
      siteWorkers.length > 0 ? Math.round(((presentCount + halfDayCount * 0.5) / siteWorkers.length) * 100) : 0;
    return jsonResponse({
      success: true,
      summary: {
        totalWorkers: siteWorkers.length,
        presentCount,
        halfDayCount,
        absentCount,
        unmarkedCount,
        attendanceRate,
      },
    });
  }

  if (path === '/api/resources/attendance/bulk' && method === 'POST') {
    const body = await parseJsonBody(init);
    const records = Array.isArray(body.records) ? body.records : [];
    for (const r of records) {
      const worker = store.workers.find((w) => w.id === r.workerId);
      const existing = store.attendance.find(
        (a) => a.workerId === r.workerId && a.attendanceDate === body.date
      );
      if (existing) {
        existing.status = r.status;
        existing.updatedAt = now;
      } else {
        store.attendance.push({
          id: uid('att'),
          companyId: DEMO_COMPANY_ID,
          siteId: body.siteId,
          workerId: r.workerId,
          workerName: worker?.fullName,
          workerCode: worker?.workerCode,
          workerTrade: worker?.trade,
          attendanceDate: body.date || dateDaysOffset(0),
          status: r.status || 'present',
          recordedBy: currentUser.id,
          recordedByName: currentUser.fullName,
          notes: r.notes || null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    return jsonResponse({ success: true });
  }

  const attPatchMatch = path.match(/^\/api\/resources\/attendance\/([^/]+)$/);
  if (attPatchMatch && method === 'PATCH') {
    const rec = store.attendance.find((a) => a.id === attPatchMatch[1]);
    if (rec) {
      const body = await parseJsonBody(init);
      if (body.status) rec.status = body.status;
      if (body.notes !== undefined) rec.notes = body.notes;
      rec.updatedAt = now;
    }
    return jsonResponse({ success: true, record: rec });
  }

  if (path === '/api/resources/equipment' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const list = siteId && siteId !== 'all'
      ? store.equipment.filter((e) => e.currentSiteId === siteId)
      : store.equipment;
    return jsonResponse({ success: true, equipment: list });
  }

  if (path === '/api/resources/equipment' && method === 'POST') {
    const body = await parseJsonBody(init);
    const site = store.sites.find((s) => s.id === body.currentSiteId);
    const eq: Equipment = {
      id: uid('eq'),
      companyId: DEMO_COMPANY_ID,
      assetCode: String(body.assetCode || `EQ-${store.equipment.length + 1}`).toUpperCase(),
      name: String(body.name || 'New Equipment'),
      category: String(body.category || 'Machinery'),
      serialNumber: body.serialNumber || null,
      ownershipType: body.ownershipType || 'owned',
      currentSiteId: body.currentSiteId || null,
      currentSiteName: site?.name,
      operationalStatus: body.operationalStatus || 'operational',
      nextMaintenanceDue: body.nextMaintenanceDue || dateDaysOffset(30),
      notes: body.notes || null,
      createdBy: currentUser.id,
      createdAt: now,
      updatedAt: now,
    };
    store.equipment.unshift(eq);
    return jsonResponse({ success: true, equipment: eq }, 201);
  }

  if (path === '/api/resources/equipment/movements' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const list = siteId && siteId !== 'all'
      ? store.equipmentMovements.filter((m) => m.fromSiteId === siteId || m.toSiteId === siteId)
      : store.equipmentMovements;
    return jsonResponse({ success: true, movements: list });
  }

  if (path === '/api/resources/equipment/maintenance' && method === 'GET') {
    const siteId = url.searchParams.get('siteId');
    const list = siteId && siteId !== 'all'
      ? store.maintenanceLogs.filter((l) => l.currentSiteId === siteId)
      : store.maintenanceLogs;
    return jsonResponse({ success: true, maintenanceLogs: list });
  }

  const eqMoveMatch = path.match(/^\/api\/resources\/equipment\/([^/]+)\/movement$/);
  if (eqMoveMatch && method === 'POST') {
    const eq = store.equipment.find((e) => e.id === eqMoveMatch[1]);
    if (!eq) return jsonResponse({ error: 'Equipment not found' }, 404);
    const body = await parseJsonBody(init);
    const toSite = store.sites.find((s) => s.id === body.toSiteId);
    const mov: EquipmentMovement = {
      id: uid('mov'),
      companyId: DEMO_COMPANY_ID,
      equipmentId: eq.id,
      equipmentName: eq.name,
      assetCode: eq.assetCode,
      fromSiteId: eq.currentSiteId,
      fromSiteName: eq.currentSiteName,
      toSiteId: body.toSiteId,
      toSiteName: toSite?.name,
      dispatchedBy: currentUser.id,
      dispatchedByName: currentUser.fullName,
      receivedBy: currentUser.id,
      receivedByName: currentUser.fullName,
      movementDate: now,
      notes: body.notes || null,
      createdAt: now,
    };
    store.equipmentMovements.unshift(mov);
    eq.currentSiteId = body.toSiteId;
    eq.currentSiteName = toSite?.name;
    eq.updatedAt = now;
    return jsonResponse({ success: true, movement: mov, equipment: eq });
  }

  const eqMaintMatch = path.match(/^\/api\/resources\/equipment\/([^/]+)\/maintenance$/);
  if (eqMaintMatch && method === 'POST') {
    const eq = store.equipment.find((e) => e.id === eqMaintMatch[1]);
    if (!eq) return jsonResponse({ error: 'Equipment not found' }, 404);
    const body = await parseJsonBody(init);
    const statusAfter = body.statusAfter || 'under_maintenance';
    const log: EquipmentMaintenanceLog = {
      id: uid('mnt'),
      companyId: DEMO_COMPANY_ID,
      equipmentId: eq.id,
      equipmentName: eq.name,
      assetCode: eq.assetCode,
      currentSiteId: eq.currentSiteId,
      currentSiteName: eq.currentSiteName,
      logType: body.logType || 'BREAKDOWN_REPAIR',
      reportedBy: currentUser.id,
      reportedByName: currentUser.fullName,
      serviceDate: body.serviceDate || dateDaysOffset(0),
      issueDescription: body.issueDescription || null,
      actionTaken: body.actionTaken || null,
      servicedBy: body.servicedBy || 'Apex Field Service',
      statusAfter,
      createdAt: now,
    };
    store.maintenanceLogs.unshift(log);
    eq.operationalStatus = statusAfter;
    eq.updatedAt = now;
    return jsonResponse({ success: true, log, equipment: eq });
  }

  // Notifications
  if (path === '/api/notifications/unread-count' && method === 'GET') {
    return jsonResponse({ count: store.notifications.filter((n) => !n.isRead).length });
  }

  if (path === '/api/notifications' && method === 'GET') {
    return jsonResponse({
      success: true,
      notifications: store.notifications,
      total: store.notifications.length,
      unreadCount: store.notifications.filter((n) => !n.isRead).length,
    });
  }

  if (path === '/api/notifications/mark-all-read' && method === 'POST') {
    store.notifications.forEach((n) => {
      n.isRead = true;
      n.readAt = now;
    });
    return jsonResponse({ success: true });
  }

  const notifReadMatch = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (notifReadMatch && (method === 'PATCH' || method === 'POST')) {
    const target = store.notifications.find((n) => n.id === notifReadMatch[1]);
    if (target) {
      target.isRead = true;
      target.readAt = now;
    }
    return jsonResponse({ success: true });
  }

  // Invitations
  if (path === '/api/invitations' && method === 'GET') {
    return jsonResponse({ success: true, invitations: store.invitations });
  }

  if (path === '/api/invitations' && method === 'POST') {
    const body = await parseJsonBody(init);
    const id = uid('inv');
    const loginIdentifier = `${String(body.identifierPrefix || 'user').toLowerCase()}.${DEMO_COMPANY_SLUG}`;
    const inv: InvitationListItem = {
      id,
      loginIdentifier,
      assignedRole: body.assignedRole || 'site_engineer',
      status: 'pending',
      expiresAt: isoDaysOffset(Number(body.expiresInDays || 7)),
      createdAt: now,
      acceptedAt: null,
    };
    store.invitations.unshift(inv);
    return jsonResponse({
      success: true,
      message: 'Demo invitation generated (sample only).',
      invitation: { ...inv, companyId: DEMO_COMPANY_ID },
      rawToken: `demo-token-${id}`,
      inviteLink: `${window.location.origin}/?invite=demo-token-${id}`,
    }, 201);
  }

  const revokeInvMatch = path.match(/^\/api\/invitations\/([^/]+)\/revoke$/);
  if (revokeInvMatch && method === 'POST') {
    const inv = store.invitations.find((i) => i.id === revokeInvMatch[1]);
    if (inv) inv.status = 'revoked';
    return jsonResponse({ success: true });
  }

  // Auth / Health safe responses during demo mode
  if (path === '/api/auth/me' && method === 'GET') {
    return jsonResponse(getDemoAuthSession(store.activeRole));
  }

  if (path === '/api/health') {
    return jsonResponse({ status: 'ok', mode: 'demo' });
  }

  // Block any unexpected /api/* write from reaching the live backend during demo mode
  return jsonResponse({ success: true, message: 'Demo mode — sample response.' });
}

export function installDemoFetchInterceptor(): void {
  if (typeof window === 'undefined' || originalFetch) {
    return;
  }

  const nativeFetch = window.fetch.bind(window);
  originalFetch = nativeFetch;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
        return await handleDemoApiRequest(parsed, init);
      }
    } catch {
      // Non-URL / non-API request falls through cleanly
    }
    return nativeFetch(input, init);
  };
}

export function uninstallDemoFetchInterceptor(): void {
  if (typeof window !== 'undefined' && originalFetch) {
    window.fetch = originalFetch;
    originalFetch = null;
  }
}
