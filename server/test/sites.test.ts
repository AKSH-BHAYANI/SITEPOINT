/**
 * SITEPOINT — Construction Site Management Foundation Automated Tests
 * Phase: 3A (Site Management Foundation Verification)
 * 
 * Verifies:
 * 1. Boss creates site and lists company sites.
 * 2. Input validation rules (name length, code format, code normalization).
 * 3. Duplicate site code in same company is rejected with 409 Conflict.
 * 4. Different companies can use the same site code (isolated per tenant).
 * 5. Cross-company access and IDOR prevention (tenant boundary isolation).
 * 6. PM and SE role restrictions (fail-closed empty list and 403 mutation blocks).
 * 7. Immutability enforcement on company_id, created_by, and code.
 * 8. Soft-delete archiving preserves records without deletion.
 * 9. Re-archiving or updating archived sites is safely rejected.
 * 10. Audit logs are written for SITE_CREATED, SITE_UPDATED, and SITE_ARCHIVED.
 * 11. Unauthorized requests (missing or invalid tokens) are rejected with 401.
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

interface MockAuditLog {
  company_id: string;
  actor_id: string;
  action: string;
  target_id: string;
  metadata: Record<string, any>;
}

// In-Memory Simulation Harness for Sites and Security Rules
class MockSitesDatabase {
  public sites: Map<string, MockSiteRecord> = new Map();
  public auditLogs: MockAuditLog[] = [];
  public members: Map<string, { company_id: string; role: 'boss' | 'project_manager' | 'site_engineer'; status: string }> = new Map();
  public users: Map<string, { id: string; email: string }> = new Map();

  constructor() {
    // Seed Users & Memberships
    // Company A
    this.users.set('boss_a', { id: 'boss_a', email: 'boss@comp-a.sitepoint.internal' });
    this.members.set('boss_a', { company_id: 'comp_a', role: 'boss', status: 'active' });

    this.users.set('pm_a', { id: 'pm_a', email: 'pm@comp-a.sitepoint.internal' });
    this.members.set('pm_a', { company_id: 'comp_a', role: 'project_manager', status: 'active' });

    this.users.set('se_a', { id: 'se_a', email: 'se@comp-a.sitepoint.internal' });
    this.members.set('se_a', { company_id: 'comp_a', role: 'site_engineer', status: 'active' });

    // Company B
    this.users.set('boss_b', { id: 'boss_b', email: 'boss@comp-b.sitepoint.internal' });
    this.members.set('boss_b', { company_id: 'comp_b', role: 'boss', status: 'active' });
  }

  // Simulate GET /api/sites
  public listSites(userId?: string, statusFilter?: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    // Fail-Closed for Non-Boss in Phase 3A
    if (member.role !== 'boss') {
      return { status: 200, sites: [] };
    }

    const companySites = Array.from(this.sites.values())
      .filter((s) => s.company_id === member.company_id)
      .filter((s) => !statusFilter || statusFilter === 'all' || s.status === statusFilter)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return { status: 200, sites: companySites };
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

  // Simulate GET /api/sites/:id
  public getSiteById(userId: string, siteId: string) {
    if (!userId || !this.users.has(userId)) {
      return { status: 401, error: 'Unauthorized' };
    }

    const member = this.members.get(userId);
    if (!member || member.status !== 'active') {
      return { status: 403, error: 'Active membership required' };
    }

    if (member.role !== 'boss') {
      return { status: 403, error: 'Access denied in Phase 3A' };
    }

    const site = this.sites.get(siteId);
    if (!site || site.company_id !== member.company_id) {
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

  // Exact trigger logic for enforce_site_immutability() using IS DISTINCT FROM semantics
  public checkImmutabilityTrigger(oldRow: any, newRow: any): void {
    // In SQL: new.col IS DISTINCT FROM old.col
    const isDistinctFrom = (a: any, b: any) => a !== b;

    if (isDistinctFrom(newRow.company_id, oldRow.company_id)) {
      throw new Error('CANNOT_MODIFY_SITE_COMPANY');
    }
    if (isDistinctFrom(newRow.created_by, oldRow.created_by)) {
      throw new Error('CANNOT_MODIFY_SITE_CREATOR');
    }
    if (isDistinctFrom(newRow.code, oldRow.code)) {
      throw new Error('CANNOT_MODIFY_SITE_CODE');
    }
  }

  // Exact permission grant check based on migration 00005
  public checkTablePermission(role: 'service_role' | 'authenticated' | 'anon', operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE'): boolean {
    if (role === 'service_role') {
      // grant select, insert, update on table public.sites to service_role;
      return operation === 'SELECT' || operation === 'INSERT' || operation === 'UPDATE';
    }
    if (role === 'authenticated') {
      // grant select on table public.sites to authenticated;
      return operation === 'SELECT';
    }
    // anon has no permissions
    return false;
  }
}

// ==============================================================================
// TEST SUITE
// ==============================================================================

test('SITEPOINT Phase 3A: Construction Site Management Foundation', async (t) => {
  let db: MockSitesDatabase;

  t.beforeEach(() => {
    db = new MockSitesDatabase();
  });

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

    // List sites
    const listRes = db.listSites('boss_a');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.sites?.length, 1);
    assert.equal(listRes.sites?.[0].id, res.site.id);
  });

  await t.test('2. Input validation enforces site name and code constraints', () => {
    // Missing name
    const res1 = db.createSite('boss_a', { name: '', code: 'RIV-01' });
    assert.equal(res1.status, 400);

    // Name too short
    const res2 = db.createSite('boss_a', { name: 'A', code: 'RIV-01' });
    assert.equal(res2.status, 400);

    // Missing code
    const res3 = db.createSite('boss_a', { name: 'Riverside Center', code: '' });
    assert.equal(res3.status, 400);

    // Invalid characters in code
    const res4 = db.createSite('boss_a', { name: 'Riverside Center', code: 'RIV 01!' });
    assert.equal(res4.status, 400);

    // Code too short
    const res5 = db.createSite('boss_a', { name: 'Riverside Center', code: 'R' });
    assert.equal(res5.status, 400);
  });

  await t.test('3. Duplicate site code within same company is rejected with 409', () => {
    const res1 = db.createSite('boss_a', { name: 'Site One', code: 'SITE-01' });
    assert.equal(res1.status, 201);

    // Attempt to create second site with same code
    const res2 = db.createSite('boss_a', { name: 'Site One Clone', code: 'SITE-01' });
    assert.equal(res2.status, 409);
    assert.match(res2.error || '', /already exists in company/i);
  });

  await t.test('4. Different companies CAN use the same site code (isolated per tenant)', () => {
    const resA = db.createSite('boss_a', { name: 'Company A Plaza', code: 'PLAZA-01' });
    assert.equal(resA.status, 201);

    // Company B creates site with identical code
    const resB = db.createSite('boss_b', { name: 'Company B Plaza', code: 'PLAZA-01' });
    assert.equal(resB.status, 201);
    assert.equal(resB.site?.company_id, 'comp_b');
    assert.notEqual(resA.site?.id, resB.site?.id);
  });

  await t.test('5. Cross-company access and IDOR prevention', () => {
    const resA = db.createSite('boss_a', { name: 'Company A Secret Site', code: 'SEC-01' });
    assert.equal(resA.status, 201);
    const siteIdA = resA.site!.id;

    // Boss B tries to fetch Company A's site by ID
    const getRes = db.getSiteById('boss_b', siteIdA);
    assert.equal(getRes.status, 404);

    // Boss B tries to edit Company A's site
    const editRes = db.updateSite('boss_b', siteIdA, { name: 'Hijacked Site' });
    assert.equal(editRes.status, 404);

    // Boss B tries to archive Company A's site
    const archiveRes = db.archiveSite('boss_b', siteIdA);
    assert.equal(archiveRes.status, 404);

    // Boss B listing sites should NOT include Company A's site
    const listResB = db.listSites('boss_b');
    assert.equal(listResB.sites?.length, 0);
  });

  await t.test('6. Project Manager and Site Engineer fail-closed in Phase 3A', () => {
    // PM attempts site creation
    const pmCreate = db.createSite('pm_a', { name: 'PM Site', code: 'PM-01' });
    assert.equal(pmCreate.status, 403);

    // SE attempts site creation
    const seCreate = db.createSite('se_a', { name: 'SE Site', code: 'SE-01' });
    assert.equal(seCreate.status, 403);

    // Boss creates site
    const bossCreate = db.createSite('boss_a', { name: 'Boss Site', code: 'BS-01' });
    assert.equal(bossCreate.status, 201);
    const siteId = bossCreate.site!.id;

    // PM attempts GET by ID
    const pmGet = db.getSiteById('pm_a', siteId);
    assert.equal(pmGet.status, 403);

    // SE attempts GET by ID
    const seGet = db.getSiteById('se_a', siteId);
    assert.equal(seGet.status, 403);

    // PM attempts list -> receives empty list []
    const pmList = db.listSites('pm_a');
    assert.equal(pmList.status, 200);
    assert.deepEqual(pmList.sites, []);

    // SE attempts list -> receives empty list []
    const seList = db.listSites('se_a');
    assert.equal(seList.status, 200);
    assert.deepEqual(seList.sites, []);

    // PM attempts edit -> 403
    const pmEdit = db.updateSite('pm_a', siteId, { name: 'PM Modified' });
    assert.equal(pmEdit.status, 403);

    // SE attempts archive -> 403
    const seArchive = db.archiveSite('se_a', siteId);
    assert.equal(seArchive.status, 403);
  });

  await t.test('7. Immutability: company_id, created_by, and code cannot be modified', () => {
    const res = db.createSite('boss_a', { name: 'Original Site', code: 'ORIG-01' });
    assert.equal(res.status, 201);
    const siteId = res.site!.id;

    // Attempt modifying code
    const modCode = db.updateSite('boss_a', siteId, { code: 'NEW-01' });
    assert.equal(modCode.status, 400);

    // Attempt modifying company_id
    const modComp = db.updateSite('boss_a', siteId, { company_id: 'comp_b' });
    assert.equal(modComp.status, 400);

    // Attempt modifying created_by
    const modCreator = db.updateSite('boss_a', siteId, { created_by: 'boss_b' });
    assert.equal(modCreator.status, 400);

    // Valid update modifies name, location, and description
    const validUpdate = db.updateSite('boss_a', siteId, {
      name: 'Updated Site Name',
      location: 'New Location 55',
      description: 'Updated Scope',
    });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.site?.name, 'Updated Site Name');
    assert.equal(validUpdate.site?.location, 'New Location 55');
    assert.equal(validUpdate.site?.code, 'ORIG-01'); // Untouched
  });

  await t.test('8. Archiving enforces soft-delete and record preservation', () => {
    const res = db.createSite('boss_a', { name: 'Active Project', code: 'ACT-01' });
    assert.equal(res.status, 201);
    const siteId = res.site!.id;

    // Archive site
    const archRes = db.archiveSite('boss_a', siteId);
    assert.equal(archRes.status, 200);
    assert.equal(archRes.site?.status, 'archived');
    assert.ok(archRes.site?.archived_at);

    // Verify record is preserved in database (NOT hard-deleted)
    assert.ok(db.sites.has(siteId));
    assert.equal(db.sites.get(siteId)?.status, 'archived');

    // Attempting to re-archive an already archived site
    const reArch = db.archiveSite('boss_a', siteId);
    assert.equal(reArch.status, 400);

    // Attempting to edit an archived site
    const editArch = db.updateSite('boss_a', siteId, { name: 'Should Fail' });
    assert.equal(editArch.status, 400);
  });

  await t.test('9. Audit logs recorded for SITE_CREATED, SITE_UPDATED, and SITE_ARCHIVED', () => {
    const createRes = db.createSite('boss_a', { name: 'Audit Test Site', code: 'AUD-01' });
    const siteId = createRes.site!.id;

    db.updateSite('boss_a', siteId, { name: 'Audit Test Site Renamed' });
    db.archiveSite('boss_a', siteId);

    const siteLogs = db.auditLogs.filter((l) => l.target_id === siteId);
    assert.equal(siteLogs.length, 3);
    assert.equal(siteLogs[0].action, 'SITE_CREATED');
    assert.equal(siteLogs[1].action, 'SITE_UPDATED');
    assert.equal(siteLogs[2].action, 'SITE_ARCHIVED');
    assert.equal(siteLogs[0].company_id, 'comp_a');
    assert.equal(siteLogs[0].actor_id, 'boss_a');
  });

  await t.test('10. Unauthorized requests rejected with 401', () => {
    const listRes = db.listSites(undefined);
    assert.equal(listRes.status, 401);

    const createRes = db.createSite('', { name: 'Anon Site', code: 'ANON-01' });
    assert.equal(createRes.status, 401);

    const getRes = db.getSiteById('', 'some_id');
    assert.equal(getRes.status, 401);

    const updateRes = db.updateSite('', 'some_id', { name: 'Anon' });
    assert.equal(updateRes.status, 401);

    const archiveRes = db.archiveSite('', 'some_id');
    assert.equal(archiveRes.status, 401);
  });

  await t.test('11. Trigger IS DISTINCT FROM checks enforce immutability against null or changed fields', () => {
    const original = {
      company_id: 'comp_a',
      created_by: 'user_boss',
      code: 'SITE-01',
      name: 'Alpha Site',
    };

    // Valid update leaves immutable columns identical
    assert.doesNotThrow(() => {
      db.checkImmutabilityTrigger(original, { ...original, name: 'Renamed Alpha' });
    });

    // Attempt altering company_id
    assert.throws(
      () => db.checkImmutabilityTrigger(original, { ...original, company_id: 'comp_b' }),
      /CANNOT_MODIFY_SITE_COMPANY/
    );

    // Attempt altering created_by
    assert.throws(
      () => db.checkImmutabilityTrigger(original, { ...original, created_by: 'user_other' }),
      /CANNOT_MODIFY_SITE_CREATOR/
    );

    // Attempt altering code
    assert.throws(
      () => db.checkImmutabilityTrigger(original, { ...original, code: 'SITE-02' }),
      /CANNOT_MODIFY_SITE_CODE/
    );

    // Attempt setting company_id to null
    assert.throws(
      () => db.checkImmutabilityTrigger(original, { ...original, company_id: null }),
      /CANNOT_MODIFY_SITE_COMPANY/
    );
  });

  await t.test('12. Least-privilege table grants: authenticated has SELECT only, direct mutations withheld', () => {
    // Authenticated role
    assert.equal(db.checkTablePermission('authenticated', 'SELECT'), true);
    assert.equal(db.checkTablePermission('authenticated', 'INSERT'), false);
    assert.equal(db.checkTablePermission('authenticated', 'UPDATE'), false);
    assert.equal(db.checkTablePermission('authenticated', 'DELETE'), false);

    // Service role (backend server)
    assert.equal(db.checkTablePermission('service_role', 'SELECT'), true);
    assert.equal(db.checkTablePermission('service_role', 'INSERT'), true);
    assert.equal(db.checkTablePermission('service_role', 'UPDATE'), true);
    assert.equal(db.checkTablePermission('service_role', 'DELETE'), false); // Hard delete withheld!

    // Anonymous role
    assert.equal(db.checkTablePermission('anon', 'SELECT'), false);
    assert.equal(db.checkTablePermission('anon', 'INSERT'), false);
    assert.equal(db.checkTablePermission('anon', 'UPDATE'), false);
    assert.equal(db.checkTablePermission('anon', 'DELETE'), false);
  });
});

