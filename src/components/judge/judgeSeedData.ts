export type DemoRole = 'BOSS' | 'PM' | 'SE';

export type JudgeTab =
  | 'overview'
  | 'sites'
  | 'tasks'
  | 'reports'
  | 'materials'
  | 'workforce'
  | 'equipment'
  | 'approvals';

export interface DemoSite {
  id: string;
  name: string;
  code: string;
  type: 'High-Rise' | 'Infrastructure' | 'Industrial';
  location: string;
  manager: string;
  progress: number;
  status: 'Active' | 'Ahead' | 'At Risk';
  crewCount: number;
  openAlerts: number;
}

export interface DemoTask {
  id: string;
  siteId: string;
  title: string;
  assignee: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
  due: string;
  category: string;
}

export interface DemoReport {
  id: string;
  siteId: string;
  date: string;
  author: string;
  role: string;
  weather: string;
  workers: number;
  summary: string;
  photo: 'report' | 'logistics' | 'fleet' | 'hero';
}

export interface DemoMaterial {
  id: string;
  siteId: string;
  sku: string;
  name: string;
  unit: string;
  onHand: number;
  minLevel: number;
  lastUpdated: string;
}

export interface DemoTransfer {
  id: string;
  fromSite: string;
  toSite: string;
  item: string;
  qty: string;
  truck: string;
  driver: string;
  status: 'Pending' | 'In Transit' | 'Delivered';
}

export interface DemoWorker {
  id: string;
  siteId: string;
  name: string;
  trade: string;
  shift: 'Day' | 'Night';
  phone: string;
  attendance: 'Present' | 'Late' | 'Absent';
}

export interface DemoEquipment {
  id: string;
  siteId: string;
  assetCode: string;
  name: string;
  category: string;
  status: 'Operational' | 'Maintenance' | 'Idle';
  hours: number;
  lastService: string;
}

export interface DemoApproval {
  id: string;
  siteId: string;
  type: 'Material Request' | 'Site Transfer' | 'Maintenance Cost';
  title: string;
  requestedBy: string;
  amount: string;
  submittedAt: string;
  status: 'Pending' | 'Approved' | 'Rejected';
}

export const INITIAL_SITES: DemoSite[] = [
  {
    id: 'site-a',
    name: 'Harborline Tower A',
    code: 'HLT-01',
    type: 'High-Rise',
    location: 'Surat Waterfront',
    manager: 'Rohan Patel',
    progress: 72,
    status: 'Ahead',
    crewCount: 48,
    openAlerts: 1,
  },
  {
    id: 'site-b',
    name: 'Metro West Viaduct',
    code: 'MWV-04',
    type: 'Infrastructure',
    location: 'NH-48 Corridor',
    manager: 'Meera Desai',
    progress: 54,
    status: 'At Risk',
    crewCount: 36,
    openAlerts: 2,
  },
  {
    id: 'site-c',
    name: 'Solstice Logistics Park',
    code: 'SLP-09',
    type: 'Industrial',
    location: 'Vapi Industrial Zone',
    manager: 'Karan Shah',
    progress: 86,
    status: 'Active',
    crewCount: 24,
    openAlerts: 0,
  },
];

export const INITIAL_TASKS: DemoTask[] = [
  { id: 't1', siteId: 'site-a', title: 'Level 14 post-tension slab pour', assignee: 'Vikram Joshi', priority: 'High', status: 'IN_PROGRESS', due: 'Today', category: 'Structural' },
  { id: 't2', siteId: 'site-a', title: 'Curtain wall bracket QA inspection', assignee: 'Neha Kulkarni', priority: 'Medium', status: 'TODO', due: 'Tomorrow', category: 'Facade' },
  { id: 't3', siteId: 'site-b', title: 'Pier P-12 rebar cage sign-off', assignee: 'Arjun Nair', priority: 'High', status: 'BLOCKED', due: 'Today', category: 'Civil' },
  { id: 't4', siteId: 'site-b', title: 'Asphalt binder batch delivery check', assignee: 'Meera Desai', priority: 'High', status: 'IN_PROGRESS', due: 'Dec 21', category: 'Roadwork' },
  { id: 't5', siteId: 'site-c', title: 'Bay 4 laser screed floor finish', assignee: 'Karan Shah', priority: 'Medium', status: 'DONE', due: 'Completed', category: 'Concrete' },
  { id: 't6', siteId: 'site-c', title: 'Fire sprinkler hydrostatic pressure test', assignee: 'Deepak Verma', priority: 'Low', status: 'DONE', due: 'Completed', category: 'MEP' },
  { id: 't7', siteId: 'site-a', title: 'Tower crane tie-in bolt torque log', assignee: 'Suresh Iyer', priority: 'High', status: 'TODO', due: 'Dec 22', category: 'Safety' },
];

export const INITIAL_REPORTS: DemoReport[] = [
  {
    id: 'r1',
    siteId: 'site-a',
    date: 'Dec 20, 2026',
    author: 'Vikram Joshi',
    role: 'Site Engineer',
    weather: 'Clear · 27°C',
    workers: 48,
    summary: 'Completed rebar tying across East Deck Zone B. Concrete pump primed for 06:00 pour. Zero safety incidents reported.',
    photo: 'report',
  },
  {
    id: 'r2',
    siteId: 'site-b',
    date: 'Dec 20, 2026',
    author: 'Arjun Nair',
    role: 'Site Engineer',
    weather: 'Windy · 24°C',
    workers: 36,
    summary: 'Pier P-12 held pending revised bearing pad clearance from structural consultant. Diverted shuttering crew to Pier P-13.',
    photo: 'logistics',
  },
  {
    id: 'r3',
    siteId: 'site-c',
    date: 'Dec 19, 2026',
    author: 'Karan Shah',
    role: 'Project Manager',
    weather: 'Sunny · 28°C',
    workers: 24,
    summary: 'Finished Bay 4 floor curing and cleared dock leveler anchor frames. Boom lift BL-09 scheduled for tilt sensor check.',
    photo: 'fleet',
  },
];

export const INITIAL_MATERIALS: DemoMaterial[] = [
  { id: 'm1', siteId: 'site-a', sku: 'CEM-OPC53', name: 'OPC 53 Grade Cement', unit: 'Bags', onHand: 420, minLevel: 200, lastUpdated: '12m ago' },
  { id: 'm2', siteId: 'site-a', sku: 'STL-TMT16', name: 'TMT Steel Rebar (16mm)', unit: 'Tons', onHand: 18.5, minLevel: 12, lastUpdated: '1h ago' },
  { id: 'm3', siteId: 'site-b', sku: 'BIT-VG30', name: 'Bitumen VG-30 Drums', unit: 'Drums', onHand: 22, minLevel: 40, lastUpdated: '25m ago' },
  { id: 'm4', siteId: 'site-b', sku: 'AGG-20MM', name: 'Crushed Aggregate 20mm', unit: 'm³', onHand: 64, minLevel: 80, lastUpdated: '2h ago' },
  { id: 'm5', siteId: 'site-c', sku: 'RMC-M35', name: 'Ready-Mix Concrete M35', unit: 'm³', onHand: 95, minLevel: 50, lastUpdated: '3h ago' },
  { id: 'm6', siteId: 'site-a', sku: 'PLY-18SH', name: 'Shuttering Plywood 18mm', unit: 'Sheets', onHand: 110, minLevel: 150, lastUpdated: '40m ago' },
];

export const INITIAL_TRANSFERS: DemoTransfer[] = [
  { id: 'tr1', fromSite: 'Solstice Logistics Park', toSite: 'Harborline Tower A', item: 'Shuttering Plywood 18mm', qty: '80 Sheets', truck: 'GJ-05-BT-4412', driver: 'Mahesh K.', status: 'In Transit' },
  { id: 'tr2', fromSite: 'Harborline Tower A', toSite: 'Metro West Viaduct', item: 'TMT Steel Rebar (16mm)', qty: '4.0 Tons', truck: 'GJ-01-HT-8820', driver: 'Imran S.', status: 'Pending' },
  { id: 'tr3', fromSite: 'Solstice Logistics Park', toSite: 'Metro West Viaduct', item: 'Bitumen VG-30 Drums', qty: '15 Drums', truck: 'GJ-15-CK-3019', driver: 'Prakash D.', status: 'Delivered' },
];

export const INITIAL_WORKERS: DemoWorker[] = [
  { id: 'w1', siteId: 'site-a', name: 'Ramesh Solanki', trade: 'Steel Fixer', shift: 'Day', phone: '98250•••11', attendance: 'Present' },
  { id: 'w2', siteId: 'site-a', name: 'Harish Chauhan', trade: 'Mason', shift: 'Day', phone: '98250•••24', attendance: 'Present' },
  { id: 'w3', siteId: 'site-a', name: 'Sandeep Yadav', trade: 'Crane Operator', shift: 'Day', phone: '98250•••39', attendance: 'Late' },
  { id: 'w4', siteId: 'site-b', name: 'Dinesh Rathod', trade: 'Excavator Op.', shift: 'Day', phone: '98250•••52', attendance: 'Present' },
  { id: 'w5', siteId: 'site-b', name: 'Farhan Shaikh', trade: 'Paver Crew Lead', shift: 'Night', phone: '98250•••68', attendance: 'Absent' },
  { id: 'w6', siteId: 'site-c', name: 'Manoj Parmar', trade: 'MEP Technician', shift: 'Day', phone: '98250•••73', attendance: 'Present' },
];

export const INITIAL_EQUIPMENT: DemoEquipment[] = [
  { id: 'e1', siteId: 'site-a', assetCode: 'TC-02', name: 'Tower Crane 80T', category: 'Lifting', status: 'Operational', hours: 1420, lastService: 'Dec 12' },
  { id: 'e2', siteId: 'site-b', assetCode: 'EX-14', name: 'Hydraulic Excavator 210', category: 'Earthmoving', status: 'Maintenance', hours: 2180, lastService: 'Due Today' },
  { id: 'e3', siteId: 'site-b', assetCode: 'PV-06', name: 'Asphalt Paver AP655', category: 'Roadwork', status: 'Operational', hours: 865, lastService: 'Dec 08' },
  { id: 'e4', siteId: 'site-c', assetCode: 'BL-09', name: 'Articulated Boom Lift', category: 'Access', status: 'Idle', hours: 410, lastService: 'Dec 18' },
  { id: 'e5', siteId: 'site-a', assetCode: 'CP-03', name: 'Concrete Boom Pump 42m', category: 'Concrete', status: 'Operational', hours: 1095, lastService: 'Dec 15' },
];

export const INITIAL_APPROVALS: DemoApproval[] = [
  { id: 'a1', siteId: 'site-b', type: 'Material Request', title: 'Urgent order: 35 Drums Bitumen VG-30', requestedBy: 'Meera Desai (PM)', amount: '₹2,45,000', submittedAt: '18m ago', status: 'Pending' },
  { id: 'a2', siteId: 'site-a', type: 'Site Transfer', title: 'Dispatch 4.0T TMT Rebar to Metro West', requestedBy: 'Rohan Patel (PM)', amount: 'Inter-Site', submittedAt: '1h ago', status: 'Pending' },
  { id: 'a3', siteId: 'site-b', type: 'Maintenance Cost', title: 'Excavator EX-14 hydraulic hose replacement', requestedBy: 'Arjun Nair (SE)', amount: '₹38,500', submittedAt: '3h ago', status: 'Pending' },
];

export const MONTHLY_ACTIVITY = [
  { label: 'Wk 1', tasks: 24, reports: 18 },
  { label: 'Wk 2', tasks: 31, reports: 21 },
  { label: 'Wk 3', tasks: 28, reports: 24 },
  { label: 'Wk 4', tasks: 39, reports: 27 },
  { label: 'Wk 5', tasks: 44, reports: 29 },
  { label: 'Wk 6', tasks: 52, reports: 32 },
];
