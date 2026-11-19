/**
 * SITEPOINT 2.0 — Post-Audit Security Remediation Regression Suite
 *
 * Covers:
 * 1. Account enumeration elimination on POST /api/auth/resolve-identifier & password-gated POST /api/auth/sign-in
 * 2. SQL LIKE wildcard rejection ('%', '\') and escaping ('_')
 * 3. Auth endpoint sliding-window rate limiting (Hono + Express + CF RATE_LIMITER + CF RATE_LIMIT_KV)
 * 4. Migration 00019 least-privilege company_members UPDATE grants & SQL collision checks
 * 5. Origin-validated onboarding & invitation URL generation (ignoring X-Forwarded-Host / Host)
 * 6. Strict UUID validation (400 INVALID_REQUEST_ID) on admin onboarding routes
 * 7. Super Admin email collision suppression & approval-time conflict guard (409 BOSS_EMAIL_CONFLICT)
 * 8. Frontend session initialization order, token URL scrubbing, referrer policy, and client idempotency
 *
 * NOTE: Backend HTTP routes run against in-memory stateful mock Supabase/KV/RateLimiter bindings
 * (not live PostgreSQL or live Cloudflare WAF edge infrastructure).
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import http from 'node:http';
import { app as honoApp } from '../../functions/app.ts';
import { authRouter, escapeSqlLikePattern, validateLoginIdentifierInput } from '../routes/auth.ts';
import { createOnboardingRouter } from '../routes/onboarding.ts';
import { createAdminOnboardingRouter } from '../routes/admin-onboarding.ts';
import {
  resolveValidatedAppBaseUrl as resolveHonoAppBaseUrl,
  validateConfiguredBaseUrl as validateHonoBaseUrl,
  buildTokenLink as buildHonoTokenLink,
  AppBaseUrlError as HonoAppBaseUrlError,
} from '../../functions/lib/url.ts';
import {
  resolveValidatedAppBaseUrl as resolveExpressAppBaseUrl,
  validateConfiguredBaseUrl as validateExpressBaseUrl,
  AppBaseUrlError as ExpressAppBaseUrlError,
} from '../lib/url.ts';
import {
  checkRateLimitAsync,
  resetRateLimitsForTests as resetHonoRateLimits,
} from '../../functions/lib/rate-limit.ts';
import { resetRateLimitsForTests as resetExpressRateLimits } from '../lib/rate-limit.ts';
import { initSupabaseClient } from '../../src/lib/supabase.ts';

function sqlLikeToRegex(pattern: string): RegExp {
  let regexStr = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\' && i + 1 < pattern.length) {
      const next = pattern[i + 1];
      regexStr += next.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i++;
    } else if (ch === '%') {
      regexStr += '.*';
    } else if (ch === '_') {
      regexStr += '.';
    } else {
      regexStr += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  regexStr += '$';
  return new RegExp(regexStr);
}

function createSecurityMockDb() {
  const state = {
    authUsers: new Map<string, { id: string; email: string; password: string; user_metadata: Record<string, any> }>(),
    tokensToUserId: new Map<string, string>(),
    sitepointAdmins: new Map<string, { user_id: string; email: string; full_name: string; is_active: boolean }>(),
    companies: new Map<string, { id: string; name: string; slug: string; status: string }>(),
    userProfiles: new Map<string, { id: string; login_identifier: string; full_name: string }>(),
    companyMembers: [] as Array<{ id: string; company_id: string; user_id: string; role: string; status: string }>,
    invitations: [] as Array<Record<string, any>>,
    onboardingRequests: new Map<string, Record<string, any>>(),
    onboardingTokens: new Map<string, Record<string, any>>(),
    platformAuditLogs: [] as Array<any>,
    securityAuditLogs: [] as Array<any>,
    getUserByIdCalls: 0,
  };

  let seq = 1;
  const nextUuid = () => `10000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;

  function getRows(table: string): any[] {
    switch (table) {
      case 'sitepoint_admins':
        return Array.from(state.sitepointAdmins.values());
      case 'companies':
        return Array.from(state.companies.values());
      case 'user_profiles':
        return Array.from(state.userProfiles.values());
      case 'company_members':
        return state.companyMembers.map((m) => ({
          ...m,
          company: state.companies.get(m.company_id) || null,
        }));
      case 'invitations':
        return state.invitations;
      case 'company_onboarding_requests':
        return Array.from(state.onboardingRequests.values());
      case 'company_onboarding_tokens':
        return Array.from(state.onboardingTokens.values());
      case 'platform_audit_logs':
        return state.platformAuditLogs;
      case 'security_audit_logs':
        return state.securityAuditLogs;
      default:
        return [];
    }
  }

  function makeQuery(table: string) {
    const filters: Array<(r: any) => boolean> = [];
    let maxRows: number | null = null;

    const runSelect = () => {
      let rows = getRows(table).filter((r) => filters.every((fn) => fn(r)));
      if (maxRows !== null) rows = rows.slice(0, maxRows);
      return rows;
    };

    const builder: any = {
      select: () => builder,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      gt: (col: string, val: any) => {
        filters.push((r) => r[col] > val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      like: (col: string, pattern: string) => {
        const rx = sqlLikeToRegex(pattern);
        filters.push((r) => typeof r[col] === 'string' && rx.test(r[col]));
        return builder;
      },
      order: () => builder,
      limit: (n: number) => {
        maxRows = n;
        return builder;
      },
      maybeSingle: async () => ({ data: runSelect()[0] || null, error: null }),
      single: async () => {
        const row = runSelect()[0];
        return row ? { data: row, error: null } : { data: null, error: { message: 'Not found' } };
      },
      then: (resolve: any) => resolve({ data: runSelect(), error: null }),
      insert: (payload: any) => {
        const rows = Array.isArray(payload) ? payload : [payload];
        const inserted = rows.map((item) => {
          const now = new Date().toISOString();
          const row = { id: item.id || nextUuid(), created_at: now, updated_at: now, ...item };
          if (table === 'company_onboarding_requests') state.onboardingRequests.set(row.id, row);
          else if (table === 'invitations') state.invitations.push(row);
          else if (table === 'platform_audit_logs') state.platformAuditLogs.push(row);
          else if (table === 'security_audit_logs') state.securityAuditLogs.push(row);
          return row;
        });
        const resBuilder: any = {
          select: () => resBuilder,
          single: async () => ({ data: inserted[0], error: null }),
          then: (resolve: any) => resolve({ data: inserted, error: null }),
        };
        return resBuilder;
      },
    };
    return builder;
  }

  return {
    from: (table: string) => makeQuery(table),
    rpc: async (fnName: string, args: any) => {
      if (fnName === 'approve_company_request_atomic') {
        const req = state.onboardingRequests.get(args.p_request_id);
        if (!req) return { data: { success: false, code: 'REQUEST_NOT_FOUND', error: 'Not found' }, error: null };
        for (const a of state.sitepointAdmins.values()) {
          if (a.email === req.business_email) {
            return { data: { success: false, code: 'BOSS_EMAIL_CONFLICT', error: 'Admin email exists' }, error: null };
          }
        }
        req.status = args.p_is_regeneration ? 'approved' : 'approved';
        const tok = {
          id: nextUuid(),
          request_id: req.id,
          bound_email: req.business_email,
          token_hash: args.p_token_hash,
          status: 'pending',
          expires_at: args.p_expires_at,
          created_at: new Date().toISOString(),
        };
        state.onboardingTokens.set(tok.id, tok);
        return { data: { success: true, request: req, token: tok, invalidatedPriorTokens: 0 }, error: null };
      }
      if (fnName === 'reject_company_request_atomic') {
        const req = state.onboardingRequests.get(args.p_request_id);
        if (!req) return { data: { success: false, code: 'REQUEST_NOT_FOUND', error: 'Not found' }, error: null };
        req.status = 'rejected';
        req.rejection_reason = args.p_rejection_reason;
        return { data: { success: true, request: req }, error: null };
      }
      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    },
    auth: {
      getUser: async (token: string) => {
        const uid = state.tokensToUserId.get(token);
        const user = uid ? state.authUsers.get(uid) : null;
        return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'Invalid JWT' } };
      },
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        const normalizedEmail = email.toLowerCase().trim();
        const found = Array.from(state.authUsers.values()).find(
          (u) => u.email.toLowerCase() === normalizedEmail && u.password === password
        );
        if (!found) {
          return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
        }
        return {
          data: {
            user: found,
            session: {
              access_token: `access-${found.id}`,
              refresh_token: `refresh-${found.id}`,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              expires_in: 3600,
              token_type: 'bearer',
            },
          },
          error: null,
        };
      },
      admin: {
        getUserById: async (uid: string) => {
          state.getUserByIdCalls += 1;
          const user = state.authUsers.get(uid) || null;
          return { data: { user }, error: user ? null : { message: 'Not found' } };
        },
      },
    },
    _state: state,
  };
}

describe('SITEPOINT 2.0 — Post-Audit Security Remediation Suite', () => {
  beforeEach(() => {
    resetHonoRateLimits();
    resetExpressRateLimits();
  });

  describe('1. Account Enumeration Fix & Password-Verified Sign-In (Hono & Express)', () => {
    test('Wildcard characters (%, \\), whitespace, and control chars are rejected; underscores are escaped in SQL LIKE', () => {
      assert.equal(validateLoginIdentifierInput('a%b').valid, false);
      assert.equal(validateLoginIdentifierInput('%').valid, false);
      assert.equal(validateLoginIdentifierInput('john\\smith').valid, false);
      assert.equal(validateLoginIdentifierInput('user name').valid, false);
      assert.equal(validateLoginIdentifierInput('bad\ninput').valid, false);
      assert.equal(validateLoginIdentifierInput('a'.repeat(255)).valid, false);

      assert.deepEqual(validateLoginIdentifierInput(' Aksh-Boss '), { valid: true, cleanInput: 'aksh-boss' });
      assert.deepEqual(validateLoginIdentifierInput('John_Doe'), { valid: true, cleanInput: 'john_doe' });
      assert.equal(escapeSqlLikePattern('john_doe%test\\x'), 'john\\_doe\\%test\\\\x');
    });

    test('POST /api/auth/resolve-identifier prevents enumeration, leaks zero emails, rejects wildcards, and rate-limits', async () => {
      const mockDb = createSecurityMockDb();
      mockDb._state.authUsers.set('u-boss', {
        id: 'u-boss',
        email: 'secret-real-boss@horizon.com',
        password: 'BossPassword123!',
        user_metadata: {},
      });
      mockDb._state.userProfiles.set('u-boss', {
        id: 'u-boss',
        login_identifier: 'aksh-boss@apex.sitepoint.internal',
        full_name: 'Aksh Boss',
      });

      const env = { __mockSupabaseClient: mockDb } as any;

      // Rejects wildcard discovery inputs with 400
      for (const badId of ['%', 'a%', 'john\\doe', '___%']) {
        const res = await honoApp.fetch(new Request('http://localhost/api/auth/resolve-identifier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.10' },
          body: JSON.stringify({ identifier: badId }),
        }), env);
        assert.equal(res.status, 400);
        const body = await res.json() as any;
        assert.equal(body.code, 'INVALID_IDENTIFIER');
      }

      // Existing short handle vs non-existent handle: NO auth.admin.getUserById calls, identical normalized echo
      const existingRes = await honoApp.fetch(new Request('http://localhost/api/auth/resolve-identifier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.11' },
        body: JSON.stringify({ identifier: 'aksh-boss' }),
      }), env);
      assert.equal(existingRes.status, 200);
      const existingBody = await existingRes.json() as any;
      assert.deepEqual(existingBody, { email: 'aksh-boss', identifier: 'aksh-boss' });

      const missingRes = await honoApp.fetch(new Request('http://localhost/api/auth/resolve-identifier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.12' },
        body: JSON.stringify({ identifier: 'nonexistent-user' }),
      }), env);
      assert.equal(missingRes.status, 200);
      const missingBody = await missingRes.json() as any;
      assert.deepEqual(missingBody, { email: 'nonexistent-user', identifier: 'nonexistent-user' });
      assert.equal(mockDb._state.getUserByIdCalls, 0, 'Unauthenticated resolve-identifier must never look up Auth emails');

      // Rate limit triggers 429 after 20 requests from same IP
      let hit429 = false;
      for (let i = 0; i < 22; i++) {
        const r = await honoApp.fetch(new Request('http://localhost/api/auth/resolve-identifier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.99' },
          body: JSON.stringify({ identifier: `probe-${i}` }),
        }), env);
        if (r.status === 429) {
          hit429 = true;
          assert.ok(r.headers.get('retry-after'));
          break;
        }
      }
      assert.equal(hit429, true);
    });

    test('Express POST /api/auth/resolve-identifier rejects wildcards and rate-limits consistently', async () => {
      const expApp = express();
      expApp.use(express.json());
      expApp.use('/api', authRouter);
      const server = http.createServer(expApp);
      await new Promise<void>((resolve) => server.listen(0, resolve));
      const port = (server.address() as any).port;

      try {
        const badRes = await fetch(`http://127.0.0.1:${port}/api/auth/resolve-identifier`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.50' },
          body: JSON.stringify({ identifier: 'boss%' }),
        });
        assert.equal(badRes.status, 400);

        let hit429 = false;
        for (let i = 0; i < 22; i++) {
          const r = await fetch(`http://127.0.0.1:${port}/api/auth/resolve-identifier`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.51' },
            body: JSON.stringify({ identifier: `probe-${i}` }),
          });
          if (r.status === 429) {
            hit429 = true;
            assert.ok(r.headers.get('retry-after'));
            break;
          }
        }
        assert.equal(hit429, true);
      } finally {
        server.close();
      }
    });

    test('POST /api/auth/sign-in preserves short-handle, legacy, real-email, and Super Admin logins while blocking underscore wildcards', async () => {
      const mockDb = createSecurityMockDb();
      const env = { __mockSupabaseClient: mockDb } as any;

      // 1. Legacy Boss with short handle & custom real Auth email
      mockDb._state.authUsers.set('u-boss', {
        id: 'u-boss',
        email: 'boss-auth@horizon.com',
        password: 'BossPassword123!',
        user_metadata: {},
      });
      mockDb._state.userProfiles.set('u-boss', {
        id: 'u-boss',
        login_identifier: 'aksh-boss@apex.sitepoint.internal',
        full_name: 'Aksh Boss',
      });

      // 2. Site Engineer with real Auth email == login_identifier (underscore wildcard collision check)
      mockDb._state.authUsers.set('u-se', {
        id: 'u-se',
        email: 'johnxdoe@apex.sitepoint.internal',
        password: 'SePassword123!',
        user_metadata: {},
      });
      mockDb._state.userProfiles.set('u-se', {
        id: 'u-se',
        login_identifier: 'johnxdoe@apex.sitepoint.internal',
        full_name: 'John X Doe',
      });

      // 3. Super Admin without user_profiles row
      mockDb._state.authUsers.set('u-super', {
        id: 'u-super',
        email: 'super@sitepoint.app',
        password: 'SuperPassword123!',
        user_metadata: {},
      });

      // Valid short handle sign-in succeeds
      const bossOk = await honoApp.fetch(new Request('http://localhost/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
        body: JSON.stringify({ identifier: 'aksh-boss', password: 'BossPassword123!' }),
      }), env);
      assert.equal(bossOk.status, 200);
      const bossOkBody = await bossOk.json() as any;
      assert.equal(bossOkBody.session.access_token, 'access-u-boss');

      // Valid full legacy handle sign-in succeeds
      const bossLegacy = await honoApp.fetch(new Request('http://localhost/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.2' },
        body: JSON.stringify({ identifier: 'aksh-boss@apex.sitepoint.internal', password: 'BossPassword123!' }),
      }), env);
      assert.equal(bossLegacy.status, 200);

      // Valid real business email / Super Admin sign-in succeeds
      const superOk = await honoApp.fetch(new Request('http://localhost/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.3' },
        body: JSON.stringify({ identifier: 'super@sitepoint.app', password: 'SuperPassword123!' }),
      }), env);
      assert.equal(superOk.status, 200);

      // Underscore wildcard attempt 'john_doe' must NOT match 'johnxdoe@apex.sitepoint.internal' even with valid password!
      const wildcardBlocked = await honoApp.fetch(new Request('http://localhost/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.4' },
        body: JSON.stringify({ identifier: 'john_doe', password: 'SePassword123!' }),
      }), env);
      assert.equal(wildcardBlocked.status, 401);
      const wildcardBody = await wildcardBlocked.json() as any;
      assert.equal(wildcardBody.error, 'Invalid login credentials.');

      // Wrong password returns identical generic 401
      const wrongPass = await honoApp.fetch(new Request('http://localhost/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.5' },
        body: JSON.stringify({ identifier: 'aksh-boss', password: 'WrongPassword!' }),
      }), env);
      assert.equal(wrongPass.status, 401);
      assert.deepEqual(await wrongPass.json(), wildcardBody);

      // Malicious SQL LIKE wildcards rejected with 400
      const pctBlocked = await honoApp.fetch(new Request('http://localhost/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.6' },
        body: JSON.stringify({ identifier: 'aksh-%', password: 'BossPassword123!' }),
      }), env);
      assert.equal(pctBlocked.status, 400);
    });
  });

  describe('2. Migration 00019 Least-Privilege Permissions, PostgreSQL Function Validity & Collision Checks', () => {
    test('Migration 00019 uses valid pg_catalog.btrim() (never invalid pg_catalog.trim), grants UPDATE(status, updated_at) on company_members, and hardens onboarding RPCs', () => {
      const sql = fs.readFileSync(
        'supabase/migrations/00019_fix_company_members_update_and_onboarding_checks.sql',
        'utf-8'
      );

      const sqlWithoutComments = sql
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/--.*$/gm, '');

      // 1. PostgreSQL pg_catalog compatibility: pg_catalog.trim() does not exist in PostgreSQL; must use pg_catalog.btrim()
      assert.equal(/pg_catalog\.trim\s*\(/i.test(sqlWithoutComments), false, 'Migration 00019 must never call non-existent pg_catalog.trim()');
      assert.ok(sqlWithoutComments.includes("pg_catalog.lower(pg_catalog.btrim(COALESCE(email::pg_catalog.text, '')))"));
      assert.ok(sqlWithoutComments.includes('CREATE OR REPLACE FUNCTION public.approve_company_request_atomic'));
      assert.ok(sqlWithoutComments.includes('CREATE OR REPLACE FUNCTION public.reject_company_request_atomic'));
      assert.ok(sqlWithoutComments.includes('CREATE OR REPLACE FUNCTION public.accept_company_onboarding_atomic'));
      const btrimMatches = sqlWithoutComments.match(/pg_catalog\.btrim\s*\(/g) || [];
      assert.equal(btrimMatches.length, 5, 'Expected 5 pg_catalog.btrim() calls across approve, reject, and accept RPCs');

      // 2. Column-level UPDATE grant covers PATCH /api/company/members/:userId/status + handle_updated_at() trigger
      assert.ok(sql.includes('REVOKE UPDATE ON TABLE public.company_members FROM public, anon, authenticated;'));
      assert.ok(sql.includes('GRANT UPDATE (status, updated_at) ON TABLE public.company_members TO service_role;'));
      assert.equal(/GRANT\s+UPDATE\s+ON\s+TABLE\s+public\.company_members/i.test(sql), false);

      const honoSites = fs.readFileSync('functions/routes/sites.ts', 'utf-8');
      const expressSites = fs.readFileSync('server/routes/sites.ts', 'utf-8');
      assert.ok(honoSites.includes(".from('company_members')\n      .update({ status: normalizedStatus })"));
      assert.ok(expressSites.includes(".from('company_members')\n      .update({ status: normalizedStatus })"));

      // Ensure service_role SELECT grant on company_members was preserved in Migration 00003 and handle_updated_at sets updated_at
      const m001 = fs.readFileSync('supabase/migrations/00001_initial_schema_foundation.sql', 'utf-8');
      const m002 = fs.readFileSync('supabase/migrations/00002_auth_and_organization_schema.sql', 'utf-8');
      const m003 = fs.readFileSync('supabase/migrations/00003_service_role_table_grants.sql', 'utf-8');
      assert.ok(m001.includes('new.updated_at ='));
      assert.ok(m002.includes('create trigger update_company_members_timestamp'));
      assert.ok(m003.includes('grant select, delete on table public.company_members to service_role;'));

      // 3. Collision checks & security definer isolation
      assert.ok(sql.includes('FROM public.sitepoint_admins'));
      assert.ok(sql.includes('FROM auth.users'));
      assert.ok(sql.includes("SET search_path = ''"));
      assert.ok(sql.includes('SECURITY DEFINER'));
      assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.approve_company_request_atomic'));
      assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.reject_company_request_atomic'));
      assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.accept_company_onboarding_atomic'));
      assert.ok(sql.includes('TO service_role;'));
    });
  });

  describe('3. Onboarding & Invitation URL Validation (Never Trusts Host / X-Forwarded-Host)', () => {
    test('URL helpers enforce HTTPS for non-local origins, reject credentials/fragments, and ignore production host fallback', () => {
      assert.equal(validateHonoBaseUrl('https://app.sitepoint.com/path'), 'https://app.sitepoint.com');
      assert.equal(validateExpressBaseUrl('https://staging.sitepoint.com/'), 'https://staging.sitepoint.com');

      assert.throws(() => validateHonoBaseUrl('http://app.sitepoint.com'), HonoAppBaseUrlError);
      assert.throws(() => validateHonoBaseUrl('https://user:pass@app.sitepoint.com'), HonoAppBaseUrlError);
      assert.throws(() => validateHonoBaseUrl('https://app.sitepoint.com/?a=1'), HonoAppBaseUrlError);
      assert.throws(
        () =>
          validateHonoBaseUrl('https://evil.com', {
            ALLOWED_APP_ORIGINS: 'https://app.sitepoint.com',
          } as any),
        HonoAppBaseUrlError
      );

      assert.throws(
        () => resolveHonoAppBaseUrl({ ENVIRONMENT: 'production' } as any, 'https://spoofed.attacker.com/api/approve'),
        HonoAppBaseUrlError
      );

      const prevEnv = { ...process.env };
      try {
        process.env.NODE_ENV = 'production';
        delete process.env.APP_BASE_URL;
        delete process.env.APP_URL;
        assert.throws(() => resolveExpressAppBaseUrl(), ExpressAppBaseUrlError);
      } finally {
        process.env = prevEnv;
      }

      assert.equal(
        buildHonoTokenLink('https://app.sitepoint.com', 'onboarding_token', 'abc123'),
        'https://app.sitepoint.com/?onboarding_token=abc123'
      );
      assert.equal(
        buildHonoTokenLink('https://app.sitepoint.com', 'token', 'inv456'),
        'https://app.sitepoint.com/?token=inv456'
      );
    });

    test('Admin onboarding approve/regenerate-link and invitations ignore spoofed X-Forwarded-Host & Host headers', async () => {
      const mockDb = createSecurityMockDb();
      const reqId = '11111111-1111-4111-8111-111111111111';
      mockDb._state.authUsers.set('super-1', {
        id: 'super-1',
        email: 'super@sitepoint.app',
        password: 'pw',
        user_metadata: {},
      });
      mockDb._state.tokensToUserId.set('tok-super', 'super-1');
      mockDb._state.sitepointAdmins.set('super-1', {
        user_id: 'super-1',
        email: 'super@sitepoint.app',
        full_name: 'Super Admin',
        is_active: true,
      });
      mockDb._state.onboardingRequests.set(reqId, {
        id: reqId,
        company_name: 'Trusted Builders',
        requested_slug: 'trusted-builders',
        boss_full_name: 'Ada Boss',
        business_email: 'ada@trustedbuilders.com',
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      // Also seed an active Boss for invitation URL check
      mockDb._state.authUsers.set('boss-1', {
        id: 'boss-1',
        email: 'ada@trustedbuilders.com',
        password: 'pw',
        user_metadata: {},
      });
      mockDb._state.tokensToUserId.set('tok-boss', 'boss-1');
      mockDb._state.companies.set('comp-1', { id: 'comp-1', name: 'Trusted Builders', slug: 'trusted-builders', status: 'active' });
      mockDb._state.companyMembers.push({
        id: 'mem-1',
        company_id: 'comp-1',
        user_id: 'boss-1',
        role: 'boss',
        status: 'active',
      });

      const env = {
        __mockSupabaseClient: mockDb,
        ENVIRONMENT: 'production',
        APP_BASE_URL: 'https://app.sitepoint.com',
        ALLOWED_APP_ORIGINS: 'https://app.sitepoint.com',
      } as any;

      const approveRes = await honoApp.fetch(
        new Request(`http://attacker.evil.com/api/admin/onboarding/requests/${reqId}/approve`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer tok-super',
            'x-forwarded-host': 'phishing.evil.com',
            'x-forwarded-proto': 'http',
            host: 'evil.example.org',
          },
        }),
        env
      );
      assert.equal(approveRes.status, 200);
      const approveBody = await approveRes.json() as any;
      assert.ok(approveBody.onboardingUrl.startsWith('https://app.sitepoint.com/?onboarding_token='));

      const regenRes = await honoApp.fetch(
        new Request(`http://attacker.evil.com/api/admin/onboarding/requests/${reqId}/regenerate-link`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer tok-super',
            'x-forwarded-host': 'phishing.evil.com',
          },
        }),
        env
      );
      assert.equal(regenRes.status, 200);
      const regenBody = await regenRes.json() as any;
      assert.ok(regenBody.onboardingUrl.startsWith('https://app.sitepoint.com/?onboarding_token='));

      const inviteRes = await honoApp.fetch(
        new Request('http://attacker.evil.com/api/invitations', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer tok-boss',
            'Content-Type': 'application/json',
            'x-forwarded-host': 'phishing.evil.com',
            host: 'evil.example.org',
          },
          body: JSON.stringify({ assignedRole: 'site_engineer', identifierPrefix: 'field.eng' }),
        }),
        env
      );
      assert.equal(inviteRes.status, 201);
      const inviteBody = await inviteRes.json() as any;
      assert.ok(inviteBody.inviteLink.startsWith('https://app.sitepoint.com/?token='));

      // Production fail-closed check when APP_BASE_URL is missing
      const unconfiguredProdEnv = {
        __mockSupabaseClient: mockDb,
        ENVIRONMENT: 'production',
      } as any;
      const missingUrlRes = await honoApp.fetch(
        new Request(`http://app.sitepoint.com/api/admin/onboarding/requests/${reqId}/regenerate-link`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-super', 'x-forwarded-host': 'phishing.evil.com' },
        }),
        unconfiguredProdEnv
      );
      assert.equal(missingUrlRes.status, 503);
      assert.equal(((await missingUrlRes.json()) as any).code, 'APP_BASE_URL_INVALID');
    });

    test('Production domain https://sitepoint.pages.dev passes APP_BASE_URL + ALLOWED_APP_ORIGINS validation and resists host spoofing', async () => {
      const prodBindings = {
        ENVIRONMENT: 'production',
        APP_BASE_URL: 'https://sitepoint.pages.dev',
        ALLOWED_APP_ORIGINS: 'https://sitepoint.pages.dev',
      } as any;

      assert.equal(resolveHonoAppBaseUrl(prodBindings, 'https://evil.com/api'), 'https://sitepoint.pages.dev');
      assert.equal(
        validateHonoBaseUrl('https://sitepoint.pages.dev/', prodBindings),
        'https://sitepoint.pages.dev'
      );

      // Lookalike or non-HTTPS scheme for sitepoint.pages.dev must be rejected
      assert.throws(() => validateHonoBaseUrl('http://sitepoint.pages.dev', prodBindings), HonoAppBaseUrlError);
      assert.throws(() => validateHonoBaseUrl('https://sitepoint-evil.pages.dev', prodBindings), HonoAppBaseUrlError);
      assert.throws(() => validateHonoBaseUrl('https://preview.sitepoint.pages.dev', prodBindings), HonoAppBaseUrlError);

      // Express parity check in test process env (restored immediately in finally)
      const prevEnv = { ...process.env };
      try {
        process.env.NODE_ENV = 'production';
        process.env.APP_BASE_URL = 'https://sitepoint.pages.dev/';
        process.env.ALLOWED_APP_ORIGINS = 'https://sitepoint.pages.dev';
        assert.equal(resolveExpressAppBaseUrl(), 'https://sitepoint.pages.dev');

        process.env.APP_BASE_URL = 'https://evil.pages.dev';
        assert.throws(() => resolveExpressAppBaseUrl(), ExpressAppBaseUrlError);
      } finally {
        process.env = prevEnv;
      }
    });
  });

  describe('4. Cloudflare Rate Limiter Binding, KV Fallback & Isolate Memory', () => {
    test('checkRateLimitAsync integrates Cloudflare RATE_LIMITER binding, RATE_LIMIT_KV, and isolate fallback', async () => {
      // A. Native Cloudflare RATE_LIMITER binding
      let calls = 0;
      const seenKeys: string[] = [];
      const rlEnv = {
        RATE_LIMITER: {
          limit: async ({ key }: { key: string }) => {
            seenKeys.push(key);
            calls += 1;
            return { success: calls <= 2 };
          },
        },
      } as any;

      const r1 = await checkRateLimitAsync('auth:sign-in', '203.0.113.5', { windowMs: 60000, maxRequests: 2 }, rlEnv);
      const r2 = await checkRateLimitAsync('auth:sign-in', '203.0.113.5', { windowMs: 60000, maxRequests: 2 }, rlEnv);
      const r3 = await checkRateLimitAsync('auth:sign-in', '203.0.113.5', { windowMs: 60000, maxRequests: 2 }, rlEnv);

      assert.equal(r1.allowed, true);
      assert.equal(r1.backend, 'cloudflare_ratelimiter');
      assert.equal(r2.allowed, true);
      assert.equal(r3.allowed, false);
      assert.equal(r3.backend, 'cloudflare_ratelimiter');
      assert.equal(seenKeys[0], 'auth:sign-in:203.0.113.5');

      // B. Cloudflare KV distributed sliding window binding
      const kvStore = new Map<string, string>();
      let lastTtl: number | undefined;
      const kvEnv = {
        RATE_LIMIT_KV: {
          get: async (key: string) => kvStore.get(key) ?? null,
          put: async (key: string, val: string, opts?: { expirationTtl?: number }) => {
            kvStore.set(key, val);
            lastTtl = opts?.expirationTtl;
          },
        },
      } as any;

      const kv1 = await checkRateLimitAsync('onboarding:request', '203.0.113.6', { windowMs: 120000, maxRequests: 2 }, kvEnv, 1000);
      const kv2 = await checkRateLimitAsync('onboarding:request', '203.0.113.6', { windowMs: 120000, maxRequests: 2 }, kvEnv, 2000);
      const kv3 = await checkRateLimitAsync('onboarding:request', '203.0.113.6', { windowMs: 120000, maxRequests: 2 }, kvEnv, 3000);

      assert.equal(kv1.allowed, true);
      assert.equal(kv1.backend, 'cloudflare_kv');
      assert.equal(lastTtl, 120);
      assert.equal(kv2.allowed, true);
      assert.equal(kv3.allowed, false);
      assert.equal(kv3.backend, 'cloudflare_kv');

      // C. Isolate memory fallback when neither CF binding is configured
      const mem1 = await checkRateLimitAsync('auth:sign-in', '203.0.113.7', { windowMs: 60000, maxRequests: 1 }, {} as any, 5000);
      const mem2 = await checkRateLimitAsync('auth:sign-in', '203.0.113.7', { windowMs: 60000, maxRequests: 1 }, {} as any, 6000);
      assert.equal(mem1.allowed, true);
      assert.equal(mem1.backend, 'isolate_memory');
      assert.equal(mem2.allowed, false);
      assert.equal(mem2.backend, 'isolate_memory');
    });

    test('RATE_LIMIT_KV exhibits non-atomic read-modify-write under concurrent bursts and wrangler.toml lacks [[ratelimits]] provisioning', async () => {
      // Simulate async Workers KV where get() and put() yield to the event loop (non-atomic RMW)
      const kvBacking = new Map<string, string>();
      // Pre-populate 9 existing hits out of maxRequests = 10
      kvBacking.set('rl:onboarding:request:203.0.113.55', JSON.stringify(Array.from({ length: 9 }, (_, i) => 1000 + i)));

      const asyncKvEnv = {
        RATE_LIMIT_KV: {
          get: async (key: string) => {
            await new Promise((r) => setTimeout(r, 5));
            return kvBacking.get(key) ?? null;
          },
          put: async (key: string, val: string) => {
            await new Promise((r) => setTimeout(r, 5));
            kvBacking.set(key, val);
          },
        },
      } as any;

      // Fire 5 concurrent requests when only 1 slot remains -> because KV has no atomic CAS, all 5 read length 9
      const burstResults = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          checkRateLimitAsync('onboarding:request', '203.0.113.55', { windowMs: 60000, maxRequests: 10 }, asyncKvEnv, 2000 + i)
        )
      );
      const allowedCount = burstResults.filter((r) => r.allowed).length;
      assert.equal(allowedCount, 5, 'Proves RATE_LIMIT_KV RMW is non-atomic under concurrency and cannot serve as strict global enforcement alone');

      // Verify wrangler.toml current provisioning state (documents that TS binding alone does not provision CF infra)
      const wranglerToml = fs.readFileSync('wrangler.toml', 'utf-8');
      assert.equal(/\[\[ratelimits\]\]/.test(wranglerToml), false, 'wrangler.toml currently does NOT configure [[ratelimits]] binding');
      assert.equal(/\[\[kv_namespaces\]\]/.test(wranglerToml), false, 'wrangler.toml currently does NOT configure [[kv_namespaces]] binding');
    });
  });

  describe('5. Strict UUID Validation & Super Admin Email Collision Guards', () => {
    test('Admin onboarding endpoints reject non-UUID :id with 400 INVALID_REQUEST_ID (Hono & Express)', async () => {
      const mockDb = createSecurityMockDb();
      mockDb._state.authUsers.set('super-1', { id: 'super-1', email: 'super@sitepoint.app', password: 'pw', user_metadata: {} });
      mockDb._state.tokensToUserId.set('tok-super', 'super-1');
      mockDb._state.sitepointAdmins.set('super-1', {
        user_id: 'super-1',
        email: 'super@sitepoint.app',
        full_name: 'Super Admin',
        is_active: true,
      });
      const env = { __mockSupabaseClient: mockDb } as any;

      const badIds = ['not-a-uuid', '12345', "'; DROP TABLE company_onboarding_requests;--"];
      for (const badId of badIds) {
        const encoded = encodeURIComponent(badId);
        for (const [method, path, body] of [
          ['GET', `/api/admin/onboarding/requests/${encoded}`, undefined],
          ['POST', `/api/admin/onboarding/requests/${encoded}/approve`, undefined],
          ['POST', `/api/admin/onboarding/requests/${encoded}/regenerate-link`, undefined],
          ['POST', `/api/admin/onboarding/requests/${encoded}/reject`, JSON.stringify({ rejectionReason: 'Invalid test' })],
        ] as const) {
          const res = await honoApp.fetch(new Request(`http://localhost${path}`, {
            method,
            headers: { Authorization: 'Bearer tok-super', 'Content-Type': 'application/json' },
            body,
          }), env);
          assert.equal(res.status, 400, `${method} ${path} should return 400 for non-UUID`);
          assert.equal(((await res.json()) as any).code, 'INVALID_REQUEST_ID');
        }
      }

      // Express parity check
      const expApp = express();
      expApp.use(express.json());
      expApp.use('/api', createAdminOnboardingRouter(() => mockDb));
      const server = http.createServer(expApp);
      await new Promise<void>((resolve) => server.listen(0, resolve));
      const port = (server.address() as any).port;
      try {
        const expBad = await fetch(`http://127.0.0.1:${port}/api/admin/onboarding/requests/invalid-id/approve`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-super' },
        });
        assert.equal(expBad.status, 400);
        assert.equal(((await expBad.json()) as any).code, 'INVALID_REQUEST_ID');
      } finally {
        server.close();
      }
    });

    test('Super Admin email is suppressed on public request submission (202) and blocked at approval (409 BOSS_EMAIL_CONFLICT)', async () => {
      const mockDb = createSecurityMockDb();
      mockDb._state.authUsers.set('super-1', { id: 'super-1', email: 'super@sitepoint.app', password: 'pw', user_metadata: {} });
      mockDb._state.tokensToUserId.set('tok-super', 'super-1');
      mockDb._state.sitepointAdmins.set('super-1', {
        user_id: 'super-1',
        email: 'super@sitepoint.app',
        full_name: 'Super Admin',
        is_active: true,
      });
      const env = { __mockSupabaseClient: mockDb } as any;

      // 1. Public submission using Super Admin email -> generic 202 without inserting onboarding row
      const subRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.88' },
        body: JSON.stringify({
          companyName: 'Admin Collision Co',
          requestedSlug: 'admin-collision',
          bossFullName: 'Super Admin',
          businessEmail: 'super@sitepoint.app',
        }),
      }), env);
      assert.equal(subRes.status, 202);
      assert.equal(mockDb._state.onboardingRequests.size, 0);
      assert.equal(mockDb._state.platformAuditLogs.at(-1)?.action, 'ONBOARDING_REQUEST_SUPPRESSED');
      assert.equal(mockDb._state.platformAuditLogs.at(-1)?.metadata?.reason, 'super_admin_email_in_use');

      // 2. Express parity check for suppression
      const expApp = express();
      expApp.use(express.json());
      expApp.use('/api', createOnboardingRouter(() => mockDb));
      expApp.use('/api', createAdminOnboardingRouter(() => mockDb));
      const server = http.createServer(expApp);
      await new Promise<void>((resolve) => server.listen(0, resolve));
      const port = (server.address() as any).port;
      try {
        const expSubRes = await fetch(`http://127.0.0.1:${port}/api/onboarding/requests`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.89' },
          body: JSON.stringify({
            companyName: 'Admin Collision Express',
            requestedSlug: 'admin-collision-exp',
            bossFullName: 'Super Admin',
            businessEmail: 'super@sitepoint.app',
          }),
        });
        assert.equal(expSubRes.status, 202);
        assert.equal(mockDb._state.onboardingRequests.size, 0);
      } finally {
        server.close();
      }

      // 3. Pre-existing pending row conflicting with a later-promoted Super Admin is blocked at approval (409 BOSS_EMAIL_CONFLICT)
      const legacyReqId = '22222222-2222-4222-8222-222222222222';
      mockDb._state.onboardingRequests.set(legacyReqId, {
        id: legacyReqId,
        company_name: 'Preexisting Pending Co',
        requested_slug: 'preexisting-pending',
        boss_full_name: 'Super Admin',
        business_email: 'super@sitepoint.app',
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      const appConflict = await honoApp.fetch(
        new Request(`http://localhost/api/admin/onboarding/requests/${legacyReqId}/approve`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-super' },
        }),
        env
      );
      assert.equal(appConflict.status, 409);
      assert.equal(((await appConflict.json()) as any).code, 'BOSS_EMAIL_CONFLICT');
      assert.equal(mockDb._state.onboardingTokens.size, 0);
    });
  });

  describe('6. Frontend Referrer Policy, Session Ordering, URL Token Scrubbing & Client Idempotency', () => {
    test('index.html, src/App.tsx, src/components/SignInForm.tsx, and initSupabaseClient satisfy frontend security controls', () => {
      const html = fs.readFileSync('index.html', 'utf-8');
      assert.ok(html.includes('<meta name="referrer" content="strict-origin"'), 'Strict referrer policy required');

      const appTsx = fs.readFileSync('src/App.tsx', 'utf-8');
      assert.ok(appTsx.includes('window.history.replaceState'), 'App must scrub onboarding/invite tokens via replaceState');
      assert.ok(appTsx.includes("params.delete('onboarding_token')"));
      assert.ok(appTsx.includes("params.delete('token')"));
      assert.ok(appTsx.includes("params.delete('invite')"));

      const ensureIdx = appTsx.indexOf('await ensureSupabaseConfigured()');
      const authStateIdx = appTsx.indexOf('supabase.auth.onAuthStateChange');
      assert.ok(ensureIdx !== -1 && authStateIdx !== -1 && ensureIdx < authStateIdx, 'onAuthStateChange must register after ensureSupabaseConfigured()');

      const signInTsx = fs.readFileSync('src/components/SignInForm.tsx', 'utf-8');
      assert.equal(signInTsx.includes('/api/auth/resolve-identifier'), false, 'SignInForm must not call resolve-identifier');
      assert.ok(signInTsx.includes('/api/auth/sign-in'), 'SignInForm must authenticate handles via /api/auth/sign-in');

      // Verify initSupabaseClient is idempotent for identical URL + anonKey
      const c1 = initSupabaseClient('https://example-idempotent.supabase.co', 'anon-key-1234567890123456789012345');
      const c2 = initSupabaseClient('https://example-idempotent.supabase.co', 'anon-key-1234567890123456789012345');
      assert.ok(c1 !== null);
      assert.strictEqual(c1, c2, 'initSupabaseClient must return cached instance when credentials match');
    });
  });
});
