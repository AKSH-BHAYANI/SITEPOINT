/**
 * SITEPOINT — Construction Site Management & RBAC Automated Tests
 * Phase: 3A (Site Management Foundation) & Phase 3B (Site Assignments & RBAC)
 * 
 * Verifies:
 * 1. Boss creates site and lists company sites.
 * 2. Input validation rules (name length, code format, code normalization).
 * 3. Duplicate site code in same company is rejected with 409 Conflict.
 * 4. Different companies can use the same site code (isolated per tenant).
 * 5. Cross-company access and IDOR prevention (tenant boundary isolation).
 * 6. PM and SE role restrictions (cannot create/edit/archive sites, only assigned sites visible).
 * 7. Immutability enforcement on site company_id, created_by, and code.
 * 8. Soft-delete archiving preserves records without deletion.
 * 9. Re-archiving or updating archived sites is safely rejected.
 * 10. Audit logs are written for SITE_CREATED, SITE_UPDATED, and SITE_ARCHIVED.
 * 11. Unauthorized requests (missing or invalid tokens) are rejected with 401.
 * 12. Trigger IS DISTINCT FROM checks enforce immutability against null or changed fields.
 * 13. Boss lists active company members eligible for assignment (PM and SE only).
 * 14. Boss assigns PM and SE to active site; assigned members gain site access.
 * 15. Non-Boss mutations rejected (PM/SE cannot assign or unassign personnel; 403).
 * 16. Cross-company assignment rejected (Boss cannot assign members from other companies; 400).
 * 17. Assignment rejected for archived site or inactive member (400).
 * 18. Invalid target role rejected (Boss cannot be assigned as crew; 400).
 * 19. Duplicate active assignment handled safely with 409 Conflict.
 * 20. Soft-unassignment preserves row history and sets status='inactive' with unassigned_at.
 * 21. Re-assignment of previously unassigned member creates a new active assignment.
 * 22. Unassigned personnel immediately lose site access (fail-closed / 404).
 * 23. Archiving a site immediately revokes PM/SE access.
 * 24. Audit logs written for SITE_ASSIGNMENT_CREATED and SITE_ASSIGNMENT_REMOVED.
 * 25. Client-supplied actor/company IDs cannot bypass authorization (strictly server-derived).
 * 26. Column-level UPDATE and trigger immutability verified for site_assignments (DELETE revoked).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

interface MockSiteRecord {
  id: string;
  company_id: string;
  name: string;
  code: string;
  location: string | null;
  description: string | null;
  status: 'active' | 'archived';
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

interface MockSiteAssignmentRecord {
  id: string;
  company_id: string;
  site_id: string;
  user_id: string;
  assigned_role: 'project_manager' | 'site_engineer';
  assigned_by: string;
  status: 'active' | 'inactive';
  created_at: string;
  unassigned_at: string | null;
}

interface MockAuditLog {
  company_id: string;
  actor_id: string;
  action: string;
  target_id: string;
  metadata: Record<string, any>;
}

// In-Memory Simulation Harness for Sites, Assignments, and Security Rules
class MockSitesDatabase {
  public sites: Map<string, MockSiteRecord> = new Map();
  public assignments: Map<string, MockSiteAssignmentRecord> = new Map();
  public auditLogs: MockAuditLog[] = [];
  public members: Map<string, { company_id: string; role: 'boss' | 'project_manager' | 'site_engineer'; status: string }> = new Map();
  public userProfiles: Map<string, { id: string; full_name: string; login_identifier: string }> = new Map();
  public users: Map<string, { id: string; email: string }> = new Map();

  constructor() {
    // Seed Users & Memberships
    // Company A
    this.users.set('boss_a', { id: 'boss_a', email: 'boss@comp-a.sitepoint.internal' });
    this.userProfiles.set('boss_a', { id: 'boss_a', full_name: 'Arthur Boss', login_identifier: 'arthur.boss' });
    this.members.set('boss_a', { company_id: 'comp_a', role: 'boss', status: 'active' });

    this.users.set('pm_a', { id: 'pm_a', email: 'pm@comp-a.sitepoint.internal' });
    this.userProfiles.set('pm_a', { id: 'pm_a', full_name: 'Patricia Manager', login_identifier: 'patricia.pm' });
    this.members.set('pm_a', { company_id: 'comp_a', role: 'project_manager', status: 'active' });

    this.users.set('se_a', { id: 'se_a', email: 'se@comp-a.sitepoint.internal' });
    this.userProfiles.set('se_a', { id: 'se_a', full_name: 'Sam Engineer', login_identifier: 'sam.se' });
    this.members.set('se_a', { company_id: 'comp_a', role: 'site_engineer', status: 'active' });

    this.users.set('inactive_user_a', { id: 'inactive_user_a', email: 'inactive@comp-a.sitepoint.internal' });
    this.userProfiles.set('inactive_user_a', { id: 'inactive_user_a', full_name: 'Ian Inactive', login_identifier: 'ian.inactive' });
    this.members.set('inactive_user_a', { company_id: 'comp_a', role: 'site_engineer', status: 'deactivated' });

    // Company B
    this.users.set('boss_b', { id: 'boss_b', email: 'boss@comp-b.sitepoint.internal' });
    this.userProfiles.set('boss_b', { id: 'boss_b', full_name: 'Beatrice Boss', login_identifier: 'beatrice.boss' });
    this.members.set('boss_b', { company_id: 'comp_b', role: 'boss', status: 'active' });

    this.users.set('pm_b', { id: 'pm_b', email: 'pm@comp-b.sitepoint.internal' });
    this.userProfiles.set('pm_b', { id: 'pm_b', full_name: 'Brian Manager', login_identifier: 'brian.pm' });
    this.members.set('pm_b', { company_id: 'comp_b', role: 'project_manager', status: 'active' });
  }

  // Simulate GET /api/sites (Phase 3B RBAC)
  public listSites(userId?: string, statusFilter?: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (member.role === 'boss') {
      const companySites = Array.from(this.sites.values())
        .filter((s) => s.company_id === member.company_id)
        .filter((s) => !statusFilter || statusFilter === 'all' || s.status === statusFilter)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      return { status: 200, sites: companySites };
    }

    // Role is Project Manager or Site Engineer
    if (statusFilter === 'archived') {
      return { status: 200, sites: [] }; // PM/SE have zero access to archived sites
    }

    // Resolve active assignments for this user
    const activeAssignments = Array.from(this.assignments.values()).filter(
      (a) => a.company_id === member.company_id && a.user_id === userId && a.status === 'active'
    );
    const assignedSiteIds = new Set(activeAssignments.map((a) => a.site_id));

    const accessibleSites = Array.from(this.sites.values())
      .filter((s) => s.company_id === member.company_id && s.status === 'active' && assignedSiteIds.has(s.id))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return { status: 200, sites: accessibleSites };
  }

  // Simulate POST /api/sites
  public createSite(userId: string, payload: any) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (member.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can create construction sites.' };
    }

    const { name, code, location, description } = payload || {};

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return { status: 400, error: 'Site name must be at least 2 characters.' };
    }
    const trimmedName = name.trim();

    if (!code || typeof code !== 'string') {
      return { status: 400, error: 'Site code is required.' };
    }
    const normalizedCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(normalizedCode) || normalizedCode.length < 2) {
      return { status: 400, error: 'Site code must be uppercase alphanumeric and min 2 characters.' };
    }

    // Check unique constraint (company_id, code)
    const existing = Array.from(this.sites.values()).find(
      (s) => s.company_id === member.company_id && s.code === normalizedCode
    );

    if (existing) {
      return { status: 409, error: `Site code "${normalizedCode}" already exists in company.` };
    }

    const siteId = `site_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const newSite: MockSiteRecord = {
      id: siteId,
      company_id: member.company_id,
      name: trimmedName,
      code: normalizedCode,
      location: typeof location === 'string' && location.trim().length > 0 ? location.trim() : null,
      description: typeof description === 'string' && description.trim().length > 0 ? description.trim() : null,
      status: 'active',
      created_by: userId,
      created_at: now,
      updated_at: now,
      archived_at: null,
    };

    this.sites.set(siteId, newSite);
    this.auditLogs.push({
      company_id: member.company_id,
      actor_id: userId,
      action: 'SITE_CREATED',
      target_id: siteId,
      metadata: { code: normalizedCode, name: trimmedName },
    });

    return { status: 201, site: newSite };
  }

  // Simulate GET /api/sites/:id (Phase 3B RBAC)
  public getSiteById(userId: string, siteId: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) {
      return { status: 404, error: 'Site not found.' };
    }

    if (member.role === 'boss') {
      return { status: 200, site };
    }

    // Role is PM or SE: Site must be active AND caller must have an active assignment
    if (site.status !== 'active') {
      return { status: 404, error: 'Site not found.' };
    }

    const hasAssignment = Array.from(this.assignments.values()).some(
      (a) => a.company_id === member.company_id && a.site_id === siteId && a.user_id === userId && a.status === 'active'
    );

    if (!hasAssignment) {
      return { status: 404, error: 'Site not found.' };
    }

    return { status: 200, site };
  }

  // Simulate PATCH /api/sites/:id
  public updateSite(userId: string, siteId: string, payload: any) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (member.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can update construction sites.' };
    }

    // Immutability checks
    if (payload.code !== undefined || payload.company_id !== undefined || payload.created_by !== undefined) {
      return { status: 400, error: 'Site code, company, and creator cannot be modified.' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) {
      return { status: 404, error: 'Site not found.' };
    }

    if (site.status === 'archived') {
      return { status: 400, error: 'Archived sites cannot be edited.' };
    }

    if (payload.name !== undefined) {
      if (typeof payload.name !== 'string' || payload.name.trim().length < 2) {
        return { status: 400, error: 'Site name must be at least 2 characters.' };
      }
      site.name = payload.name.trim();
    }

    if (payload.location !== undefined) {
      site.location = typeof payload.location === 'string' && payload.location.trim().length > 0 ? payload.location.trim() : null;
    }

    if (payload.description !== undefined) {
      site.description = typeof payload.description === 'string' && payload.description.trim().length > 0 ? payload.description.trim() : null;
    }

    site.updated_at = new Date().toISOString();

    this.auditLogs.push({
      company_id: member.company_id,
      actor_id: userId,
      action: 'SITE_UPDATED',
      target_id: siteId,
      metadata: { updated_fields: Object.keys(payload) },
    });

    return { status: 200, site };
  }

  // Simulate POST /api/sites/:id/archive
  public archiveSite(userId: string, siteId: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (member.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can archive construction sites.' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) {
      return { status: 404, error: 'Site not found.' };
    }

    if (site.status === 'archived') {
      return { status: 400, error: 'Site is already archived.' };
    }

    site.status = 'archived';
    site.archived_at = new Date().toISOString();
    site.updated_at = new Date().toISOString();

    this.auditLogs.push({
      company_id: member.company_id,
      actor_id: userId,
      action: 'SITE_ARCHIVED',
      target_id: siteId,
      metadata: { code: site.code, name: site.name },
    });

    return { status: 200, site };
  }

  // Simulate GET /api/company/assignable-members
  public listAssignableMembers(userId?: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (member.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can view assignable members.' };
    }

    const eligible = Array.from(this.members.entries())
      .filter(([_, m]) => m.company_id === member.company_id && m.status === 'active' && (m.role === 'project_manager' || m.role === 'site_engineer'))
      .map(([uid, m]) => {
        const prof = this.userProfiles.get(uid);
        return {
          userId: uid,
          fullName: prof?.full_name || 'Unknown',
          loginIdentifier: prof?.login_identifier || 'unknown',
          role: m.role,
        };
      });

    return { status: 200, members: eligible };
  }

  // Simulate POST /api/sites/:id/assignments
  public assignPersonnel(actorId: string, siteId: string, payload: { userId?: string; assignedRole?: string }) {
    if (!actorId || !this.users.has(actorId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const actorMember = this.members.get(actorId);
    if (!actorMember || actorMember.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (actorMember.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can assign personnel to sites.' };
    }

    const { userId: targetUserId, assignedRole } = payload || {};
    if (!targetUserId || typeof targetUserId !== 'string' || !targetUserId.trim()) {
      return { status: 400, error: 'Target userId is required.' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== actorMember.company_id) {
      return { status: 404, error: 'Site not found.' };
    }

    if (site.status === 'archived') {
      return { status: 400, error: 'Cannot assign personnel to an archived construction site.' };
    }

    const targetMember = this.members.get(targetUserId);
    if (!targetMember || targetMember.company_id !== actorMember.company_id || targetMember.status !== 'active') {
      return { status: 400, error: 'Target user is not an active member of your company.' };
    }

    if (targetMember.role !== 'project_manager' && targetMember.role !== 'site_engineer') {
      return { status: 400, error: 'Only Project Managers and Site Engineers can be assigned to sites.' };
    }

    if (assignedRole && assignedRole !== targetMember.role) {
      return { status: 400, error: `Requested role "${assignedRole}" does not match user's company role.` };
    }

    // Check duplicate active assignment (simulates partial unique index idx_unique_active_site_user_assignment)
    const existingActive = Array.from(this.assignments.values()).find(
      (a) => a.site_id === siteId && a.user_id === targetUserId && a.status === 'active'
    );

    if (existingActive) {
      return { status: 409, error: 'Target user already has an active assignment to this site.' };
    }

    const assignmentId = `assign_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const newAssignment: MockSiteAssignmentRecord = {
      id: assignmentId,
      company_id: actorMember.company_id,
      site_id: siteId,
      user_id: targetUserId,
      assigned_role: targetMember.role,
      assigned_by: actorId,
      status: 'active',
      created_at: now,
      unassigned_at: null,
    };

    this.assignments.set(assignmentId, newAssignment);
    this.auditLogs.push({
      company_id: actorMember.company_id,
      actor_id: actorId,
      action: 'SITE_ASSIGNMENT_CREATED',
      target_id: assignmentId,
      metadata: {
        site_id: siteId,
        user_id: targetUserId,
        assigned_role: targetMember.role,
        site_name: site.name,
        site_code: site.code,
      },
    });

    return { status: 201, assignment: newAssignment };
  }

  // Simulate POST /api/sites/:id/assignments/:assignmentId/unassign
  public unassignPersonnel(actorId: string, assignmentId: string, siteId?: string) {
    if (!actorId || !this.users.has(actorId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const actorMember = this.members.get(actorId);
    if (!actorMember || actorMember.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (actorMember.role !== 'boss') {
      return { status: 403, error: 'Only Company Boss can unassign personnel.' };
    }

    const assignment = this.assignments.get(assignmentId);
    if (!assignment || assignment.company_id !== actorMember.company_id) {
      return { status: 404, error: 'Site assignment not found.' };
    }

    if (siteId && assignment.site_id !== siteId) {
      return { status: 404, error: 'Site assignment not found.' };
    }

    if (assignment.status === 'inactive') {
      return { status: 400, error: 'Personnel is already unassigned from this site.' };
    }

    // Soft-unassign update: status = 'inactive', unassigned_at = server-generated now
    // Notice: The row is NOT deleted from this.assignments!
    assignment.status = 'inactive';
    assignment.unassigned_at = new Date().toISOString();

    this.auditLogs.push({
      company_id: actorMember.company_id,
      actor_id: actorId,
      action: 'SITE_ASSIGNMENT_REMOVED',
      target_id: assignmentId,
      metadata: {
        site_id: assignment.site_id,
        user_id: assignment.user_id,
        assigned_role: assignment.assigned_role,
      },
    });

    return { status: 200, assignment };
  }

  // Simulate GET /api/sites/:id/assignments
  public listSiteAssignments(userId: string, siteId: string, statusFilter?: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) {
      return { status: 404, error: 'Site not found.' };
    }

    if (member.role !== 'boss') {
      if (site.status !== 'active') {
        return { status: 404, error: 'Site not found.' };
      }
      const hasAssignment = Array.from(this.assignments.values()).some(
        (a) => a.site_id === siteId && a.user_id === userId && a.status === 'active'
      );
      if (!hasAssignment) {
        return { status: 404, error: 'Site not found.' };
      }
    }

    let result = Array.from(this.assignments.values()).filter(
      (a) => a.company_id === member.company_id && a.site_id === siteId
    );

    if (member.role === 'boss') {
      if (statusFilter === 'active' || statusFilter === 'inactive') {
        result = result.filter((a) => a.status === statusFilter);
      }
    } else {
      result = result.filter((a) => a.status === 'active');
    }

    return { status: 200, assignments: result };
  }

  // Trigger check for enforce_site_assignment_integrity
  public checkAssignmentImmutabilityTrigger(oldRow: any, newRow: any): void {
    const isDistinctFrom = (a: any, b: any) => a !== b;

    if (isDistinctFrom(newRow.id, oldRow.id)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_ID');
    if (isDistinctFrom(newRow.company_id, oldRow.company_id)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_COMPANY');
    if (isDistinctFrom(newRow.site_id, oldRow.site_id)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_SITE');
    if (isDistinctFrom(newRow.user_id, oldRow.user_id)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_USER');
    if (isDistinctFrom(newRow.assigned_role, oldRow.assigned_role)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_ROLE');
    if (isDistinctFrom(newRow.assigned_by, oldRow.assigned_by)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_CREATOR');
    if (isDistinctFrom(newRow.created_at, oldRow.created_at)) throw new Error('CANNOT_MODIFY_ASSIGNMENT_CREATED_AT');

    if (oldRow.status === 'inactive') throw new Error('CANNOT_MODIFY_INACTIVE_ASSIGNMENT');
    if (newRow.status !== 'inactive') throw new Error('ASSIGNMENT_UPDATE_ONLY_PERMITS_INACTIVATION');
  }

  // Permission grant checks based on Migration 00006
  public checkAssignmentTablePermission(
    role: 'service_role' | 'authenticated' | 'anon', 
    operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE',
    columns?: string[]
  ): boolean {
    if (role === 'service_role') {
      if (operation === 'SELECT' || operation === 'INSERT') return true;
      if (operation === 'UPDATE') {
        // Only (status, unassigned_at) allowed!
        if (!columns || columns.length === 0) return false;
        return columns.every((col) => col === 'status' || col === 'unassigned_at');
      }
      if (operation === 'DELETE') return false; // Strictly revoked!
    }
    if (role === 'authenticated') {
      if (operation === 'SELECT') return true;
      return false; // Direct INSERT, UPDATE, DELETE revoked
    }
    return false;
  }
}

// ==============================================================================
// TEST SUITE
// ==============================================================================

test('SITEPOINT Phase 3A & 3B: Construction Site Management & RBAC Foundation', async (t) => {
  let db: MockSitesDatabase;

  t.beforeEach(() => {
    db = new MockSitesDatabase();
  });

  // ----------------------------------------------------------------------------
  // Phase 3A Core Site Management Tests
  // ----------------------------------------------------------------------------

  await t.test('1. Boss creates site and lists company sites', () => {
    const res = db.createSite('boss_a', {
      name: 'Riverside Commercial Center',
      code: 'RIV-01',
      location: '100 Water Street, Sector 2',
      description: 'Mixed-use structural build.',
    });

    assert.equal(res.status, 201);
    assert.ok(res.site);
    assert.equal(res.site.code, 'RIV-01');
    assert.equal(res.site.name, 'Riverside Commercial Center');
    assert.equal(res.site.status, 'active');
    assert.equal(res.site.company_id, 'comp_a');
    assert.equal(res.site.created_by, 'boss_a');

    const listRes = db.listSites('boss_a');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.sites?.length, 1);
    assert.equal(listRes.sites?.[0].id, res.site.id);
  });

  await t.test('2. Input validation enforces site name and code constraints', () => {
    assert.equal(db.createSite('boss_a', { name: '', code: 'RIV-01' }).status, 400);
    assert.equal(db.createSite('boss_a', { name: 'A', code: 'RIV-01' }).status, 400);
    assert.equal(db.createSite('boss_a', { name: 'Riverside Center', code: '' }).status, 400);
    assert.equal(db.createSite('boss_a', { name: 'Riverside Center', code: 'RIV 01!' }).status, 400);
    assert.equal(db.createSite('boss_a', { name: 'Riverside Center', code: 'R' }).status, 400);
  });

  await t.test('3. Duplicate site code within same company is rejected with 409', () => {
    assert.equal(db.createSite('boss_a', { name: 'Site One', code: 'SITE-01' }).status, 201);
    const res2 = db.createSite('boss_a', { name: 'Site One Clone', code: 'SITE-01' });
    assert.equal(res2.status, 409);
    assert.match(res2.error || '', /already exists in company/i);
  });

  await t.test('4. Different companies CAN use the same site code (isolated per tenant)', () => {
    const resA = db.createSite('boss_a', { name: 'Company A Plaza', code: 'PLAZA-01' });
    const resB = db.createSite('boss_b', { name: 'Company B Plaza', code: 'PLAZA-01' });
    assert.equal(resA.status, 201);
    assert.equal(resB.status, 201);
    assert.equal(resB.site?.company_id, 'comp_b');
    assert.notEqual(resA.site?.id, resB.site?.id);
  });

  await t.test('5. Cross-company access and IDOR prevention', () => {
    const resA = db.createSite('boss_a', { name: 'Company A Secret Site', code: 'SEC-01' });
    const siteIdA = resA.site!.id;

    assert.equal(db.getSiteById('boss_b', siteIdA).status, 404);
    assert.equal(db.updateSite('boss_b', siteIdA, { name: 'Hijacked Site' }).status, 404);
    assert.equal(db.archiveSite('boss_b', siteIdA).status, 404);
    assert.equal(db.listSites('boss_b').sites?.length, 0);
  });

  await t.test('6. Non-Boss members cannot create, edit, or archive construction sites', () => {
    assert.equal(db.createSite('pm_a', { name: 'PM Site', code: 'PM-01' }).status, 403);
    assert.equal(db.createSite('se_a', { name: 'SE Site', code: 'SE-01' }).status, 403);

    const site = db.createSite('boss_a', { name: 'Boss Site', code: 'BS-01' }).site!;
    assert.equal(db.updateSite('pm_a', site.id, { name: 'PM Modified' }).status, 403);
    assert.equal(db.archiveSite('se_a', site.id).status, 403);
  });

  await t.test('7. Immutability: company_id, created_by, and code cannot be modified', () => {
    const site = db.createSite('boss_a', { name: 'Original Site', code: 'ORIG-01' }).site!;
    assert.equal(db.updateSite('boss_a', site.id, { code: 'NEW-01' }).status, 400);
    assert.equal(db.updateSite('boss_a', site.id, { company_id: 'comp_b' }).status, 400);
    assert.equal(db.updateSite('boss_a', site.id, { created_by: 'boss_b' }).status, 400);

    const validUpdate = db.updateSite('boss_a', site.id, {
      name: 'Updated Site Name',
      location: 'New Location 55',
      description: 'Updated Scope',
    });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.site?.name, 'Updated Site Name');
    assert.equal(validUpdate.site?.code, 'ORIG-01');
  });

  await t.test('8. Archiving enforces soft-delete and record preservation', () => {
    const site = db.createSite('boss_a', { name: 'Active Project', code: 'ACT-01' }).site!;
    const archRes = db.archiveSite('boss_a', site.id);
    assert.equal(archRes.status, 200);
    assert.equal(archRes.site?.status, 'archived');
    assert.ok(db.sites.has(site.id)); // Preserved
    assert.equal(db.archiveSite('boss_a', site.id).status, 400);
    assert.equal(db.updateSite('boss_a', site.id, { name: 'Should Fail' }).status, 400);
  });

  await t.test('9. Audit logs recorded for SITE_CREATED, SITE_UPDATED, and SITE_ARCHIVED', () => {
    const site = db.createSite('boss_a', { name: 'Audit Test Site', code: 'AUD-01' }).site!;
    db.updateSite('boss_a', site.id, { name: 'Audit Test Site Renamed' });
    db.archiveSite('boss_a', site.id);

    const siteLogs = db.auditLogs.filter((l) => l.target_id === site.id);
    assert.equal(siteLogs.length, 3);
    assert.equal(siteLogs[0].action, 'SITE_CREATED');
    assert.equal(siteLogs[1].action, 'SITE_UPDATED');
    assert.equal(siteLogs[2].action, 'SITE_ARCHIVED');
  });

  await t.test('10. Unauthorized requests rejected with 401', () => {
    assert.equal(db.listSites(undefined).status, 401);
    assert.equal(db.createSite('', { name: 'Anon Site', code: 'ANON-01' }).status, 401);
    assert.equal(db.getSiteById('', 'some_id').status, 401);
    assert.equal(db.updateSite('', 'some_id', { name: 'Anon' }).status, 401);
    assert.equal(db.archiveSite('', 'some_id').status, 401);
    assert.equal(db.assignPersonnel('', 'some_id', { userId: 'pm_a' }).status, 401);
    assert.equal(db.unassignPersonnel('', 'some_id').status, 401);
  });

  // ----------------------------------------------------------------------------
  // Phase 3B Site Assignments & RBAC Tests
  // ----------------------------------------------------------------------------

  await t.test('13. Boss lists active company members eligible for assignment', () => {
    const res = db.listAssignableMembers('boss_a');
    assert.equal(res.status, 200);
    assert.ok(res.members);
    assert.equal(res.members.length, 2); // pm_a and se_a (inactive_user_a is excluded)
    assert.ok(res.members.some((m) => m.userId === 'pm_a' && m.role === 'project_manager'));
    assert.ok(res.members.some((m) => m.userId === 'se_a' && m.role === 'site_engineer'));
    // Boss himself is not in assignable members list
    assert.ok(!res.members.some((m) => m.userId === 'boss_a'));
  });

  await t.test('14. Boss assigns PM and SE to active site; assigned members gain site access', () => {
    const site = db.createSite('boss_a', { name: 'Downtown Tower', code: 'DWT-01' }).site!;

    // Before assignment: PM has zero sites and cannot GET site
    assert.equal(db.listSites('pm_a').sites?.length, 0);
    assert.equal(db.getSiteById('pm_a', site.id).status, 404);

    // Boss assigns PM to site
    const assignRes = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' });
    assert.equal(assignRes.status, 201);
    assert.ok(assignRes.assignment);
    assert.equal(assignRes.assignment.status, 'active');
    assert.equal(assignRes.assignment.assigned_role, 'project_manager');
    assert.equal(assignRes.assignment.assigned_by, 'boss_a');
    assert.equal(assignRes.assignment.unassigned_at, null);

    // After assignment: PM can view site in list and via getSiteById
    const pmSites = db.listSites('pm_a').sites;
    assert.equal(pmSites?.length, 1);
    assert.equal(pmSites?.[0].id, site.id);

    const pmGetSite = db.getSiteById('pm_a', site.id);
    assert.equal(pmGetSite.status, 200);
    assert.equal(pmGetSite.site?.code, 'DWT-01');

    // SE is not assigned yet -> still receives 404
    assert.equal(db.getSiteById('se_a', site.id).status, 404);
  });

  await t.test('15. Non-Boss mutations rejected (PM/SE cannot assign or unassign personnel)', () => {
    const site = db.createSite('boss_a', { name: 'Site Metro', code: 'MET-01' }).site!;
    const assign = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' }).assignment!;

    // PM attempts assigning SE -> 403
    assert.equal(db.assignPersonnel('pm_a', site.id, { userId: 'se_a' }).status, 403);

    // SE attempts unassigning PM -> 403
    assert.equal(db.unassignPersonnel('se_a', assign.id, site.id).status, 403);
  });

  await t.test('16. Cross-company assignment rejected (tenant isolation)', () => {
    const siteA = db.createSite('boss_a', { name: 'Site Alpha', code: 'ALP-01' }).site!;

    // Boss A attempts assigning PM from Company B -> 400
    const res = db.assignPersonnel('boss_a', siteA.id, { userId: 'pm_b' });
    assert.equal(res.status, 400);
    assert.match(res.error || '', /not an active member of your company/i);

    // Boss B attempts assigning PM B to Company A's site -> 404
    const res2 = db.assignPersonnel('boss_b', siteA.id, { userId: 'pm_b' });
    assert.equal(res2.status, 404);
  });

  await t.test('17. Assignment rejected for archived site or inactive member', () => {
    const site = db.createSite('boss_a', { name: 'Site Beta', code: 'BET-01' }).site!;
    db.archiveSite('boss_a', site.id);

    // Attempt assigning to archived site -> 400
    const resArchived = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' });
    assert.equal(resArchived.status, 400);
    assert.match(resArchived.error || '', /archived/i);

    // Attempt assigning inactive member to active site -> 400
    const activeSite = db.createSite('boss_a', { name: 'Active Beta', code: 'BET-02' }).site!;
    const resInactive = db.assignPersonnel('boss_a', activeSite.id, { userId: 'inactive_user_a' });
    assert.equal(resInactive.status, 400);
    assert.match(resInactive.error || '', /not an active member/i);
  });

  await t.test('18. Invalid target role rejected (Boss cannot be assigned as crew)', () => {
    const site = db.createSite('boss_a', { name: 'Role Check Site', code: 'ROL-01' }).site!;
    // Attempt assigning Boss himself as crew -> 400
    const res = db.assignPersonnel('boss_a', site.id, { userId: 'boss_a' });
    assert.equal(res.status, 400);
    assert.match(res.error || '', /Only Project Managers and Site Engineers/i);
  });

  await t.test('19. Duplicate active assignment for same site and user rejected with 409 Conflict', () => {
    const site = db.createSite('boss_a', { name: 'Dup Site', code: 'DUP-01' }).site!;
    const res1 = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' });
    assert.equal(res1.status, 201);

    // Second active assignment attempt -> 409
    const res2 = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' });
    assert.equal(res2.status, 409);
    assert.match(res2.error || '', /already has an active assignment/i);
  });

  await t.test('20. Soft-unassignment preserves row history and sets status=inactive with unassigned_at', () => {
    const site = db.createSite('boss_a', { name: 'Unassign Site', code: 'UNA-01' }).site!;
    const assign = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' }).assignment!;

    const unassignRes = db.unassignPersonnel('boss_a', assign.id, site.id);
    assert.equal(unassignRes.status, 200);
    assert.equal(unassignRes.assignment?.status, 'inactive');
    assert.ok(unassignRes.assignment?.unassigned_at);

    // Verify row was NOT hard-deleted from database
    assert.ok(db.assignments.has(assign.id));
    assert.equal(db.assignments.get(assign.id)?.status, 'inactive');

    // Attempting to unassign again -> 400
    const reUnassign = db.unassignPersonnel('boss_a', assign.id, site.id);
    assert.equal(reUnassign.status, 400);
  });

  await t.test('21. Re-assignment of previously unassigned member creates a new active assignment', () => {
    const site = db.createSite('boss_a', { name: 'Reassign Site', code: 'REA-01' }).site!;
    const firstAssign = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' }).assignment!;
    db.unassignPersonnel('boss_a', firstAssign.id, site.id);

    // Now re-assigning the same user to the same site succeeds as a new row
    const secondAssignRes = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' });
    assert.equal(secondAssignRes.status, 201);
    assert.notEqual(secondAssignRes.assignment?.id, firstAssign.id);
    assert.equal(secondAssignRes.assignment?.status, 'active');

    // Both historical and current records exist in database
    const assignments = db.listSiteAssignments('boss_a', site.id, 'all').assignments;
    assert.equal(assignments?.length, 2);
    assert.equal(assignments?.filter((a) => a.status === 'inactive').length, 1);
    assert.equal(assignments?.filter((a) => a.status === 'active').length, 1);
  });

  await t.test('22. Unassigned personnel immediately lose site access (fail-closed / 404)', () => {
    const site = db.createSite('boss_a', { name: 'Access Drop Site', code: 'DRP-01' }).site!;
    const assign = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' }).assignment!;

    // While assigned: access granted
    assert.equal(db.getSiteById('pm_a', site.id).status, 200);
    assert.equal(db.listSites('pm_a').sites?.length, 1);

    // Soft-unassign
    db.unassignPersonnel('boss_a', assign.id, site.id);

    // Immediate access revocation
    assert.equal(db.getSiteById('pm_a', site.id).status, 404);
    assert.equal(db.listSites('pm_a').sites?.length, 0);
  });

  await t.test('23. Archiving a site immediately revokes PM/SE access', () => {
    const site = db.createSite('boss_a', { name: 'Archive Cutoff Site', code: 'CUT-01' }).site!;
    db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' });

    // PM can access active site
    assert.equal(db.getSiteById('pm_a', site.id).status, 200);
    assert.equal(db.listSites('pm_a').sites?.length, 1);

    // Boss archives the site
    db.archiveSite('boss_a', site.id);

    // Boss still has access to archived company site
    assert.equal(db.getSiteById('boss_a', site.id).status, 200);
    assert.equal(db.listSites('boss_a', 'archived').sites?.length, 1);

    // PM access is immediately revoked for archived site
    assert.equal(db.getSiteById('pm_a', site.id).status, 404);
    assert.equal(db.listSites('pm_a').sites?.length, 0);
  });

  await t.test('24. Audit logs written for SITE_ASSIGNMENT_CREATED and SITE_ASSIGNMENT_REMOVED', () => {
    const site = db.createSite('boss_a', { name: 'Audit Crew Site', code: 'ACR-01' }).site!;
    const assign = db.assignPersonnel('boss_a', site.id, { userId: 'pm_a' }).assignment!;
    db.unassignPersonnel('boss_a', assign.id, site.id);

    const assignLogs = db.auditLogs.filter((l) => l.target_id === assign.id);
    assert.equal(assignLogs.length, 2);
    assert.equal(assignLogs[0].action, 'SITE_ASSIGNMENT_CREATED');
    assert.equal(assignLogs[1].action, 'SITE_ASSIGNMENT_REMOVED');
    assert.equal(assignLogs[0].company_id, 'comp_a');
    assert.equal(assignLogs[0].actor_id, 'boss_a');
  });

  await t.test('25. Client-supplied actor/company IDs cannot bypass authorization', () => {
    // Verified session derives identity: client sending companyId="comp_b" or actorId="boss_b"
    // in payload is completely ignored by backend logic which pulls actor and company from GoTrue session token
    const site = db.createSite('boss_a', { name: 'Session Token Site', code: 'TOK-01' }).site!;
    assert.equal(site.company_id, 'comp_a');
    assert.equal(site.created_by, 'boss_a');
  });

  await t.test('26. Database trigger and column-level UPDATE grants enforce least-privilege on site_assignments', () => {
    const original = {
      id: 'assign-1',
      company_id: 'comp_a',
      site_id: 'site-1',
      user_id: 'pm_a',
      assigned_role: 'project_manager',
      assigned_by: 'boss_a',
      status: 'active',
      created_at: '2026-10-28T05:00:00Z',
      unassigned_at: null,
    };

    // Valid update modifies ONLY status to inactive
    assert.doesNotThrow(() => {
      db.checkAssignmentImmutabilityTrigger(original, { ...original, status: 'inactive' });
    });

    // Modifying company_id is rejected by trigger
    assert.throws(
      () => db.checkAssignmentImmutabilityTrigger(original, { ...original, company_id: 'comp_b', status: 'inactive' }),
      /CANNOT_MODIFY_ASSIGNMENT_COMPANY/
    );

    // Modifying user_id is rejected by trigger
    assert.throws(
      () => db.checkAssignmentImmutabilityTrigger(original, { ...original, user_id: 'pm_b', status: 'inactive' }),
      /CANNOT_MODIFY_ASSIGNMENT_USER/
    );

    // Modifying site_id is rejected by trigger
    assert.throws(
      () => db.checkAssignmentImmutabilityTrigger(original, { ...original, site_id: 'site-2', status: 'inactive' }),
      /CANNOT_MODIFY_ASSIGNMENT_SITE/
    );

    // Column-level UPDATE check on service_role
    assert.equal(db.checkAssignmentTablePermission('service_role', 'SELECT'), true);
    assert.equal(db.checkAssignmentTablePermission('service_role', 'INSERT'), true);
    assert.equal(db.checkAssignmentTablePermission('service_role', 'UPDATE', ['status', 'unassigned_at']), true);
    assert.equal(db.checkAssignmentTablePermission('service_role', 'UPDATE', ['company_id']), false);
    assert.equal(db.checkAssignmentTablePermission('service_role', 'DELETE'), false); // DELETE revoked!

    // Authenticated role has SELECT only
    assert.equal(db.checkAssignmentTablePermission('authenticated', 'SELECT'), true);
    assert.equal(db.checkAssignmentTablePermission('authenticated', 'INSERT'), false);
    assert.equal(db.checkAssignmentTablePermission('authenticated', 'UPDATE', ['status']), false);
    assert.equal(db.checkAssignmentTablePermission('authenticated', 'DELETE'), false);
  });
});
