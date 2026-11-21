/**
 * SITEPOINT 2.0 — Migration 00020 Compatibility, Company Lifecycle Enforcement &
 * Super Admin Company Management Test Suite (100% Mocked — Zero Production Mutations)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import { app as honoApp } from '../../functions/app.ts';
import { resetRateLimitsForTests as resetHonoRateLimits } from '../../functions/lib/rate-limit.ts';
import { resetRateLimitsForTests as resetExpressRateLimits } from '../lib/rate-limit.ts';
import { verifyActiveSession as verifyHonoActiveSession } from '../../functions/lib/auth-middleware.ts';
import { verifyActiveSession as verifyExpressActiveSession } from '../lib/auth-middleware.ts';
import { createAdminCompaniesRouter } from '../routes/admin-companies.ts';
import { sha256Hex } from '../../functions/routes/auth.ts';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const INACTIVE_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const BOSS_ID = '33333333-3333-4333-8333-333333333333';
const PM_ID = '44444444-4444-4444-8444-444444444444';
const SPOOF_USER_ID = '55555555-5555-4555-8555-555555555555';
const COMP_ACTIVE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMP_SUSPENDED_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const COMP_ARCHIVED_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SITE_1_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ONB_REQ_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

interface MockCompany {
  id: string;
  name: string;
  slug: string;
  status?: 'active' | 'suspended' | 'archived' | (string & {}) | null;
  status_reason: string | null;
  status_updated_at: string | null;
  status_updated_by: string | null;
  archived_at: string | null;
  archived_by: string | null;
  archive_reason: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

function createMigration00020MockDb() {
  const now = '2026-04-10T08:00:00.000Z';

  const state = {
    authUsersByToken: new Map<string, any>([
      ['token-admin', { id: ADMIN_ID, email: 'superadmin@sitepoint.app', user_metadata: {} }],
      ['token-inactive-admin', { id: INACTIVE_ADMIN_ID, email: 'former@sitepoint.app', user_metadata: {} }],
      ['token-boss', { id: BOSS_ID, email: 'boss@alpha-build.test', user_metadata: { full_name: 'Alice Boss' } }],
      ['token-pm', { id: PM_ID, email: 'pm@alpha-build.test', user_metadata: { full_name: 'Bob PM' } }],
      [
        'token-spoof',
        {
          id: SPOOF_USER_ID,
          email: 'attacker@evil.test',
          user_metadata: { role: 'super_admin', is_super_admin: true },
        },
      ],
    ]),
    sitepointAdmins: new Map<string, any>([
      [
        ADMIN_ID,
        {
          user_id: ADMIN_ID,
          email: 'superadmin@sitepoint.app',
          full_name: 'Primary Super Admin',
          is_active: true,
        },
      ],
      [
        INACTIVE_ADMIN_ID,
        {
          user_id: INACTIVE_ADMIN_ID,
          email: 'former@sitepoint.app',
          full_name: 'Revoked Admin',
          is_active: false,
        },
      ],
    ]),
    companies: new Map<string, MockCompany>([
      [
        COMP_ACTIVE_ID,
        {
          id: COMP_ACTIVE_ID,
          name: 'Alpha Civil Works',
          slug: 'alpha-civil',
          status: 'active',
          status_reason: null,
          status_updated_at: null,
          status_updated_by: null,
          archived_at: null,
          archived_by: null,
          archive_reason: null,
          created_by: BOSS_ID,
          created_at: now,
          updated_at: now,
        },
      ],
      [
        COMP_SUSPENDED_ID,
        {
          id: COMP_SUSPENDED_ID,
          name: 'Beta Earthworks',
          slug: 'beta-earthworks',
          status: 'suspended',
          status_reason: 'Billing hold pending verification',
          status_updated_at: '2026-04-12T10:00:00.000Z',
          status_updated_by: ADMIN_ID,
          archived_at: null,
          archived_by: null,
          archive_reason: null,
          created_by: BOSS_ID,
          created_at: '2026-04-01T08:00:00.000Z',
          updated_at: '2026-04-12T10:00:00.000Z',
        },
      ],
      [
        COMP_ARCHIVED_ID,
        {
          id: COMP_ARCHIVED_ID,
          name: 'Gamma Legacy Projects',
          slug: 'gamma-legacy',
          status: 'archived',
          status_reason: 'Contract completed and archived',
          status_updated_at: '2026-04-14T12:00:00.000Z',
          status_updated_by: ADMIN_ID,
          archived_at: '2026-04-14T12:00:00.000Z',
          archived_by: ADMIN_ID,
          archive_reason: 'Contract completed and archived',
          created_by: BOSS_ID,
          created_at: '2026-03-20T08:00:00.000Z',
          updated_at: '2026-04-14T12:00:00.000Z',
        },
      ],
    ]),
    companyMembers: [
      {
        id: 'mem-1',
        company_id: COMP_ACTIVE_ID,
        user_id: BOSS_ID,
        role: 'boss',
        status: 'active',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'mem-2',
        company_id: COMP_ACTIVE_ID,
        user_id: PM_ID,
        role: 'project_manager',
        status: 'active',
        created_at: now,
        updated_at: now,
      },
    ] as any[],
    userProfiles: new Map<string, any>([
      [
        BOSS_ID,
        {
          id: BOSS_ID,
          full_name: 'Alice Boss',
          login_identifier: 'boss@alpha-build.test',
          phone_number: '+1-555-0100',
        },
      ],
      [
        PM_ID,
        {
          id: PM_ID,
          full_name: 'Bob PM',
          login_identifier: 'pm@alpha-build.test',
          phone_number: null,
        },
      ],
    ]),
    sites: [
      {
        id: SITE_1_ID,
        company_id: COMP_ACTIVE_ID,
        name: 'Downtown Metro Tower',
        code: 'DMT-01',
        location: 'Central District',
        description: 'Main concrete core',
        status: 'active',
        created_by: BOSS_ID,
        created_at: now,
        updated_at: now,
        archived_at: null,
      },
    ] as any[],
    invitations: [] as any[],
    onboardingRequests: [
      {
        id: ONB_REQ_ID,
        company_name: 'Alpha Civil Works',
        requested_slug: 'alpha-civil',
        boss_full_name: 'Alice Boss',
        business_email: 'boss@alpha-build.test',
        status: 'completed',
        reviewed_at: now,
        approved_company_id: COMP_ACTIVE_ID,
        created_at: now,
      },
    ] as any[],
    platformAuditLogs: [
      {
        id: 'log-seed-1',
        actor_user_id: ADMIN_ID,
        action: 'ONBOARDING_REQUEST_APPROVED',
        target_type: 'onboarding_request',
        target_id: ONB_REQ_ID,
        metadata: { company_name: 'Alpha Civil Works', company_slug: 'alpha-civil' },
        ip_address: '127.0.0.1',
        user_agent: 'test-agent',
        created_at: '2026-04-10T07:00:00.000Z',
      },
    ] as any[],
    rpcCalls: [] as { fn: string; params: Record<string, any> }[],
    createUserCalls: 0,
    forceRpcError: null as string | null,
    forceCompanyQueryError: null as string | null,
  };

  function getRows(table: string): any[] {
    switch (table) {
      case 'companies':
        return Array.from(state.companies.values()).map((r) => ({ ...r }));
      case 'company_members':
        return state.companyMembers.map((m) => ({
          ...m,
          company: state.companies.get(m.company_id) || null,
        }));
      case 'user_profiles':
        return Array.from(state.userProfiles.values()).map((r) => ({ ...r }));
      case 'sitepoint_admins':
        return Array.from(state.sitepointAdmins.values()).map((r) => ({ ...r }));
      case 'sites':
        return state.sites.map((s) => ({ ...s }));
      case 'invitations':
        return state.invitations.map((inv) => ({
          ...inv,
          company: state.companies.get(inv.company_id) || null,
        }));
      case 'company_onboarding_requests':
        return state.onboardingRequests.map((r) => ({ ...r }));
      case 'platform_audit_logs':
        return state.platformAuditLogs.map((l) => ({ ...l }));
      default:
        return [];
    }
  }

  function makeQuery(table: string) {
    let rows = getRows(table);
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;

    const execute = () => {
      let result = rows.filter((r) => filters.every((fn) => fn(r)));
      if (orderCol) {
        const col = orderCol;
        result = [...result].sort((a, b) => {
          const av = a[col] ?? '';
          const bv = b[col] ?? '';
          if (av < bv) return orderAsc ? -1 : 1;
          if (av > bv) return orderAsc ? 1 : -1;
          return 0;
        });
      }
      if (limitCount !== null) {
        result = result.slice(0, limitCount);
      }
      return result;
    };

    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in(col: string, vals: any[]) {
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return builder;
      },
      gt(col: string, val: any) {
        filters.push((r) => r[col] > val);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      maybeSingle: async () => {
        if (table === 'companies' && state.forceCompanyQueryError) {
          return { data: null, error: { message: state.forceCompanyQueryError } };
        }
        const res = execute();
        return { data: res[0] || null, error: null };
      },
      single: async () => {
        if (table === 'companies' && state.forceCompanyQueryError) {
          return { data: null, error: { message: state.forceCompanyQueryError } };
        }
        const res = execute();
        if (!res[0]) return { data: null, error: { message: 'Row not found' } };
        return { data: res[0], error: null };
      },
      then(resolve: any, reject: any) {
        if (table === 'companies' && state.forceCompanyQueryError) {
          return Promise.resolve({ data: null, error: { message: state.forceCompanyQueryError } }).then(resolve, reject);
        }
        return Promise.resolve({ data: execute(), error: null }).then(resolve, reject);
      },
    };

    return builder;
  }

  const client = {
    _state: state,
    auth: {
      getUser: async (token: string) => {
        const user = state.authUsersByToken.get(token);
        if (!user) return { data: { user: null }, error: { message: 'Invalid JWT' } };
        return { data: { user }, error: null };
      },
      admin: {
        createUser: async (payload: any) => {
          state.createUserCalls += 1;
          return { data: { user: { id: 'new-user-id', email: payload.email } }, error: null };
        },
        deleteUser: async () => ({ data: {}, error: null }),
      },
    },
    from(table: string) {
      return makeQuery(table);
    },
    // Mirrors exact SQL behavior of Production Migration 00020 public.update_company_status_atomic()
    rpc: async (fnName: string, params: Record<string, any>) => {
      state.rpcCalls.push({ fn: fnName, params });

      if (state.forceRpcError) {
        return { data: null, error: { message: state.forceRpcError } };
      }

      if (fnName === 'update_company_status_atomic') {
        const {
          p_company_id,
          p_admin_user_id,
          p_new_status,
          p_reason,
          p_ip,
          p_user_agent,
        } = params;

        if (!p_company_id || !p_admin_user_id || !p_new_status) {
          return {
            data: { success: false, code: 'INVALID_ARGUMENTS', error: 'Company ID, admin user ID, and target status are required.' },
            error: null,
          };
        }

        const cleanReason = typeof p_reason === 'string' ? p_reason.trim() : '';
        if (cleanReason.length < 3 || cleanReason.length > 1000) {
          return {
            data: { success: false, code: 'INVALID_REASON', error: 'A status change reason between 3 and 1000 characters is required.' },
            error: null,
          };
        }

        const admin = state.sitepointAdmins.get(p_admin_user_id);
        if (!admin || !admin.is_active) {
          return {
            data: { success: false, code: 'UNAUTHORIZED_ADMIN', error: 'Caller is not an active SITEPOINT Super Admin.' },
            error: null,
          };
        }

        const company = state.companies.get(p_company_id);
        if (!company) {
          return {
            data: { success: false, code: 'COMPANY_NOT_FOUND', error: 'Company not found.' },
            error: null,
          };
        }

        const prevStatus = company.status;
        if (prevStatus === p_new_status) {
          return {
            data: { success: false, code: 'STATUS_UNCHANGED', error: `Company is already in status ${p_new_status}.` },
            error: null,
          };
        }

        // Exact Migration 00020 transition matrix:
        // active -> suspended | archived
        // suspended -> active | archived
        // archived -> active ONLY
        const allowed =
          (prevStatus === 'active' && (p_new_status === 'suspended' || p_new_status === 'archived')) ||
          (prevStatus === 'suspended' && (p_new_status === 'active' || p_new_status === 'archived')) ||
          (prevStatus === 'archived' && p_new_status === 'active');

        if (!allowed) {
          return {
            data: {
              success: false,
              code: 'INVALID_STATUS_TRANSITION',
              error: `Transition from ${prevStatus} to ${p_new_status} is not allowed.`,
            },
            error: null,
          };
        }

        const ts = new Date().toISOString();
        company.status = p_new_status;
        company.status_reason = cleanReason;
        company.status_updated_at = ts;
        company.status_updated_by = p_admin_user_id;
        company.updated_at = ts;

        if (p_new_status === 'archived') {
          company.archived_at = ts;
          company.archived_by = p_admin_user_id;
          company.archive_reason = cleanReason;
        } else {
          // Matches companies_archive_metadata_consistency_check
          company.archived_at = null;
          company.archived_by = null;
          company.archive_reason = null;
        }

        const auditAction =
          p_new_status === 'suspended'
            ? 'COMPANY_SUSPENDED'
            : p_new_status === 'archived'
            ? 'COMPANY_ARCHIVED'
            : prevStatus === 'archived'
            ? 'COMPANY_RESTORED'
            : 'COMPANY_REACTIVATED';

        state.platformAuditLogs.unshift({
          id: `log-${state.platformAuditLogs.length + 1}`,
          actor_user_id: p_admin_user_id,
          action: auditAction,
          target_type: 'company',
          target_id: company.id,
          metadata: {
            company_name: company.name,
            company_slug: company.slug,
            previous_status: prevStatus,
            new_status: p_new_status,
            reason: cleanReason,
          },
          ip_address: p_ip || null,
          user_agent: p_user_agent || null,
          created_at: ts,
        });

        return {
          data: {
            success: true,
            company: {
              id: company.id,
              name: company.name,
              slug: company.slug,
              previousStatus: prevStatus,
              status: company.status,
              statusReason: company.status_reason,
              statusUpdatedAt: company.status_updated_at,
              statusUpdatedBy: company.status_updated_by,
              archivedAt: company.archived_at,
            },
            auditAction,
          },
          error: null,
        };
      }

      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    },
  };

  return client;
}

const TEST_ENV = {
  SUPABASE_URL: 'https://mock.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-backend-only',
  SUPABASE_ANON_KEY: 'mock-anon-key',
  APP_BASE_URL: 'https://sitepoint.pages.dev',
  ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
};

async function reqHono(
  mockDb: any,
  method: string,
  urlPath: string,
  opts?: { token?: string; body?: any; origin?: string; envOverride?: Record<string, any> }
) {
  const headers: Record<string, string> = {
    'cf-connecting-ip': '203.0.113.42',
    'user-agent': 'SITEPOINT-Test-Runner/1.0',
  };
  if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts?.origin !== undefined) headers.Origin = opts.origin;

  const envBindings = opts?.envOverride
    ? { ...opts.envOverride, __mockSupabaseClient: mockDb }
    : { ...TEST_ENV, __mockSupabaseClient: mockDb };

  const res = await honoApp.request(
    `https://sitepoint.pages.dev${urlPath}`,
    {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    },
    envBindings as any
  );
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, headers: res.headers };
}

test('Migration 00020 Compatibility — Company Status Enforcement & Super Admin Portal', async (t) => {
  t.beforeEach(() => {
    resetHonoRateLimits();
    resetExpressRateLimits();
  });

  await t.test('1. Hono middleware enforces companies.status = active across tenant routes & invitations', async () => {
    const mockDb = createMigration00020MockDb();

    // Active company Boss succeeds
    const activeRes = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(activeRes.status, 200);
    assert.equal(activeRes.json.sites.length, 1);

    // Suspend Alpha Civil Works -> Boss & PM immediately blocked (403)
    const comp = mockDb._state.companies.get(COMP_ACTIVE_ID)!;
    comp.status = 'suspended';
    comp.status_reason = 'Compliance review';

    const suspSites = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(suspSites.status, 403);
    assert.match(suspSites.json.error, /suspended/i);

    const suspInv = await reqHono(mockDb, 'GET', '/api/invitations', { token: 'token-boss' });
    assert.equal(suspInv.status, 403);
    assert.match(suspInv.json.error, /suspended/i);

    const suspPm = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-pm' });
    assert.equal(suspPm.status, 403);

    // Archive Alpha Civil Works -> Boss blocked with archived message (403)
    comp.status = 'archived';
    const archSites = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(archSites.status, 403);
    assert.match(archSites.json.error, /archived/i);

    // Null status -> fail-closed (403)
    comp.status = null;
    const nullSites = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(nullSites.status, 403);

    // Missing company record -> fail-closed (403)
    mockDb._state.companies.delete(COMP_ACTIVE_ID);
    const missingSites = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(missingSites.status, 403);
  });

  await t.test('2. Express verifyActiveSession enforces companies.status = active (parity)', async () => {
    const mockDb = createMigration00020MockDb();
    const fakeReq = { headers: { authorization: 'Bearer token-boss' } } as any;

    const ok = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(ok.success, true);

    mockDb._state.companies.get(COMP_ACTIVE_ID)!.status = 'suspended';
    const susp = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(susp.success, false);
    if (!susp.success) {
      assert.equal(susp.status, 403);
      assert.equal(susp.code, 'COMPANY_SUSPENDED');
    }

    mockDb._state.companies.get(COMP_ACTIVE_ID)!.status = 'archived';
    const arch = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(arch.success, false);
    if (!arch.success) {
      assert.equal(arch.status, 403);
      assert.equal(arch.code, 'COMPANY_ARCHIVED');
    }
  });

  await t.test('3. GET /api/auth/me exposes company lifecycle status and blocks non-active companies cleanly', async () => {
    const mockDb = createMigration00020MockDb();

    // Active tenant user
    const activeMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(activeMe.status, 200);
    assert.equal(activeMe.json.isSuperAdmin, false);
    assert.equal(activeMe.json.companyAccessBlocked, false);
    assert.equal(activeMe.json.membership.company.status, 'active');

    // Suspended tenant user
    const comp = mockDb._state.companies.get(COMP_ACTIVE_ID)!;
    comp.status = 'suspended';
    comp.status_reason = 'Invoice overdue 60 days';

    const suspMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(suspMe.status, 200);
    assert.equal(suspMe.json.companyAccessBlocked, true);
    assert.equal(suspMe.json.membership.company.status, 'suspended');
    assert.equal(suspMe.json.membership.company.statusReason, 'Invoice overdue 60 days');

    // Super Admin with zero company membership remains unaffected
    const adminMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-admin' });
    assert.equal(adminMe.status, 200);
    assert.equal(adminMe.json.isSuperAdmin, true);
    assert.equal(adminMe.json.membership, null);
    assert.equal(adminMe.json.companyAccessBlocked, false);
  });

  await t.test('4. Invitations validate & accept reject suspended/archived companies before creating Auth users', async () => {
    const mockDb = createMigration00020MockDb();

    const rawToken = 'invite-token-0123456789abcdef0123456789abcdef';
    const tokenHash = await sha256Hex(rawToken);
    mockDb._state.invitations.push({
      id: 'inv-1',
      company_id: COMP_SUSPENDED_ID,
      login_identifier: 'se1@beta-earthworks.sitepoint.internal',
      assigned_role: 'site_engineer',
      token_hash: tokenHash,
      status: 'pending',
      expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
    });

    const valSusp = await reqHono(mockDb, 'GET', `/api/invitations/validate?token=${rawToken}`);
    assert.equal(valSusp.status, 403);
    assert.equal(valSusp.json.valid, false);
    assert.equal(valSusp.json.reason, 'COMPANY_SUSPENDED');

    const accSusp = await reqHono(mockDb, 'POST', '/api/invitations/accept', {
      body: { token: rawToken, fullName: 'Site Eng', password: 'Password123!' },
    });
    assert.equal(accSusp.status, 403);
    assert.equal(accSusp.json.code, 'COMPANY_SUSPENDED');
    assert.equal(mockDb._state.createUserCalls, 0, 'Must NOT create Supabase Auth user when company is suspended');

    // Archived company check
    mockDb._state.invitations[0].company_id = COMP_ARCHIVED_ID;
    const valArch = await reqHono(mockDb, 'GET', `/api/invitations/validate?token=${rawToken}`);
    assert.equal(valArch.status, 403);
    assert.equal(valArch.json.reason, 'COMPANY_ARCHIVED');

    const accArch = await reqHono(mockDb, 'POST', '/api/invitations/accept', {
      body: { token: rawToken, fullName: 'Site Eng', password: 'Password123!' },
    });
    assert.equal(accArch.status, 403);
    assert.equal(accArch.json.code, 'COMPANY_ARCHIVED');
    assert.equal(mockDb._state.createUserCalls, 0, 'Must NOT create Supabase Auth user when company is archived');
  });

  await t.test('5. Super Admin authorization rejects unauthenticated, tenant, inactive, and spoofed callers', async () => {
    const mockDb = createMigration00020MockDb();

    // No token -> 401
    assert.equal((await reqHono(mockDb, 'GET', '/api/admin/companies')).status, 401);
    assert.equal((await reqHono(mockDb, 'GET', `/api/admin/companies/${COMP_ACTIVE_ID}`)).status, 401);
    assert.equal(
      (await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, { body: { status: 'suspended', reason: 'test reason' } })).status,
      401
    );
    assert.equal((await reqHono(mockDb, 'GET', '/api/admin/audit-logs')).status, 401);

    // Boss -> 403
    assert.equal((await reqHono(mockDb, 'GET', '/api/admin/companies', { token: 'token-boss' })).status, 403);
    assert.equal(
      (await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
        token: 'token-boss',
        body: { status: 'suspended', reason: 'Attempted unauthorized suspend' },
      })).status,
      403
    );

    // Inactive admin -> 403
    assert.equal((await reqHono(mockDb, 'GET', '/api/admin/companies', { token: 'token-inactive-admin' })).status, 403);

    // Spoofed user_metadata -> 403
    assert.equal((await reqHono(mockDb, 'GET', '/api/admin/companies', { token: 'token-spoof' })).status, 403);
    assert.equal((await reqHono(mockDb, 'GET', '/api/admin/audit-logs', { token: 'token-spoof' })).status, 403);
  });

  await t.test('6. GET /api/admin/companies lists, filters, searches, and validates params', async () => {
    const mockDb = createMigration00020MockDb();

    const allRes = await reqHono(mockDb, 'GET', '/api/admin/companies', { token: 'token-admin' });
    assert.equal(allRes.status, 200);
    assert.deepEqual(allRes.json.counts, { all: 3, active: 1, suspended: 1, archived: 1, unknown: 0 });
    assert.equal(allRes.json.companies.length, 3);

    const alpha = allRes.json.companies.find((c: any) => c.id === COMP_ACTIVE_ID);
    assert.equal(alpha.name, 'Alpha Civil Works');
    assert.equal(alpha.owner.fullName, 'Alice Boss');
    assert.equal(alpha.memberCount, 2);
    assert.equal(alpha.siteCount, 1);

    // Status filter
    const suspOnly = await reqHono(mockDb, 'GET', '/api/admin/companies?status=suspended', { token: 'token-admin' });
    assert.equal(suspOnly.status, 200);
    assert.equal(suspOnly.json.companies.length, 1);
    assert.equal(suspOnly.json.companies[0].id, COMP_SUSPENDED_ID);

    // Search by slug / owner email
    const searchRes = await reqHono(mockDb, 'GET', '/api/admin/companies?search=gamma-legacy', { token: 'token-admin' });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.json.companies.length, 1);
    assert.equal(searchRes.json.companies[0].id, COMP_ARCHIVED_ID);

    // Invalid status filter rejected
    const badFilter = await reqHono(mockDb, 'GET', '/api/admin/companies?status=deleted', { token: 'token-admin' });
    assert.equal(badFilter.status, 400);
    assert.equal(badFilter.json.code, 'INVALID_STATUS_FILTER');
  });

  await t.test('7. GET /api/admin/companies/:id validates UUID and returns members, sites, and audit history', async () => {
    const mockDb = createMigration00020MockDb();

    const badUuid = await reqHono(mockDb, 'GET', '/api/admin/companies/not-a-uuid', { token: 'token-admin' });
    assert.equal(badUuid.status, 400);
    assert.equal(badUuid.json.code, 'INVALID_COMPANY_ID');

    const notFound = await reqHono(mockDb, 'GET', '/api/admin/companies/99999999-9999-4999-8999-999999999999', {
      token: 'token-admin',
    });
    assert.equal(notFound.status, 404);

    const detailRes = await reqHono(mockDb, 'GET', `/api/admin/companies/${COMP_ACTIVE_ID}`, { token: 'token-admin' });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.company.slug, 'alpha-civil');
    assert.equal(detailRes.json.owner.loginIdentifier, 'boss@alpha-build.test');
    assert.equal(detailRes.json.members.length, 2);
    assert.equal(detailRes.json.sitesSummary.total, 1);
    assert.equal(detailRes.json.onboardingRequest.id, ONB_REQ_ID);
  });

  await t.test('8. PATCH /api/admin/companies/:id/status executes Migration 00020 state machine & JWT admin binding', async () => {
    const mockDb = createMigration00020MockDb();

    // 8a. Reject short reason
    const shortReason = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'suspended', reason: 'no' },
    });
    assert.equal(shortReason.status, 400);
    assert.equal(shortReason.json.code, 'INVALID_REASON');

    // 8b. active -> suspended (attempts to spoof p_admin_user_id in body — MUST be ignored!)
    const suspendRes = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: {
        status: 'suspended',
        reason: 'Temporary billing suspension during account audit',
        p_admin_user_id: SPOOF_USER_ID,
        adminUserId: SPOOF_USER_ID,
      },
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.json.auditAction, 'COMPANY_SUSPENDED');
    assert.equal(suspendRes.json.company.status, 'suspended');
    assert.equal(suspendRes.json.company.archivedAt, null);

    // Verify p_admin_user_id passed to RPC was strictly the verified JWT user.id
    const lastRpc = mockDb._state.rpcCalls[mockDb._state.rpcCalls.length - 1];
    assert.equal(lastRpc.fn, 'update_company_status_atomic');
    assert.equal(lastRpc.params.p_admin_user_id, ADMIN_ID);
    assert.equal(lastRpc.params.p_company_id, COMP_ACTIVE_ID);

    // Verify tenant API is immediately blocked after suspension and data is preserved
    assert.equal((await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' })).status, 403);
    assert.equal(mockDb._state.sites.length, 1);
    assert.equal(mockDb._state.companyMembers.length, 2);

    // 8c. suspended -> active (COMPANY_REACTIVATED)
    const reactivateRes = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'active', reason: 'Billing issue resolved and verified' },
    });
    assert.equal(reactivateRes.status, 200);
    assert.equal(reactivateRes.json.auditAction, 'COMPANY_REACTIVATED');
    assert.equal((await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' })).status, 200);

    // 8d. active -> archived (COMPANY_ARCHIVED)
    const archiveRes = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'archived', reason: 'Organization completed operations and requested archive' },
    });
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.json.auditAction, 'COMPANY_ARCHIVED');
    assert.ok(archiveRes.json.company.archivedAt, 'archivedAt must be set when archived');
    assert.equal((await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' })).status, 403);

    // 8e. archived -> suspended MUST be rejected (409 INVALID_STATUS_TRANSITION)
    const illegalTrans = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'suspended', reason: 'Trying disallowed transition from archived' },
    });
    assert.equal(illegalTrans.status, 409);
    assert.equal(illegalTrans.json.code, 'INVALID_STATUS_TRANSITION');

    // 8f. archived -> archived (no-op) MUST be rejected (409 STATUS_UNCHANGED)
    const noopTrans = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'archived', reason: 'Duplicate archive attempt' },
    });
    assert.equal(noopTrans.status, 409);
    assert.equal(noopTrans.json.code, 'STATUS_UNCHANGED');

    // 8g. archived -> active (COMPANY_RESTORED, clears archived_at)
    const restoreRes = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'active', reason: 'Customer reactivated contract for Phase 2' },
    });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.json.auditAction, 'COMPANY_RESTORED');
    assert.equal(restoreRes.json.company.archivedAt, null);
    assert.equal((await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' })).status, 200);

    // 8h. suspended -> archived (COMPANY_ARCHIVED)
    const suspToArch = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_SUSPENDED_ID}/status`, {
      token: 'token-admin',
      body: { status: 'archived', reason: 'Long-term suspended account moved to archive' },
    });
    assert.equal(suspToArch.status, 200);
    assert.equal(suspToArch.json.auditAction, 'COMPANY_ARCHIVED');

    // 8i. RPC database errors are sanitized (no raw Postgres internals leaked)
    mockDb._state.forceRpcError = 'ERROR: relation "public.internal_secret" syntax error at line 42';
    const rpcErrRes = await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'suspended', reason: 'Testing error sanitization' },
    });
    assert.equal(rpcErrRes.status, 500);
    assert.ok(!String(rpcErrRes.json.error).includes('internal_secret'));
    mockDb._state.forceRpcError = null;
  });

  await t.test('9. GET /api/admin/audit-logs returns enriched, filterable platform audit ledger', async () => {
    const mockDb = createMigration00020MockDb();

    // Trigger one lifecycle transition first
    await reqHono(mockDb, 'PATCH', `/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
      token: 'token-admin',
      body: { status: 'suspended', reason: 'Audit ledger verification test' },
    });

    const allLogs = await reqHono(mockDb, 'GET', '/api/admin/audit-logs', { token: 'token-admin' });
    assert.equal(allLogs.status, 200);
    assert.equal(allLogs.json.logs.length, 2);
    assert.equal(allLogs.json.logs[0].action, 'COMPANY_SUSPENDED');
    assert.equal(allLogs.json.logs[0].actorAdmin.email, 'superadmin@sitepoint.app');

    const companyOnly = await reqHono(mockDb, 'GET', '/api/admin/audit-logs?targetType=company&action=COMPANY_SUSPENDED', {
      token: 'token-admin',
    });
    assert.equal(companyOnly.status, 200);
    assert.equal(companyOnly.json.logs.length, 1);
    assert.equal(companyOnly.json.logs[0].targetId, COMP_ACTIVE_ID);
  });

  await t.test('10. Express admin-companies router maintains full parity with Hono production endpoints', async () => {
    const mockDb = createMigration00020MockDb();
    const expApp = express();
    expApp.use(express.json());
    expApp.use('/api', createAdminCompaniesRouter(mockDb));

    const server = http.createServer(expApp);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const listRes = await fetch(`${baseUrl}/api/admin/companies`, {
        headers: { Authorization: 'Bearer token-admin' },
      });
      assert.equal(listRes.status, 200);
      const listJson = await listRes.json();
      assert.equal(listJson.counts.all, 3);

      const patchRes = await fetch(`${baseUrl}/api/admin/companies/${COMP_ACTIVE_ID}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer token-admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'suspended', reason: 'Express parity verification' }),
      });
      assert.equal(patchRes.status, 200);
      const patchJson = await patchRes.json();
      assert.equal(patchJson.auditAction, 'COMPANY_SUSPENDED');

      const logsRes = await fetch(`${baseUrl}/api/admin/audit-logs?action=COMPANY_SUSPENDED`, {
        headers: { Authorization: 'Bearer token-admin' },
      });
      assert.equal(logsRes.status, 200);
      const logsJson = await logsRes.json();
      assert.equal(logsJson.logs.length, 1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  await t.test('11. Static security & safety checks: no service_role in src/, no duplicate 00020 migration', () => {
    // Verify SUPABASE_SERVICE_ROLE_KEY is never read from env or bundled in frontend src/
    const srcRoot = path.resolve(process.cwd(), 'src');
    const stack = [srcRoot];
    while (stack.length > 0) {
      const dir = stack.pop()!;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
          const raw = fs.readFileSync(full, 'utf8');
          const withoutComments = raw
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/\/\/.*$/gm, '');
          assert.ok(
            !/(?:import\.meta\.env|process\.env)\s*(?:\.\s*|\[\s*['"`])(?:VITE_)?SUPABASE_SERVICE_ROLE_KEY/.test(
              withoutComments
            ),
            `Frontend code must NEVER read SUPABASE_SERVICE_ROLE_KEY from env: ${full}`
          );
          assert.ok(
            !withoutComments.includes('VITE_SUPABASE_SERVICE_ROLE_KEY'),
            `VITE_SUPABASE_SERVICE_ROLE_KEY must NEVER exist in frontend code: ${full}`
          );
        }
      }
    }

    // Also verify vite.config.ts never defines/inlines SUPABASE_SERVICE_ROLE_KEY into client bundle
    const viteConfigPath = path.resolve(process.cwd(), 'vite.config.ts');
    if (fs.existsSync(viteConfigPath)) {
      const viteCfg = fs.readFileSync(viteConfigPath, 'utf8');
      assert.ok(
        !viteCfg.includes('SUPABASE_SERVICE_ROLE_KEY'),
        'vite.config.ts must NEVER expose SUPABASE_SERVICE_ROLE_KEY to the browser bundle'
      );
    }

    // Verify we did NOT generate a duplicate 00020 migration file
    const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
    if (fs.existsSync(migrationsDir)) {
      const files = fs.readdirSync(migrationsDir);
      const duplicate00020 = files.filter((f) => f.startsWith('00020'));
      assert.equal(
        duplicate00020.length,
        0,
        `Must NOT generate a duplicate migration 00020 file (found: ${duplicate00020.join(', ')})`
      );
    }
  });

  await t.test('12. Fail-closed company status in Hono & Express middleware (undefined, null, missing, DB error, suspended, archived)', async () => {
    const mockDb = createMigration00020MockDb();
    const fakeReq = { headers: { authorization: 'Bearer token-boss' } } as any;
    const makeFakeHonoCtx = () =>
      ({
        req: { header: (name: string) => (name.toLowerCase() === 'authorization' ? 'Bearer token-boss' : undefined) },
        env: { ...TEST_ENV, __mockSupabaseClient: mockDb },
      }) as any;

    // 12a. undefined status -> fail closed (403 COMPANY_INACTIVE)
    const comp = mockDb._state.companies.get(COMP_ACTIVE_ID)!;
    comp.status = undefined;

    const honoUndef = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(honoUndef.status, 403);
    assert.match(honoUndef.json.error, /active company account required/i);

    const honoMwUndef = await verifyHonoActiveSession(makeFakeHonoCtx());
    assert.equal(honoMwUndef.success, false);
    if (!honoMwUndef.success) {
      assert.equal(honoMwUndef.status, 403);
      assert.equal(honoMwUndef.code, 'COMPANY_INACTIVE');
    }

    const expUndef = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(expUndef.success, false);
    if (!expUndef.success) {
      assert.equal(expUndef.status, 403);
      assert.equal(expUndef.code, 'COMPANY_INACTIVE');
    }

    // 12b. null status -> fail closed (403 COMPANY_INACTIVE)
    comp.status = null;

    const honoNull = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(honoNull.status, 403);
    assert.match(honoNull.json.error, /active company account required/i);

    const honoMwNull = await verifyHonoActiveSession(makeFakeHonoCtx());
    assert.equal(honoMwNull.success, false);
    if (!honoMwNull.success) {
      assert.equal(honoMwNull.status, 403);
      assert.equal(honoMwNull.code, 'COMPANY_INACTIVE');
    }

    const expNull = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(expNull.success, false);
    if (!expNull.success) {
      assert.equal(expNull.status, 403);
      assert.equal(expNull.code, 'COMPANY_INACTIVE');
    }

    // 12c. database lookup error on companies table -> fail closed (403 COMPANY_INACTIVE)
    comp.status = 'active';
    mockDb._state.forceCompanyQueryError = 'connection timeout querying companies';

    const honoDbErr = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(honoDbErr.status, 403);
    assert.match(honoDbErr.json.error, /active company account required/i);

    const honoMwDbErr = await verifyHonoActiveSession(makeFakeHonoCtx());
    assert.equal(honoMwDbErr.success, false);
    if (!honoMwDbErr.success) {
      assert.equal(honoMwDbErr.status, 403);
      assert.equal(honoMwDbErr.code, 'COMPANY_INACTIVE');
    }

    const expDbErr = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(expDbErr.success, false);
    if (!expDbErr.success) {
      assert.equal(expDbErr.status, 403);
      assert.equal(expDbErr.code, 'COMPANY_INACTIVE');
    }
    mockDb._state.forceCompanyQueryError = null;

    // 12d. suspended & archived statuses
    comp.status = 'suspended';
    const honoMwSusp = await verifyHonoActiveSession(makeFakeHonoCtx());
    assert.equal(honoMwSusp.success, false);
    if (!honoMwSusp.success) assert.equal(honoMwSusp.code, 'COMPANY_SUSPENDED');
    assert.equal((await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' })).status, 403);

    comp.status = 'archived';
    const honoMwArch = await verifyHonoActiveSession(makeFakeHonoCtx());
    assert.equal(honoMwArch.success, false);
    if (!honoMwArch.success) assert.equal(honoMwArch.code, 'COMPANY_ARCHIVED');
    assert.equal((await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' })).status, 403);

    // 12e. missing company record -> fail closed (403 COMPANY_INACTIVE)
    mockDb._state.companies.delete(COMP_ACTIVE_ID);

    const honoMissing = await reqHono(mockDb, 'GET', '/api/sites', { token: 'token-boss' });
    assert.equal(honoMissing.status, 403);
    assert.match(honoMissing.json.error, /active company account required/i);

    const honoMwMissing = await verifyHonoActiveSession(makeFakeHonoCtx());
    assert.equal(honoMwMissing.success, false);
    if (!honoMwMissing.success) {
      assert.equal(honoMwMissing.status, 403);
      assert.equal(honoMwMissing.code, 'COMPANY_INACTIVE');
    }

    const expMissing = await verifyExpressActiveSession(fakeReq, mockDb);
    assert.equal(expMissing.success, false);
    if (!expMissing.success) {
      assert.equal(expMissing.status, 403);
      assert.equal(expMissing.code, 'COMPANY_INACTIVE');
    }
  });

  await t.test('13. GET /api/auth/me sets companyAccessBlocked = true for missing company, undefined/null/suspended/archived status', async () => {
    const mockDb = createMigration00020MockDb();
    const comp = mockDb._state.companies.get(COMP_ACTIVE_ID)!;

    // Undefined status -> blocked, never defaults to 'active'
    comp.status = undefined;
    const undefMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(undefMe.status, 200);
    assert.equal(undefMe.json.companyAccessBlocked, true);
    assert.equal(undefMe.json.membership.company.status, null);

    // Null status -> blocked
    comp.status = null;
    const nullMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(nullMe.status, 200);
    assert.equal(nullMe.json.companyAccessBlocked, true);
    assert.equal(nullMe.json.membership.company.status, null);

    // Suspended status -> blocked
    comp.status = 'suspended';
    const suspMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(suspMe.status, 200);
    assert.equal(suspMe.json.companyAccessBlocked, true);
    assert.equal(suspMe.json.membership.company.status, 'suspended');

    // Archived status -> blocked
    comp.status = 'archived';
    const archMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(archMe.status, 200);
    assert.equal(archMe.json.companyAccessBlocked, true);
    assert.equal(archMe.json.membership.company.status, 'archived');

    // Missing company record -> blocked with null company
    mockDb._state.companies.delete(COMP_ACTIVE_ID);
    const missingMe = await reqHono(mockDb, 'GET', '/api/auth/me', { token: 'token-boss' });
    assert.equal(missingMe.status, 200);
    assert.equal(missingMe.json.companyAccessBlocked, true);
    assert.equal(missingMe.json.membership.company, null);
  });

  await t.test('14. Invitation validate & accept fail closed on missing company, undefined/null status, and DB errors', async () => {
    const mockDb = createMigration00020MockDb();
    const rawToken = 'invite-token-failclosed-0123456789abcdef01234567';
    const tokenHash = await sha256Hex(rawToken);
    mockDb._state.invitations.push({
      id: 'inv-failclosed',
      company_id: COMP_ACTIVE_ID,
      login_identifier: 'se2@alpha-civil.sitepoint.internal',
      assigned_role: 'site_engineer',
      token_hash: tokenHash,
      status: 'pending',
      expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
    });

    const comp = mockDb._state.companies.get(COMP_ACTIVE_ID)!;

    // Active company passes validation cleanly
    const activeVal = await reqHono(mockDb, 'GET', `/api/invitations/validate?token=${rawToken}`);
    assert.equal(activeVal.status, 200);
    assert.equal(activeVal.json.valid, true);

    // 14a. undefined company status -> rejected on validate & accept (zero auth user creation)
    comp.status = undefined;
    const valUndef = await reqHono(mockDb, 'GET', `/api/invitations/validate?token=${rawToken}`);
    assert.equal(valUndef.status, 403);
    assert.equal(valUndef.json.valid, false);
    assert.equal(valUndef.json.reason, 'COMPANY_INACTIVE');

    const accUndef = await reqHono(mockDb, 'POST', '/api/invitations/accept', {
      body: { token: rawToken, fullName: 'Site Eng', password: 'Password123!' },
    });
    assert.equal(accUndef.status, 403);
    assert.equal(accUndef.json.code, 'COMPANY_INACTIVE');
    assert.equal(mockDb._state.createUserCalls, 0);

    // 14b. null company status -> rejected on validate & accept
    comp.status = null;
    const valNull = await reqHono(mockDb, 'GET', `/api/invitations/validate?token=${rawToken}`);
    assert.equal(valNull.status, 403);
    assert.equal(valNull.json.reason, 'COMPANY_INACTIVE');

    const accNull = await reqHono(mockDb, 'POST', '/api/invitations/accept', {
      body: { token: rawToken, fullName: 'Site Eng', password: 'Password123!' },
    });
    assert.equal(accNull.status, 403);
    assert.equal(accNull.json.code, 'COMPANY_INACTIVE');
    assert.equal(mockDb._state.createUserCalls, 0);

    // 14c. DB error looking up company during accept -> rejected before creating user
    comp.status = 'active';
    mockDb._state.forceCompanyQueryError = 'database read failure';
    const accDbErr = await reqHono(mockDb, 'POST', '/api/invitations/accept', {
      body: { token: rawToken, fullName: 'Site Eng', password: 'Password123!' },
    });
    assert.equal(accDbErr.status, 403);
    assert.equal(accDbErr.json.code, 'COMPANY_INACTIVE');
    assert.equal(mockDb._state.createUserCalls, 0);
    mockDb._state.forceCompanyQueryError = null;

    // 14d. missing company record -> rejected on validate & accept
    mockDb._state.companies.delete(COMP_ACTIVE_ID);
    const valMissing = await reqHono(mockDb, 'GET', `/api/invitations/validate?token=${rawToken}`);
    assert.equal(valMissing.status, 403);
    assert.equal(valMissing.json.valid, false);
    assert.equal(valMissing.json.reason, 'COMPANY_INACTIVE');

    const accMissing = await reqHono(mockDb, 'POST', '/api/invitations/accept', {
      body: { token: rawToken, fullName: 'Site Eng', password: 'Password123!' },
    });
    assert.equal(accMissing.status, 403);
    assert.equal(accMissing.json.code, 'COMPANY_INACTIVE');
    assert.equal(mockDb._state.createUserCalls, 0);
  });

  await t.test('15. Explicit ALLOWED_APP_ORIGINS CORS policy rejects unapproved origins and allows approved prod/preview origins only', async () => {
    const mockDb = createMigration00020MockDb();

    const prodAndPreviewEnv = {
      ...TEST_ENV,
      ENVIRONMENT: 'production',
      ALLOWED_APP_ORIGINS:
        'https://sitepoint.pages.dev, https://staging.sitepoint.pages.dev, https://*.sitepoint.pages.dev',
    };

    // 15a. Approved production origin (OPTIONS preflight + GET)
    const prodPreflight = await reqHono(mockDb, 'OPTIONS', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: prodAndPreviewEnv,
    });
    assert.equal(prodPreflight.status, 204);
    assert.equal(prodPreflight.headers.get('access-control-allow-origin'), 'https://sitepoint.pages.dev');
    assert.equal(prodPreflight.headers.get('access-control-allow-credentials'), 'true');
    assert.match(prodPreflight.headers.get('vary') || '', /Origin/i);

    const prodGet = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: prodAndPreviewEnv,
    });
    assert.equal(prodGet.status, 200);
    assert.equal(prodGet.headers.get('access-control-allow-origin'), 'https://sitepoint.pages.dev');

    // 15b. Intentionally approved preview origins (exact & single-label wildcard)
    const exactPreview = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://staging.sitepoint.pages.dev',
      envOverride: prodAndPreviewEnv,
    });
    assert.equal(exactPreview.status, 200);
    assert.equal(exactPreview.headers.get('access-control-allow-origin'), 'https://staging.sitepoint.pages.dev');

    const wildcardPreview = await reqHono(mockDb, 'OPTIONS', '/api/health', {
      origin: 'https://pr-42.sitepoint.pages.dev',
      envOverride: prodAndPreviewEnv,
    });
    assert.equal(wildcardPreview.status, 204);
    assert.equal(wildcardPreview.headers.get('access-control-allow-origin'), 'https://pr-42.sitepoint.pages.dev');

    // 15c. Unapproved origins MUST be rejected (403, no ACAO header, zero origin reflection)
    const unapprovedOrigins = [
      'https://evil.example.com',
      'https://evil-sitepoint.pages.dev',
      'https://sitepoint.pages.dev.evil.com',
      'https://nested.sub.sitepoint.pages.dev',
      'http://sitepoint.pages.dev',
      'http://localhost:3000',
      'null',
    ];

    for (const badOrigin of unapprovedOrigins) {
      const optRes = await reqHono(mockDb, 'OPTIONS', '/api/health', {
        origin: badOrigin,
        envOverride: prodAndPreviewEnv,
      });
      assert.equal(optRes.status, 403, `OPTIONS must reject unapproved origin: ${badOrigin}`);
      assert.equal(optRes.json.code, 'CORS_ORIGIN_FORBIDDEN');
      assert.equal(
        optRes.headers.get('access-control-allow-origin'),
        null,
        `Must NEVER set Access-Control-Allow-Origin for unapproved origin: ${badOrigin}`
      );

      const getRes = await reqHono(mockDb, 'GET', '/api/health', {
        origin: badOrigin,
        envOverride: prodAndPreviewEnv,
      });
      assert.equal(getRes.status, 403, `GET must reject unapproved origin: ${badOrigin}`);
      assert.equal(getRes.json.code, 'CORS_ORIGIN_FORBIDDEN');
      assert.equal(getRes.headers.get('access-control-allow-origin'), null);
    }

    // 15d. Overly broad shared-suffix wildcard (https://*.pages.dev) is ignored
    const unsafeWildcardEnv = {
      ...TEST_ENV,
      ENVIRONMENT: 'production',
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev, https://*.pages.dev',
    };
    const otherTenantRes = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://other-project.pages.dev',
      envOverride: unsafeWildcardEnv,
    });
    assert.equal(otherTenantRes.status, 403);
    assert.equal(otherTenantRes.headers.get('access-control-allow-origin'), null);

    // 15e. Requests without an Origin header (same-origin GET / server-to-server) succeed without wildcard ACAO
    const noOriginRes = await reqHono(mockDb, 'GET', '/api/health', {
      envOverride: prodAndPreviewEnv,
    });
    assert.equal(noOriginRes.status, 200);
    assert.equal(noOriginRes.headers.get('access-control-allow-origin'), null);

    // 15f. Fallback when ALLOWED_APP_ORIGINS is omitted but APP_BASE_URL is configured
    const baseUrlOnlyEnv = {
      SUPABASE_URL: TEST_ENV.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: TEST_ENV.SUPABASE_SERVICE_ROLE_KEY,
      SUPABASE_ANON_KEY: TEST_ENV.SUPABASE_ANON_KEY,
      ENVIRONMENT: 'production',
      APP_BASE_URL: 'https://sitepoint.pages.dev',
    };
    const fallbackOk = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: baseUrlOnlyEnv,
    });
    assert.equal(fallbackOk.status, 200);
    assert.equal(fallbackOk.headers.get('access-control-allow-origin'), 'https://sitepoint.pages.dev');

    const fallbackBad = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://evil.example.com',
      envOverride: baseUrlOnlyEnv,
    });
    assert.equal(fallbackBad.status, 403);
    assert.equal(fallbackBad.headers.get('access-control-allow-origin'), null);

    // 15g. Production fail-closed when both ALLOWED_APP_ORIGINS and APP_BASE_URL are unset
    const unsetProdEnv = {
      SUPABASE_URL: TEST_ENV.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: TEST_ENV.SUPABASE_SERVICE_ROLE_KEY,
      SUPABASE_ANON_KEY: TEST_ENV.SUPABASE_ANON_KEY,
      ENVIRONMENT: 'production',
    };
    const unsetProdRes = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: unsetProdEnv,
    });
    assert.equal(unsetProdRes.status, 403);
    assert.equal(unsetProdRes.headers.get('access-control-allow-origin'), null);
  });

  await t.test('16. Admin list & detail endpoints (Hono & Express) return "unknown" for null, undefined, and invalid statuses without counting them as active', async () => {
    const mockDb = createMigration00020MockDb();
    const now = '2026-04-15T10:00:00.000Z';

    const COMP_NULL_ID = '10101010-1010-4010-8010-101010101010';
    const COMP_UNDEF_ID = '20202020-2020-4020-8020-202020202020';
    const COMP_INVALID_ID = '30303030-3030-4030-8030-303030303030';

    const baseCorrupted = {
      status_reason: null,
      status_updated_at: null,
      status_updated_by: null,
      archived_at: null,
      archived_by: null,
      archive_reason: null,
      created_by: BOSS_ID,
      created_at: now,
      updated_at: now,
    };

    mockDb._state.companies.set(COMP_NULL_ID, {
      ...baseCorrupted,
      id: COMP_NULL_ID,
      name: 'Null Status Builders',
      slug: 'null-status-builders',
      status: null,
    });
    mockDb._state.companies.set(COMP_UNDEF_ID, {
      ...baseCorrupted,
      id: COMP_UNDEF_ID,
      name: 'Undefined Status Corp',
      slug: 'undefined-status-corp',
      status: undefined,
    });
    mockDb._state.companies.set(COMP_INVALID_ID, {
      ...baseCorrupted,
      id: COMP_INVALID_ID,
      name: 'Corrupted Status LLC',
      slug: 'corrupted-status-llc',
      status: 'corrupted_invalid_status',
    });

    // --- 16a. Hono GET /api/admin/companies ---
    const honoList = await reqHono(mockDb, 'GET', '/api/admin/companies', { token: 'token-admin' });
    assert.equal(honoList.status, 200);
    assert.deepEqual(honoList.json.counts, {
      all: 6,
      active: 1,
      suspended: 1,
      archived: 1,
      unknown: 3,
    });

    const byIdHono = new Map<string, any>(honoList.json.companies.map((c: any) => [c.id, c]));
    assert.equal(byIdHono.get(COMP_ACTIVE_ID)?.status, 'active');
    assert.equal(byIdHono.get(COMP_SUSPENDED_ID)?.status, 'suspended');
    assert.equal(byIdHono.get(COMP_ARCHIVED_ID)?.status, 'archived');
    assert.equal(byIdHono.get(COMP_NULL_ID)?.status, 'unknown');
    assert.equal(byIdHono.get(COMP_UNDEF_ID)?.status, 'unknown');
    assert.equal(byIdHono.get(COMP_INVALID_ID)?.status, 'unknown');

    // Filter ?status=active must NOT include null/undefined/invalid records
    const honoActiveOnly = await reqHono(mockDb, 'GET', '/api/admin/companies?status=active', { token: 'token-admin' });
    assert.equal(honoActiveOnly.status, 200);
    assert.equal(honoActiveOnly.json.companies.length, 1);
    assert.equal(honoActiveOnly.json.companies[0].id, COMP_ACTIVE_ID);

    // Filter ?status=unknown returns all 3 corrupted/missing status companies
    const honoUnknownOnly = await reqHono(mockDb, 'GET', '/api/admin/companies?status=unknown', { token: 'token-admin' });
    assert.equal(honoUnknownOnly.status, 200);
    assert.equal(honoUnknownOnly.json.companies.length, 3);
    assert.ok(honoUnknownOnly.json.companies.every((c: any) => c.status === 'unknown'));

    // --- 16b. Hono GET /api/admin/companies/:id ---
    for (const badId of [COMP_NULL_ID, COMP_UNDEF_ID, COMP_INVALID_ID]) {
      const detailRes = await reqHono(mockDb, 'GET', `/api/admin/companies/${badId}`, { token: 'token-admin' });
      assert.equal(detailRes.status, 200);
      assert.equal(detailRes.json.company.status, 'unknown');
    }

    // --- 16c. Express parity: GET /api/admin/companies & GET /api/admin/companies/:id ---
    const expApp = express();
    expApp.use(express.json());
    expApp.use('/api', createAdminCompaniesRouter(mockDb));

    const server = http.createServer(expApp);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const expListRes = await fetch(`${baseUrl}/api/admin/companies`, {
        headers: { Authorization: 'Bearer token-admin' },
      });
      assert.equal(expListRes.status, 200);
      const expListJson = await expListRes.json();
      assert.deepEqual(expListJson.counts, {
        all: 6,
        active: 1,
        suspended: 1,
        archived: 1,
        unknown: 3,
      });

      const byIdExp = new Map<string, any>(expListJson.companies.map((c: any) => [c.id, c]));
      assert.equal(byIdExp.get(COMP_ACTIVE_ID)?.status, 'active');
      assert.equal(byIdExp.get(COMP_SUSPENDED_ID)?.status, 'suspended');
      assert.equal(byIdExp.get(COMP_ARCHIVED_ID)?.status, 'archived');
      assert.equal(byIdExp.get(COMP_NULL_ID)?.status, 'unknown');
      assert.equal(byIdExp.get(COMP_UNDEF_ID)?.status, 'unknown');
      assert.equal(byIdExp.get(COMP_INVALID_ID)?.status, 'unknown');

      const expActiveRes = await fetch(`${baseUrl}/api/admin/companies?status=active`, {
        headers: { Authorization: 'Bearer token-admin' },
      });
      assert.equal(expActiveRes.status, 200);
      const expActiveJson = await expActiveRes.json();
      assert.equal(expActiveJson.companies.length, 1);
      assert.equal(expActiveJson.companies[0].id, COMP_ACTIVE_ID);

      const expUnknownRes = await fetch(`${baseUrl}/api/admin/companies?status=unknown`, {
        headers: { Authorization: 'Bearer token-admin' },
      });
      assert.equal(expUnknownRes.status, 200);
      const expUnknownJson = await expUnknownRes.json();
      assert.equal(expUnknownJson.companies.length, 3);
      assert.ok(expUnknownJson.companies.every((c: any) => c.status === 'unknown'));

      for (const badId of [COMP_NULL_ID, COMP_UNDEF_ID, COMP_INVALID_ID]) {
        const expDetailRes = await fetch(`${baseUrl}/api/admin/companies/${badId}`, {
          headers: { Authorization: 'Bearer token-admin' },
        });
        assert.equal(expDetailRes.status, 200);
        const expDetailJson = await expDetailRes.json();
        assert.equal(expDetailJson.company.status, 'unknown');
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  await t.test('17. CORS hardening: strips matching quotes/whitespace on ALLOWED_APP_ORIGINS & APP_BASE_URL and emits safe non-secret rejection logs', async () => {
    const mockDb = createMigration00020MockDb();

    // 17a. Whole-value double-quoted & whitespace-padded ALLOWED_APP_ORIGINS
    const wholeQuotedEnv = {
      ...TEST_ENV,
      ENVIRONMENT: 'production',
      ALLOWED_APP_ORIGINS: '  "https://sitepoint.pages.dev, https://*.sitepoint.pages.dev"  ',
    };
    const wholeQuotedProd = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: wholeQuotedEnv,
    });
    assert.equal(wholeQuotedProd.status, 200);
    assert.equal(wholeQuotedProd.headers.get('access-control-allow-origin'), 'https://sitepoint.pages.dev');

    const wholeQuotedPreview = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://preview-123.sitepoint.pages.dev',
      envOverride: wholeQuotedEnv,
    });
    assert.equal(wholeQuotedPreview.status, 200);
    assert.equal(
      wholeQuotedPreview.headers.get('access-control-allow-origin'),
      'https://preview-123.sitepoint.pages.dev'
    );

    // 17b. Per-entry matching quotes (double and single) inside comma-separated ALLOWED_APP_ORIGINS
    const perEntryQuotedEnv = {
      ...TEST_ENV,
      ENVIRONMENT: 'production',
      ALLOWED_APP_ORIGINS: ' "https://sitepoint.pages.dev" , \'https://*.sitepoint.pages.dev\' ',
    };
    const perEntryProd = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: perEntryQuotedEnv,
    });
    assert.equal(perEntryProd.status, 200);
    assert.equal(perEntryProd.headers.get('access-control-allow-origin'), 'https://sitepoint.pages.dev');

    const perEntryPreview = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://staging.sitepoint.pages.dev',
      envOverride: perEntryQuotedEnv,
    });
    assert.equal(perEntryPreview.status, 200);
    assert.equal(
      perEntryPreview.headers.get('access-control-allow-origin'),
      'https://staging.sitepoint.pages.dev'
    );

    // 17c. Quoted APP_BASE_URL fallback when ALLOWED_APP_ORIGINS is omitted
    const quotedBaseUrlEnv = {
      SUPABASE_URL: TEST_ENV.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: TEST_ENV.SUPABASE_SERVICE_ROLE_KEY,
      SUPABASE_ANON_KEY: TEST_ENV.SUPABASE_ANON_KEY,
      ENVIRONMENT: 'production',
      APP_BASE_URL: '  "https://sitepoint.pages.dev"  ',
    };
    const quotedBaseOk = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: quotedBaseUrlEnv,
    });
    assert.equal(quotedBaseOk.status, 200);
    assert.equal(quotedBaseOk.headers.get('access-control-allow-origin'), 'https://sitepoint.pages.dev');

    // 17d. Unmatched quotes and empty quoted config still fail closed (403)
    const unmatchedQuoteEnv = {
      SUPABASE_URL: TEST_ENV.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: TEST_ENV.SUPABASE_SERVICE_ROLE_KEY,
      SUPABASE_ANON_KEY: TEST_ENV.SUPABASE_ANON_KEY,
      ENVIRONMENT: 'production',
      ALLOWED_APP_ORIGINS: '"https://sitepoint.pages.dev',
    };
    const unmatchedRes = await reqHono(mockDb, 'GET', '/api/health', {
      origin: 'https://sitepoint.pages.dev',
      envOverride: unmatchedQuoteEnv,
    });
    assert.equal(unmatchedRes.status, 403);
    assert.equal(unmatchedRes.json.code, 'CORS_ORIGIN_FORBIDDEN');
    assert.equal(unmatchedRes.headers.get('access-control-allow-origin'), null);

    // 17e. Same-origin POST /api/super-admin/login is still rejected when unconfigured,
    // and emits safe non-secret diagnostic log (no passwords/cookies/tokens/secrets)
    const warnMessages: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnMessages.push(args.map((a) => String(a)).join(' '));
    };

    try {
      const secretPassword = 'UltraSecretPassword!999';
      const secretSession = 'super-secret-signing-key-must-never-appear-in-logs';
      const secretCookie = 'sitepoint_super_admin_session=sensitive-cookie-value';

      const res = await honoApp.request(
        'https://sitepoint.pages.dev/api/super-admin/login',
        {
          method: 'POST',
          headers: {
            Origin: 'https://sitepoint.pages.dev',
            'Content-Type': 'application/json',
            Cookie: secretCookie,
            Authorization: 'Bearer sensitive-jwt-token',
          },
          body: JSON.stringify({
            loginId: 'aksh-sitepoint',
            password: secretPassword,
          }),
        },
        {
          SUPABASE_URL: TEST_ENV.SUPABASE_URL,
          SUPABASE_SERVICE_ROLE_KEY: TEST_ENV.SUPABASE_SERVICE_ROLE_KEY,
          SUPABASE_ANON_KEY: TEST_ENV.SUPABASE_ANON_KEY,
          ENVIRONMENT: 'production',
          ALLOWED_APP_ORIGINS: '""',
          SUPER_ADMIN_SESSION_SECRET: secretSession,
          __mockSupabaseClient: mockDb,
        } as any
      );

      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.code, 'CORS_ORIGIN_FORBIDDEN');
      assert.equal(res.headers.get('access-control-allow-origin'), null);

      const corsLog = warnMessages.find((msg) => msg.includes('[SITEPOINT_CORS] Origin rejected'));
      assert.ok(corsLog, 'Expected safe [SITEPOINT_CORS] rejection diagnostic log');
      assert.match(corsLog!, /origin=https:\/\/sitepoint\.pages\.dev/);
      assert.match(corsLog!, /allowedAppOriginsConfigured=false/);
      assert.match(corsLog!, /appBaseUrlConfigured=false/);

      // Ensure no sensitive data ever appears in logs
      const allLogs = warnMessages.join('\n');
      assert.ok(!allLogs.includes(secretPassword), 'Logs must never contain password');
      assert.ok(!allLogs.includes(secretSession), 'Logs must never contain session secret');
      assert.ok(!allLogs.includes(secretCookie), 'Logs must never contain cookies');
      assert.ok(!allLogs.includes('sensitive-jwt-token'), 'Logs must never contain bearer tokens');

      // Also verify boolean flags reflect configured state when allowlist is set but origin mismatches
      warnMessages.length = 0;
      const mismatchRes = await reqHono(mockDb, 'GET', '/api/health', {
        origin: 'https://unapproved.example.com',
        envOverride: wholeQuotedEnv,
      });
      assert.equal(mismatchRes.status, 403);
      const mismatchLog = warnMessages.find((msg) => msg.includes('[SITEPOINT_CORS] Origin rejected'));
      assert.ok(mismatchLog);
      assert.match(mismatchLog!, /origin=https:\/\/unapproved\.example\.com/);
      assert.match(mismatchLog!, /allowedAppOriginsConfigured=true/);
      assert.match(mismatchLog!, /appBaseUrlConfigured=true/);
    } finally {
      console.warn = originalWarn;
    }
  });
});
