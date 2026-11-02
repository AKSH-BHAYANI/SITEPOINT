/**
 * SITEPOINT 2.0 — Task Management API & R2 Evidence Storage Route Handler (Hono)
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { verifyActiveSession, verifyCallerSiteAccess, writeAuditLog } from '../lib/auth-middleware.ts';
import { putEvidenceObject, getEvidenceObject, deleteEvidenceObject, validateImageBuffer } from '../lib/r2.ts';
import { dispatchNotifications, getSiteProjectManagers } from '../lib/notificationService.ts';
import { Task, TaskStatus, TaskPriority, TaskStatusHistory, AssignableCrewMember } from '../../src/types/task.ts';

export const tasksRoute = new Hono<AppEnv>();

const VALID_PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH'];
const VALID_STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];

function mapTaskRow(
  row: any,
  assigneeProfile?: { fullName?: string; loginIdentifier?: string },
  assigneeRole?: 'project_manager' | 'site_engineer',
  creatorProfile?: { fullName?: string; loginIdentifier?: string },
  site?: { name?: string; code?: string }
): Task {
  return {
    id: row.id,
    companyId: row.company_id,
    siteId: row.site_id,
    title: row.title,
    description: row.description ?? null,
    status: row.status as TaskStatus,
    priority: row.priority as TaskPriority,
    assignedTo: row.assigned_to ?? null,
    dueDate: row.due_date ? String(row.due_date).split('T')[0] : null,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at ?? null,
    completionEvidencePath: row.completion_evidence_path ?? null,
    assigneeName: assigneeProfile?.fullName,
    assigneeLoginIdentifier: assigneeProfile?.loginIdentifier,
    assigneeRole,
    creatorName: creatorProfile?.fullName,
    creatorLoginIdentifier: creatorProfile?.loginIdentifier,
    siteName: site?.name,
    siteCode: site?.code,
  };
}

function mapHistoryRow(
  row: any,
  changerProfile?: { fullName?: string; loginIdentifier?: string }
): TaskStatusHistory {
  return {
    id: row.id,
    companyId: row.company_id,
    siteId: row.site_id,
    taskId: row.task_id,
    oldStatus: row.old_status as TaskStatus | null,
    newStatus: row.new_status as TaskStatus,
    changedBy: row.changed_by,
    changedAt: row.changed_at,
    changeNote: row.change_note ?? null,
    evidencePath: row.evidence_path ?? null,
    evidenceMetadata: row.evidence_metadata ?? null,
    changerName: changerProfile?.fullName,
    changerLoginIdentifier: changerProfile?.loginIdentifier,
  };
}

async function hydrateTasks(serverSupabase: any, tasks: any[]): Promise<Task[]> {
  if (!tasks || tasks.length === 0) return [];

  const userIds = new Set<string>();
  const siteIds = new Set<string>();

  tasks.forEach((t) => {
    if (t.assigned_to) userIds.add(t.assigned_to);
    if (t.created_by) userIds.add(t.created_by);
    if (t.site_id) siteIds.add(t.site_id);
  });

  const profileMap = new Map<string, { fullName: string; loginIdentifier: string }>();
  if (userIds.size > 0) {
    const { data: profiles } = await serverSupabase
      .from('user_profiles')
      .select('id, full_name, login_identifier')
      .in('id', Array.from(userIds));

    (profiles || []).forEach((p: any) => {
      profileMap.set(p.id, { fullName: p.full_name, loginIdentifier: p.login_identifier });
    });
  }

  const roleMap = new Map<string, 'project_manager' | 'site_engineer'>();
  if (userIds.size > 0) {
    const { data: members } = await serverSupabase
      .from('company_members')
      .select('user_id, role')
      .in('user_id', Array.from(userIds));

    (members || []).forEach((m: any) => {
      if (m.role === 'project_manager' || m.role === 'site_engineer') {
        roleMap.set(m.user_id, m.role);
      }
    });
  }

  const siteMap = new Map<string, { name: string; code: string }>();
  if (siteIds.size > 0) {
    const { data: sites } = await serverSupabase
      .from('sites')
      .select('id, name, code')
      .in('id', Array.from(siteIds));

    (sites || []).forEach((s: any) => {
      siteMap.set(s.id, { name: s.name, code: s.code });
    });
  }

  return tasks.map((t) =>
    mapTaskRow(
      t,
      t.assigned_to ? profileMap.get(t.assigned_to) : undefined,
      t.assigned_to ? roleMap.get(t.assigned_to) : undefined,
      t.created_by ? profileMap.get(t.created_by) : undefined,
      t.site_id ? siteMap.get(t.site_id) : undefined
    )
  );
}

async function validateAssigneeEligibility(
  serverSupabase: any,
  companyId: string,
  siteId: string,
  assigneeId: string
): Promise<{ valid: boolean; error?: string }> {
  const { data: member, error: memberError } = await serverSupabase
    .from('company_members')
    .select('user_id, role, status')
    .eq('company_id', companyId)
    .eq('user_id', assigneeId)
    .eq('status', 'active')
    .maybeSingle();

  if (memberError || !member) {
    return { valid: false, error: 'Assignee must be an active company member.' };
  }

  if (member.role !== 'project_manager' && member.role !== 'site_engineer') {
    return { valid: false, error: 'Assignee must be a Project Manager or Site Engineer (Company Boss cannot be assigned as crew).' };
  }

  const { data: assignment, error: assignError } = await serverSupabase
    .from('site_assignments')
    .select('id')
    .eq('company_id', companyId)
    .eq('site_id', siteId)
    .eq('user_id', assigneeId)
    .eq('status', 'active')
    .maybeSingle();

  if (assignError || !assignment) {
    return { valid: false, error: 'Assignee must be actively assigned to this construction site.' };
  }

  return { valid: true };
}

/**
 * GET /api/sites/:siteId/assignable-crew
 * GET /api/tasks/site/:siteId/assignable-crew
 */
const getAssignableCrewHandler = async (c: any) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.param('siteId');

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode);
    }

    const { data: assignments, error: assignError } = await serverSupabase
      .from('site_assignments')
      .select('user_id, assigned_role, created_at')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('status', 'active');

    if (assignError) {
      return c.json({ error: `Failed to fetch site crew: ${assignError.message}` }, 500);
    }

    const assignedUsers = assignments || [];
    if (assignedUsers.length === 0) {
      return c.json({ success: true, crew: [] }, 200);
    }

    const userIds = assignedUsers.map((a: any) => a.user_id);

    const { data: members, error: memberError } = await serverSupabase
      .from('company_members')
      .select('user_id, role')
      .eq('company_id', companyId)
      .in('user_id', userIds)
      .eq('status', 'active')
      .in('role', ['project_manager', 'site_engineer']);

    if (memberError) {
      return c.json({ error: `Failed to verify member roles: ${memberError.message}` }, 500);
    }

    const activeMemberIds = new Set((members || []).map((m: any) => m.user_id));

    const { data: profiles, error: profileError } = await serverSupabase
      .from('user_profiles')
      .select('id, full_name, login_identifier')
      .in('id', Array.from(activeMemberIds));

    if (profileError) {
      return c.json({ error: `Failed to fetch user profiles: ${profileError.message}` }, 500);
    }

    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
    const assignmentMap = new Map(assignedUsers.map((a: any) => [a.user_id, a]));

    const crew: AssignableCrewMember[] = [];
    (members || []).forEach((m: any) => {
      const prof = profileMap.get(m.user_id) as any;
      const assign = assignmentMap.get(m.user_id) as any;
      if (prof) {
        crew.push({
          userId: m.user_id,
          fullName: prof.full_name,
          loginIdentifier: prof.login_identifier,
          role: m.role as 'project_manager' | 'site_engineer',
          assignedAt: assign?.created_at,
        });
      }
    });

    return c.json({ success: true, crew }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
};

tasksRoute.get('/sites/:siteId/assignable-crew', getAssignableCrewHandler);
tasksRoute.get('/tasks/site/:siteId/assignable-crew', getAssignableCrewHandler);

/**
 * Helper to create task
 */
async function handleCreateTaskHono(c: any, targetSiteId: string) {
  const auth = await verifyActiveSession(c);
  if (!auth.success) {
    return c.json({ error: auth.error }, auth.status);
  }

  const { user, companyId, role, serverSupabase } = auth;

  const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, targetSiteId);
  if (!access.hasAccess) {
    return c.json({ error: access.error }, access.statusCode);
  }

  if (access.site.status === 'archived') {
    return c.json({ error: 'Cannot create tasks on an archived construction site.' }, 400);
  }

  const body = await c.req.json().catch(() => ({}));
  const { title, description, priority, status, assignedTo, dueDate } = body;

  if (!title || typeof title !== 'string' || title.trim().length === 0) {
    return c.json({ error: 'Task title is required.' }, 400);
  }
  const trimmedTitle = title.trim();
  if (trimmedTitle.length > 200) {
    return c.json({ error: 'Task title cannot exceed 200 characters.' }, 400);
  }

  const taskPriority: TaskPriority = priority ? String(priority).toUpperCase() as TaskPriority : 'MEDIUM';
  if (!VALID_PRIORITIES.includes(taskPriority)) {
    return c.json({ error: `Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}.` }, 400);
  }

  const taskStatus: TaskStatus = status ? String(status).toUpperCase() as TaskStatus : 'TODO';
  if (!VALID_STATUSES.includes(taskStatus)) {
    return c.json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}.` }, 400);
  }

  let validAssignedTo: string | null = null;
  if (assignedTo && typeof assignedTo === 'string' && assignedTo.trim().length > 0) {
    validAssignedTo = assignedTo.trim();
    const eligibility = await validateAssigneeEligibility(serverSupabase, companyId, targetSiteId, validAssignedTo);
    if (!eligibility.valid) {
      return c.json({ error: eligibility.error }, 400);
    }
  }

  let validDueDate: string | null = null;
  if (dueDate && typeof dueDate === 'string' && dueDate.trim().length > 0) {
    const parsedDate = new Date(dueDate.trim());
    if (isNaN(parsedDate.getTime())) {
      return c.json({ error: 'Invalid due date format. Expected YYYY-MM-DD.' }, 400);
    }
    validDueDate = parsedDate.toISOString().split('T')[0];
  }

  const completedAt = taskStatus === 'DONE' ? new Date().toISOString() : null;

  const { data: newTask, error: insertError } = await serverSupabase
    .from('tasks')
    .insert({
      company_id: companyId,
      site_id: targetSiteId,
      title: trimmedTitle,
      description: description ? String(description).trim().slice(0, 2000) : null,
      priority: taskPriority,
      status: taskStatus,
      assigned_to: validAssignedTo,
      due_date: validDueDate,
      created_by: user.id,
      completed_at: completedAt,
    })
    .select('*')
    .single();

  if (insertError || !newTask) {
    return c.json({ error: `Failed to create task: ${insertError?.message || 'Database error'}` }, 500);
  }

  // Insert initial task status history record
  await serverSupabase
    .from('task_status_history')
    .insert({
      company_id: companyId,
      site_id: targetSiteId,
      task_id: newTask.id,
      old_status: null,
      new_status: taskStatus,
      changed_by: user.id,
      change_note: 'Initial task creation',
    });

  await writeAuditLog(
    serverSupabase,
    companyId,
    user.id,
    'TASK_CREATED',
    newTask.id,
    {
      site_id: targetSiteId,
      title: trimmedTitle,
      priority: taskPriority,
      status: taskStatus,
      assigned_to: validAssignedTo,
    },
    c
  );

  const [hydratedTask] = await hydrateTasks(serverSupabase, [newTask]);

  return c.json({
    success: true,
    message: 'Task created successfully.',
    task: hydratedTask,
  }, 201);
}

tasksRoute.post('/sites/:siteId/tasks', async (c) => {
  return handleCreateTaskHono(c, c.req.param('siteId'));
});

tasksRoute.post('/tasks', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const siteId = body?.siteId;
  if (!siteId || typeof siteId !== 'string') {
    return c.json({ error: 'siteId is required in request body.' }, 400);
  }
  return handleCreateTaskHono(c, siteId.trim());
});

/**
 * Helper to list tasks
 */
async function handleListTasksHono(c: any, explicitSiteId?: string) {
  const auth = await verifyActiveSession(c);
  if (!auth.success) {
    return c.json({ error: auth.error }, auth.status);
  }

  const { user, companyId, role, serverSupabase } = auth;
  const siteId = explicitSiteId || c.req.query('siteId');
  const statusParam = c.req.query('status');
  const priorityParam = c.req.query('priority');
  const assignedToParam = c.req.query('assignedTo');

  let query = serverSupabase
    .from('tasks')
    .select('*')
    .eq('company_id', companyId);

  if (siteId) {
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode);
    }
    query = query.eq('site_id', siteId);
  } else if (role !== 'boss') {
    const { data: assignments } = await serverSupabase
      .from('site_assignments')
      .select('site_id')
      .eq('company_id', companyId)
      .eq('user_id', user.id)
      .eq('status', 'active');

    const activeSiteIds = (assignments || []).map((a: any) => a.site_id);
    if (activeSiteIds.length === 0) {
      return c.json({ success: true, tasks: [] }, 200);
    }
    query = query.in('site_id', activeSiteIds);
  }

  if (statusParam) {
    query = query.eq('status', String(statusParam).toUpperCase());
  }

  if (priorityParam) {
    query = query.eq('priority', String(priorityParam).toUpperCase());
  }

  if (assignedToParam) {
    query = query.eq('assigned_to', assignedToParam);
  }

  const { data: tasks, error: queryError } = await query.order('created_at', { ascending: false });

  if (queryError) {
    return c.json({ error: `Failed to fetch tasks: ${queryError.message}` }, 500);
  }

  const hydrated = await hydrateTasks(serverSupabase, tasks || []);

  return c.json({
    success: true,
    tasks: hydrated,
  }, 200);
}

tasksRoute.get('/sites/:siteId/tasks', async (c) => {
  return handleListTasksHono(c, c.req.param('siteId'));
});

tasksRoute.get('/tasks', async (c) => {
  return handleListTasksHono(c);
});

/**
 * GET /api/tasks/:taskId
 */
tasksRoute.get('/tasks/:taskId', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const taskId = c.req.param('taskId');

    const { data: task, error: taskError } = await serverSupabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !task) {
      return c.json({ error: 'Task not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, task.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode);
    }

    const { data: history, error: historyError } = await serverSupabase
      .from('task_status_history')
      .select('*')
      .eq('task_id', taskId)
      .eq('company_id', companyId)
      .order('changed_at', { ascending: false });

    if (historyError) {
      return c.json({ error: `Failed to fetch task history: ${historyError.message}` }, 500);
    }

    const [hydratedTask] = await hydrateTasks(serverSupabase, [task]);

    const changerIds = new Set<string>();
    (history || []).forEach((h: any) => {
      if (h.changed_by) changerIds.add(h.changed_by);
    });

    const changerMap = new Map<string, { fullName: string; loginIdentifier: string }>();
    if (changerIds.size > 0) {
      const { data: changers } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name, login_identifier')
        .in('id', Array.from(changerIds));

      (changers || []).forEach((ch: any) => {
        changerMap.set(ch.id, { fullName: ch.full_name, loginIdentifier: ch.login_identifier });
      });
    }

    const hydratedHistory = (history || []).map((h: any) =>
      mapHistoryRow(h, changerMap.get(h.changed_by))
    );

    return c.json({
      success: true,
      task: hydratedTask,
      history: hydratedHistory,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/tasks/:taskId
 */
tasksRoute.patch('/tasks/:taskId', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const taskId = c.req.param('taskId');

    const { data: existingTask, error: taskError } = await serverSupabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !existingTask) {
      return c.json({ error: 'Task not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existingTask.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode);
    }

    if (access.site.status === 'archived') {
      return c.json({ error: 'Cannot modify tasks on an archived construction site.' }, 400);
    }

    const body = await c.req.json().catch(() => ({}));
    const { title, description, priority, assignedTo, dueDate, id, company_id, site_id, created_by, status } = body;

    if (id !== undefined || company_id !== undefined || site_id !== undefined || created_by !== undefined) {
      return c.json({ error: 'Task ID, company, site, and creator are immutable.' }, 400);
    }

    if (status !== undefined) {
      return c.json({ error: 'Status updates must use the dedicated PATCH /api/tasks/:taskId/status endpoint.' }, 400);
    }

    const updatePayload: Record<string, any> = {};

    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim().length === 0) {
        return c.json({ error: 'Task title cannot be empty.' }, 400);
      }
      const trimmed = title.trim();
      if (trimmed.length > 200) {
        return c.json({ error: 'Task title cannot exceed 200 characters.' }, 400);
      }
      updatePayload.title = trimmed;
    }

    if (description !== undefined) {
      updatePayload.description = description ? String(description).trim().slice(0, 2000) : null;
    }

    if (priority !== undefined) {
      const upperPriority = String(priority).toUpperCase() as TaskPriority;
      if (!VALID_PRIORITIES.includes(upperPriority)) {
        return c.json({ error: `Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}.` }, 400);
      }
      updatePayload.priority = upperPriority;
    }

    if (assignedTo !== undefined) {
      if (assignedTo === null || String(assignedTo).trim() === '') {
        updatePayload.assigned_to = null;
      } else {
        const cleanAssignedTo = String(assignedTo).trim();
        const eligibility = await validateAssigneeEligibility(serverSupabase, companyId, existingTask.site_id, cleanAssignedTo);
        if (!eligibility.valid) {
          return c.json({ error: eligibility.error }, 400);
        }
        updatePayload.assigned_to = cleanAssignedTo;
      }
    }

    if (dueDate !== undefined) {
      if (dueDate === null || String(dueDate).trim() === '') {
        updatePayload.due_date = null;
      } else {
        const parsedDate = new Date(String(dueDate).trim());
        if (isNaN(parsedDate.getTime())) {
          return c.json({ error: 'Invalid due date format. Expected YYYY-MM-DD.' }, 400);
        }
        updatePayload.due_date = parsedDate.toISOString().split('T')[0];
      }
    }

    if (Object.keys(updatePayload).length === 0) {
      return c.json({ error: 'No valid fields provided for update.' }, 400);
    }

    const { data: updatedTask, error: updateError } = await serverSupabase
      .from('tasks')
      .update(updatePayload)
      .eq('id', taskId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !updatedTask) {
      return c.json({ error: `Failed to update task: ${updateError?.message || 'Database error'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'TASK_UPDATED',
      taskId,
      { updated_fields: Object.keys(updatePayload) },
      c
    );

    const [hydrated] = await hydrateTasks(serverSupabase, [updatedTask]);

    return c.json({ success: true, task: hydrated }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/tasks/:taskId/status
 * Handles task status transition with optional R2 photo evidence upload via native Request.formData()
 */
tasksRoute.patch('/tasks/:taskId/status', async (c) => {
  let uploadedStoragePath: string | null = null;
  let authContext: any = null;

  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    authContext = auth;
    const { user, companyId, role, serverSupabase } = auth;
    const taskId = c.req.param('taskId');

    const { data: existingTask, error: taskError } = await serverSupabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !existingTask) {
      return c.json({ error: 'Task not found.' }, 404);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existingTask.site_id);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode);
    }

    if (access.site.status === 'archived') {
      return c.json({ error: 'Cannot modify tasks on an archived construction site.' }, 400);
    }

    let status: string | undefined;
    let changeNote: string | undefined;
    let expectedStatus: string | undefined;
    let uploadedFile: File | undefined;

    const contentType = c.req.header('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await c.req.formData();
      status = formData.get('status')?.toString();
      changeNote = formData.get('changeNote')?.toString();
      expectedStatus = formData.get('expectedStatus')?.toString();

      const candidateFile = formData.get('evidence') || formData.get('photo');
      if (candidateFile && candidateFile instanceof File && candidateFile.size > 0) {
        uploadedFile = candidateFile;
      }
    } else {
      const body = await c.req.json().catch(() => ({}));
      status = body?.status;
      changeNote = body?.changeNote;
      expectedStatus = body?.expectedStatus;
    }

    if (!status || typeof status !== 'string') {
      return c.json({ error: 'Target status is required.' }, 400);
    }

    const newStatus = status.toUpperCase() as TaskStatus;
    if (!VALID_STATUSES.includes(newStatus)) {
      return c.json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}.` }, 400);
    }

    if (expectedStatus !== undefined && expectedStatus !== null) {
      const upperExpected = String(expectedStatus).toUpperCase() as TaskStatus;
      if (!VALID_STATUSES.includes(upperExpected)) {
        return c.json({ error: `Invalid expectedStatus. Must be one of: ${VALID_STATUSES.join(', ')}.` }, 400);
      }
      if (upperExpected !== existingTask.status) {
        return c.json({
          error: `Task status was concurrently modified. Current status is '${existingTask.status}', but expected '${upperExpected}'.`,
          currentStatus: existingTask.status,
        }, 409);
      }
    }

    if (newStatus === existingTask.status) {
      return c.json({ error: `Task is already in status '${newStatus}'.` }, 400);
    }

    let evidencePath: string | null = null;
    let evidenceMetadata: Record<string, any> | null = null;

    if (uploadedFile) {
      if (newStatus !== 'DONE') {
        return c.json({ error: 'Photo evidence can only be attached when completing a task (status DONE).' }, 400);
      }

      const fileArrayBuffer = await uploadedFile.arrayBuffer();
      const uint8 = new Uint8Array(fileArrayBuffer);

      const validation = validateImageBuffer(uint8);
      if (!validation.valid) {
        return c.json({ error: validation.error }, 400);
      }

      const ext = validation.mimeType === 'image/jpeg' ? 'jpg' : validation.mimeType === 'image/png' ? 'png' : 'webp';
      const uniqueId = crypto.randomUUID();
      const storagePath = `evidence/${companyId}/${existingTask.site_id}/${taskId}/${Date.now()}-${uniqueId}.${ext}`;

      // Upload to Cloudflare R2
      await putEvidenceObject(
        c.env.EVIDENCE_BUCKET,
        storagePath,
        uint8,
        validation.mimeType!,
        {
          companyId,
          siteId: existingTask.site_id,
          taskId,
          originalName: uploadedFile.name,
        }
      );

      uploadedStoragePath = storagePath;
      evidencePath = storagePath;
      evidenceMetadata = {
        originalName: uploadedFile.name,
        sizeBytes: uploadedFile.size,
        mimeType: validation.mimeType,
        uploadedAt: new Date().toISOString(),
      };
    }

    const trimmedNote = typeof changeNote === 'string' && changeNote.trim().length > 0
      ? changeNote.trim().slice(0, 500)
      : null;

    // Atomic Database Transition
    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc('transition_task_status_atomic', {
      p_task_id: taskId,
      p_company_id: companyId,
      p_expected_status: existingTask.status,
      p_new_status: newStatus,
      p_changed_by: user.id,
      p_change_note: trimmedNote,
      p_evidence_path: evidencePath,
      p_evidence_metadata: evidenceMetadata,
    });

    if (rpcError) {
      // Rollback R2 upload on RPC failure
      await deleteEvidenceObject(c.env.EVIDENCE_BUCKET, uploadedStoragePath);

      if (rpcError.message?.includes('CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE')) {
        return c.json({ error: 'Cannot modify tasks on an archived construction site.' }, 400);
      }
      console.error('[SITEPOINT] Atomic transition RPC error:', rpcError);
      return c.json({
        error: `Failed to transition task status: ${rpcError.message || 'Atomic transition unavailable'}`,
      }, 500);
    }

    if (!rpcResult || typeof rpcResult !== 'object') {
      await deleteEvidenceObject(c.env.EVIDENCE_BUCKET, uploadedStoragePath);
      return c.json({ error: 'Failed to transition task status: invalid response from atomic transition service.' }, 500);
    }

    if (!rpcResult.success) {
      await deleteEvidenceObject(c.env.EVIDENCE_BUCKET, uploadedStoragePath);

      if (rpcResult.code === 'CONCURRENT_MODIFICATION') {
        return c.json({
          error: rpcResult.error || `Task was concurrently modified. Current status is '${rpcResult.current_status}'.`,
          currentStatus: rpcResult.current_status,
        }, 409);
      }

      return c.json({ error: rpcResult.error || 'Failed to transition task status.' }, 400);
    }

    const updatedTask = rpcResult.task;
    const historyRow = rpcResult.history;

    try {
      await writeAuditLog(
        serverSupabase,
        companyId,
        user.id,
        'TASK_STATUS_UPDATED',
        taskId,
        {
          siteId: existingTask.site_id,
          oldStatus: existingTask.status,
          newStatus,
          note: trimmedNote,
          hasEvidence: Boolean(evidencePath),
          evidencePath: evidencePath || undefined,
        },
        c
      );
    } catch (auditErr: any) {
      console.warn('[SITEPOINT] Non-blocking audit log recording failed:', auditErr?.message);
    }

    if (newStatus === 'DONE') {
      (async () => {
        try {
          const taskTitle = existingTask.title || 'Task';
          const sitePmIds = await getSiteProjectManagers(serverSupabase, companyId, existingTask.site_id);
          const recipients = [existingTask.created_by, ...sitePmIds];
          await dispatchNotifications({
            serverSupabase,
            companyId,
            siteId: existingTask.site_id,
            eventType: 'TASK_COMPLETED',
            title: `Task Completed: ${taskTitle}`,
            message: `Task "${taskTitle}" has been marked as completed.`,
            entityType: 'task',
            entityId: taskId,
            targetRoute: `/tasks?id=${taskId}`,
            recipientUserIds: recipients,
            actorId: user.id,
            dedupKeyPrefix: `TASK_COMPLETED:${taskId}:${new Date().toISOString().slice(0, 10)}`,
          });
        } catch (notifErr) {
          console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch task completed notification:', notifErr);
        }
      })();
    }

    const [hydratedTask] = await hydrateTasks(serverSupabase, [updatedTask]);

    const { data: changerProfile } = await serverSupabase
      .from('user_profiles')
      .select('id, full_name, login_identifier')
      .eq('id', user.id)
      .maybeSingle();

    const formattedTransition = historyRow ? mapHistoryRow(
      historyRow,
      changerProfile ? { fullName: changerProfile.full_name, loginIdentifier: changerProfile.login_identifier } : undefined
    ) : null;

    return c.json({
      success: true,
      task: hydratedTask,
      transition: formattedTransition,
    }, 200);
  } catch (error: any) {
    await deleteEvidenceObject(c.env.EVIDENCE_BUCKET, uploadedStoragePath);
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/tasks/:taskId/evidence
 * Strict Access Rule: Boss can view evidence; PM/SE cannot view or download it (HTTP 403).
 */
tasksRoute.get('/tasks/:taskId/evidence', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const taskId = c.req.param('taskId');
    const historyId = c.req.query('historyId');

    // STRICT REQUIREMENT 6: Only Company Boss can view or download completion photo evidence
    if (role !== 'boss') {
      return c.json({
        error: 'Access denied. Only Company Boss can view or download completion photo evidence.',
      }, 403);
    }

    const { data: task, error: taskError } = await serverSupabase
      .from('tasks')
      .select('id, company_id, site_id, status, completion_evidence_path')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !task) {
      return c.json({ error: 'Task not found.' }, 404);
    }

    let targetEvidencePath: string | null = null;
    let evidenceMetadata: Record<string, any> | null = null;

    if (historyId && typeof historyId === 'string') {
      const { data: historyRow, error: historyError } = await serverSupabase
        .from('task_status_history')
        .select('id, evidence_path, evidence_metadata')
        .eq('id', historyId)
        .eq('task_id', taskId)
        .eq('company_id', companyId)
        .maybeSingle();

      if (historyError || !historyRow) {
        return c.json({ error: 'Task status history record not found.' }, 404);
      }

      if (!historyRow.evidence_path) {
        return c.json({ error: 'No evidence photo attached to this status history record.' }, 404);
      }

      targetEvidencePath = historyRow.evidence_path;
      evidenceMetadata = historyRow.evidence_metadata;
    } else {
      if (!task.completion_evidence_path) {
        return c.json({ error: 'No completion evidence photo attached to this task.' }, 404);
      }
      targetEvidencePath = task.completion_evidence_path;
    }

    if (!targetEvidencePath) {
      return c.json({ error: 'No evidence photo path attached to this task.' }, 404);
    }

    // Retrieve from Cloudflare R2
    const evidenceObj = await getEvidenceObject(c.env?.EVIDENCE_BUCKET, targetEvidencePath, c.env);
    if (!evidenceObj) {
      return c.json({ error: 'Evidence file not found in storage.' }, 404);
    }

    const streamParam = c.req.query('stream');
    const acceptHeader = c.req.header('accept') || '';

    // Direct streaming of raw image
    if (streamParam === 'true' || acceptHeader.includes('image/')) {
      return new Response(evidenceObj.data as unknown as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': evidenceObj.contentType || 'image/jpeg',
          'Cache-Control': 'private, no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
          'X-Content-Type-Options': 'nosniff',
          'Content-Length': String(evidenceObj.data.byteLength),
        },
      });
    }

    // Default JSON payload with streaming access route
    return c.json({
      success: true,
      signedUrl: `/api/tasks/${taskId}/evidence?stream=true`,
      path: targetEvidencePath,
      metadata: evidenceMetadata,
      expiresInSeconds: 300,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * DELETE /api/tasks/:taskId
 * Strictly forbidden (405 Method Not Allowed)
 */
tasksRoute.delete('/tasks/:taskId', async (c) => {
  return c.json({ error: 'Task deletion is strictly forbidden. Use status transitions to manage lifecycle.' }, 405);
});
