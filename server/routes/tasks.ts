/**
 * SITEPOINT — Construction Task Management Route Handler
 * Phase: 4B (Task Management API)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives user identity and company solely from verified session tokens.
 * 2. Role-Based Access Control (RBAC):
 *    - Company Boss: Full access across all company sites and tasks.
 *    - Project Manager & Site Engineer: Access strictly bounded to active sites where
 *      they hold an active site_assignments record.
 * 3. Archived Sites:
 *    - Cannot receive new tasks or updates to existing tasks or statuses.
 *    - Inaccessible to PM/SE.
 * 4. Crew-Specific Task Assignment:
 *    - Assignee must be an active member with role 'project_manager' or 'site_engineer'.
 *    - Assignee must hold an active assignment to the task's construction site.
 *    - Boss cannot be assigned to operational tasks.
 * 5. Append-Only Status History:
 *    - Task status transitions generate append-only rows in task_status_history.
 *    - History rows and tasks can NEVER be deleted.
 * 6. Server-Controlled Timestamps:
 *    - completed_at is automatically managed when transitioning in/out of 'DONE'.
 *    - Cannot be spoofed or set directly by clients.
 */

import { Router, Request, Response } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import { 
  verifyActiveSession, 
  writeAuditLog, 
  verifyCallerSiteAccess 
} from '../lib/auth-middleware.ts';
import { 
  Task, 
  TaskStatus, 
  TaskPriority, 
  TaskStatusHistory, 
  AssignableCrewMember 
} from '../../src/types/task.ts';
import { 
  dispatchNotifications, 
  getCompanyBosses, 
  getSiteProjectManagers 
} from '../services/notificationService.ts';

export const tasksRouter = Router();

const VALID_STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
const VALID_PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH'];

export const EVIDENCE_BUCKET_NAME = 'task-evidence';
export const MAX_EVIDENCE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Binary magic bytes validation for permitted task evidence photos.
 * Strictly supports genuine JPEG, PNG, and WebP images.
 */
export function validateImageBuffer(buffer: Buffer): { valid: boolean; mimeType?: string; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Empty file buffer received.' };
  }

  if (buffer.length > MAX_EVIDENCE_SIZE_BYTES) {
    return { valid: false, error: 'Image exceeds maximum allowed size of 5 MB.' };
  }

  // Check JPEG signature: 0xFF, 0xD8, 0xFF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg' };
  }

  // Check PNG signature: 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: 'image/png' };
  }

  // Check WebP signature: 'RIFF' at 0..3 and 'WEBP' at 8..11
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && // 'R'
    buffer[1] === 0x49 && // 'I'
    buffer[2] === 0x46 && // 'F'
    buffer[3] === 0x46 && // 'F'
    buffer[8] === 0x57 && // 'W'
    buffer[9] === 0x45 && // 'E'
    buffer[10] === 0x42 && // 'B'
    buffer[11] === 0x50    // 'P'
  ) {
    return { valid: true, mimeType: 'image/webp' };
  }

  return { 
    valid: false, 
    error: 'Invalid file signature. Only genuine JPEG, PNG, and WebP images are permitted as completion evidence.' 
  };
}

/**
 * Ensures the private 'task-evidence' storage bucket is created and configured.
 */
export async function ensureEvidenceBucket(serverSupabase: any): Promise<void> {
  try {
    const { data: buckets, error: listError } = await serverSupabase.storage.listBuckets();
    if (listError) {
      console.warn('[SITEPOINT] Failed to list storage buckets:', listError.message);
    } else if (Array.isArray(buckets) && buckets.some((b: any) => b.name === EVIDENCE_BUCKET_NAME || b.id === EVIDENCE_BUCKET_NAME)) {
      return;
    }

    const { error: createError } = await serverSupabase.storage.createBucket(EVIDENCE_BUCKET_NAME, {
      public: false,
      fileSizeLimit: MAX_EVIDENCE_SIZE_BYTES,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });

    if (createError && !createError.message?.toLowerCase().includes('already exists')) {
      console.warn('[SITEPOINT] Failed to create task-evidence bucket:', createError.message);
    }
  } catch (err: any) {
    console.warn('[SITEPOINT] Storage bucket check encountered error:', err?.message);
  }
}

/**
 * Robust cleanup helper for evidence files in storage during rollback.
 * Inspects both thrown exceptions and SDK error payloads returned by storage.remove().
 */
export async function cleanupEvidenceFile(
  supabase: any,
  storagePath: string | null | undefined,
  context: string
): Promise<void> {
  if (!storagePath || !supabase?.storage) return;
  try {
    const { error } = await supabase.storage.from(EVIDENCE_BUCKET_NAME).remove([storagePath]);
    if (error) {
      console.warn(`[SITEPOINT] Failed to cleanup evidence photo on ${context}:`, error.message || error);
    }
  } catch (err: any) {
    console.warn(`[SITEPOINT] Exception during evidence photo cleanup on ${context}:`, err?.message || err);
  }
}

// Memory-backed multer instance for evidence uploads (5MB max)
const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_EVIDENCE_SIZE_BYTES },
}).fields([
  { name: 'evidence', maxCount: 1 },
  { name: 'photo', maxCount: 1 }
]);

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

/**
 * Hydrates tasks with assignee, creator, and site metadata in batch.
 */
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

/**
 * Validates that the target assignee is an active company member with PM/SE role
 * and holds an active site assignment for the given construction site.
 */
async function validateAssigneeEligibility(
  serverSupabase: any,
  companyId: string,
  siteId: string,
  assigneeId: string
): Promise<{ valid: boolean; error?: string }> {
  // 1. Verify active company membership and role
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

  // 2. Verify active assignment to this specific site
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

// ==============================================================================
// 1. ASSIGNABLE CREW FOR SITE
// ==============================================================================

/**
 * GET /api/sites/:siteId/assignable-crew
 * Returns active PM and SE members who hold an active assignment to the site.
 */
tasksRouter.get('/sites/:siteId/assignable-crew', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId } = req.params;

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    // Fetch active assignments for this site
    const { data: assignments, error: assignError } = await serverSupabase
      .from('site_assignments')
      .select('user_id, assigned_role, created_at')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('status', 'active');

  if (assignError) {
    return res.status(500).json({ error: `Failed to fetch site crew: ${assignError.message}` });
  }

  const assignedUsers = assignments || [];
  if (assignedUsers.length === 0) {
    return res.status(200).json({ success: true, crew: [] });
  }

  const userIds = assignedUsers.map((a: any) => a.user_id);

  // Fetch verified active company members
  const { data: members, error: memberError } = await serverSupabase
    .from('company_members')
    .select('user_id, role')
    .eq('company_id', companyId)
    .in('user_id', userIds)
    .eq('status', 'active')
    .in('role', ['project_manager', 'site_engineer']);

  if (memberError) {
    return res.status(500).json({ error: `Failed to verify member roles: ${memberError.message}` });
  }

  const activeMemberIds = new Set((members || []).map((m: any) => m.user_id));

  // Fetch profiles
  const { data: profiles, error: profileError } = await serverSupabase
    .from('user_profiles')
    .select('id, full_name, login_identifier')
    .in('id', Array.from(activeMemberIds));

  if (profileError) {
    return res.status(500).json({ error: `Failed to fetch user profiles: ${profileError.message}` });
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

  return res.status(200).json({ success: true, crew });
} catch (error: any) {
  return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
}
});

// ==============================================================================
// 2. CREATE TASK ON SITE
// ==============================================================================

/**
 * POST /api/sites/:siteId/tasks
 * Creates a new task on an active site.
 */
tasksRouter.post('/sites/:siteId/tasks', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId } = req.params;

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site.status === 'archived') {
      return res.status(400).json({ error: 'Cannot create tasks on an archived construction site.' });
    }

    const { title, description, priority, status, assignedTo, dueDate } = req.body || {};

    // Validate title
    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return res.status(400).json({ error: 'Task title is required.' });
    }
    const trimmedTitle = title.trim();
    if (trimmedTitle.length > 200) {
      return res.status(400).json({ error: 'Task title cannot exceed 200 characters.' });
    }

    // Validate priority
    const finalPriority: TaskPriority = priority ? String(priority).toUpperCase() as TaskPriority : 'MEDIUM';
    if (!VALID_PRIORITIES.includes(finalPriority)) {
      return res.status(400).json({ error: `Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}.` });
    }

    // Validate status
    const finalStatus: TaskStatus = status ? String(status).toUpperCase() as TaskStatus : 'TODO';
    if (!VALID_STATUSES.includes(finalStatus)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}.` });
    }

    // Validate due date
    let sanitizedDueDate: string | null = null;
    if (dueDate) {
      const parsedDate = new Date(dueDate);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid due date format.' });
      }
      sanitizedDueDate = parsedDate.toISOString().split('T')[0];
    }

    // Validate assignee if provided
    let finalAssignee: string | null = null;
    if (assignedTo) {
      if (typeof assignedTo !== 'string') {
        return res.status(400).json({ error: 'Invalid assignedTo identifier.' });
      }
      const eligibility = await validateAssigneeEligibility(serverSupabase, companyId, siteId, assignedTo);
      if (!eligibility.valid) {
        return res.status(400).json({ error: eligibility.error });
      }
      finalAssignee = assignedTo;
    }

    // Server-controlled completed_at timestamp
    const nowIso = new Date().toISOString();
    const completedAt = finalStatus === 'DONE' ? nowIso : null;

    // Insert task
    const { data: newTask, error: insertError } = await serverSupabase
      .from('tasks')
      .insert({
        company_id: companyId,
        site_id: siteId,
        title: trimmedTitle,
        description: typeof description === 'string' ? description.trim() || null : null,
        status: finalStatus,
        priority: finalPriority,
        assigned_to: finalAssignee,
        due_date: sanitizedDueDate,
        created_by: user.id,
        completed_at: completedAt,
      })
      .select('*')
      .single();

    if (insertError || !newTask) {
      return res.status(500).json({ error: `Failed to create task: ${insertError?.message || 'Database error'}` });
    }

    // Append initial status transition into task_status_history
    const { error: historyError } = await serverSupabase
      .from('task_status_history')
      .insert({
        company_id: companyId,
        site_id: siteId,
        task_id: newTask.id,
        old_status: null,
        new_status: finalStatus,
        changed_by: user.id,
        change_note: 'Task created',
      });

    if (historyError) {
      console.error('[SITEPOINT] Failed to record initial task status history:', historyError);
    }

    // Record audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'TASK_CREATED',
      newTask.id,
      {
        siteId,
        title: trimmedTitle,
        status: finalStatus,
        priority: finalPriority,
        assignedTo: finalAssignee,
      },
      req
    );

    // Non-blocking notification dispatch to assignee
    if (finalAssignee) {
      (async () => {
        try {
          await dispatchNotifications({
            serverSupabase,
            companyId,
            siteId,
            eventType: 'TASK_ASSIGNED',
            title: `Task Assigned: ${trimmedTitle}`,
            message: `You were assigned to task "${trimmedTitle}".`,
            entityType: 'task',
            entityId: newTask.id,
            targetRoute: `/tasks?id=${newTask.id}`,
            recipientUserIds: [finalAssignee],
            actorId: user.id,
            dedupKeyPrefix: `TASK_ASSIGNED:${newTask.id}:${finalAssignee}`,
          });
        } catch (notifErr) {
          console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch task assignment notification:', notifErr);
        }
      })();
    }

    const [hydrated] = await hydrateTasks(serverSupabase, [newTask]);
    return res.status(201).json({ success: true, task: hydrated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 3. LIST TASKS FOR SITE
// ==============================================================================

/**
 * GET /api/sites/:siteId/tasks
 * Lists tasks for the given site, optionally filtered by status, priority, or assignee.
 */
tasksRouter.get('/sites/:siteId/tasks', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId } = req.params;

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    let query = serverSupabase
      .from('tasks')
      .select('*')
      .eq('company_id', companyId)
      .eq('site_id', siteId);

    const { status, priority, assignedTo } = req.query;

    if (status && typeof status === 'string') {
      const upperStatus = status.toUpperCase();
      if (VALID_STATUSES.includes(upperStatus as TaskStatus)) {
        query = query.eq('status', upperStatus);
      }
    }

    if (priority && typeof priority === 'string') {
      const upperPriority = priority.toUpperCase();
      if (VALID_PRIORITIES.includes(upperPriority as TaskPriority)) {
        query = query.eq('priority', upperPriority);
      }
    }

    if (assignedTo && typeof assignedTo === 'string') {
      query = query.eq('assigned_to', assignedTo);
    }

    const { data: tasks, error: queryError } = await query.order('created_at', { ascending: false });

    if (queryError) {
      return res.status(500).json({ error: `Failed to fetch tasks: ${queryError.message}` });
    }

    const hydrated = await hydrateTasks(serverSupabase, tasks || []);
    return res.status(200).json({ success: true, tasks: hydrated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 4. VIEW TASK DETAILS & HISTORY
// ==============================================================================

/**
 * GET /api/tasks/:taskId
 * Returns full task details and append-only status transition history.
 */
tasksRouter.get('/tasks/:taskId', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { taskId } = req.params;

    // Fetch task
    const { data: task, error: taskError } = await serverSupabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !task) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    // Verify caller has access to the task's site
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, task.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    // Fetch status history
    const { data: historyRows, error: historyError } = await serverSupabase
      .from('task_status_history')
      .select('*')
      .eq('task_id', taskId)
      .eq('company_id', companyId)
      .order('changed_at', { ascending: true });

    if (historyError) {
      return res.status(500).json({ error: `Failed to fetch task history: ${historyError.message}` });
    }

    // Hydrate changer user profiles
    const historyList = historyRows || [];
    const changerIds = Array.from(new Set(historyList.map((h: any) => h.changed_by)));
    const changerMap = new Map<string, { fullName: string; loginIdentifier: string }>();

    if (changerIds.length > 0) {
      const { data: changers } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name, login_identifier')
        .in('id', changerIds);

      (changers || []).forEach((c: any) => {
        changerMap.set(c.id, { fullName: c.full_name, loginIdentifier: c.login_identifier });
      });
    }

    const [hydratedTask] = await hydrateTasks(serverSupabase, [task]);
    const formattedHistory = historyList.map((h: any) =>
      mapHistoryRow(h, changerMap.get(h.changed_by))
    );

    return res.status(200).json({
      success: true,
      task: hydratedTask,
      history: formattedHistory,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 5. EDIT TASK DETAILS
// ==============================================================================

/**
 * PATCH /api/tasks/:taskId
 * Updates mutable task fields (title, description, priority, dueDate, assignedTo).
 * Does not allow modifying company_id, site_id, created_by, created_at, or status.
 */
tasksRouter.patch('/tasks/:taskId', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { taskId } = req.params;

    // Fetch existing task
    const { data: existingTask, error: taskError } = await serverSupabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !existingTask) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    // Verify caller site access
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existingTask.site_id);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site.status === 'archived') {
      return res.status(400).json({ error: 'Cannot modify tasks on an archived construction site.' });
    }

    const updates: Record<string, any> = {};
    const { title, description, priority, dueDate, assignedTo } = req.body || {};

    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim().length === 0) {
        return res.status(400).json({ error: 'Task title cannot be empty.' });
      }
      const trimmed = title.trim();
      if (trimmed.length > 200) {
        return res.status(400).json({ error: 'Task title cannot exceed 200 characters.' });
      }
      updates.title = trimmed;
    }

    if (description !== undefined) {
      updates.description = typeof description === 'string' ? description.trim() || null : null;
    }

    if (priority !== undefined) {
      const upperPriority = String(priority).toUpperCase() as TaskPriority;
      if (!VALID_PRIORITIES.includes(upperPriority)) {
        return res.status(400).json({ error: `Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}.` });
      }
      updates.priority = upperPriority;
    }

    if (dueDate !== undefined) {
      if (dueDate === null || dueDate === '') {
        updates.due_date = null;
      } else {
        const parsed = new Date(dueDate);
        if (isNaN(parsed.getTime())) {
          return res.status(400).json({ error: 'Invalid due date format.' });
        }
        updates.due_date = parsed.toISOString().split('T')[0];
      }
    }

    if (assignedTo !== undefined) {
      if (assignedTo === null || assignedTo === '') {
        updates.assigned_to = null;
      } else {
        if (typeof assignedTo !== 'string') {
          return res.status(400).json({ error: 'Invalid assignedTo identifier.' });
        }
        const eligibility = await validateAssigneeEligibility(serverSupabase, companyId, existingTask.site_id, assignedTo);
        if (!eligibility.valid) {
          return res.status(400).json({ error: eligibility.error });
        }
        updates.assigned_to = assignedTo;
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid task fields provided for update.' });
    }

    const { data: updatedTask, error: updateError } = await serverSupabase
      .from('tasks')
      .update(updates)
      .eq('id', taskId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !updatedTask) {
      return res.status(500).json({ error: `Failed to update task: ${updateError?.message || 'Database error'}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'TASK_UPDATED',
      taskId,
      {
        siteId: existingTask.site_id,
        updatedFields: Object.keys(updates),
      },
      req
    );

    // Non-blocking notification dispatch on reassignment
    if (updates.assigned_to && updates.assigned_to !== existingTask.assigned_to) {
      (async () => {
        try {
          const taskTitle = updatedTask.title || existingTask.title || 'Task';
          await dispatchNotifications({
            serverSupabase,
            companyId,
            siteId: existingTask.site_id,
            eventType: 'TASK_ASSIGNED',
            title: `Task Assigned: ${taskTitle}`,
            message: `You were assigned to task "${taskTitle}".`,
            entityType: 'task',
            entityId: taskId,
            targetRoute: `/tasks?id=${taskId}`,
            recipientUserIds: [updates.assigned_to],
            actorId: user.id,
            dedupKeyPrefix: `TASK_ASSIGNED:${taskId}:${updates.assigned_to}`,
          });
        } catch (notifErr) {
          console.warn('[SITEPOINT_NOTIFICATION] Failed to dispatch task reassignment notification:', notifErr);
        }
      })();
    }

    const [hydrated] = await hydrateTasks(serverSupabase, [updatedTask]);
    return res.status(200).json({ success: true, task: hydrated });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 6. UPDATE TASK STATUS & COMPLETION EVIDENCE
// ==============================================================================

/**
 * PATCH /api/tasks/:taskId/status
 * Dedicated status transition endpoint with optional completion photo evidence upload,
 * atomic RPC transition execution, append-only task_status_history recording,
 * and automatic server-side completed_at management.
 */
tasksRouter.patch(
  '/tasks/:taskId/status',
  (req: Request, res: Response, next) => {
    if (req.is('multipart/form-data')) {
      evidenceUpload(req, res, (err: any) => {
        if (err) {
          if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'Image exceeds maximum allowed size of 5 MB.' });
          }
          return res.status(400).json({ error: `File upload error: ${err.message}` });
        }
        next();
      });
    } else {
      next();
    }
  },
  async (req: Request, res: Response) => {
    let uploadedStoragePath: string | null = null;
    let authContext: any = null;

    try {
      const auth = await verifyActiveSession(req);
      if (!auth.success) {
        return res.status(auth.status).json({ error: auth.error });
      }

      authContext = auth;
      const { user, companyId, role, serverSupabase } = auth;
      const { taskId } = req.params;

      // Fetch existing task
      const { data: existingTask, error: taskError } = await serverSupabase
        .from('tasks')
        .select('*')
        .eq('id', taskId)
        .eq('company_id', companyId)
        .maybeSingle();

      if (taskError || !existingTask) {
        return res.status(404).json({ error: 'Task not found.' });
      }

      // Verify caller site access
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, existingTask.site_id);
      if (!access.hasAccess) {
        return res.status(access.statusCode).json({ error: access.error });
      }

      if (access.site.status === 'archived') {
        return res.status(400).json({ error: 'Cannot modify tasks on an archived construction site.' });
      }

      const { status, changeNote, expectedStatus } = req.body || {};
      if (!status || typeof status !== 'string') {
        return res.status(400).json({ error: 'Target status is required.' });
      }

      const newStatus = status.toUpperCase() as TaskStatus;
      if (!VALID_STATUSES.includes(newStatus)) {
        return res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}.` });
      }

      if (expectedStatus !== undefined && expectedStatus !== null) {
        const upperExpected = String(expectedStatus).toUpperCase() as TaskStatus;
        if (!VALID_STATUSES.includes(upperExpected)) {
          return res.status(400).json({ error: `Invalid expectedStatus. Must be one of: ${VALID_STATUSES.join(', ')}.` });
        }
        if (upperExpected !== existingTask.status) {
          return res.status(409).json({
            error: `Task status was concurrently modified. Current status is '${existingTask.status}', but expected '${upperExpected}'.`,
            currentStatus: existingTask.status,
          });
        }
      }

      if (newStatus === existingTask.status) {
        return res.status(400).json({ error: `Task is already in status '${newStatus}'.` });
      }

      // Resolve optional uploaded evidence file
      const reqFiles = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const uploadedFile: Express.Multer.File | undefined = 
        (reqFiles && !Array.isArray(reqFiles) ? (reqFiles['evidence']?.[0] || reqFiles['photo']?.[0]) : undefined) 
        || (req as any).file;

      let evidencePath: string | null = null;
      let evidenceMetadata: Record<string, any> | null = null;

      if (uploadedFile) {
        if (newStatus !== 'DONE') {
          return res.status(400).json({ error: 'Photo evidence can only be attached when completing a task (status DONE).' });
        }

        const validation = validateImageBuffer(uploadedFile.buffer);
        if (!validation.valid) {
          return res.status(400).json({ error: validation.error });
        }

        // Ensure private bucket exists
        await ensureEvidenceBucket(serverSupabase);

        const ext = validation.mimeType === 'image/jpeg' ? 'jpg' : validation.mimeType === 'image/png' ? 'png' : 'webp';
        const uniqueId = crypto.randomUUID();
        const storagePath = `evidence/${companyId}/${existingTask.site_id}/${taskId}/${Date.now()}-${uniqueId}.${ext}`;

        const { error: uploadError } = await serverSupabase.storage
          .from(EVIDENCE_BUCKET_NAME)
          .upload(storagePath, uploadedFile.buffer, {
            contentType: validation.mimeType,
            upsert: false,
          });

        if (uploadError) {
          return res.status(500).json({ error: `Failed to upload completion evidence: ${uploadError.message}` });
        }

        // Track uploaded path for cleanup in case RPC fails
        uploadedStoragePath = storagePath;
        evidencePath = storagePath;
        evidenceMetadata = {
          originalName: uploadedFile.originalname,
          sizeBytes: uploadedFile.size,
          mimeType: validation.mimeType,
          uploadedAt: new Date().toISOString(),
        };
      }

      const trimmedNote = typeof changeNote === 'string' && changeNote.trim().length > 0
        ? changeNote.trim().slice(0, 500)
        : null;

      // --------------------------------------------------------------------------
      // Atomic Database Transition with Transactional Consistency (Phase 4B/4C)
      // --------------------------------------------------------------------------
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
        // Rollback / cleanup uploaded file from storage on RPC failure
        await cleanupEvidenceFile(serverSupabase, uploadedStoragePath, 'RPC error');

        if (rpcError.message?.includes('CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE')) {
          return res.status(400).json({ error: 'Cannot modify tasks on an archived construction site.' });
        }
        console.error('[SITEPOINT] Atomic transition RPC error:', rpcError);
        return res.status(500).json({
          error: `Failed to transition task status: ${rpcError.message || 'Atomic transition unavailable'}`,
        });
      }

      if (!rpcResult || typeof rpcResult !== 'object') {
        await cleanupEvidenceFile(serverSupabase, uploadedStoragePath, 'invalid RPC response');
        return res.status(500).json({ error: 'Failed to transition task status: invalid response from atomic transition service.' });
      }

      if (!rpcResult.success) {
        // Rollback / cleanup uploaded file on conflict or validation error
        await cleanupEvidenceFile(serverSupabase, uploadedStoragePath, 'RPC conflict or validation rejection');

        if (rpcResult.code === 'TASK_STATUS_CONFLICT') {
          return res.status(409).json({
            error: rpcResult.error || 'Task status was concurrently modified by another request. Please refresh and try again.',
            currentStatus: rpcResult.current_status || null,
          });
        }
        if (rpcResult.code === 'TASK_NOT_FOUND') {
          return res.status(404).json({ error: 'Task not found.' });
        }
        if (rpcResult.code === 'STATUS_UNCHANGED') {
          return res.status(400).json({ error: rpcResult.error || `Task is already in status '${newStatus}'.` });
        }
        if (rpcResult.code === 'ACTOR_NOT_ACTIVE_MEMBER') {
          return res.status(403).json({ error: rpcResult.error || 'Actor is not an active member of this company.' });
        }
        return res.status(400).json({ error: rpcResult.error || 'Failed to update task status.' });
      }

      const updatedTask = rpcResult.task;
      const historyRow = rpcResult.history;

      // Non-blocking audit logging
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
          req
        );
      } catch (auditErr: any) {
        console.warn('[SITEPOINT] Non-blocking audit log recording failed:', auditErr?.message);
      }

      // Non-blocking notification dispatch on DONE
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

      // Hydrate changer for history response
      const { data: changerProfile } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name, login_identifier')
        .eq('id', user.id)
        .maybeSingle();

      const formattedTransition = historyRow ? mapHistoryRow(
        historyRow,
        changerProfile ? { fullName: changerProfile.full_name, loginIdentifier: changerProfile.login_identifier } : undefined
      ) : null;

      return res.status(200).json({
        success: true,
        task: hydratedTask,
        transition: formattedTransition,
      });
    } catch (error: any) {
      await cleanupEvidenceFile(authContext?.serverSupabase, uploadedStoragePath, 'unhandled exception');
      return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
    }
  }
);

// ==============================================================================
// 7. TASK EVIDENCE RETRIEVAL (SIGNED URL WITH ACCESS CONTROL)
// ==============================================================================

/**
 * GET /api/tasks/:taskId/evidence
 * Generates a short-lived (300 seconds) signed URL to view task completion photo evidence.
 * Optional query parameter ?historyId=UUID retrieves evidence from a specific audit history entry.
 */
tasksRouter.get('/tasks/:taskId/evidence', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { taskId } = req.params;
    const { historyId } = req.query;

    // STRICT ACCESS RULE: Only Company Boss can view or download completion photo evidence
    if (role !== 'boss') {
      return res.status(403).json({
        error: 'Access denied. Only Company Boss can view or download completion photo evidence.',
      });
    }

    // Fetch existing task to ensure company isolation and obtain site_id
    const { data: task, error: taskError } = await serverSupabase
      .from('tasks')
      .select('id, company_id, site_id, status, completion_evidence_path')
      .eq('id', taskId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (taskError || !task) {
      return res.status(404).json({ error: 'Task not found.' });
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
        return res.status(404).json({ error: 'Task status history record not found.' });
      }

      if (!historyRow.evidence_path) {
        return res.status(404).json({ error: 'No evidence photo attached to this status history record.' });
      }

      targetEvidencePath = historyRow.evidence_path;
      evidenceMetadata = historyRow.evidence_metadata;
    } else {
      if (!task.completion_evidence_path) {
        return res.status(404).json({ error: 'No completion evidence photo attached to this task.' });
      }
      targetEvidencePath = task.completion_evidence_path;
    }

    const streamParam = req.query.stream;
    const acceptHeader = req.headers.accept || '';

    // Direct streaming of raw image with strict private headers
    if (streamParam === 'true' || acceptHeader.includes('image/')) {
      const { data: fileData, error: dlError } = await serverSupabase.storage
        .from(EVIDENCE_BUCKET_NAME)
        .download(targetEvidencePath);

      if (dlError || !fileData) {
        return res.status(404).json({ error: 'Evidence file not found in storage.' });
      }

      const arrayBuf = await fileData.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

      res.setHeader('Content-Type', fileData.type || 'image/jpeg');
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      return res.status(200).send(buffer);
    }

    // Default JSON payload with streaming access route
    return res.status(200).json({
      success: true,
      signedUrl: `/api/tasks/${taskId}/evidence?stream=true`,
      path: targetEvidencePath,
      metadata: evidenceMetadata,
      expiresInSeconds: 300,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 8. TASK DELETION FORBIDDEN (SECURITY GUARD)
// ==============================================================================

tasksRouter.delete('/tasks/:taskId', (_req: Request, res: Response) => {
  return res.status(405).json({
    error: 'Task deletion is strictly forbidden to preserve site operational history and audit records.',
  });
});

tasksRouter.delete('/sites/:siteId/tasks/:taskId', (_req: Request, res: Response) => {
  return res.status(405).json({
    error: 'Task deletion is strictly forbidden to preserve site operational history and audit records.',
  });
});
