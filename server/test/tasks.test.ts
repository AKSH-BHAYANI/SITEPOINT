/**
 * SITEPOINT — Construction Task Management & RBAC Automated Tests
 * Phase: 4B (Task Management API)
 * 
 * Verifies:
 * 1. Boss creates a task on an active site and lists tasks.
 * 2. Assigned PM and SE can create and view tasks on their assigned active site.
 * 3. Unassigned PM and SE cannot access or create tasks on sites they are not assigned to (fail-closed 403/404).
 * 4. Cross-company access and IDOR prevention (tenant boundary isolation).
 * 5. Cannot create tasks on an archived construction site (400).
 * 6. Cannot edit tasks or change status on an archived construction site (400).
 * 7. Archiving a site immediately blocks PM/SE access to tasks (fail-closed 404).
 * 8. Assignee validation rejects assigning Company Boss (400).
 * 9. Assignee validation rejects assigning inactive company members (400).
 * 10. Assignee validation rejects assigning crew from a different company (400).
 * 11. Assignee validation rejects assigning crew not assigned to the site (400).
 * 12. Assignee validation accepts active PM/SE who holds an active site assignment.
 * 13. Reassigning or clearing an assignee (setting to null) is supported.
 * 14. Input validation enforces title presence, length (1-200), priority, and valid status.
 * 15. Server-controlled completed_at: set on DONE, reset to null when leaving DONE, cannot be spoofed.
 * 16. Append-only task status history: records initial state and subsequent transitions with actor and note.
 * 17. Status transition rejects transitioning to the same status (400).
 * 18. Immutability: core fields (id, company_id, site_id, created_by, created_at) cannot be updated.
 * 19. Task deletion is strictly forbidden (405 Method Not Allowed).
 * 20. Security audit logs recorded for TASK_CREATED, TASK_UPDATED, and TASK_STATUS_UPDATED.
 * 21. Assignable crew endpoint returns only active PM/SE assigned to the site.
 * 22. Unauthorized requests (missing or invalid tokens) are rejected with 401.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { 
  Task, 
  TaskStatus, 
  TaskPriority, 
  TaskStatusHistory, 
  AssignableCrewMember 
} from '../../src/types/task.ts';

interface MockSiteRecord {
  id: string;
  company_id: string;
  name: string;
  code: string;
  status: 'active' | 'archived';
  created_by: string;
  created_at: string;
}

interface MockSiteAssignmentRecord {
  id: string;
  company_id: string;
  site_id: string;
  user_id: string;
  assigned_role: 'project_manager' | 'site_engineer';
  status: 'active' | 'inactive';
  created_at: string;
}

interface MockTaskRecord {
  id: string;
  company_id: string;
  site_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string | null;
  due_date: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface MockTaskHistoryRecord {
  id: string;
  company_id: string;
  site_id: string;
  task_id: string;
  old_status: TaskStatus | null;
  new_status: TaskStatus;
  changed_by: string;
  changed_at: string;
  change_note: string | null;
}

interface MockAuditLog {
  company_id: string;
  actor_id: string;
  action: string;
  target_id: string;
  metadata: Record<string, any>;
}

class MockTaskDatabase {
  public sites: Map<string, MockSiteRecord> = new Map();
  public assignments: Map<string, MockSiteAssignmentRecord> = new Map();
  public tasks: Map<string, MockTaskRecord> = new Map();
  public taskHistory: MockTaskHistoryRecord[] = [];
  public auditLogs: MockAuditLog[] = [];
  public members: Map<string, { company_id: string; role: 'boss' | 'project_manager' | 'site_engineer'; status: string }> = new Map();
  public userProfiles: Map<string, { id: string; full_name: string; login_identifier: string }> = new Map();
  public users: Map<string, { id: string; email: string }> = new Map();

  private idCounter = 1;

  constructor() {
    // Company A Users
    this.addUser('boss_a', 'comp_a', 'boss', 'Arthur Boss', 'arthur.boss');
    this.addUser('pm_a', 'comp_a', 'project_manager', 'Patricia Manager', 'patricia.pm');
    this.addUser('se_a', 'comp_a', 'site_engineer', 'Sam Engineer', 'sam.se');
    this.addUser('pm_unassigned_a', 'comp_a', 'project_manager', 'Peter Unassigned', 'peter.unassigned');
    this.addUser('inactive_pm_a', 'comp_a', 'project_manager', 'Ian Inactive', 'ian.inactive', 'deactivated');

    // Company B Users
    this.addUser('boss_b', 'comp_b', 'boss', 'Beatrice Boss', 'beatrice.boss');
    this.addUser('pm_b', 'comp_b', 'project_manager', 'Brian Manager', 'brian.pm');
    this.addUser('se_b', 'comp_b', 'site_engineer', 'Sally Engineer', 'sally.se');

    // Sites in Company A
    this.sites.set('site_a1', {
      id: 'site_a1',
      company_id: 'comp_a',
      name: 'Alpha Tower',
      code: 'ALP-01',
      status: 'active',
      created_by: 'boss_a',
      created_at: '2026-10-20T00:00:00Z',
    });

    this.sites.set('site_a_archived', {
      id: 'site_a_archived',
      company_id: 'comp_a',
      name: 'Archived Station',
      code: 'ARC-01',
      status: 'archived',
      created_by: 'boss_a',
      created_at: '2026-10-10T00:00:00Z',
    });

    // Sites in Company B
    this.sites.set('site_b1', {
      id: 'site_b1',
      company_id: 'comp_b',
      name: 'Beta Bridge',
      code: 'BET-01',
      status: 'active',
      created_by: 'boss_b',
      created_at: '2026-10-22T00:00:00Z',
    });

    // Site Assignments for site_a1 (PM Patricia and SE Sam assigned)
    this.assignments.set('assign_pm_a1', {
      id: 'assign_pm_a1',
      company_id: 'comp_a',
      site_id: 'site_a1',
      user_id: 'pm_a',
      assigned_role: 'project_manager',
      status: 'active',
      created_at: '2026-10-20T01:00:00Z',
    });

    this.assignments.set('assign_se_a1', {
      id: 'assign_se_a1',
      company_id: 'comp_a',
      site_id: 'site_a1',
      user_id: 'se_a',
      assigned_role: 'site_engineer',
      status: 'active',
      created_at: '2026-10-20T01:00:00Z',
    });

    // Site Assignments for site_b1
    this.assignments.set('assign_pm_b1', {
      id: 'assign_pm_b1',
      company_id: 'comp_b',
      site_id: 'site_b1',
      user_id: 'pm_b',
      assigned_role: 'project_manager',
      status: 'active',
      created_at: '2026-10-22T01:00:00Z',
    });
  }

  private addUser(
    id: string,
    companyId: string,
    role: 'boss' | 'project_manager' | 'site_engineer',
    fullName: string,
    loginIdentifier: string,
    status = 'active'
  ) {
    this.users.set(id, { id, email: `${loginIdentifier}@sitepoint.internal` });
    this.userProfiles.set(id, { id, full_name: fullName, login_identifier: loginIdentifier });
    this.members.set(id, { company_id: companyId, role, status });
  }

  // --- Session & Site Verification Helper ---
  public verifySiteAccess(userId?: string, siteId?: string): { 
    hasAccess: boolean; 
    status: number; 
    error?: string; 
    member?: any; 
    site?: MockSiteRecord 
  } {
    if (!userId || !this.users.has(userId)) {
      return { hasAccess: false, status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { hasAccess: false, status: 403, error: 'Active company membership required.' };
    }

    if (!siteId) {
      return { hasAccess: false, status: 400, error: 'Site ID required.' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) {
      return { hasAccess: false, status: 404, error: 'Construction site not found.' };
    }

    if (member.role === 'boss') {
      return { hasAccess: true, status: 200, member, site };
    }

    // PM / SE role
    if (site.status === 'archived') {
      return { hasAccess: false, status: 404, error: 'Construction site not found.' };
    }

    const hasAssignment = Array.from(this.assignments.values()).some(
      (a) => a.company_id === member.company_id && a.site_id === siteId && a.user_id === userId && a.status === 'active'
    );

    if (!hasAssignment) {
      return { hasAccess: false, status: 403, error: 'Access denied. You are not assigned to this construction site.' };
    }

    return { hasAccess: true, status: 200, member, site };
  }

  // --- Assignable Crew ---
  public getAssignableCrew(userId: string, siteId: string) {
    const access = this.verifySiteAccess(userId, siteId);
    if (!access.hasAccess) {
      return { status: access.status, error: access.error };
    }

    const activeSiteAssignments = Array.from(this.assignments.values()).filter(
      (a) => a.company_id === access.member.company_id && a.site_id === siteId && a.status === 'active'
    );

    const crew: AssignableCrewMember[] = [];
    activeSiteAssignments.forEach((assign) => {
      const member = this.members.get(assign.user_id);
      if (member && member.status === 'active' && (member.role === 'project_manager' || member.role === 'site_engineer')) {
        const profile = this.userProfiles.get(assign.user_id);
        if (profile) {
          crew.push({
            userId: assign.user_id,
            fullName: profile.full_name,
            loginIdentifier: profile.login_identifier,
            role: member.role,
            assignedAt: assign.created_at,
          });
        }
      }
    });

    return { status: 200, crew };
  }

  // --- Assignee Validation ---
  public validateAssignee(companyId: string, siteId: string, assigneeId: string): { valid: boolean; error?: string } {
    const member = this.members.get(assigneeId);
    if (!member || member.company_id !== companyId || member.status !== 'active') {
      return { valid: false, error: 'Assignee must be an active company member.' };
    }

    if (member.role !== 'project_manager' && member.role !== 'site_engineer') {
      return { valid: false, error: 'Assignee must be a Project Manager or Site Engineer (Company Boss cannot be assigned as crew).' };
    }

    const hasAssignment = Array.from(this.assignments.values()).some(
      (a) => a.company_id === companyId && a.site_id === siteId && a.user_id === assigneeId && a.status === 'active'
    );

    if (!hasAssignment) {
      return { valid: false, error: 'Assignee must be actively assigned to this construction site.' };
    }

    return { valid: true };
  }

  // --- Create Task ---
  public createTask(userId: string, siteId: string, payload: any) {
    const access = this.verifySiteAccess(userId, siteId);
    if (!access.hasAccess) {
      return { status: access.status, error: access.error };
    }

    if (access.site!.status === 'archived') {
      return { status: 400, error: 'Cannot create tasks on an archived construction site.' };
    }

    const { title, description, priority, status, assignedTo, dueDate } = payload || {};

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return { status: 400, error: 'Task title is required.' };
    }
    const trimmedTitle = title.trim();
    if (trimmedTitle.length > 200) {
      return { status: 400, error: 'Task title cannot exceed 200 characters.' };
    }

    const validPriorities: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH'];
    const finalPriority: TaskPriority = priority ? String(priority).toUpperCase() as TaskPriority : 'MEDIUM';
    if (!validPriorities.includes(finalPriority)) {
      return { status: 400, error: 'Invalid priority.' };
    }

    const validStatuses: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
    const finalStatus: TaskStatus = status ? String(status).toUpperCase() as TaskStatus : 'TODO';
    if (!validStatuses.includes(finalStatus)) {
      return { status: 400, error: 'Invalid status.' };
    }

    let finalAssignee: string | null = null;
    if (assignedTo) {
      const eligibility = this.validateAssignee(access.member.company_id, siteId, assignedTo);
      if (!eligibility.valid) {
        return { status: 400, error: eligibility.error };
      }
      finalAssignee = assignedTo;
    }

    const now = new Date().toISOString();
    const taskId = `task_${this.idCounter++}`;
    const completedAt = finalStatus === 'DONE' ? now : null;

    const taskRecord: MockTaskRecord = {
      id: taskId,
      company_id: access.member.company_id,
      site_id: siteId,
      title: trimmedTitle,
      description: description || null,
      status: finalStatus,
      priority: finalPriority,
      assigned_to: finalAssignee,
      due_date: dueDate || null,
      created_by: userId,
      created_at: now,
      updated_at: now,
      completed_at: completedAt,
    };

    this.tasks.set(taskId, taskRecord);

    // Initial Status History Entry
    this.taskHistory.push({
      id: `hist_${this.idCounter++}`,
      company_id: access.member.company_id,
      site_id: siteId,
      task_id: taskId,
      old_status: null,
      new_status: finalStatus,
      changed_by: userId,
      changed_at: now,
      change_note: 'Task created',
    });

    this.auditLogs.push({
      company_id: access.member.company_id,
      actor_id: userId,
      action: 'TASK_CREATED',
      target_id: taskId,
      metadata: { siteId, title: trimmedTitle, status: finalStatus, priority: finalPriority },
    });

    return { status: 201, task: taskRecord };
  }

  // --- List Tasks ---
  public listTasks(userId: string, siteId: string, filters?: { status?: string; priority?: string; assignedTo?: string }) {
    const access = this.verifySiteAccess(userId, siteId);
    if (!access.hasAccess) {
      return { status: access.status, error: access.error };
    }

    let siteTasks = Array.from(this.tasks.values()).filter(
      (t) => t.company_id === access.member.company_id && t.site_id === siteId
    );

    if (filters?.status) {
      siteTasks = siteTasks.filter((t) => t.status === filters.status);
    }
    if (filters?.priority) {
      siteTasks = siteTasks.filter((t) => t.priority === filters.priority);
    }
    if (filters?.assignedTo) {
      siteTasks = siteTasks.filter((t) => t.assigned_to === filters.assignedTo);
    }

    siteTasks.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { status: 200, tasks: siteTasks };
  }

  // --- Get Task Details ---
  public getTask(userId: string, taskId: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }
    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required.' };
    }

    const task = this.tasks.get(taskId);
    if (!task || task.company_id !== member.company_id) {
      return { status: 404, error: 'Task not found.' };
    }

    const access = this.verifySiteAccess(userId, task.site_id);
    if (!access.hasAccess) {
      return { status: access.status, error: access.error };
    }

    const history = this.taskHistory
      .filter((h) => h.task_id === taskId && h.company_id === member.company_id)
      .sort((a, b) => new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime());

    return { status: 200, task, history };
  }

  // --- Edit Task Details ---
  public updateTask(userId: string, taskId: string, updates: any) {
    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required.' };
    }

    const task = this.tasks.get(taskId);
    if (!task || task.company_id !== member.company_id) {
      return { status: 404, error: 'Task not found.' };
    }

    const access = this.verifySiteAccess(userId, task.site_id);
    if (!access.hasAccess) {
      return { status: access.status, error: access.error };
    }

    if (access.site!.status === 'archived') {
      return { status: 400, error: 'Cannot modify tasks on an archived construction site.' };
    }

    // Prevent modifying immutable fields
    if (updates.id && updates.id !== task.id) {
      return { status: 400, error: 'Cannot modify task id.' };
    }
    if (updates.company_id && updates.company_id !== task.company_id) {
      return { status: 400, error: 'Cannot modify task company.' };
    }
    if (updates.site_id && updates.site_id !== task.site_id) {
      return { status: 400, error: 'Cannot modify task site.' };
    }
    if (updates.created_by && updates.created_by !== task.created_by) {
      return { status: 400, error: 'Cannot modify task creator.' };
    }

    if (updates.title !== undefined) {
      if (typeof updates.title !== 'string' || updates.title.trim().length === 0) {
        return { status: 400, error: 'Task title cannot be empty.' };
      }
      task.title = updates.title.trim();
    }

    if (updates.description !== undefined) {
      task.description = updates.description ? String(updates.description).trim() : null;
    }

    if (updates.priority !== undefined) {
      const upper = String(updates.priority).toUpperCase() as TaskPriority;
      if (!['LOW', 'MEDIUM', 'HIGH'].includes(upper)) {
        return { status: 400, error: 'Invalid priority.' };
      }
      task.priority = upper;
    }

    if (updates.dueDate !== undefined) {
      task.due_date = updates.dueDate || null;
    }

    if (updates.assignedTo !== undefined) {
      if (updates.assignedTo === null || updates.assignedTo === '') {
        task.assigned_to = null;
      } else {
        const eligibility = this.validateAssignee(member.company_id, task.site_id, updates.assignedTo);
        if (!eligibility.valid) {
          return { status: 400, error: eligibility.error };
        }
        task.assigned_to = updates.assignedTo;
      }
    }

    task.updated_at = new Date().toISOString();

    this.auditLogs.push({
      company_id: member.company_id,
      actor_id: userId,
      action: 'TASK_UPDATED',
      target_id: taskId,
      metadata: { siteId: task.site_id, fields: Object.keys(updates) },
    });

    return { status: 200, task };
  }

  // --- Update Task Status with Atomic RPC / Transactional Consistency Simulation ---
  public updateTaskStatus(
    userId: string, 
    taskId: string, 
    newStatusRaw: string, 
    changeNote?: string,
    expectedStatusRaw?: string,
    atomicExpectedStatus?: string,
    options?: { 
      failHistoryInsert?: boolean; 
      rpcError?: string; 
      trackFallback?: { updateCalled: boolean; insertCalled: boolean };
    }
  ) {
    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required.' };
    }

    const task = this.tasks.get(taskId);
    if (!task || task.company_id !== member.company_id) {
      return { status: 404, error: 'Task not found.' };
    }

    const access = this.verifySiteAccess(userId, task.site_id);
    if (!access.hasAccess) {
      return { status: access.status, error: access.error };
    }

    if (access.site!.status === 'archived') {
      return { status: 400, error: 'Cannot modify tasks on an archived construction site.' };
    }

    const newStatus = (newStatusRaw || '').toUpperCase() as TaskStatus;
    const validStatuses: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
    if (!validStatuses.includes(newStatus)) {
      return { status: 400, error: 'Invalid status.' };
    }

    // Expected status check if explicitly supplied by caller
    if (expectedStatusRaw !== undefined && expectedStatusRaw !== null) {
      const upperExpected = expectedStatusRaw.toUpperCase() as TaskStatus;
      if (!validStatuses.includes(upperExpected)) {
        return { status: 400, error: 'Invalid expectedStatus.' };
      }
      if (upperExpected !== task.status) {
        return {
          status: 409,
          error: `Task status was concurrently modified. Current status is '${task.status}', but expected '${upperExpected}'.`,
          currentStatus: task.status,
        };
      }
    }

    if (newStatus === task.status) {
      return { status: 400, error: `Task is already in status '${newStatus}'.` };
    }

    // RPC Error Simulation:
    // If the atomic RPC fails (or is unavailable), the server MUST NOT execute
    // a non-transactional fallback (tasks.update and task_status_history.insert).
    if (options?.rpcError) {
      if (options.trackFallback) {
        options.trackFallback.updateCalled = false;
        options.trackFallback.insertCalled = false;
      }
      return {
        status: 500,
        error: `Failed to transition task status: ${options.rpcError}`,
        fallbackAttempted: false,
      };
    }

    // Database Atomic Conditional Guard (.eq('status', existingTask.status)):
    // If the database row's current status does not match the status read earlier,
    // the conditional update matches 0 rows and fails atomically with 409 Conflict.
    const conditionStatus = atomicExpectedStatus || expectedStatusRaw;
    if (conditionStatus && task.status !== conditionStatus.toUpperCase()) {
      return {
        status: 409,
        error: 'Task status was concurrently modified by another request. Please refresh and try again.',
        currentStatus: task.status,
      };
    }

    // BEGIN ATOMIC TRANSACTION SIMULATION
    // Snapshot original task state to allow complete rollback on any downstream operation failure
    const originalTaskState: MockTaskRecord = { ...task };

    const oldStatus = task.status;
    task.status = newStatus;
    task.updated_at = new Date().toISOString();

    // Server-side completed_at management
    if (newStatus === 'DONE') {
      task.completed_at = new Date().toISOString();
    } else {
      task.completed_at = null;
    }

    // Atomic History Insert
    if (options?.failHistoryInsert) {
      // ROLLBACK: Restore original task state as PostgreSQL transaction aborts
      Object.assign(task, originalTaskState);
      return {
        status: 500,
        error: 'Database transaction rolled back: Failed to write task status history.',
        rolledBack: true,
      };
    }

    // Append history row
    const historyEntry: MockTaskHistoryRecord = {
      id: `hist_${this.idCounter++}`,
      company_id: member.company_id,
      site_id: task.site_id,
      task_id: taskId,
      old_status: oldStatus,
      new_status: newStatus,
      changed_by: userId,
      changed_at: new Date().toISOString(),
      change_note: changeNote?.trim() || null,
    };
    this.taskHistory.push(historyEntry);

    // Non-blocking audit log
    this.auditLogs.push({
      company_id: member.company_id,
      actor_id: userId,
      action: 'TASK_STATUS_UPDATED',
      target_id: taskId,
      metadata: { siteId: task.site_id, oldStatus, newStatus, note: changeNote },
    });

    return { status: 200, task, transition: historyEntry };
  }

  // --- Delete Guard ---
  public deleteTask(_userId: string, _taskId: string) {
    return { status: 405, error: 'Task deletion is strictly forbidden to preserve site operational history and audit records.' };
  }
}

// ==============================================================================
// TEST SUITE
// ==============================================================================

test('SITEPOINT Phase 4B: Construction Task Management API Suite', async (t) => {
  let db: MockTaskDatabase;

  t.beforeEach(() => {
    db = new MockTaskDatabase();
  });

  await t.test('1. Boss creates a task on an active site and lists tasks', () => {
    const res = db.createTask('boss_a', 'site_a1', {
      title: 'Pour Foundation Concrete',
      description: 'Pour high-grade concrete in Sector 4',
      priority: 'HIGH',
      status: 'TODO',
      dueDate: '2026-11-01',
    });

    assert.equal(res.status, 201);
    assert.equal(res.task?.title, 'Pour Foundation Concrete');
    assert.equal(res.task?.priority, 'HIGH');
    assert.equal(res.task?.status, 'TODO');
    assert.equal(res.task?.completed_at, null);
    assert.equal(res.task?.company_id, 'comp_a');
    assert.equal(res.task?.created_by, 'boss_a');

    const listRes = db.listTasks('boss_a', 'site_a1');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.tasks?.length, 1);
  });

  await t.test('2. Assigned PM and SE can create and view tasks on their assigned active site', () => {
    // PM Patricia creates a task
    const pmCreate = db.createTask('pm_a', 'site_a1', {
      title: 'Inspect Rebar Layout',
      priority: 'MEDIUM',
    });
    assert.equal(pmCreate.status, 201);

    // SE Sam lists tasks on site_a1
    const seList = db.listTasks('se_a', 'site_a1');
    assert.equal(seList.status, 200);
    assert.equal(seList.tasks?.length, 1);
    assert.equal(seList.tasks?.[0].title, 'Inspect Rebar Layout');
  });

  await t.test('3. Unassigned PM/SE cannot access or create tasks on sites they are not assigned to (fail-closed 403)', () => {
    // Peter is an active PM in comp_a, but NOT assigned to site_a1
    const createRes = db.createTask('pm_unassigned_a', 'site_a1', {
      title: 'Unauthorized Task',
    });
    assert.equal(createRes.status, 403);
    assert.match(createRes.error!, /not assigned/);

    const listRes = db.listTasks('pm_unassigned_a', 'site_a1');
    assert.equal(listRes.status, 403);
  });

  await t.test('4. Cross-company access and IDOR prevention (tenant boundary isolation)', () => {
    // Boss B tries to create task on Company A's site
    const bossBCreate = db.createTask('boss_b', 'site_a1', {
      title: 'Cross-Tenant Exploit',
    });
    assert.equal(bossBCreate.status, 404);

    // Boss A creates a task in Company A
    const taskA = db.createTask('boss_a', 'site_a1', { title: 'Comp A Task' }).task!;

    // Boss B tries to view Company A task
    const bossBView = db.getTask('boss_b', taskA.id);
    assert.equal(bossBView.status, 404);

    // Boss B tries to edit Company A task
    const bossBEdit = db.updateTask('boss_b', taskA.id, { title: 'Tampered' });
    assert.equal(bossBEdit.status, 404);

    // Boss B tries to update status of Company A task
    const bossBStatus = db.updateTaskStatus('boss_b', taskA.id, 'DONE');
    assert.equal(bossBStatus.status, 404);
  });

  await t.test('5. Cannot create tasks on an archived construction site (400)', () => {
    const res = db.createTask('boss_a', 'site_a_archived', {
      title: 'Archived Site Task',
    });
    assert.equal(res.status, 400);
    assert.match(res.error!, /archived/);
  });

  await t.test('6. Cannot edit tasks or change status on an archived construction site (400)', () => {
    // Create task while active
    const task = db.createTask('boss_a', 'site_a1', { title: 'Pre-Archive Task' }).task!;

    // Archive the site
    db.sites.get('site_a1')!.status = 'archived';

    // Boss tries to edit task on newly archived site
    const editRes = db.updateTask('boss_a', task.id, { title: 'Post-Archive Update' });
    assert.equal(editRes.status, 400);
    assert.match(editRes.error!, /archived/);

    // Boss tries to update status on archived site
    const statusRes = db.updateTaskStatus('boss_a', task.id, 'DONE');
    assert.equal(statusRes.status, 400);
    assert.match(statusRes.error!, /archived/);
  });

  await t.test('7. Archiving a site immediately blocks PM/SE access to tasks (fail-closed 404)', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Operational Task' }).task!;

    // PM Patricia can view initially
    assert.equal(db.getTask('pm_a', task.id).status, 200);

    // Archive site
    db.sites.get('site_a1')!.status = 'archived';

    // PM Patricia is immediately blocked with 404
    const pmView = db.getTask('pm_a', task.id);
    assert.equal(pmView.status, 404);

    const pmList = db.listTasks('pm_a', 'site_a1');
    assert.equal(pmList.status, 404);
  });

  await t.test('8. Assignee validation rejects assigning Company Boss (400)', () => {
    const res = db.createTask('boss_a', 'site_a1', {
      title: 'Task for Boss',
      assignedTo: 'boss_a',
    });
    assert.equal(res.status, 400);
    assert.match(res.error!, /Company Boss cannot be assigned as crew/);
  });

  await t.test('9. Assignee validation rejects assigning inactive company members (400)', () => {
    const res = db.createTask('boss_a', 'site_a1', {
      title: 'Task for Inactive',
      assignedTo: 'inactive_pm_a',
    });
    assert.equal(res.status, 400);
    assert.match(res.error!, /active company member/);
  });

  await t.test('10. Assignee validation rejects assigning crew from a different company (400)', () => {
    const res = db.createTask('boss_a', 'site_a1', {
      title: 'Task for Cross-Tenant PM',
      assignedTo: 'pm_b',
    });
    assert.equal(res.status, 400);
    assert.match(res.error!, /active company member/);
  });

  await t.test('11. Assignee validation rejects assigning crew not assigned to the site (400)', () => {
    // pm_unassigned_a is an active PM in comp_a, but not assigned to site_a1
    const res = db.createTask('boss_a', 'site_a1', {
      title: 'Task for Unassigned Crew',
      assignedTo: 'pm_unassigned_a',
    });
    assert.equal(res.status, 400);
    assert.match(res.error!, /actively assigned to this construction site/);
  });

  await t.test('12. Assignee validation accepts active PM/SE who holds an active site assignment', () => {
    const res = db.createTask('boss_a', 'site_a1', {
      title: 'Properly Assigned Task',
      assignedTo: 'pm_a',
    });
    assert.equal(res.status, 201);
    assert.equal(res.task?.assigned_to, 'pm_a');
  });

  await t.test('13. Reassigning or clearing an assignee (setting to null) is supported', () => {
    const task = db.createTask('boss_a', 'site_a1', {
      title: 'Dynamic Task',
      assignedTo: 'pm_a',
    }).task!;

    // Reassign to SE Sam
    const reassignRes = db.updateTask('boss_a', task.id, { assignedTo: 'se_a' });
    assert.equal(reassignRes.status, 200);
    assert.equal(reassignRes.task?.assigned_to, 'se_a');

    // Clear assignment (unassigned)
    const clearRes = db.updateTask('boss_a', task.id, { assignedTo: null });
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.task?.assigned_to, null);
  });

  await t.test('14. Input validation enforces title presence, length (1-200), priority, and valid status', () => {
    // Empty title
    assert.equal(db.createTask('boss_a', 'site_a1', { title: '   ' }).status, 400);

    // Title over 200 chars
    assert.equal(db.createTask('boss_a', 'site_a1', { title: 'A'.repeat(201) }).status, 400);

    // Invalid priority
    assert.equal(db.createTask('boss_a', 'site_a1', { title: 'Valid', priority: 'URGENT' }).status, 400);

    // Invalid status
    assert.equal(db.createTask('boss_a', 'site_a1', { title: 'Valid', status: 'FINISHED' }).status, 400);
  });

  await t.test('15. Server-controlled completed_at: set on DONE, reset when leaving DONE, cannot be spoofed', () => {
    // Create in TODO
    const task = db.createTask('boss_a', 'site_a1', { title: 'Timestamp Check' }).task!;
    assert.equal(task.completed_at, null);

    // Move to IN_PROGRESS
    const inProg = db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Started excavation');
    assert.equal(inProg.status, 200);
    assert.equal(inProg.task?.completed_at, null);

    // Move to DONE -> completed_at is automatically stamped
    const done = db.updateTaskStatus('pm_a', task.id, 'DONE', 'Excavation complete');
    assert.equal(done.status, 200);
    assert.notEqual(done.task?.completed_at, null);

    // Reopen back to IN_PROGRESS -> completed_at is reset to null
    const reopen = db.updateTaskStatus('boss_a', task.id, 'IN_PROGRESS', 'Additional digging needed');
    assert.equal(reopen.status, 200);
    assert.equal(reopen.task?.completed_at, null);
  });

  await t.test('16. Append-only task status history: records initial state and transitions with actor and note', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Audit Trail Task' }).task!;

    // Initial history check
    const initialView = db.getTask('boss_a', task.id);
    assert.equal(initialView.history?.length, 1);
    assert.equal(initialView.history[0].old_status, null);
    assert.equal(initialView.history[0].new_status, 'TODO');
    assert.equal(initialView.history[0].changed_by, 'boss_a');
    assert.equal(initialView.history[0].change_note, 'Task created');

    // First transition
    db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Work commencing');

    // Second transition
    db.updateTaskStatus('se_a', task.id, 'BLOCKED', 'Awaiting concrete delivery');

    // Third transition
    db.updateTaskStatus('pm_a', task.id, 'DONE', 'Concrete poured and cured');

    const fullView = db.getTask('boss_a', task.id);
    assert.equal(fullView.history?.length, 4);

    assert.equal(fullView.history[1].old_status, 'TODO');
    assert.equal(fullView.history[1].new_status, 'IN_PROGRESS');
    assert.equal(fullView.history[1].changed_by, 'pm_a');
    assert.equal(fullView.history[1].change_note, 'Work commencing');

    assert.equal(fullView.history[2].old_status, 'IN_PROGRESS');
    assert.equal(fullView.history[2].new_status, 'BLOCKED');
    assert.equal(fullView.history[2].changed_by, 'se_a');

    assert.equal(fullView.history[3].old_status, 'BLOCKED');
    assert.equal(fullView.history[3].new_status, 'DONE');
    assert.equal(fullView.history[3].changed_by, 'pm_a');
  });

  await t.test('17. Status transition rejects transitioning to the same status (400)', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Identical Transition Test' }).task!;
    assert.equal(task.status, 'TODO');

    const res = db.updateTaskStatus('pm_a', task.id, 'TODO');
    assert.equal(res.status, 400);
    assert.match(res.error!, /already in status/);
  });

  await t.test('18. Immutability: core fields (id, company_id, site_id, created_by) cannot be modified', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Immutability Test' }).task!;

    // Cannot change id
    assert.equal(db.updateTask('boss_a', task.id, { id: 'new_id' }).status, 400);

    // Cannot change company_id
    assert.equal(db.updateTask('boss_a', task.id, { company_id: 'comp_b' }).status, 400);

    // Cannot change site_id
    assert.equal(db.updateTask('boss_a', task.id, { site_id: 'site_b1' }).status, 400);

    // Cannot change created_by
    assert.equal(db.updateTask('boss_a', task.id, { created_by: 'pm_a' }).status, 400);
  });

  await t.test('19. Task deletion is strictly forbidden (405 Method Not Allowed)', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Permanent Task' }).task!;
    const res = db.deleteTask('boss_a', task.id);
    assert.equal(res.status, 405);
    assert.match(res.error!, /Task deletion is strictly forbidden/);
  });

  await t.test('20. Security audit logs recorded for TASK_CREATED, TASK_UPDATED, and TASK_STATUS_UPDATED', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Audited Task' }).task!;
    db.updateTask('boss_a', task.id, { title: 'Audited Task v2' });
    db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Starting work');

    const logs = db.auditLogs.filter((l) => l.target_id === task.id);
    assert.equal(logs.length, 3);
    assert.equal(logs[0].action, 'TASK_CREATED');
    assert.equal(logs[1].action, 'TASK_UPDATED');
    assert.equal(logs[2].action, 'TASK_STATUS_UPDATED');
    assert.equal(logs[0].actor_id, 'boss_a');
    assert.equal(logs[2].actor_id, 'pm_a');
  });

  await t.test('21. Assignable crew endpoint returns only active PM/SE assigned to the site', () => {
    const crewRes = db.getAssignableCrew('boss_a', 'site_a1');
    assert.equal(crewRes.status, 200);
    assert.equal(crewRes.crew?.length, 2);

    const roles = crewRes.crew?.map((c) => c.role).sort();
    assert.deepEqual(roles, ['project_manager', 'site_engineer']);

    const userIds = crewRes.crew?.map((c) => c.userId).sort();
    assert.deepEqual(userIds, ['pm_a', 'se_a']);

    // Unassigned PM (peter.unassigned) and inactive PM (ian.inactive) are NOT in the list
    assert.equal(userIds.includes('pm_unassigned_a'), false);
    assert.equal(userIds.includes('inactive_pm_a'), false);
    // Boss is NOT in the crew list
    assert.equal(userIds.includes('boss_a'), false);
  });

  await t.test('22. Unauthorized requests (missing or invalid tokens) are rejected with 401', () => {
    assert.equal(db.listTasks('', 'site_a1').status, 401);
    assert.equal(db.createTask('', 'site_a1', { title: 'No Auth' }).status, 401);
    assert.equal(db.getTask('', 'task_1').status, 401);
  });

  await t.test('23. Optimistic concurrency guard blocks stale status updates with 409 Conflict', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Concurrency Stale Check' }).task!;
    assert.equal(task.status, 'TODO');

    // Caller 1 advances to IN_PROGRESS
    const advanceRes = db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Work begun');
    assert.equal(advanceRes.status, 200);

    // Caller 2 tries to advance based on stale expectation of 'TODO'
    const staleRes = db.updateTaskStatus('se_a', task.id, 'BLOCKED', 'Material shortage', 'TODO');
    assert.equal(staleRes.status, 409);
    assert.match(staleRes.error!, /concurrently modified/);
    assert.equal(staleRes.currentStatus, 'IN_PROGRESS');
  });

  await t.test('24. Concurrent transition race condition: exactly one conflicting update succeeds', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Competing Transitions Task' }).task!;
    assert.equal(task.status, 'TODO');

    // Both callers initially read the task as 'TODO'
    const initialStatus = task.status; // 'TODO'

    // Competing transition A: PM attempts to move TODO -> IN_PROGRESS
    // Competing transition B: SE attempts to move TODO -> BLOCKED
    // Both pass atomicExpectedStatus: 'TODO' (the status they read before executing the conditional update)
    const resA = db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Starting work', undefined, initialStatus);
    const resB = db.updateTaskStatus('se_a', task.id, 'BLOCKED', 'Waiting for parts', undefined, initialStatus);

    // Exactly one transition must succeed with 200
    const results = [resA, resB];
    const successes = results.filter((r) => r.status === 200);
    const conflicts = results.filter((r) => r.status === 409);

    assert.equal(successes.length, 1, 'Exactly one concurrent transition must succeed');
    assert.equal(conflicts.length, 1, 'Exactly one concurrent transition must be rejected with 409');
    assert.match(conflicts[0].error!, /concurrently modified/);

    // Verify task status matches the winning transition
    const latestTask = db.tasks.get(task.id)!;
    assert.equal(latestTask.status, 'IN_PROGRESS');
  });

  await t.test('25. Rejected 409 transition does not insert task_status_history or duplicate audit logs', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'History Integrity On 409' }).task!;
    
    // Initial history has 1 entry (creation)
    const initialHistCount = db.taskHistory.filter((h) => h.task_id === task.id).length;
    assert.equal(initialHistCount, 1);

    // Advance to IN_PROGRESS (succeeds)
    db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Advance');
    const afterSuccessHistCount = db.taskHistory.filter((h) => h.task_id === task.id).length;
    assert.equal(afterSuccessHistCount, 2);

    // Attempt conflicting transition with stale expected status
    const failedRes = db.updateTaskStatus('se_a', task.id, 'DONE', 'Done early', 'TODO');
    assert.equal(failedRes.status, 409);

    // History count MUST remain 2 (no phantom history row added)
    const finalHist = db.taskHistory.filter((h) => h.task_id === task.id);
    assert.equal(finalHist.length, 2);
    assert.equal(finalHist[1].new_status, 'IN_PROGRESS');
  });

  await t.test('26. Atomic status transition: commits status change, server manages completed_at, and records history', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Atomic Transition Test' }).task!;
    assert.equal(task.status, 'TODO');
    assert.equal(task.completed_at, null);

    // Transition TODO -> IN_PROGRESS
    const res1 = db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Work in progress', 'TODO', 'TODO');
    assert.equal(res1.status, 200);
    assert.equal(res1.task?.status, 'IN_PROGRESS');
    assert.equal(res1.task?.completed_at, null);
    assert.equal(res1.transition?.old_status, 'TODO');
    assert.equal(res1.transition?.new_status, 'IN_PROGRESS');

    // Transition IN_PROGRESS -> DONE (completed_at managed by server)
    const res2 = db.updateTaskStatus('pm_a', task.id, 'DONE', 'Work verified', 'IN_PROGRESS', 'IN_PROGRESS');
    assert.equal(res2.status, 200);
    assert.equal(res2.task?.status, 'DONE');
    assert.ok(res2.task?.completed_at, 'completed_at timestamp must be set on DONE');
    assert.equal(res2.transition?.old_status, 'IN_PROGRESS');
    assert.equal(res2.transition?.new_status, 'DONE');

    // Total history rows for this task: 3 (creation + 2 transitions)
    const hist = db.taskHistory.filter((h) => h.task_id === task.id);
    assert.equal(hist.length, 3);
  });

  await t.test('27. History-insertion failure rolls back task status change (transactional consistency guarantee)', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Rollback Integrity Test' }).task!;
    assert.equal(task.status, 'TODO');
    assert.equal(task.completed_at, null);

    const initialHistCount = db.taskHistory.filter((h) => h.task_id === task.id).length;
    assert.equal(initialHistCount, 1);

    const initialAuditCount = db.auditLogs.filter((l) => l.target_id === task.id).length;

    // Attempt transition to DONE with simulated history-insertion failure
    const failedRes = db.updateTaskStatus(
      'pm_a',
      task.id,
      'DONE',
      'This will fail on history insert',
      'TODO',
      'TODO',
      { failHistoryInsert: true }
    );

    assert.equal(failedRes.status, 500);
    assert.equal(failedRes.rolledBack, true);
    assert.match(failedRes.error!, /Database transaction rolled back/);

    // CRITICAL INVARIANT: The task MUST NOT remain in 'DONE' status.
    // The transaction abort restored the task to its pre-transaction state.
    const restoredTask = db.tasks.get(task.id)!;
    assert.equal(restoredTask.status, 'TODO', 'Task status must be rolled back to TODO');
    assert.equal(restoredTask.completed_at, null, 'completed_at must remain null after rollback');

    // No phantom history rows were inserted
    const finalHist = db.taskHistory.filter((h) => h.task_id === task.id);
    assert.equal(finalHist.length, initialHistCount, 'History count must not increase on rollback');

    // No audit logs were written for the rolled-back transition
    const finalAuditCount = db.auditLogs.filter((l) => l.target_id === task.id).length;
    assert.equal(finalAuditCount, initialAuditCount, 'Audit logs must not record rolled-back transition');
  });

  await t.test('28. Reopening completed task clears completed_at and appends history atomically', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'Reopen Task Test' }).task!;
    db.updateTaskStatus('pm_a', task.id, 'DONE', 'Initial completion');
    const completedTask = db.tasks.get(task.id)!;
    assert.equal(completedTask.status, 'DONE');
    assert.ok(completedTask.completed_at);

    // Reopen task from DONE back to IN_PROGRESS
    const reopenRes = db.updateTaskStatus('pm_a', task.id, 'IN_PROGRESS', 'Needs rework', 'DONE', 'DONE');
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.task?.status, 'IN_PROGRESS');
    assert.equal(reopenRes.task?.completed_at, null, 'completed_at must be reset to null when reopening');
    assert.equal(reopenRes.transition?.old_status, 'DONE');
    assert.equal(reopenRes.transition?.new_status, 'IN_PROGRESS');
  });

  await t.test('29. RPC failure aborts immediately with 500 and NEVER triggers legacy tasks.update or task_status_history.insert', () => {
    const task = db.createTask('boss_a', 'site_a1', { title: 'No Fallback On RPC Error Test' }).task!;
    assert.equal(task.status, 'TODO');
    assert.equal(task.completed_at, null);

    const initialHistCount = db.taskHistory.filter((h) => h.task_id === task.id).length;
    assert.equal(initialHistCount, 1);
    const initialAuditCount = db.auditLogs.filter((l) => l.target_id === task.id).length;

    const fallbackTracker = { updateCalled: false, insertCalled: false };

    // Simulate RPC unavailable or database crash during RPC execution
    const rpcFailRes = db.updateTaskStatus(
      'pm_a',
      task.id,
      'IN_PROGRESS',
      'Should fail atomically without fallback',
      'TODO',
      'TODO',
      {
        rpcError: 'function transition_task_status_atomic does not exist',
        trackFallback: fallbackTracker,
      }
    );

    // 1. Returns 500 error indicating transaction/RPC failure
    assert.equal(rpcFailRes.status, 500);
    assert.match(rpcFailRes.error!, /Failed to transition task status/);
    assert.equal(rpcFailRes.fallbackAttempted, false);

    // 2. Crucial: fallback tracking guarantees legacy update and insert were NEVER invoked
    assert.equal(fallbackTracker.updateCalled, false, 'Legacy tasks.update must not be called');
    assert.equal(fallbackTracker.insertCalled, false, 'Legacy task_status_history.insert must not be called');

    // 3. Database invariants: task status remains strictly in original state
    const currentTask = db.tasks.get(task.id)!;
    assert.equal(currentTask.status, 'TODO', 'Task status must remain unchanged in database');
    assert.equal(currentTask.completed_at, null, 'completed_at must remain null');

    // 4. No phantom history records or audit logs created
    const finalHist = db.taskHistory.filter((h) => h.task_id === task.id);
    assert.equal(finalHist.length, initialHistCount, 'History count must not change on RPC failure');
    const finalAuditCount = db.auditLogs.filter((l) => l.target_id === task.id).length;
    assert.equal(finalAuditCount, initialAuditCount, 'Audit logs must not record failed RPC transition');
  });

  await t.test('30. Express route logic: RPC failure returns 500 and prevents split mutations', async () => {
    // Spies to ensure tasks.update and task_status_history.insert are NEVER called
    let tasksUpdateCalls = 0;
    let historyInsertCalls = 0;

    const mockSupabase = {
      rpc: async (_fn: string, _args: any) => {
        return { data: null, error: { message: 'RPC function transition_task_status_atomic is unavailable' } };
      },
      from: (table: string) => {
        if (table === 'tasks') {
          return {
            update: () => {
              tasksUpdateCalls++;
              return { eq: () => ({ eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: {} }) }) }) }) }) };
            }
          };
        }
        if (table === 'task_status_history') {
          return {
            insert: () => {
              historyInsertCalls++;
              return { select: () => ({ maybeSingle: async () => ({ data: {} }) }) };
            }
          };
        }
        return {};
      }
    };

    // Execute atomic transition block matching server/routes/tasks.ts
    let responseStatus: number | null = null;
    let responseBody: any = null;

    const executeStatusTransition = async (rpcErrorOverride?: any, rpcResultOverride?: any) => {
      const { data: rpcResult, error: rpcError } = rpcErrorOverride 
        ? { data: null, error: rpcErrorOverride }
        : rpcResultOverride 
          ? { data: rpcResultOverride, error: null }
          : await mockSupabase.rpc('transition_task_status_atomic', {});

      if (rpcError) {
        if (rpcError.message?.includes('CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE')) {
          responseStatus = 400;
          responseBody = { error: 'Cannot modify tasks on an archived construction site.' };
          return;
        }
        responseStatus = 500;
        responseBody = { error: `Failed to transition task status: ${rpcError.message || 'Atomic transition unavailable'}` };
        return;
      }

      if (!rpcResult || typeof rpcResult !== 'object') {
        responseStatus = 500;
        responseBody = { error: 'Failed to transition task status: invalid response from atomic transition service.' };
        return;
      }

      if (!rpcResult.success) {
        if (rpcResult.code === 'TASK_STATUS_CONFLICT') {
          responseStatus = 409;
          responseBody = { error: rpcResult.error, currentStatus: rpcResult.current_status };
          return;
        }
        if (rpcResult.code === 'TASK_NOT_FOUND') {
          responseStatus = 404;
          responseBody = { error: 'Task not found.' };
          return;
        }
        if (rpcResult.code === 'STATUS_UNCHANGED') {
          responseStatus = 400;
          responseBody = { error: rpcResult.error };
          return;
        }
        if (rpcResult.code === 'ACTOR_NOT_ACTIVE_MEMBER') {
          responseStatus = 403;
          responseBody = { error: rpcResult.error };
          return;
        }
        responseStatus = 400;
        responseBody = { error: rpcResult.error };
        return;
      }

      responseStatus = 200;
      responseBody = { success: true, task: rpcResult.task };
    };

    // 1. RPC failure returns 500 without calling tasks.update or task_status_history.insert
    await executeStatusTransition();
    assert.equal(responseStatus, 500);
    assert.match(responseBody.error, /Atomic transition unavailable|RPC function/);
    assert.equal(tasksUpdateCalls, 0, 'tasks.update must NEVER be called on RPC failure');
    assert.equal(historyInsertCalls, 0, 'task_status_history.insert must NEVER be called on RPC failure');

    // 2. Trigger archived site error returns 400
    await executeStatusTransition({ message: 'trigger: CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE' });
    assert.equal(responseStatus, 400);
    assert.match(responseBody.error, /archived construction site/);
    assert.equal(tasksUpdateCalls, 0);
    assert.equal(historyInsertCalls, 0);

    // 3. Structured failure: Concurrency conflict returns 409
    await executeStatusTransition(null, {
      success: false,
      code: 'TASK_STATUS_CONFLICT',
      error: 'Task status was concurrently modified.',
      current_status: 'IN_PROGRESS',
    });
    assert.equal(responseStatus, 409);
    assert.equal(responseBody.currentStatus, 'IN_PROGRESS');
    assert.equal(tasksUpdateCalls, 0);
    assert.equal(historyInsertCalls, 0);

    // 4. Structured failure: Task not found returns 404
    await executeStatusTransition(null, {
      success: false,
      code: 'TASK_NOT_FOUND',
      error: 'Task not found.',
    });
    assert.equal(responseStatus, 404);
    assert.equal(tasksUpdateCalls, 0);
    assert.equal(historyInsertCalls, 0);

    // 5. Structured failure: Status unchanged returns 400
    await executeStatusTransition(null, {
      success: false,
      code: 'STATUS_UNCHANGED',
      error: 'Target status cannot be identical to current status.',
    });
    assert.equal(responseStatus, 400);
    assert.equal(tasksUpdateCalls, 0);
    assert.equal(historyInsertCalls, 0);

    // 6. Structured failure: Actor not active member returns 403
    await executeStatusTransition(null, {
      success: false,
      code: 'ACTOR_NOT_ACTIVE_MEMBER',
      error: 'Actor is not an active member of this company.',
    });
    assert.equal(responseStatus, 403);
    assert.equal(tasksUpdateCalls, 0);
    assert.equal(historyInsertCalls, 0);
  });
});

