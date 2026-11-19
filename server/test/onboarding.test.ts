/**
 * SITEPOINT 2.0 — Approval-Based Company Onboarding Security & Workflow Test Suite
 *
 * Exercises:
 * 1. Hono (Cloudflare Pages Functions entry point) + Express dev router parity
 * 2. Public Company Access Request flow, validation, duplicate slugs, email non-enumeration
 * 3. Super Admin DB allowlist RBAC, user_metadata spoofing rejection, Boss/PM/SE isolation
 * 4. Approval, rejection, 72h expiry, single-use redemption, regeneration invalidation
 * 5. Strict email binding, concurrent token redemption locking & compensating Auth rollback
 * 6. Disabled direct registration (POST /api/auth/register-boss -> 403)
 * 7. Migration 00018 RLS & grant hardening verification
 * 8. Existing Boss/PM/SE login, /api/auth/me, and invitations compatibility
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { app as honoApp } from '../../functions/app.ts';
import { resetRateLimitsForTests as resetHonoRateLimits } from '../../functions/lib/rate-limit.ts';
import { resetRateLimitsForTests as resetExpressRateLimits } from '../lib/rate-limit.ts';
import { createOnboardingRouter } from '../routes/onboarding.ts';
import { createAdminOnboardingRouter } from '../routes/admin-onboarding.ts';
import { authRouter } from '../routes/auth.ts';

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

interface MockDbState {
  authUsers: Map<string, { id: string; email: string; user_metadata: Record<string, any> }>;
  tokensToUserId: Map<string, string>;
  sitepointAdmins: Map<string, { user_id: string; email: string; full_name: string; is_active: boolean }>;
  companies: Map<string, { id: string; name: string; slug: string; status: string; created_by: string; created_at: string }>;
  userProfiles: Map<string, { id: string; login_identifier: string; full_name: string; phone_number?: string | null }>;
  companyMembers: Array<{ id: string; company_id: string; user_id: string; role: string; status: string }>;
  bossRecoveryCodes: Array<{ id: string; company_id: string; user_id: string; code_hash: string }>;
  securityAuditLogs: Array<any>;
  onboardingRequests: Map<string, Record<string, any>>;
  onboardingTokens: Map<string, Record<string, any>>;
  platformAuditLogs: Array<any>;
  forceRpcFailureCode?: string | null;
}

function createStatefulMockSupabase(seed?: Partial<MockDbState>) {
  const onboardingRequests = seed?.onboardingRequests || new Map<string, Record<string, any>>();
  const onboardingTokens = seed?.onboardingTokens || new Map<string, Record<string, any>>();
  const state: MockDbState = {
    authUsers: seed?.authUsers || new Map(),
    tokensToUserId: seed?.tokensToUserId || new Map(),
    sitepointAdmins: seed?.sitepointAdmins || new Map(),
    companies: seed?.companies || new Map(),
    userProfiles: seed?.userProfiles || new Map(),
    companyMembers: seed?.companyMembers || [],
    bossRecoveryCodes: seed?.bossRecoveryCodes || [],
    securityAuditLogs: seed?.securityAuditLogs || [],
    onboardingRequests,
    onboardingTokens,
    platformAuditLogs: seed?.platformAuditLogs || [],
    forceRpcFailureCode: seed?.forceRpcFailureCode || null,
  };

  let seq = 1;
  const nextUuid = () => {
    const n = String(seq++).padStart(12, '0');
    return `00000000-0000-4000-8000-${n}`;
  };

  function getTableRows(table: string): any[] {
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
      case 'boss_recovery_codes':
        return state.bossRecoveryCodes;
      case 'security_audit_logs':
        return state.securityAuditLogs;
      case 'company_onboarding_requests':
        return Array.from(state.onboardingRequests.values());
      case 'company_onboarding_tokens':
        return Array.from(state.onboardingTokens.values());
      case 'platform_audit_logs':
        return state.platformAuditLogs;
      default:
        return [];
    }
  }

  function makeQuery(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;

    const runSelect = () => {
      let rows = getTableRows(table).filter((r) => filters.every((fn) => fn(r)));
      if (orderCol) {
        const col = orderCol;
        rows = [...rows].sort((a, b) => {
          const av = a[col] ?? '';
          const bv = b[col] ?? '';
          return orderAsc ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1);
        });
      }
      return rows;
    };

    const builder: any = {
      select: (_cols?: string) => builder,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      like: (col: string, pattern: string) => {
        const prefix = pattern.replace(/%$/, '');
        filters.push((r) => typeof r[col] === 'string' && r[col].startsWith(prefix));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      maybeSingle: async () => {
        const rows = runSelect();
        return { data: rows[0] || null, error: null };
      },
      single: async () => {
        const rows = runSelect();
        if (!rows[0]) return { data: null, error: { message: 'Not found' } };
        return { data: rows[0], error: null };
      },
      then: (resolve: any) => {
        const rows = runSelect();
        resolve({ data: rows, error: null });
      },
      insert: (payload: any) => {
        const rows = Array.isArray(payload) ? payload : [payload];
        const inserted: any[] = [];
        for (const item of rows) {
          const now = new Date().toISOString();
          const row = {
            id: item.id || nextUuid(),
            created_at: item.created_at || now,
            updated_at: item.updated_at || now,
            ...item,
          };
          if (table === 'company_onboarding_requests') {
            // Check unique indexes on open requests
            for (const existing of state.onboardingRequests.values()) {
              if (['pending', 'approved'].includes(existing.status)) {
                if (existing.requested_slug === row.requested_slug) {
                  return makeInsertResult(null, { code: '23505', message: 'duplicate key value violates unique constraint "idx_unique_open_onboarding_slug"' });
                }
                if (existing.business_email === row.business_email) {
                  return makeInsertResult(null, { code: '23505', message: 'duplicate key value violates unique constraint "idx_unique_open_onboarding_email"' });
                }
              }
            }
            state.onboardingRequests.set(row.id, row);
          } else if (table === 'platform_audit_logs') {
            state.platformAuditLogs.push(row);
          } else if (table === 'security_audit_logs') {
            state.securityAuditLogs.push(row);
          }
          inserted.push(row);
        }
        return makeInsertResult(inserted, null);
      },
    };

    function makeInsertResult(inserted: any[] | null, err: any) {
      const resBuilder: any = {
        select: () => resBuilder,
        single: async () => {
          if (err) return { data: null, error: err };
          return { data: inserted?.[0] || null, error: null };
        },
        then: (resolve: any) => {
          if (err) resolve({ data: null, error: err });
          else resolve({ data: inserted, error: null });
        },
      };
      return resBuilder;
    }

    return builder;
  }

  const client = {
    from: (table: string) => makeQuery(table),
    rpc: async (fnName: string, args: any) => {
      const now = new Date().toISOString();

      if (fnName === 'approve_company_request_atomic') {
        const admin = state.sitepointAdmins.get(args.p_admin_user_id);
        if (!admin || !admin.is_active) {
          return { data: { success: false, code: 'UNAUTHORIZED_ADMIN', error: 'Forbidden: Active SITEPOINT Super Admin authorization required.' }, error: null };
        }
        const req = state.onboardingRequests.get(args.p_request_id);
        if (!req) {
          return { data: { success: false, code: 'REQUEST_NOT_FOUND', error: 'Onboarding request not found.' }, error: null };
        }
        if (args.p_is_regeneration) {
          if (req.status !== 'approved') {
            return { data: { success: false, code: 'INVALID_STATUS_FOR_REGENERATE', error: 'Only approved requests awaiting onboarding can regenerate a link.' }, error: null };
          }
        } else if (req.status !== 'pending') {
          return { data: { success: false, code: 'REQUEST_ALREADY_REVIEWED', error: `Cannot approve request with status "${req.status}".` }, error: null };
        }

        for (const c of state.companies.values()) {
          if (c.slug === req.requested_slug) {
            return { data: { success: false, code: 'COMPANY_SLUG_CONFLICT', error: 'A company with this slug already exists.' }, error: null };
          }
        }
        for (const p of state.userProfiles.values()) {
          if (p.login_identifier === req.business_email) {
            return { data: { success: false, code: 'BOSS_EMAIL_CONFLICT', error: 'An account using this business email already exists.' }, error: null };
          }
        }

        let revokedCount = 0;
        for (const tok of state.onboardingTokens.values()) {
          if (tok.request_id === req.id && tok.status === 'pending') {
            tok.status = 'revoked';
            tok.revoked_at = now;
            revokedCount += 1;
          }
        }

        req.status = 'approved';
        req.reviewed_by = args.p_admin_user_id;
        req.reviewed_at = req.reviewed_at || now;
        req.rejection_reason = null;
        req.updated_at = now;

        const tokenRow = {
          id: nextUuid(),
          request_id: req.id,
          bound_email: req.business_email,
          token_hash: args.p_token_hash,
          status: 'pending',
          issued_by: args.p_admin_user_id,
          expires_at: args.p_expires_at,
          used_at: null,
          used_by_user_id: null,
          revoked_at: null,
          created_at: now,
        };
        state.onboardingTokens.set(tokenRow.id, tokenRow);

        state.platformAuditLogs.push({
          id: nextUuid(),
          actor_user_id: args.p_admin_user_id,
          action: args.p_is_regeneration ? 'ONBOARDING_LINK_REGENERATED' : 'ONBOARDING_REQUEST_APPROVED',
          target_type: 'company_onboarding_request',
          target_id: req.id,
          metadata: {
            company_name: req.company_name,
            requested_slug: req.requested_slug,
            bound_email: req.business_email,
            token_id: tokenRow.id,
            invalidated_prior_tokens: revokedCount,
          },
          created_at: now,
        });

        return {
          data: {
            success: true,
            request: { ...req },
            token: { ...tokenRow },
            invalidatedPriorTokens: revokedCount,
          },
          error: null,
        };
      }

      if (fnName === 'reject_company_request_atomic') {
        const admin = state.sitepointAdmins.get(args.p_admin_user_id);
        if (!admin || !admin.is_active) {
          return { data: { success: false, code: 'UNAUTHORIZED_ADMIN', error: 'Forbidden' }, error: null };
        }
        const reason = String(args.p_rejection_reason || '').trim();
        if (reason.length < 3 || reason.length > 1000) {
          return { data: { success: false, code: 'INVALID_REASON', error: 'Invalid reason' }, error: null };
        }
        const req = state.onboardingRequests.get(args.p_request_id);
        if (!req) {
          return { data: { success: false, code: 'REQUEST_NOT_FOUND', error: 'Not found' }, error: null };
        }
        if (req.status !== 'pending' && req.status !== 'approved') {
          return { data: { success: false, code: 'REQUEST_CANNOT_BE_REJECTED', error: 'Invalid status' }, error: null };
        }

        for (const tok of state.onboardingTokens.values()) {
          if (tok.request_id === req.id && tok.status === 'pending') {
            tok.status = 'revoked';
            tok.revoked_at = now;
          }
        }

        req.status = 'rejected';
        req.reviewed_by = args.p_admin_user_id;
        req.reviewed_at = now;
        req.rejection_reason = reason;
        req.updated_at = now;

        state.platformAuditLogs.push({
          id: nextUuid(),
          actor_user_id: args.p_admin_user_id,
          action: 'ONBOARDING_REQUEST_REJECTED',
          target_type: 'company_onboarding_request',
          target_id: req.id,
          metadata: { rejection_reason: reason },
          created_at: now,
        });

        return { data: { success: true, request: { ...req } }, error: null };
      }

      if (fnName === 'accept_company_onboarding_atomic') {
        if (state.forceRpcFailureCode) {
          return {
            data: { success: false, code: state.forceRpcFailureCode, error: `Simulated failure: ${state.forceRpcFailureCode}` },
            error: null,
          };
        }

        const tokenRow = Array.from(state.onboardingTokens.values()).find(
          (t) => t.token_hash === args.p_token_hash
        );
        if (!tokenRow) {
          return { data: { success: false, code: 'TOKEN_NOT_FOUND', error: 'Onboarding link is invalid.' }, error: null };
        }
        if (tokenRow.status === 'revoked') {
          return { data: { success: false, code: 'TOKEN_REVOKED', error: 'Token revoked.' }, error: null };
        }
        if (tokenRow.status === 'accepted') {
          return { data: { success: false, code: 'TOKEN_ALREADY_USED', error: 'This onboarding link has already been used.' }, error: null };
        }
        if (tokenRow.status === 'expired' || new Date(tokenRow.expires_at) <= new Date()) {
          return { data: { success: false, code: 'TOKEN_EXPIRED', error: 'This onboarding link has expired.' }, error: null };
        }
        const cleanEmail = String(args.p_email || '').toLowerCase().trim();
        if (tokenRow.bound_email !== cleanEmail) {
          return { data: { success: false, code: 'EMAIL_MISMATCH', error: 'Email mismatch.' }, error: null };
        }
        const req = state.onboardingRequests.get(tokenRow.request_id);
        if (!req || req.status !== 'approved') {
          return { data: { success: false, code: 'REQUEST_NOT_APPROVED', error: 'Request not approved.' }, error: null };
        }
        for (const c of state.companies.values()) {
          if (c.slug === req.requested_slug) {
            return { data: { success: false, code: 'COMPANY_SLUG_EXISTS', error: 'Slug exists.' }, error: null };
          }
        }

        // Consume token atomically
        tokenRow.status = 'accepted';
        tokenRow.used_at = now;
        tokenRow.used_by_user_id = args.p_user_id;

        state.userProfiles.set(args.p_user_id, {
          id: args.p_user_id,
          login_identifier: cleanEmail,
          full_name: args.p_full_name,
          phone_number: args.p_phone_number || req.phone_number || null,
        });

        const company = {
          id: nextUuid(),
          name: req.company_name,
          slug: req.requested_slug,
          status: 'active',
          created_by: args.p_user_id,
          created_at: now,
        };
        state.companies.set(company.id, company);

        // Simulate single trigger-created Boss membership (no duplicates)
        state.companyMembers.push({
          id: nextUuid(),
          company_id: company.id,
          user_id: args.p_user_id,
          role: 'boss',
          status: 'active',
        });

        state.bossRecoveryCodes.push({
          id: nextUuid(),
          company_id: company.id,
          user_id: args.p_user_id,
          code_hash: args.p_recovery_code_hash,
        });

        req.status = 'completed';
        req.approved_company_id = company.id;
        req.updated_at = now;

        state.securityAuditLogs.push({
          id: nextUuid(),
          company_id: company.id,
          actor_id: args.p_user_id,
          action: 'COMPANY_ONBOARDED',
          created_at: now,
        });
        state.platformAuditLogs.push({
          id: nextUuid(),
          actor_user_id: args.p_user_id,
          action: 'ONBOARDING_COMPLETED',
          target_type: 'company_onboarding_request',
          target_id: req.id,
          metadata: { company_id: company.id },
          created_at: now,
        });

        return {
          data: {
            success: true,
            company,
            user: {
              id: args.p_user_id,
              email: cleanEmail,
              loginIdentifier: cleanEmail,
              fullName: args.p_full_name,
            },
          },
          error: null,
        };
      }

      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    },
    auth: {
      getUser: async (token: string) => {
        const userId = state.tokensToUserId.get(token);
        if (!userId) return { data: { user: null }, error: { message: 'Invalid JWT' } };
        const user = state.authUsers.get(userId);
        if (!user) return { data: { user: null }, error: { message: 'User not found' } };
        return { data: { user }, error: null };
      },
      admin: {
        createUser: async (opts: { email: string; user_metadata?: Record<string, any> }) => {
          // Intentionally allow creation during concurrency simulation so RPC race lock is directly tested too
          const userId = nextUuid();
          const user = { id: userId, email: opts.email, user_metadata: opts.user_metadata || {} };
          state.authUsers.set(userId, user);
          return { data: { user }, error: null };
        },
        deleteUser: async (userId: string) => {
          state.authUsers.delete(userId);
          return { data: { user: null }, error: null };
        },
        getUserById: async (userId: string) => {
          const user = state.authUsers.get(userId) || null;
          return { data: { user }, error: user ? null : { message: 'Not found' } };
        },
      },
    },
    _state: state,
  };

  return client;
}

describe('SITEPOINT 2.0 — Approval-Based Company Onboarding Suite', () => {
  beforeEach(() => {
    resetHonoRateLimits();
    resetExpressRateLimits();
  });

  test('1. Direct Boss self-registration (POST /api/auth/register-boss) is disabled on Hono and Express', async () => {
    const honoReq = new Request('http://localhost/api/auth/register-boss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Bypass Builders',
        fullName: 'Bypass User',
        password: 'Password123!',
      }),
    });
    const honoRes = await honoApp.fetch(honoReq);
    assert.equal(honoRes.status, 403);
    const honoBody = await honoRes.json() as any;
    assert.equal(honoBody.code, 'DIRECT_REGISTRATION_DISABLED');

    const expApp = express();
    expApp.use(express.json());
    expApp.use('/api', authRouter);
    const server = http.createServer(expApp);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as any;
    try {
      const expRes = await fetch(`http://127.0.0.1:${addr.port}/api/auth/register-boss`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyName: 'Bypass Builders', fullName: 'Bypass User', password: 'Password123!' }),
      });
      assert.equal(expRes.status, 403);
      const expBody = await expRes.json() as any;
      assert.equal(expBody.code, 'DIRECT_REGISTRATION_DISABLED');
    } finally {
      server.close();
    }
  });

  test('2. Public onboarding request validation, pending storage without company/user creation, duplicate slug & email non-enumeration', async () => {
    const mockDb = createStatefulMockSupabase();
    mockDb._state.companies.set('comp-existing', {
      id: 'comp-existing',
      name: 'Existing Co',
      slug: 'existing-co',
      status: 'active',
      created_by: 'boss-1',
      created_at: new Date().toISOString(),
    });
    mockDb._state.userProfiles.set('boss-1', {
      id: 'boss-1',
      login_identifier: 'taken@existingco.com',
      full_name: 'Existing Boss',
    });

    const env = { __mockSupabaseClient: mockDb } as any;

    // A. Reject invalid inputs & internal synthetic domains
    const invalidCases = [
      { companyName: 'A', requestedSlug: 'valid-slug', bossFullName: 'Jane Doe', businessEmail: 'jane@acme.com' },
      { companyName: 'Acme Corp', requestedSlug: 'admin', bossFullName: 'Jane Doe', businessEmail: 'jane@acme.com' },
      { companyName: 'Acme Corp', requestedSlug: 'acme-corp', bossFullName: 'Jane Doe', businessEmail: 'not-an-email' },
      { companyName: 'Acme Corp', requestedSlug: 'acme-corp', bossFullName: 'Jane Doe', businessEmail: 'boss@acme.sitepoint.internal' },
    ];
    for (const payload of invalidCases) {
      const badRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
        body: JSON.stringify(payload),
      }), env);
      assert.equal(badRes.status, 400);
    }

    // B. Reject slug matching live company
    const dupCompanySlugRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
      body: JSON.stringify({
        companyName: 'Existing Co Copy',
        requestedSlug: 'existing-co',
        bossFullName: 'New Contact',
        businessEmail: 'contact@newco.com',
      }),
    }), env);
    assert.equal(dupCompanySlugRes.status, 409);

    // C. Submit valid public request -> 202, stored as pending, NO Auth user/company/membership/recovery code created
    const okRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.3' },
      body: JSON.stringify({
        companyName: 'Apex Civil Builders',
        requestedSlug: 'apex-civil',
        bossFullName: 'Jordan Reyes',
        businessEmail: 'JORDAN@apexcivil.com',
        phoneNumber: '+1-555-0100',
        notes: '12 active job sites',
      }),
    }), env);
    assert.equal(okRes.status, 202);
    const okBody = await okRes.json() as any;
    assert.equal(okBody.success, true);

    assert.equal(mockDb._state.onboardingRequests.size, 1);
    const savedReq = Array.from(mockDb._state.onboardingRequests.values())[0];
    assert.equal(savedReq.status, 'pending');
    assert.equal(savedReq.business_email, 'jordan@apexcivil.com');
    assert.equal(mockDb._state.authUsers.size, 0, 'No Auth user should exist before approval & redemption');
    assert.equal(mockDb._state.companies.size, 1, 'No new company should exist on request submission');
    assert.equal(mockDb._state.companyMembers.length, 0);
    assert.equal(mockDb._state.bossRecoveryCodes.length, 0);

    // D. Reject duplicate slug against pending request
    const dupPendingSlugRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.4' },
      body: JSON.stringify({
        companyName: 'Apex Civil II',
        requestedSlug: 'apex-civil',
        bossFullName: 'Other User',
        businessEmail: 'other@apexcivil.com',
      }),
    }), env);
    assert.equal(dupPendingSlugRes.status, 409);

    // E. Email non-enumeration: already-registered email AND pending request email return identical 202 body without duplicate DB rows
    const enumExistingProfileRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.5' },
      body: JSON.stringify({
        companyName: 'Another Builder Co',
        requestedSlug: 'another-builder',
        bossFullName: 'Probe User',
        businessEmail: 'taken@existingco.com',
      }),
    }), env);
    assert.equal(enumExistingProfileRes.status, 202);
    const enumBody = await enumExistingProfileRes.json() as any;
    assert.deepEqual(enumBody, okBody, 'Response must be indistinguishable from a fresh submission');
    assert.equal(mockDb._state.onboardingRequests.size, 1, 'Duplicate email must not create an extra request row');
  });

  test('3. Super Admin RBAC enforces sitepoint_admins allowlist and rejects Boss/PM/SE & spoofed user_metadata', async () => {
    const mockDb = createStatefulMockSupabase();
    const env = { __mockSupabaseClient: mockDb } as any;

    mockDb._state.authUsers.set('super-1', { id: 'super-1', email: 'super@sitepoint.app', user_metadata: {} });
    mockDb._state.tokensToUserId.set('tok-super', 'super-1');
    mockDb._state.sitepointAdmins.set('super-1', {
      user_id: 'super-1',
      email: 'super@sitepoint.app',
      full_name: 'Platform Admin',
      is_active: true,
    });

    // Deactivated admin
    mockDb._state.authUsers.set('super-inactive', { id: 'super-inactive', email: 'old@sitepoint.app', user_metadata: {} });
    mockDb._state.tokensToUserId.set('tok-inactive', 'super-inactive');
    mockDb._state.sitepointAdmins.set('super-inactive', {
      user_id: 'super-inactive',
      email: 'old@sitepoint.app',
      full_name: 'Inactive Admin',
      is_active: false,
    });

    // Regular Boss with spoofed user_metadata claiming super_admin
    mockDb._state.authUsers.set('boss-spoof', {
      id: 'boss-spoof',
      email: 'boss@tenant.com',
      user_metadata: { role: 'super_admin', is_super_admin: true, sitepoint_admin: true },
    });
    mockDb._state.tokensToUserId.set('tok-boss-spoof', 'boss-spoof');
    mockDb._state.companyMembers.push({
      id: 'mem-1',
      company_id: 'comp-1',
      user_id: 'boss-spoof',
      role: 'boss',
      status: 'active',
    });

    // Unauthenticated -> 401
    const unauthRes = await honoApp.fetch(new Request('http://localhost/api/admin/onboarding/requests'), env);
    assert.equal(unauthRes.status, 401);

    // Spoofed user_metadata Boss -> 403
    const spoofRes = await honoApp.fetch(new Request('http://localhost/api/admin/onboarding/requests', {
      headers: { Authorization: 'Bearer tok-boss-spoof' },
    }), env);
    assert.equal(spoofRes.status, 403);

    // Inactive admin -> 403
    const inactiveRes = await honoApp.fetch(new Request('http://localhost/api/admin/onboarding/requests', {
      headers: { Authorization: 'Bearer tok-inactive' },
    }), env);
    assert.equal(inactiveRes.status, 403);

    // Active DB-allowlisted Super Admin -> 200
    const adminRes = await honoApp.fetch(new Request('http://localhost/api/admin/onboarding/requests', {
      headers: { Authorization: 'Bearer tok-super' },
    }), env);
    assert.equal(adminRes.status, 200);

    // /api/auth/me accurately separates Super Admin vs Boss
    const meAdmin = await (await honoApp.fetch(new Request('http://localhost/api/auth/me', {
      headers: { Authorization: 'Bearer tok-super' },
    }), env)).json() as any;
    assert.equal(meAdmin.isSuperAdmin, true);
    assert.equal(meAdmin.membership, null);

    const meBoss = await (await honoApp.fetch(new Request('http://localhost/api/auth/me', {
      headers: { Authorization: 'Bearer tok-boss-spoof' },
    }), env)).json() as any;
    assert.equal(meBoss.isSuperAdmin, false);
    assert.equal(meBoss.membership.role, 'boss');
  });

  test('4. Full E2E approval -> hashed 72h token -> regeneration invalidates old link -> wrong email blocked -> atomic redemption & single-use lockout', async () => {
    const mockDb = createStatefulMockSupabase();
    const env = { __mockSupabaseClient: mockDb } as any;

    mockDb._state.authUsers.set('super-1', { id: 'super-1', email: 'super@sitepoint.app', user_metadata: {} });
    mockDb._state.tokensToUserId.set('tok-super', 'super-1');
    mockDb._state.sitepointAdmins.set('super-1', {
      user_id: 'super-1',
      email: 'super@sitepoint.app',
      full_name: 'Platform Admin',
      is_active: true,
    });

    // Step A: Submit request
    await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        companyName: 'Horizon Concrete Ltd',
        requestedSlug: 'horizon-concrete',
        bossFullName: 'Elena Vance',
        businessEmail: 'elena@horizonconcrete.com',
        phoneNumber: '+1-555-7777',
      }),
    }), env);

    const reqRecord = Array.from(mockDb._state.onboardingRequests.values())[0];

    // Step B & C: Super Admin approves
    const approveRes = await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${reqRecord.id}/approve`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super', host: 'app.sitepoint.test' },
    }), env);
    assert.equal(approveRes.status, 200);
    const approveBody = await approveRes.json() as any;
    assert.equal(approveBody.success, true);
    assert.equal(approveBody.emailSent, false);
    assert.equal(approveBody.deliveryMode, 'manual_copy');
    assert.ok(approveBody.onboardingUrl.includes('?onboarding_token='));

    const token1 = new URL(approveBody.onboardingUrl).searchParams.get('onboarding_token')!;
    assert.ok(token1.length >= 64);

    // Check DB stores ONLY SHA-256 hash, never plaintext token, and expiry is ~72 hours
    const storedTok1 = Array.from(mockDb._state.onboardingTokens.values())[0];
    assert.equal(storedTok1.token_hash, sha256(token1));
    assert.notEqual(storedTok1.token_hash, token1);
    const diffHours = (new Date(storedTok1.expires_at).getTime() - Date.now()) / (1000 * 60 * 60);
    assert.ok(diffHours > 71.5 && diffHours <= 72.1, `Expected ~72h validity, got ${diffHours}`);

    // Regenerate link -> old token becomes revoked immediately
    const regenRes = await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${reqRecord.id}/regenerate-link`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super', host: 'app.sitepoint.test' },
    }), env);
    assert.equal(regenRes.status, 200);
    const regenBody = await regenRes.json() as any;
    assert.equal(regenBody.invalidatedPriorTokens, 1);
    const token2 = new URL(regenBody.onboardingUrl).searchParams.get('onboarding_token')!;
    assert.notEqual(token2, token1);

    // Old token fails validation and redemption
    const valOld = await honoApp.fetch(new Request(`http://localhost/api/onboarding/validate?token=${encodeURIComponent(token1)}`), env);
    assert.equal(valOld.status, 400);
    assert.equal((await valOld.json() as any).reason, 'REVOKED');

    // New token validates cleanly
    const valNew = await honoApp.fetch(new Request(`http://localhost/api/onboarding/validate?token=${encodeURIComponent(token2)}`), env);
    assert.equal(valNew.status, 200);
    const valNewBody = await valNew.json() as any;
    assert.equal(valNewBody.valid, true);
    assert.equal(valNewBody.onboarding.businessEmail, 'elena@horizonconcrete.com');

    // Step D: Wrong email attempt is blocked (403 EMAIL_MISMATCH) without creating Auth user
    const wrongEmailRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        token: token2,
        businessEmail: 'attacker@evil.com',
        fullName: 'Attacker',
        password: 'StrongPassword123!',
      }),
    }), env);
    assert.equal(wrongEmailRes.status, 403);
    assert.equal((await wrongEmailRes.json() as any).code, 'EMAIL_MISMATCH');
    assert.equal(mockDb._state.companies.size, 0);

    // Step D: Valid redemption succeeds (201)
    const acceptRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        token: token2,
        businessEmail: 'elena@horizonconcrete.com',
        fullName: 'Elena Vance',
        password: 'StrongPassword123!',
      }),
    }), env);
    assert.equal(acceptRes.status, 201);
    const acceptBody = await acceptRes.json() as any;
    assert.equal(acceptBody.success, true);
    assert.equal(acceptBody.company.slug, 'horizon-concrete');
    assert.ok(acceptBody.recoveryCode.startsWith('SP-'));

    // Verify SHA-256 recovery code stored (never plaintext) and single Boss membership created (no duplicate)
    assert.equal(mockDb._state.bossRecoveryCodes.length, 1);
    assert.equal(mockDb._state.bossRecoveryCodes[0].code_hash, sha256(acceptBody.recoveryCode));
    assert.equal(mockDb._state.companyMembers.length, 1);
    assert.equal(mockDb._state.companyMembers[0].role, 'boss');
    assert.equal(mockDb._state.onboardingRequests.get(reqRecord.id)?.status, 'completed');

    // Token reuse blocked on both validate and accept
    const reuseValidate = await honoApp.fetch(new Request(`http://localhost/api/onboarding/validate?token=${encodeURIComponent(token2)}`), env);
    assert.equal(reuseValidate.status, 400);
    assert.equal((await reuseValidate.json() as any).reason, 'ALREADY_USED');

    const reuseAccept = await honoApp.fetch(new Request('http://localhost/api/onboarding/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.12' },
      body: JSON.stringify({
        token: token2,
        businessEmail: 'elena@horizonconcrete.com',
        fullName: 'Elena Vance',
        password: 'StrongPassword123!',
      }),
    }), env);
    assert.equal(reuseAccept.status, 400);
    assert.equal((await reuseAccept.json() as any).code, 'TOKEN_ALREADY_USED');
  });

  test('5. Expired token rejection, request rejection flow, and concurrent redemption race rollback', async () => {
    const mockDb = createStatefulMockSupabase();
    const env = { __mockSupabaseClient: mockDb } as any;

    mockDb._state.authUsers.set('super-1', { id: 'super-1', email: 'super@sitepoint.app', user_metadata: {} });
    mockDb._state.tokensToUserId.set('tok-super', 'super-1');
    mockDb._state.sitepointAdmins.set('super-1', {
      user_id: 'super-1',
      email: 'super@sitepoint.app',
      full_name: 'Platform Admin',
      is_active: true,
    });

    // 1. Seed expired token case
    await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
      body: JSON.stringify({
        companyName: 'Expired Co',
        requestedSlug: 'expired-co',
        bossFullName: 'Tim Old',
        businessEmail: 'tim@expiredco.com',
      }),
    }), env);
    const expReq = Array.from(mockDb._state.onboardingRequests.values())[0];

    const appRes1 = await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${expReq.id}/approve`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super' },
    }), env);
    const expToken = new URL(((await appRes1.json()) as any).onboardingUrl).searchParams.get('onboarding_token')!;
    // Force expiration in DB
    for (const tok of mockDb._state.onboardingTokens.values()) {
      tok.expires_at = new Date(Date.now() - 60_000).toISOString();
    }

    const valExpired = await honoApp.fetch(new Request(`http://localhost/api/onboarding/validate?token=${encodeURIComponent(expToken)}`), env);
    assert.equal(valExpired.status, 400);
    assert.equal((await valExpired.json() as any).reason, 'EXPIRED');

    const accExpired = await honoApp.fetch(new Request('http://localhost/api/onboarding/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
      body: JSON.stringify({
        token: expToken,
        businessEmail: 'tim@expiredco.com',
        fullName: 'Tim Old',
        password: 'StrongPassword123!',
      }),
    }), env);
    assert.equal(accExpired.status, 400);
    assert.equal((await accExpired.json() as any).code, 'TOKEN_EXPIRED');

    // 2. Reject flow revokes active token & prevents usage
    const rejectMissingReason = await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${expReq.id}/reject`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejectionReason: 'no' }),
    }), env);
    assert.equal(rejectMissingReason.status, 400);

    const rejectOk = await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${expReq.id}/reject`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejectionReason: 'Unable to verify commercial registration.' }),
    }), env);
    assert.equal(rejectOk.status, 200);
    assert.equal(mockDb._state.onboardingRequests.get(expReq.id)?.status, 'rejected');

    // 3. Concurrency protection + compensating Auth rollback
    await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.3' },
      body: JSON.stringify({
        companyName: 'Race Test Builders',
        requestedSlug: 'race-test',
        bossFullName: 'Sam Concurrent',
        businessEmail: 'sam@racetest.com',
      }),
    }), env);
    const raceReq = Array.from(mockDb._state.onboardingRequests.values()).find((r) => r.requested_slug === 'race-test')!;
    const raceApprove = await (await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${raceReq.id}/approve`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super' },
    }), env)).json() as any;
    const raceToken = new URL(raceApprove.onboardingUrl).searchParams.get('onboarding_token')!;

    const makeRaceReq = () =>
      honoApp.fetch(new Request('http://localhost/api/onboarding/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.4' },
        body: JSON.stringify({
          token: raceToken,
          businessEmail: 'sam@racetest.com',
          fullName: 'Sam Concurrent',
          password: 'StrongPassword123!',
        }),
      }), env);

    const [r1, r2] = await Promise.all([makeRaceReq(), makeRaceReq()]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 400], 'Exactly one concurrent redemption should succeed (201) and the second must fail (400)');
    // Verify compensating deleteUser removed the losing Auth user -> only 1 new Auth user exists beyond 'super-1'
    assert.equal(mockDb._state.authUsers.size, 2, 'Compensating rollback must delete the losing concurrent Auth user');
    assert.equal(mockDb._state.companies.size, 1);

    // 4. Explicit RPC failure rollback verification
    await honoApp.fetch(new Request('http://localhost/api/onboarding/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.5' },
      body: JSON.stringify({
        companyName: 'Rollback Co',
        requestedSlug: 'rollback-co',
        bossFullName: 'Rita Rollback',
        businessEmail: 'rita@rollbackco.com',
      }),
    }), env);
    const rbReq = Array.from(mockDb._state.onboardingRequests.values()).find((r) => r.requested_slug === 'rollback-co')!;
    const rbApprove = await (await honoApp.fetch(new Request(`http://localhost/api/admin/onboarding/requests/${rbReq.id}/approve`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-super' },
    }), env)).json() as any;
    const rbToken = new URL(rbApprove.onboardingUrl).searchParams.get('onboarding_token')!;

    mockDb._state.forceRpcFailureCode = 'ONBOARDING_FAILED';
    const rbRes = await honoApp.fetch(new Request('http://localhost/api/onboarding/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.6' },
      body: JSON.stringify({
        token: rbToken,
        businessEmail: 'rita@rollbackco.com',
        fullName: 'Rita Rollback',
        password: 'StrongPassword123!',
      }),
    }), env);
    assert.equal(rbRes.status, 500);
    const rbBody = await rbRes.json() as any;
    assert.equal(rbBody.rolledBack, true);
    assert.equal(mockDb._state.authUsers.size, 2, 'Failed RPC must roll back the newly created Auth user');
  });

  test('6. Rate limiting & Express router parity work consistently', async () => {
    const mockDb = createStatefulMockSupabase();
    mockDb._state.authUsers.set('super-1', { id: 'super-1', email: 'super@sitepoint.app', user_metadata: {} });
    mockDb._state.tokensToUserId.set('tok-super', 'super-1');
    mockDb._state.sitepointAdmins.set('super-1', {
      user_id: 'super-1',
      email: 'super@sitepoint.app',
      full_name: 'Platform Admin',
      is_active: true,
    });

    // Express router parity check
    const expApp = express();
    expApp.use(express.json());
    expApp.use('/api', createOnboardingRouter(() => mockDb));
    expApp.use('/api', createAdminOnboardingRouter(() => mockDb));
    const server = http.createServer(expApp);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as any).port;

    try {
      const submitRes = await fetch(`http://127.0.0.1:${port}/api/onboarding/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '192.0.2.50' },
        body: JSON.stringify({
          companyName: 'Express Parity Builders',
          requestedSlug: 'express-parity',
          bossFullName: 'Noah Sterling',
          businessEmail: 'noah@expressparity.com',
        }),
      });
      assert.equal(submitRes.status, 202);

      const listRes = await fetch(`http://127.0.0.1:${port}/api/admin/onboarding/requests?status=pending`, {
        headers: { Authorization: 'Bearer tok-super' },
      });
      assert.equal(listRes.status, 200);
      const listBody = await listRes.json() as any;
      assert.equal(listBody.requests.length, 1);
      assert.equal(listBody.requests[0].requestedSlug, 'express-parity');

      // Trigger rate limit (>10 requests from same IP)
      let hit429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await fetch(`http://127.0.0.1:${port}/api/onboarding/requests`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '192.0.2.50' },
          body: JSON.stringify({
            companyName: `Spam Builders ${i}`,
            requestedSlug: `spam-builders-${i}`,
            bossFullName: 'Spam User',
            businessEmail: `spam${i}@example.com`,
          }),
        });
        if (res.status === 429) {
          hit429 = true;
          assert.ok(res.headers.get('retry-after'));
          break;
        }
      }
      assert.equal(hit429, true, 'Excessive public onboarding submissions must be rate-limited (429)');
    } finally {
      server.close();
    }
  });

  test('7. Migration 00018 & supabase/config.toml enforce database-level security hardening', () => {
    const sql = fs.readFileSync('supabase/migrations/00018_approval_based_company_onboarding.sql', 'utf-8');
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.sitepoint_admins'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.company_onboarding_requests'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.company_onboarding_tokens'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.platform_audit_logs'));

    // Drops permissive direct-insert policies from migrations 00002 & 00004
    assert.ok(sql.includes('DROP POLICY IF EXISTS "Authenticated users can register a company" ON public.companies'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS "Users can insert their own profile" ON public.user_profiles'));
    assert.ok(sql.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.companies FROM public, anon, authenticated'));
    assert.ok(sql.includes('REVOKE INSERT, DELETE ON TABLE public.user_profiles FROM public, anon, authenticated'));
    assert.ok(sql.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.company_members FROM public, anon, authenticated'));
    assert.ok(sql.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.invitations FROM public, anon, authenticated'));

    // RPC hardening & locking
    assert.ok(sql.includes('SECURITY DEFINER'));
    assert.ok(sql.includes("SET search_path = ''"));
    assert.ok(sql.includes('FOR UPDATE'));
    assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.accept_company_onboarding_atomic'));
    assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.approve_company_request_atomic'));
    assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.reject_company_request_atomic'));

    // Local Supabase config disables open signups
    const configToml = fs.readFileSync('supabase/config.toml', 'utf-8');
    assert.ok(configToml.includes('enable_signup = false'));
  });
});
