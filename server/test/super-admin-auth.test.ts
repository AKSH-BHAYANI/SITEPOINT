/**
 * SITEPOINT 2.0 — Dedicated Super Admin Login & Session Security Test Suite
 * (100% Mocked — Zero SQL Migrations & Zero Production Data Modifications)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import nodeCrypto from 'node:crypto';
import express from 'express';
import http from 'node:http';
import { app as honoApp } from '../../functions/app.ts';
import { resetRateLimitsForTests as resetHonoRateLimits } from '../../functions/lib/rate-limit.ts';
import { resetRateLimitsForTests as resetExpressRateLimits } from '../lib/rate-limit.ts';
import { verifyActiveSession as verifyHonoActiveSession } from '../../functions/lib/auth-middleware.ts';
import {
  SUPER_ADMIN_SESSION_COOKIE,
  createSuperAdminSessionToken,
  hashPasswordBcrypt,
  hashPasswordPbkdf2,
  isSupportedStrongPasswordHash,
  resetSuperAdminRevocationsForTests,
} from '../../functions/lib/super-admin-auth.ts';
import { createSuperAdminAuthRouter } from '../routes/super-admin-auth.ts';
import { createAdminCompaniesRouter } from '../routes/admin-companies.ts';
import type { CloudflareBindings } from '../../functions/lib/types.ts';
import {
  analyzePasswordHash,
  analyzeSessionSecret,
  verifyPasswordAgainstConfiguredHash,
} from '../../scripts/validate-super-admin-config.mjs';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const BOSS_ID = '33333333-3333-4333-8333-333333333333';
const PM_ID = '44444444-4444-4444-8444-444444444444';
const COMP_ACTIVE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMP_SUSPENDED_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const COMP_ARCHIVED_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const TEST_LOGIN_ID = 'sitepoint-root-ops';
const TEST_PASSWORD = 'Tr0ub4dor&Correct!Horse#Battery99';
const TEST_SESSION_SECRET = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4';

function createMockKv() {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function createMockSupabase() {
  const now = '2026-05-01T08:00:00.000Z';

  const state = {
    authUsersByToken: new Map<string, any>([
      ['token-boss', { id: BOSS_ID, email: 'boss@alpha.test', user_metadata: { full_name: 'Alice Boss' } }],
      ['token-pm', { id: PM_ID, email: 'pm@alpha.test', user_metadata: { full_name: 'Bob PM' } }],
    ]),
    sitepointAdmins: new Map<string, any>([
      [
        ADMIN_ID,
        {
          user_id: ADMIN_ID,
          email: 'platform-admin@sitepoint.app',
          full_name: 'SITEPOINT Platform Admin',
          is_active: true,
        },
      ],
    ]),
    companies: new Map<string, any>([
      [
        COMP_ACTIVE_ID,
        {
          id: COMP_ACTIVE_ID,
          name: 'Alpha Builders',
          slug: 'alpha-builders',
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
          name: 'Beta Contractors',
          slug: 'beta-contractors',
          status: 'suspended',
          status_reason: 'Billing hold',
          status_updated_at: now,
          status_updated_by: ADMIN_ID,
          archived_at: null,
          archived_by: null,
          archive_reason: null,
          created_by: BOSS_ID,
          created_at: now,
          updated_at: now,
        },
      ],
      [
        COMP_ARCHIVED_ID,
        {
          id: COMP_ARCHIVED_ID,
          name: 'Gamma Legacy',
          slug: 'gamma-legacy',
          status: 'archived',
          status_reason: 'Contract ended',
          status_updated_at: now,
          status_updated_by: ADMIN_ID,
          archived_at: now,
          archived_by: ADMIN_ID,
          archive_reason: 'Contract ended',
          created_by: BOSS_ID,
          created_at: now,
          updated_at: now,
        },
      ],
    ]),
    companyMembers: [
      {
        id: 'mem-boss',
        company_id: COMP_ACTIVE_ID,
        user_id: BOSS_ID,
        role: 'boss',
        status: 'active',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'mem-pm',
        company_id: COMP_ACTIVE_ID,
        user_id: PM_ID,
        role: 'project_manager',
        status: 'active',
        created_at: now,
        updated_at: now,
      },
    ] as any[],
    profiles: [
      {
        id: BOSS_ID,
        full_name: 'Alice Boss',
        login_identifier: 'boss@alpha.test',
        email: 'boss@alpha.test',
        status: 'active',
      },
      {
        id: PM_ID,
        full_name: 'Bob PM',
        login_identifier: 'pm@alpha.test',
        email: 'pm@alpha.test',
        status: 'active',
      },
    ],
    sites: [] as any[],
    onboardingRequests: [
      {
        id: 'req-1',
        company_name: 'Delta Construction',
        requested_slug: 'delta-construction',
        boss_full_name: 'Dana Delta',
        business_email: 'dana@delta.test',
        phone_number: '+1-555-0100',
        notes: 'New commercial contractor',
        status: 'pending',
        rejection_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        approved_at: null,
        completed_at: null,
        created_company_id: null,
        created_boss_user_id: null,
        created_at: now,
        updated_at: now,
      },
    ],
    onboardingTokens: [] as any[],
    platformAuditLogs: [] as any[],
    rpcCalls: [] as Array<{ fn: string; args: Record<string, any> }>,
  };

  function rowsForTable(table: string): any[] {
    switch (table) {
      case 'sitepoint_admins':
        return Array.from(state.sitepointAdmins.values());
      case 'companies':
        return Array.from(state.companies.values());
      case 'company_members':
        return state.companyMembers;
      case 'profiles':
        return state.profiles;
      case 'sites':
        return state.sites;
      case 'company_onboarding_requests':
        return state.onboardingRequests;
      case 'company_onboarding_tokens':
        return state.onboardingTokens;
      case 'platform_audit_logs':
        return state.platformAuditLogs;
      default:
        return [];
    }
  }

  function makeBuilder(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let selectOpts: any = {};
    let rangeBounds: [number, number] | null = null;
    let limitCount: number | null = null;
    let orderSpec: { col: string; ascending: boolean } | null = null;

    const executeSelect = () => {
      let rows = rowsForTable(table).filter((r) => filters.every((fn) => fn(r)));
      const totalCount = rows.length;
      if (orderSpec) {
        const { col, ascending } = orderSpec;
        rows = [...rows].sort((a, b) => {
          const av = String(a?.[col] ?? '');
          const bv = String(b?.[col] ?? '');
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (rangeBounds) {
        rows = rows.slice(rangeBounds[0], rangeBounds[1] + 1);
      } else if (limitCount !== null) {
        rows = rows.slice(0, limitCount);
      }
      return {
        data: rows,
        error: null,
        count: selectOpts?.count === 'exact' ? totalCount : null,
      };
    };

    const builder: any = {
      select(_cols?: string, opts?: any) {
        selectOpts = opts || {};
        return builder;
      },
      eq(col: string, val: any) {
        filters.push((r) => r?.[col] === val);
        return builder;
      },
      in(col: string, vals: any[]) {
        filters.push((r) => vals.includes(r?.[col]));
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderSpec = { col, ascending: opts?.ascending !== false };
        return builder;
      },
      range(from: number, to: number) {
        rangeBounds = [from, to];
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      async maybeSingle() {
        const res = executeSelect();
        return { data: res.data[0] ?? null, error: null };
      },
      async single() {
        const res = executeSelect();
        if (!res.data[0]) {
          return { data: null, error: { message: 'Not found' } };
        }
        return { data: res.data[0], error: null };
      },
      async insert(payload: any) {
        const entries = Array.isArray(payload) ? payload : [payload];
        for (const item of entries) {
          if (table === 'platform_audit_logs') {
            state.platformAuditLogs.push({
              id: `audit-${state.platformAuditLogs.length + 1}`,
              created_at: new Date().toISOString(),
              ...item,
            });
          }
        }
        return { data: entries, error: null };
      },
      then(resolve: any, reject: any) {
        return Promise.resolve(executeSelect()).then(resolve, reject);
      },
    };

    return builder;
  }

  const supabase: any = {
    auth: {
      async getUser(token: string) {
        const user = state.authUsersByToken.get(token);
        if (!user) return { data: { user: null }, error: { message: 'Invalid token' } };
        return { data: { user }, error: null };
      },
    },
    from(table: string) {
      return makeBuilder(table);
    },
    async rpc(fn: string, args: Record<string, any>) {
      state.rpcCalls.push({ fn, args });
      if (fn === 'update_company_status_atomic') {
        const admin = state.sitepointAdmins.get(args.p_admin_user_id);
        if (!admin || !admin.is_active) {
          return { data: null, error: { message: 'FORBIDDEN: Active Super Admin required' } };
        }
        const comp = state.companies.get(args.p_company_id);
        if (!comp) {
          return { data: null, error: { message: 'COMPANY_NOT_FOUND' } };
        }
        const prev = comp.status;
        comp.status = args.p_new_status;
        comp.status_reason = args.p_reason;
        comp.status_updated_at = new Date().toISOString();
        comp.status_updated_by = args.p_admin_user_id;
        const auditAction =
          comp.status === 'suspended'
            ? 'COMPANY_SUSPENDED'
            : comp.status === 'archived'
            ? 'COMPANY_ARCHIVED'
            : prev === 'archived'
            ? 'COMPANY_RESTORED'
            : 'COMPANY_REACTIVATED';
        return {
          data: {
            success: true,
            auditAction,
            company: {
              id: comp.id,
              name: comp.name,
              slug: comp.slug,
              status: comp.status,
              statusReason: comp.status_reason,
              statusUpdatedAt: comp.status_updated_at,
              statusUpdatedBy: comp.status_updated_by,
              archivedAt: comp.archived_at,
              archivedBy: comp.archived_by,
              archiveReason: comp.archive_reason,
            },
          },
          error: null,
        };
      }
      return { data: null, error: { message: `Unhandled RPC ${fn}` } };
    },
  };

  return { supabase, state };
}

function extractCookiePair(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header to be present');
  return setCookieHeader.split(';')[0];
}

function makeBindings(
  supabase: any,
  passwordHash: string,
  extra: Partial<CloudflareBindings> = {}
): CloudflareBindings {
  return {
    __mockSupabaseClient: supabase,
    ENVIRONMENT: 'production',
    SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
    SUPER_ADMIN_PASSWORD_HASH: passwordHash,
    SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    ...extra,
  };
}

let cachedPbkdf2Hash = '';
let cachedBcryptHash = '';

test.before(async () => {
  cachedPbkdf2Hash = await hashPasswordPbkdf2(TEST_PASSWORD, 100_000);
  cachedBcryptHash = await hashPasswordBcrypt(TEST_PASSWORD, 10);
});

test.beforeEach(() => {
  resetHonoRateLimits();
  resetExpressRateLimits();
  resetSuperAdminRevocationsForTests();
});

test('1. Password hash validation enforces strong salted bcrypt or PBKDF2-SHA256 only (fail-closed)', () => {
  assert.equal(isSupportedStrongPasswordHash(cachedPbkdf2Hash), true);
  assert.equal(isSupportedStrongPasswordHash(cachedBcryptHash), true);

  // Reject plaintext, weak cost, weak iterations, malformed values
  assert.equal(isSupportedStrongPasswordHash(TEST_PASSWORD), false);
  assert.equal(isSupportedStrongPasswordHash(''), false);
  assert.equal(isSupportedStrongPasswordHash('$2b$08$' + 'a'.repeat(53)), false);
  assert.equal(isSupportedStrongPasswordHash('pbkdf2_sha256$10000$aaaaaaaaaaaaaaaaaaaaaa$aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), false);
  assert.equal(isSupportedStrongPasswordHash('sha256$deadbeef'), false);
});

test('2. Hono: Plaintext password hash or short session secret fails closed with 503', async () => {
  const { supabase } = createMockSupabase();

  const plaintextRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.10' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    makeBindings(supabase, TEST_PASSWORD)
  );
  assert.equal(plaintextRes.status, 503);
  const plaintextBody = await plaintextRes.json();
  assert.equal(plaintextBody.code, 'SUPER_ADMIN_NOT_CONFIGURED');
  assert.equal(plaintextRes.headers.get('set-cookie'), null);

  const shortSecretRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.11' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    makeBindings(supabase, cachedPbkdf2Hash, { SUPER_ADMIN_SESSION_SECRET: 'too-short' })
  );
  assert.equal(shortSecretRes.status, 503);
  const shortSecretBody = await shortSecretRes.json();
  assert.equal(shortSecretBody.code, 'SUPER_ADMIN_NOT_CONFIGURED');
});

test('3. Hono: Correct Login ID + password succeeds with PBKDF2-SHA256 & sets hardened HttpOnly Secure SameSite=Strict cookie', async () => {
  const { supabase, state } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const res = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'cf-connecting-ip': '203.0.113.20',
        'user-agent': 'SITEPOINT-Test/1.0',
      },
      body: JSON.stringify({
        loginId: `  ${TEST_LOGIN_ID.toUpperCase()}  `,
        password: TEST_PASSWORD,
      }),
    },
    bindings
  );

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'Set-Cookie header must be sent on successful login');
  assert.ok(setCookie.startsWith(`${SUPER_ADMIN_SESSION_COOKIE}=`));
  assert.ok(setCookie.includes('HttpOnly'), 'Cookie must be HttpOnly');
  assert.ok(setCookie.includes('Secure'), 'Cookie must be Secure on HTTPS/production');
  assert.ok(setCookie.includes('SameSite=Strict'), 'Cookie must use SameSite=Strict');
  assert.ok(setCookie.includes('Path=/'), 'Cookie must scope Path=/');
  assert.match(setCookie, /Max-Age=\d+/);

  const body = await res.json();
  const serialized = JSON.stringify(body);
  assert.equal(body.authenticated, true);
  assert.equal(body.isSuperAdmin, true);
  assert.equal(body.authMethod, 'super_admin_cookie');
  assert.equal(body.user.id, ADMIN_ID);
  assert.equal(body.membership, null);

  // Never leak credentials, hashes, or signing secrets
  assert.equal(serialized.includes(TEST_PASSWORD), false);
  assert.equal(serialized.includes(cachedPbkdf2Hash), false);
  assert.equal(serialized.includes(TEST_SESSION_SECRET), false);

  // Audit log recorded
  assert.equal(
    state.platformAuditLogs.some((l) => l.action === 'SUPER_ADMIN_LOGIN_SUCCESS' && l.actor_user_id === ADMIN_ID),
    true
  );

  // Use cookie across ALL Super Admin endpoints
  const cookiePair = extractCookiePair(setCookie);

  const sessionRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/session',
    { method: 'GET', headers: { cookie: cookiePair, 'cf-connecting-ip': '203.0.113.20' } },
    bindings
  );
  assert.equal(sessionRes.status, 200);
  const sessionBody = await sessionRes.json();
  assert.equal(sessionBody.authenticated, true);
  assert.equal(sessionBody.isSuperAdmin, true);
  assert.equal(sessionBody.user.id, ADMIN_ID);

  const companiesRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/companies',
    { method: 'GET', headers: { cookie: cookiePair } },
    bindings
  );
  assert.equal(companiesRes.status, 200);
  const companiesBody = await companiesRes.json();
  assert.equal(companiesBody.companies.length, 3);

  const onboardingRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/onboarding/requests',
    { method: 'GET', headers: { cookie: cookiePair } },
    bindings
  );
  assert.equal(onboardingRes.status, 200);
  const onboardingBody = await onboardingRes.json();
  assert.equal(onboardingBody.requests.length, 1);

  const auditRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/audit-logs',
    { method: 'GET', headers: { cookie: cookiePair } },
    bindings
  );
  assert.equal(auditRes.status, 200);

  // Verify Migration 00020 status transition RPC works via cookie session with verified sitepoint_admins.user_id
  const suspendRes = await honoApp.request(
    `https://sitepoint.pages.dev/api/admin/companies/${COMP_ACTIVE_ID}/status`,
    {
      method: 'PATCH',
      headers: {
        cookie: cookiePair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: 'suspended',
        reason: 'Mocked compliance review hold',
      }),
    },
    bindings
  );
  assert.equal(suspendRes.status, 200);
  assert.equal(state.rpcCalls.length, 1);
  assert.equal(state.rpcCalls[0].fn, 'update_company_status_atomic');
  assert.equal(state.rpcCalls[0].args.p_admin_user_id, ADMIN_ID);
});

test('4. Hono: Correct Login ID + password also succeeds with salted bcrypt ($2b$) hash', async () => {
  const { supabase } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedBcryptHash);

  const res = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.21' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    bindings
  );

  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie && setCookie.includes('HttpOnly') && setCookie.includes('Secure'));
});

test('5. Hono: Incorrect password and incorrect Login ID return identical generic 401 without Set-Cookie', async () => {
  const { supabase, state } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const wrongPasswordRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.30' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: 'WrongPassword!123' }),
    },
    bindings
  );
  assert.equal(wrongPasswordRes.status, 401);
  assert.equal(wrongPasswordRes.headers.get('set-cookie'), null);
  const wrongPasswordBody = await wrongPasswordRes.json();

  const wrongLoginIdRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.31' },
      body: JSON.stringify({ loginId: 'nonexistent-admin', password: TEST_PASSWORD }),
    },
    bindings
  );
  assert.equal(wrongLoginIdRes.status, 401);
  assert.equal(wrongLoginIdRes.headers.get('set-cookie'), null);
  const wrongLoginIdBody = await wrongLoginIdRes.json();

  // Anti-enumeration: identical error response shape & message
  assert.deepEqual(wrongPasswordBody, wrongLoginIdBody);
  assert.equal(wrongPasswordBody.error, 'Invalid credentials.');
  assert.equal(wrongPasswordBody.code, 'INVALID_CREDENTIALS');

  const failedLogs = state.platformAuditLogs.filter((l) => l.action === 'SUPER_ADMIN_LOGIN_FAILED');
  assert.equal(failedLogs.length, 2);
});

test('6. Hono: Expired session and tampered session cookies are rejected with 401', async () => {
  const { supabase } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const expired = await createSuperAdminSessionToken({
    adminUserId: ADMIN_ID,
    loginId: TEST_LOGIN_ID,
    secret: TEST_SESSION_SECRET,
    ttlSeconds: 300,
    nowMs: Date.now() - 10 * 60 * 1000, // Issued 10 minutes ago, expired 5 minutes ago
  });

  const expiredCookie = `${SUPER_ADMIN_SESSION_COOKIE}=${expired.token}`;

  const sessionRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/session',
    { method: 'GET', headers: { cookie: expiredCookie } },
    bindings
  );
  assert.equal(sessionRes.status, 401);
  const sessionBody = await sessionRes.json();
  assert.equal(sessionBody.code, 'SESSION_EXPIRED');
  const clearedHeader = sessionRes.headers.get('set-cookie');
  assert.ok(clearedHeader && clearedHeader.includes('Max-Age=0'));

  const companiesRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/companies',
    { method: 'GET', headers: { cookie: expiredCookie } },
    bindings
  );
  assert.equal(companiesRes.status, 401);

  // Tampered signature
  const valid = await createSuperAdminSessionToken({
    adminUserId: ADMIN_ID,
    loginId: TEST_LOGIN_ID,
    secret: TEST_SESSION_SECRET,
  });
  const tamperedToken = valid.token.slice(0, -4) + 'AAAA';
  const tamperedRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/companies',
    { method: 'GET', headers: { cookie: `${SUPER_ADMIN_SESSION_COOKIE}=${tamperedToken}` } },
    bindings
  );
  assert.equal(tamperedRes.status, 401);
});

test('7. Hono: Logout clears cookie and revokes jti immediately (both isolate memory & KV persistence)', async () => {
  const { supabase, state } = createMockSupabase();
  const mockKv = createMockKv();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash, { RATE_LIMIT_KV: mockKv });

  const loginRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.40' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    bindings
  );
  assert.equal(loginRes.status, 200);
  const cookiePair = extractCookiePair(loginRes.headers.get('set-cookie'));

  const logoutRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/logout',
    { method: 'POST', headers: { cookie: cookiePair, 'cf-connecting-ip': '203.0.113.40' } },
    bindings
  );
  assert.equal(logoutRes.status, 200);
  const clearCookie = logoutRes.headers.get('set-cookie');
  assert.ok(clearCookie, 'Logout must send Set-Cookie clearing header');
  assert.ok(clearCookie.includes('Max-Age=0'));
  assert.ok(clearCookie.includes('HttpOnly'));
  assert.ok(clearCookie.includes('SameSite=Strict'));
  assert.ok(clearCookie.includes('Secure'));
  assert.equal(
    state.platformAuditLogs.some((l) => l.action === 'SUPER_ADMIN_LOGOUT'),
    true
  );

  // Replay immediately rejected (isolate memory)
  const replayRes1 = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/companies',
    { method: 'GET', headers: { cookie: cookiePair } },
    bindings
  );
  assert.equal(replayRes1.status, 401);
  const replayBody1 = await replayRes1.json();
  assert.equal(replayBody1.code, 'SESSION_REVOKED');

  // Simulate cold isolate restart (clear in-memory cache, keep KV) — replay still rejected via KV!
  resetSuperAdminRevocationsForTests();
  const replayRes2 = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/session',
    { method: 'GET', headers: { cookie: cookiePair } },
    bindings
  );
  assert.equal(replayRes2.status, 401);
  const replayBody2 = await replayRes2.json();
  assert.equal(replayBody2.code, 'SESSION_REVOKED');
});

test('8. Hono: Deactivating sitepoint_admins record blocks even a valid Super Admin cookie', async () => {
  const { supabase, state } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const loginRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.45' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    bindings
  );
  const cookiePair = extractCookiePair(loginRes.headers.get('set-cookie'));

  // Deactivate admin in database
  state.sitepointAdmins.get(ADMIN_ID).is_active = false;

  const blockedRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/admin/companies',
    { method: 'GET', headers: { cookie: cookiePair } },
    bindings
  );
  assert.equal(blockedRes.status, 403);
  const blockedBody = await blockedRes.json();
  assert.equal(blockedBody.code, 'UNAUTHORIZED_ADMIN');
});

test('9. Hono: Normal company users (Boss/PM) and unauthenticated callers cannot access Super Admin APIs', async () => {
  const { supabase } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const protectedEndpoints = [
    '/api/admin/companies',
    '/api/admin/onboarding/requests',
    '/api/admin/audit-logs',
  ];

  // Unauthenticated caller -> 401 everywhere
  const unauthSession = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/session',
    { method: 'GET' },
    bindings
  );
  assert.equal(unauthSession.status, 401);

  for (const endpoint of protectedEndpoints) {
    const unauthRes = await honoApp.request(`https://sitepoint.pages.dev${endpoint}`, { method: 'GET' }, bindings);
    assert.equal(unauthRes.status, 401, `Expected 401 for unauthenticated ${endpoint}`);
  }

  // Boss & PM Supabase JWT -> 403 on all /api/admin/* endpoints and 401 on /api/super-admin/session
  for (const token of ['token-boss', 'token-pm']) {
    const saSession = await honoApp.request(
      'https://sitepoint.pages.dev/api/super-admin/session',
      { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      bindings
    );
    assert.equal(saSession.status, 401);

    for (const endpoint of protectedEndpoints) {
      const res = await honoApp.request(
        `https://sitepoint.pages.dev${endpoint}`,
        { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
        bindings
      );
      assert.equal(res.status, 403, `Expected 403 for ${token} on ${endpoint}`);
    }
  }
});

test('10. Hono: Suspended and archived company protections for tenant users remain unchanged', async () => {
  const { supabase, state } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const makeMockContext = (token: string) =>
    ({
      env: bindings,
      req: {
        header: (name: string) =>
          name.toLowerCase() === 'authorization' ? `Bearer ${token}` : undefined,
      },
    }) as any;

  // Active company -> allowed
  const activeResult = await verifyHonoActiveSession(makeMockContext('token-boss'));
  assert.equal(activeResult.success, true);

  // Move Boss membership to suspended company -> blocked 403 COMPANY_SUSPENDED
  state.companyMembers[0].company_id = COMP_SUSPENDED_ID;
  const suspendedResult = await verifyHonoActiveSession(makeMockContext('token-boss'));
  assert.equal(suspendedResult.success, false);
  assert.equal(suspendedResult.status, 403);
  assert.equal(suspendedResult.code, 'COMPANY_SUSPENDED');

  // Move Boss membership to archived company -> blocked 403 COMPANY_ARCHIVED
  state.companyMembers[0].company_id = COMP_ARCHIVED_ID;
  const archivedResult = await verifyHonoActiveSession(makeMockContext('token-boss'));
  assert.equal(archivedResult.success, false);
  assert.equal(archivedResult.status, 403);
  assert.equal(archivedResult.code, 'COMPANY_ARCHIVED');
});

test('11. Hono: Login rate limiting enforces brute-force protection (429 + Retry-After after 5 attempts)', async () => {
  const { supabase } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);
  const attackerIp = '198.51.100.77';

  for (let i = 0; i < 5; i += 1) {
    const res = await honoApp.request(
      'https://sitepoint.pages.dev/api/super-admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': attackerIp },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: `wrong-${i}` }),
      },
      bindings
    );
    assert.equal(res.status, 401, `Attempt ${i + 1} should return 401`);
  }

  // 6th attempt even with CORRECT password must be rate-limited (429)
  const blocked = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': attackerIp },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    bindings
  );
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers.get('retry-after'));
  const body = await blocked.json();
  assert.equal(body.code, 'RATE_LIMITED');
});

test('12. Express parity: Super Admin login, cookie attributes, /api/admin/companies access, logout revocation, and Boss denial', async () => {
  const { supabase } = createMockSupabase();
  const bindings = makeBindings(supabase, cachedPbkdf2Hash);

  const expressApp = express();
  expressApp.use(express.json());
  expressApp.use('/api', createSuperAdminAuthRouter(supabase, bindings));
  expressApp.use('/api', createAdminCompaniesRouter(supabase, bindings));

  const server = http.createServer(expressApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const loginRes = await fetch(`${baseUrl}/api/super-admin/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-proto': 'https',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.includes('HttpOnly') && setCookie.includes('SameSite=Strict') && setCookie.includes('Secure'));

    const cookiePair = extractCookiePair(setCookie);

    const companiesRes = await fetch(`${baseUrl}/api/admin/companies`, {
      headers: { cookie: cookiePair },
    });
    assert.equal(companiesRes.status, 200);

    // Normal Boss JWT denied on Express too
    const bossRes = await fetch(`${baseUrl}/api/admin/companies`, {
      headers: { Authorization: 'Bearer token-boss' },
    });
    assert.equal(bossRes.status, 403);

    // Logout revokes session on Express too
    const logoutRes = await fetch(`${baseUrl}/api/super-admin/logout`, {
      method: 'POST',
      headers: { cookie: cookiePair, 'x-forwarded-proto': 'https' },
    });
    assert.equal(logoutRes.status, 200);
    const clearCookie = logoutRes.headers.get('set-cookie');
    assert.ok(clearCookie && clearCookie.includes('Max-Age=0'));

    const replayRes = await fetch(`${baseUrl}/api/admin/companies`, {
      headers: { cookie: cookiePair },
    });
    assert.equal(replayRes.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('13. Static security audit: No Super Admin secrets in frontend bundle and no Web Storage password persistence', () => {
  const rootDir = process.cwd();
  const srcDir = path.join(rootDir, 'src');

  const collectFiles = (dir: string): string[] => {
    const results: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...collectFiles(fullPath));
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        results.push(fullPath);
      }
    }
    return results;
  };

  const forbiddenFrontendSymbols = [
    'SUPER_ADMIN_LOGIN_ID',
    'SUPER_ADMIN_PASSWORD_HASH',
    'SUPER_ADMIN_SESSION_SECRET',
    'VITE_SUPER_ADMIN',
  ];

  const frontendFiles = [...collectFiles(srcDir), path.join(rootDir, 'vite.config.ts')];
  for (const filePath of frontendFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const symbol of forbiddenFrontendSymbols) {
      assert.equal(
        content.includes(symbol),
        false,
        `Frontend file ${path.relative(rootDir, filePath)} must never reference ${symbol}`
      );
    }
  }

  const loginPageSource = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/SuperAdminLoginPage.tsx'),
    'utf8'
  );
  assert.equal(loginPageSource.includes('localStorage'), false, 'SuperAdminLoginPage must not use localStorage');
  assert.equal(loginPageSource.includes('sessionStorage'), false, 'SuperAdminLoginPage must not use sessionStorage');
});

test('14. Hono: Accepts accidentally quoted env secrets, $2y$ bcrypt hashes, and standard Base64 PBKDF2-SHA256 hashes', async () => {
  const { supabase } = createMockSupabase();
  const nodeCrypto = await import('node:crypto');

  // 1. Quoted PBKDF2 hash with standard Base64 padding
  const salt = nodeCrypto.randomBytes(16);
  const derived = nodeCrypto.pbkdf2Sync(TEST_PASSWORD, salt, 100_000, 32, 'sha256');
  const stdB64Pbkdf2 = `pbkdf2_sha256$100000$${salt.toString('base64')}$${derived.toString('base64')}`;

  const quotedRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.90' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    makeBindings(supabase, `"${stdB64Pbkdf2}"`, {
      SUPER_ADMIN_LOGIN_ID: `'${TEST_LOGIN_ID}'`,
      SUPER_ADMIN_SESSION_SECRET: `"${TEST_SESSION_SECRET}"`,
    })
  );
  assert.equal(quotedRes.status, 200);

  // 2. $2y$ bcrypt variant (commonly emitted by external bcrypt generators)
  const hash2y = cachedBcryptHash.replace(/^\$2[ab]\$/, '$2y$');
  const bcrypt2yRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.91' },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    makeBindings(supabase, hash2y)
  );
  assert.equal(bcrypt2yRes.status, 200);
});

test('15. Hono: Crypto runtime failures (e.g. Cloudflare Workers PBKDF2 >100k NotSupportedError) return 503 instead of misleading 401', async () => {
  const { supabase } = createMockSupabase();
  const nodeCrypto = await import('node:crypto');
  const salt = nodeCrypto.randomBytes(16);
  const derived = nodeCrypto.pbkdf2Sync(TEST_PASSWORD, salt, 200_000, 32, 'sha256');
  const highIterHash = `pbkdf2_sha256$200000$${salt.toString('base64url')}$${derived.toString('base64url')}`;

  const originalDeriveBits = crypto.subtle.deriveBits.bind(crypto.subtle);
  (crypto.subtle as any).deriveBits = async () => {
    const err = new Error('PBKDF2 iterations above 100000 are not supported.');
    err.name = 'NotSupportedError';
    throw err;
  };

  try {
    const res = await honoApp.request(
      'https://sitepoint.pages.dev/api/super-admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.92' },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
      },
      makeBindings(supabase, highIterHash)
    );
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.code, 'PBKDF2_RUNTIME_ERROR');
    assert.match(body.error, /100,000/);
  } finally {
    (crypto.subtle as any).deriveBits = originalDeriveBits;
  }
});

test('16. Cloudflare Pages Functions catchall (onRequest): verifies Workers-compatible PBKDF2/bcrypt login, never converts failures to HTTP 200, and returns JSON 404 for unknown routes', async () => {
  const { onRequest } = await import('../../functions/api/[[catchall]].ts');
  const { supabase, state } = createMockSupabase();

  const invokeCatchall = async (
    url: string,
    init: RequestInit,
    env: Record<string, any>
  ) => {
    return onRequest({
      request: new Request(url, init),
      env: {
        ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
        ...env,
      },
      waitUntil: () => {},
      passThroughOnException: () => {},
    } as any);
  };

  // 16a. Valid PBKDF2-SHA256 (100,000 iterations) login via onRequest returns HTTP 200 JSON with authenticated + isSuperAdmin + Set-Cookie
  const pbkdf2Res = await invokeCatchall(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.101',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    makeBindings(supabase, cachedPbkdf2Hash)
  );
  assert.equal(pbkdf2Res.status, 200);
  assert.match((pbkdf2Res.headers.get('content-type') || '').toLowerCase(), /application\/json/);
  const pbkdf2Body = await pbkdf2Res.json();
  assert.equal(pbkdf2Body.authenticated, true);
  assert.equal(pbkdf2Body.isSuperAdmin, true);
  assert.equal(pbkdf2Body.authMethod, 'super_admin_cookie');
  const setCookie = pbkdf2Res.headers.get('set-cookie') || '';
  assert.match(setCookie, /sitepoint_super_admin_session=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  assert.match(setCookie, /Secure/i);

  // 16b. Valid bcrypt ($2b$10$) login via onRequest returns HTTP 200 JSON
  const bcryptRes = await invokeCatchall(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.102',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    makeBindings(supabase, cachedBcryptHash)
  );
  assert.equal(bcryptRes.status, 200);
  const bcryptBody = await bcryptRes.json();
  assert.equal(bcryptBody.authenticated, true);
  assert.equal(bcryptBody.isSuperAdmin, true);

  // 16c. Missing env vars return HTTP 503 (never 200) and log only boolean presence flags (no secrets)
  const loggedErrors: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    loggedErrors.push(args.map((a) => String(a)).join(' '));
  };
  try {
    const missingEnvRes = await invokeCatchall(
      'https://sitepoint.pages.dev/api/super-admin/login',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://sitepoint.pages.dev',
          'cf-connecting-ip': '203.0.113.103',
        },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
      },
      {
        ...makeBindings(supabase, cachedPbkdf2Hash),
        SUPER_ADMIN_PASSWORD_HASH: '',
      }
    );
    assert.equal(missingEnvRes.status, 503);
    const missingBody = await missingEnvRes.json();
    assert.equal(missingBody.code, 'SUPER_ADMIN_NOT_CONFIGURED');
    const cfgLog = loggedErrors.find((m) => m.includes('passwordHashConfigured=false'));
    assert.ok(cfgLog, 'Expected non-secret boolean presence diagnostic in server error log');
    assert.ok(!loggedErrors.join('\n').includes(TEST_PASSWORD));
    assert.ok(!loggedErrors.join('\n').includes(TEST_SESSION_SECRET));

    // 16d. Inactive / missing sitepoint_admins row returns HTTP 503 (never 200)
    state.sitepointAdmins.get(ADMIN_ID).is_active = false;
    const noAdminRes = await invokeCatchall(
      'https://sitepoint.pages.dev/api/super-admin/login',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://sitepoint.pages.dev',
          'cf-connecting-ip': '203.0.113.104',
        },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
      },
      makeBindings(supabase, cachedPbkdf2Hash)
    );
    assert.equal(noAdminRes.status, 503);
    const noAdminBody = await noAdminRes.json();
    assert.equal(noAdminBody.code, 'SUPER_ADMIN_PROFILE_MISSING');
    state.sitepointAdmins.get(ADMIN_ID).is_active = true;

    // 16e. Unexpected backend runtime exception returns HTTP 500 JSON (never 200)
    const brokenSupabase = {
      from: () => {
        throw new Error('Simulated unexpected database client failure');
      },
    };
    const crashRes = await invokeCatchall(
      'https://sitepoint.pages.dev/api/super-admin/login',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://sitepoint.pages.dev',
          'cf-connecting-ip': '203.0.113.105',
        },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
      },
      makeBindings(brokenSupabase, cachedPbkdf2Hash)
    );
    assert.equal(crashRes.status, 500);
    assert.match((crashRes.headers.get('content-type') || '').toLowerCase(), /application\/json/);
    const crashBody = await crashRes.json();
    assert.equal(crashBody.error, 'Authentication service error.');
  } finally {
    console.error = origError;
  }

  // 16f. Unmatched /api/* route returns structured JSON 404 (never HTTP 200 HTML)
  const notFoundRes = await invokeCatchall(
    'https://sitepoint.pages.dev/api/super-admin/nonexistent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
      },
      body: JSON.stringify({}),
    },
    makeBindings(supabase, cachedPbkdf2Hash)
  );
  assert.equal(notFoundRes.status, 404);
  assert.match((notFoundRes.headers.get('content-type') || '').toLowerCase(), /application\/json/);
  const notFoundBody = await notFoundRes.json();
  assert.equal(notFoundBody.code, 'NOT_FOUND');
});

test('17. Cloudflare Pages eventContext.env fallback & safe non-secret config diagnostics (missing bindings, short secret, unsupported hash format)', async () => {
  const { onRequest } = await import('../../functions/api/[[catchall]].ts');
  const { supabase } = createMockSupabase();

  // 17a. Simulate non-enumerable secret getters on Cloudflare eventContext.env
  // (verifies getEnvValue reads eventContext.env even if `{ ...eventContext.env }` skips non-enumerable properties)
  const nonEnumEnv: Record<string, any> = {
    ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
    __mockSupabaseClient: supabase,
  };
  Object.defineProperty(nonEnumEnv, 'SUPER_ADMIN_LOGIN_ID', {
    value: TEST_LOGIN_ID,
    enumerable: false,
  });
  Object.defineProperty(nonEnumEnv, 'SUPER_ADMIN_PASSWORD_HASH', {
    value: cachedPbkdf2Hash,
    enumerable: false,
  });
  Object.defineProperty(nonEnumEnv, 'SUPER_ADMIN_SESSION_SECRET', {
    value: TEST_SESSION_SECRET,
    enumerable: false,
  });

  const nonEnumRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.110',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: nonEnumEnv,
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(nonEnumRes.status, 200);
  const nonEnumBody = await nonEnumRes.json();
  assert.equal(nonEnumBody.authenticated, true);
  assert.equal(nonEnumBody.isSuperAdmin, true);

  // 17b. Verify safe diagnostic JSON logs for all 3 SUPER_ADMIN_NOT_CONFIGURED conditions with zero secret leaks
  const captured: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    captured.push(args.map((a) => String(a)).join(' '));
  };

  try {
    const unsupportedArgon2Hash = '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHR2YWx1ZQ$c29tZWhhc2h2YWx1ZQ';
    const shortSecret = 'short-secret-under-32';

    // Case 1: Unsupported hash format (e.g. Argon2id) when all 5 vars are present
    const badHashRes = await onRequest({
      request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://sitepoint.pages.dev',
          'cf-connecting-ip': '203.0.113.111',
          Cookie: 'sitepoint_super_admin_session=cookie-must-not-log',
        },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
      }),
      env: {
        ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
        SUPABASE_URL: 'https://mock.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
        ...makeBindings(supabase, unsupportedArgon2Hash),
      },
      waitUntil: () => {},
      passThroughOnException: () => {},
    } as any);
    assert.equal(badHashRes.status, 503);
    const badHashLog = captured.find((line) => line.includes('"failureCategory":"unsupported_password_hash_format"'));
    assert.ok(badHashLog, 'Expected unsupported_password_hash_format diagnostic log');
    assert.match(badHashLog!, /"loginIdConfigured":true/);
    assert.match(badHashLog!, /"passwordHashConfigured":true/);
    assert.match(badHashLog!, /"sessionSecretConfigured":true/);
    assert.match(badHashLog!, /"supabaseUrlConfigured":true/);
    assert.match(badHashLog!, /"serviceRoleKeyConfigured":true/);
    assert.match(badHashLog!, /"runtime":"cloudflare-pages"/);
    assert.match(badHashLog!, /"passwordHashFormatValid":false/);

    // Case 2: Short session secret (<32 chars) when all 5 vars are present
    captured.length = 0;
    const shortSecretRes = await onRequest({
      request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://sitepoint.pages.dev',
          'cf-connecting-ip': '203.0.113.112',
        },
        body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
      }),
      env: {
        ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
        ...makeBindings(supabase, cachedPbkdf2Hash, { SUPER_ADMIN_SESSION_SECRET: shortSecret }),
      },
      waitUntil: () => {},
      passThroughOnException: () => {},
    } as any);
    assert.equal(shortSecretRes.status, 503);
    const shortLog = captured.find((line) => line.includes('"failureCategory":"session_secret_too_short"'));
    assert.ok(shortLog, 'Expected session_secret_too_short diagnostic log');
    assert.match(shortLog!, /"sessionSecretConfigured":true/);
    assert.match(shortLog!, /"sessionSecretMeetsMinLength":false/);
    assert.match(shortLog!, /"runtime":"cloudflare-pages"/);

    // Ensure zero secrets/values appeared in any captured diagnostic output
    const combined = captured.join('\n');
    assert.ok(!combined.includes(TEST_LOGIN_ID));
    assert.ok(!combined.includes(TEST_PASSWORD));
    assert.ok(!combined.includes(TEST_SESSION_SECRET));
    assert.ok(!combined.includes(shortSecret));
    assert.ok(!combined.includes(unsupportedArgon2Hash));
    assert.ok(!combined.includes(cachedPbkdf2Hash));
    assert.ok(!combined.includes('cookie-must-not-log'));
  } finally {
    console.error = origError;
  }
});

test('18. Regression Suite: Full 12-point Cloudflare Pages Super Admin verification', async () => {
  const { onRequest } = await import('../../functions/api/[[catchall]].ts');
  const { getEnvValue, getEnvBinding, normalizeEnvSecretValue, getSuperAdminConfigDiagnostics } = await import(
    '../../functions/lib/super-admin-auth.ts'
  );
  const { getServerSupabaseClient } = await import('../../functions/lib/supabase.ts');
  const { supabase, state } = createMockSupabase();

  const validBcryptHash = await hashPasswordBcrypt(TEST_PASSWORD, 10);
  const validPbkdf2Hash = await hashPasswordPbkdf2(TEST_PASSWORD, 100000);

  // 1. Cloudflare Pages environment bindings
  const pagesDirectEnv: Record<string, any> = {
    ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
    SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
    SUPER_ADMIN_PASSWORD_HASH: validPbkdf2Hash,
    SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    __mockSupabaseClient: supabase,
    CF_PAGES: '1',
  };
  assert.equal(getEnvValue('SUPER_ADMIN_LOGIN_ID', pagesDirectEnv), TEST_LOGIN_ID);
  assert.equal(getEnvValue('SUPER_ADMIN_PASSWORD_HASH', pagesDirectEnv), validPbkdf2Hash);
  assert.equal(getEnvValue('SUPER_ADMIN_SESSION_SECRET', pagesDirectEnv), TEST_SESSION_SECRET);

  // 2. Non-enumerable environment properties
  const nonEnumEnv: Record<string, any> = {
    ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
    __mockSupabaseClient: supabase,
  };
  Object.defineProperty(nonEnumEnv, 'SUPER_ADMIN_LOGIN_ID', {
    value: TEST_LOGIN_ID,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(nonEnumEnv, 'SUPER_ADMIN_PASSWORD_HASH', {
    get: () => validPbkdf2Hash,
    enumerable: false,
    configurable: true,
  });
  assert.equal(getEnvValue('SUPER_ADMIN_LOGIN_ID', nonEnumEnv), TEST_LOGIN_ID);
  assert.equal(getEnvValue('SUPER_ADMIN_PASSWORD_HASH', nonEnumEnv), validPbkdf2Hash);

  // 3. eventContext.env fallback (Hono object spread omits non-enumerable properties)
  const spreadEnv = {
    ...nonEnumEnv,
    eventContext: {
      env: nonEnumEnv,
    },
  };
  assert.equal((spreadEnv as any).SUPER_ADMIN_LOGIN_ID, undefined, 'Object spread must have omitted non-enumerable key');
  assert.equal(getEnvValue('SUPER_ADMIN_LOGIN_ID', spreadEnv), TEST_LOGIN_ID, 'Accessor must find key via eventContext.env');
  assert.equal(getEnvValue('SUPER_ADMIN_PASSWORD_HASH', spreadEnv), validPbkdf2Hash);

  // Also verify accidental "KEY=value" paste normalization
  assert.equal(
    normalizeEnvSecretValue(`SUPER_ADMIN_LOGIN_ID=${TEST_LOGIN_ID}`, 'SUPER_ADMIN_LOGIN_ID'),
    TEST_LOGIN_ID
  );
  assert.equal(
    normalizeEnvSecretValue(`\`${TEST_SESSION_SECRET}\``, 'SUPER_ADMIN_SESSION_SECRET'),
    TEST_SESSION_SECRET
  );

  // 4. Missing required bindings -> 503 SUPER_ADMIN_NOT_CONFIGURED
  const missingEnvRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.120',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      __mockSupabaseClient: supabase,
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      // SUPER_ADMIN_PASSWORD_HASH missing
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(missingEnvRes.status, 503);
  const missingBody = await missingEnvRes.json();
  assert.equal(missingBody.code, 'SUPER_ADMIN_NOT_CONFIGURED');

  // 5. Short session secret (<32 chars) -> 503 SUPER_ADMIN_NOT_CONFIGURED
  const shortSecretRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.121',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      __mockSupabaseClient: supabase,
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: validPbkdf2Hash,
      SUPER_ADMIN_SESSION_SECRET: 'short-key',
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(shortSecretRes.status, 503);
  const shortBody = await shortSecretRes.json();
  assert.equal(shortBody.code, 'SUPER_ADMIN_NOT_CONFIGURED');

  // 6. Unsupported password hash (e.g. plain text or MD5 or cost < 10) -> 503
  const badHashRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.122',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      __mockSupabaseClient: supabase,
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: '$2b$04$tooweakcostcostcostcostcostcostcostcostcostcostcostcostcost',
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(badHashRes.status, 503);
  const badHashBody = await badHashRes.json();
  assert.equal(badHashBody.code, 'SUPER_ADMIN_NOT_CONFIGURED');

  // 7. Valid bcrypt hash ($2b$, cost 10) -> 200 OK
  const bcryptRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.123',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      __mockSupabaseClient: supabase,
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: validBcryptHash,
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(bcryptRes.status, 200);
  const bcryptBody = await bcryptRes.json();
  assert.equal(bcryptBody.authenticated, true);
  const bcryptCookie = bcryptRes.headers.get('set-cookie') || '';
  assert.match(bcryptCookie, /sitepoint_super_admin_session=/);
  assert.match(bcryptCookie, /HttpOnly/i);
  assert.match(bcryptCookie, /SameSite=Strict/i);

  // 8. Valid PBKDF2 hash (100,000 iterations) -> 200 OK
  const pbkdf2Res = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.124',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      __mockSupabaseClient: supabase,
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: validPbkdf2Hash,
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(pbkdf2Res.status, 200);
  const pbkdf2Body = await pbkdf2Res.json();
  assert.equal(pbkdf2Body.authenticated, true);

  // 9. Cloudflare Web Crypto compatibility (PBKDF2-HMAC-SHA256 100k, HMAC-SHA256 tokens)
  assert.ok(globalThis.crypto?.subtle, 'Web Crypto subtle API must be available');
  const testSubtleKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(TEST_PASSWORD),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  assert.ok(testSubtleKey);

  // 10. Supabase initialization failures -> 503 SERVER_CONFIG_ERROR
  const noSupabaseRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.125',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: validPbkdf2Hash,
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
      // No Supabase URL or key
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(noSupabaseRes.status, 503);
  const noSupabaseBody = await noSupabaseRes.json();
  assert.equal(noSupabaseBody.code, 'SERVER_CONFIG_ERROR');

  // 11. Unexpected runtime exceptions -> 500 JSON (never 503 or HTML)
  const throwingSupabase = {
    from: () => {
      throw new Error('Database socket crashed unexpectedly');
    },
  };
  const thrownRes = await onRequest({
    request: new Request('https://sitepoint.pages.dev/api/super-admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.126',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    }),
    env: {
      ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      __mockSupabaseClient: throwingSupabase,
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: validPbkdf2Hash,
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
    },
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as any);
  assert.equal(thrownRes.status, 500);
  const thrownBody = await thrownRes.json();
  assert.equal(thrownBody.error, 'Authentication service error.');

  // 12. Correct HTTP status and safe error messages
  // Diagnostics formatting check with request method & route
  const diag = getSuperAdminConfigDiagnostics(
    {
      SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
      SUPER_ADMIN_PASSWORD_HASH: validPbkdf2Hash,
      SUPER_ADMIN_SESSION_SECRET: TEST_SESSION_SECRET,
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
      eventContext: { env: {} },
    },
    { method: 'POST', route: '/api/super-admin/login' }
  );
  assert.equal(diag.runtime, 'cloudflare-pages');
  assert.equal(diag.runtimeType, 'cloudflare-pages');
  assert.equal(diag.loginIdConfigured, true);
  assert.equal(diag.passwordHashConfigured, true);
  assert.equal(diag.sessionSecretConfigured, true);
  assert.equal(diag.sessionSecretMeetsMinLength, true);
  assert.equal(diag.passwordHashFormatValid, true);
  assert.equal(diag.supabaseUrlConfigured, true);
  assert.equal(diag.serviceRoleKeyConfigured, true);
  assert.equal(diag.failureCategory, 'ok');
  assert.equal(diag.requestMethod, 'POST');
  assert.equal(diag.requestRoute, '/api/super-admin/login');
});

test('19. Production Configuration Process: 64-hex session secret and 100,000-iteration PBKDF2 hash validation & corruption detection', async () => {
  resetHonoRateLimits();

  // A. Generate 32 cryptographically random bytes encoded as 64 hex characters
  const hex64Secret = nodeCrypto.randomBytes(32).toString('hex');
  assert.equal(hex64Secret.length, 64);
  assert.match(hex64Secret, /^[0-9a-f]{64}$/);

  const secretAnalysis = analyzeSessionSecret(hex64Secret);
  assert.equal(secretAnalysis.configured, true);
  assert.equal(secretAnalysis.length, 64);
  assert.equal(secretAnalysis.meetsMinLength, true);
  assert.equal(secretAnalysis.isHex64, true);

  // Short secret (< 32 chars) rejection verification
  const shortSecret = 'too-short-secret-12345';
  const shortAnalysis = analyzeSessionSecret(shortSecret);
  assert.equal(shortAnalysis.meetsMinLength, false);
  assert.ok(shortAnalysis.recommendation?.includes('must be at least 32 characters'));

  // B. Generate PBKDF2-SHA256 hash (100,000 iterations, 16-byte salt, 32-byte derived key)
  const pbkdf2Salt = nodeCrypto.randomBytes(16);
  const pbkdf2Derived = nodeCrypto.pbkdf2Sync(TEST_PASSWORD, pbkdf2Salt, 100_000, 32, 'sha256');
  const generatedHash = `pbkdf2_sha256$100000$${Buffer.from(pbkdf2Salt).toString('base64url')}$${Buffer.from(pbkdf2Derived).toString('base64url')}`;

  // Validator verification against production logic
  assert.equal(isSupportedStrongPasswordHash(generatedHash), true);

  const hashAnalysis = analyzePasswordHash(generatedHash);
  assert.equal(hashAnalysis.configured, true);
  assert.equal(hashAnalysis.valid, true);
  assert.equal(hashAnalysis.algorithm, 'pbkdf2_sha256');
  assert.equal(hashAnalysis.details.iterations, 100_000);
  assert.equal(hashAnalysis.details.cloudflareWorkersSupported, true);
  assert.equal(hashAnalysis.details.saltByteLength, 16);
  assert.equal(hashAnalysis.details.derivedByteLength, 32);

  // Safe local password verification (returns boolean without leaking secrets)
  assert.equal(verifyPasswordAgainstConfiguredHash(TEST_PASSWORD, generatedHash), true);
  assert.equal(verifyPasswordAgainstConfiguredHash('WrongPassword999!', generatedHash), false);

  // C. Detection of corrupted and invalid hash formats
  // 1. PowerShell $100000 variable expansion corruption (e.g. "pbkdf2_sha256$$<salt>$<hash>")
  const corruptedPsHash = `pbkdf2_sha256$$${Buffer.from(pbkdf2Salt).toString('base64url')}$${Buffer.from(pbkdf2Derived).toString('base64url')}`;
  assert.equal(isSupportedStrongPasswordHash(corruptedPsHash), false);
  const corruptedAnalysis = analyzePasswordHash(corruptedPsHash);
  assert.equal(corruptedAnalysis.valid, false);
  assert.equal(corruptedAnalysis.algorithm, 'corrupted_pbkdf2');
  assert.ok(corruptedAnalysis.rejectionReason?.includes('PowerShell'));

  // 2. Raw SHA-256 hex hash (common mistake: hashing password with sha256 hex)
  const rawSha256Hex = nodeCrypto.createHash('sha256').update(TEST_PASSWORD).digest('hex');
  assert.equal(isSupportedStrongPasswordHash(rawSha256Hex), false);
  const rawHexAnalysis = analyzePasswordHash(rawSha256Hex);
  assert.equal(rawHexAnalysis.valid, false);
  assert.ok(rawHexAnalysis.algorithm.includes('raw_sha256_hex'));

  // 3. Plaintext password accidentally configured as hash
  assert.equal(isSupportedStrongPasswordHash('PlainPassword123!'), false);
  const plainAnalysis = analyzePasswordHash('PlainPassword123!');
  assert.equal(plainAnalysis.valid, false);
  assert.ok(plainAnalysis.algorithm.includes('plaintext_password'));

  // 4. Insecure MD5
  const md5Hex = nodeCrypto.createHash('md5').update(TEST_PASSWORD).digest('hex');
  assert.equal(isSupportedStrongPasswordHash(md5Hex), false);
  const md5Analysis = analyzePasswordHash(md5Hex);
  assert.equal(md5Analysis.valid, false);
  assert.ok(md5Analysis.algorithm.includes('raw_md5_hex'));

  // D. Full end-to-end Hono login test using the generated 64-hex secret and 100,000 PBKDF2 hash
  const { supabase } = createMockSupabase();
  const prodLikeBindings = {
    ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key-secret-value-123456',
    __mockSupabaseClient: supabase,
    SUPER_ADMIN_LOGIN_ID: TEST_LOGIN_ID,
    SUPER_ADMIN_PASSWORD_HASH: generatedHash,
    SUPER_ADMIN_SESSION_SECRET: hex64Secret,
  };

  const loginRes = await honoApp.request(
    'https://sitepoint.pages.dev/api/super-admin/login',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://sitepoint.pages.dev',
        'cf-connecting-ip': '203.0.113.190',
      },
      body: JSON.stringify({ loginId: TEST_LOGIN_ID, password: TEST_PASSWORD }),
    },
    prodLikeBindings
  );

  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  assert.equal(loginBody.authenticated, true);
  assert.equal(loginBody.isSuperAdmin, true);
  assert.equal(loginBody.user.id, ADMIN_ID);
  const cookieHeader = loginRes.headers.get('set-cookie');
  assert.ok(cookieHeader);
  assert.ok(cookieHeader.includes('sitepoint_super_admin_session='));
  assert.ok(cookieHeader.includes('HttpOnly'));
  assert.ok(cookieHeader.includes('Secure'));
  assert.ok(cookieHeader.includes('SameSite=Strict'));
});





