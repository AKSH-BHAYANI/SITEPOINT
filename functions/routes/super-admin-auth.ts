/**
 * SITEPOINT 2.0 — Dedicated Super Admin Authentication Routes (Hono / Cloudflare Pages)
 *
 * Endpoints:
 * - POST /api/super-admin/login   (Rate-limited, constant-time, bcrypt/PBKDF2-SHA256, HttpOnly cookie)
 * - GET  /api/super-admin/session (Independent session verification, no-store)
 * - POST /api/super-admin/logout  (Revokes jti + clears HttpOnly cookie)
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { getServerSupabaseClient } from '../lib/supabase.ts';
import { checkRateLimitAsync, getClientIp, SUPER_ADMIN_AUTH_RATE_LIMITS } from '../lib/rate-limit.ts';
import {
  PasswordHashRuntimeError,
  SUPER_ADMIN_SESSION_COOKIE,
  buildClearSuperAdminSessionCookie,
  buildSuperAdminSessionCookie,
  createSuperAdminSessionToken,
  getSuperAdminAuthConfig,
  getSuperAdminConfigDiagnostics,
  isSecureRequest,
  parseCookieHeader,
  resolveConfiguredSuperAdminRecord,
  revokeSuperAdminSession,
  verifySuperAdminCookieSession,
  verifySuperAdminCredentialsDetailed,
  verifySuperAdminSessionToken,
} from '../lib/super-admin-auth.ts';

export const superAdminAuthRoute = new Hono<AppEnv>();

function sanitizeIpForPostgres(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const trimmed = ip.trim();
  if (/^[0-9a-fA-F:.]+$/.test(trimmed)) return trimmed;
  return null;
}

async function recordSuperAdminAuthAudit(
  serverSupabase: any,
  params: {
    actorUserId: string | null;
    action: 'SUPER_ADMIN_LOGIN_SUCCESS' | 'SUPER_ADMIN_LOGIN_FAILED' | 'SUPER_ADMIN_LOGOUT';
    targetId: string | null;
    metadata: Record<string, unknown>;
    ip: string | null;
    userAgent: string | null;
  }
): Promise<void> {
  if (!serverSupabase) return;
  try {
    await serverSupabase.from('platform_audit_logs').insert({
      actor_user_id: params.actorUserId,
      action: params.action,
      target_type: 'super_admin_auth',
      target_id: params.targetId,
      metadata: params.metadata,
      ip_address: sanitizeIpForPostgres(params.ip),
      user_agent: params.userAgent,
    });
  } catch (err) {
    console.error(`[SITEPOINT_SUPER_ADMIN] Failed to record ${params.action} audit log:`, err);
  }
}

/**
 * POST /api/super-admin/login
 */
superAdminAuthRoute.post('/super-admin/login', async (c) => {
  c.header('Cache-Control', 'no-store');
  c.header('Pragma', 'no-cache');

  try {
    const clientIp = getClientIp(c.req.raw.headers);

    const [ipRate, globalRate] = await Promise.all([
      checkRateLimitAsync('super_admin:login:ip', clientIp, SUPER_ADMIN_AUTH_RATE_LIMITS.LOGIN_PER_IP, c.env),
      checkRateLimitAsync('super_admin:login:global', 'global', SUPER_ADMIN_AUTH_RATE_LIMITS.LOGIN_GLOBAL, c.env),
    ]);

    if (!ipRate.allowed || !globalRate.allowed) {
      const retryAfter = Math.max(ipRate.retryAfterSeconds, globalRate.retryAfterSeconds, 60);
      c.header('Retry-After', String(retryAfter));
      return c.json(
        {
          error: 'Too many sign-in attempts. Please wait before trying again.',
          code: 'RATE_LIMITED',
        },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const loginId = typeof body?.loginId === 'string' ? body.loginId : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!loginId.trim() || !password) {
      return c.json(
        {
          error: 'Login ID and password are required.',
          code: 'MISSING_CREDENTIALS',
        },
        400
      );
    }

    if (loginId.length > 256 || password.length > 256) {
      return c.json(
        {
          error: 'Invalid credentials.',
          code: 'INVALID_CREDENTIALS',
        },
        401
      );
    }

    const cfgResult = getSuperAdminAuthConfig(c.env);
    if (!cfgResult.configured) {
      const diagnostics = getSuperAdminConfigDiagnostics(c.env, {
        method: c.req.method,
        route: c.req.path || '/api/super-admin/login',
      });
      console.error(
        '[SITEPOINT_SUPER_ADMIN] Auth not configured:',
        cfgResult.reason,
        JSON.stringify(diagnostics)
      );
      return c.json(
        {
          error: 'Super Admin authentication is not configured on this server.',
          code: 'SUPER_ADMIN_NOT_CONFIGURED',
        },
        503
      );
    }

    const serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      const diagnostics = getSuperAdminConfigDiagnostics(c.env, {
        method: c.req.method,
        route: c.req.path || '/api/super-admin/login',
      });
      console.error(
        '[SITEPOINT_SUPER_ADMIN] Supabase server configuration missing:',
        JSON.stringify(diagnostics)
      );
      return c.json(
        {
          error: 'Supabase server configuration is missing.',
          code: 'SERVER_CONFIG_ERROR',
        },
        503
      );
    }

    const userAgent = c.req.header('user-agent') || null;
    let checkResult;
    try {
      checkResult = await verifySuperAdminCredentialsDetailed(loginId, password, cfgResult.config);
    } catch (err: any) {
      if (err instanceof PasswordHashRuntimeError) {
        console.error('[SITEPOINT_SUPER_ADMIN] Password hash runtime error:', err.message);
        return c.json(
          {
            error: err.message,
            code: err.code,
          },
          503
        );
      }
      throw err;
    }

    if (!checkResult.valid) {
      // Server-side diagnostic only (never leaks secrets or failure reason to client)
      console.warn(
        `[SITEPOINT_SUPER_ADMIN] Login rejected (reason=${checkResult.failureReason}, hashAlgo=${checkResult.hashAlgorithm})`
      );
      await recordSuperAdminAuthAudit(serverSupabase, {
        actorUserId: null,
        action: 'SUPER_ADMIN_LOGIN_FAILED',
        targetId: null,
        metadata: { reason: 'invalid_credentials' },
        ip: clientIp,
        userAgent,
      });

      return c.json(
        {
          error: 'Invalid credentials.',
          code: 'INVALID_CREDENTIALS',
        },
        401
      );
    }

    const adminRecord = await resolveConfiguredSuperAdminRecord(serverSupabase, cfgResult.config);
    if (!adminRecord) {
      console.error('[SITEPOINT_SUPER_ADMIN] No active sitepoint_admins record available for Super Admin login.');
      return c.json(
        {
          error: 'Active platform administrator record is not configured.',
          code: 'SUPER_ADMIN_PROFILE_MISSING',
        },
        503
      );
    }

    const { token, payload } = await createSuperAdminSessionToken({
      adminUserId: adminRecord.user_id,
      loginId: cfgResult.config.loginId,
      secret: cfgResult.config.sessionSecret,
      ttlSeconds: cfgResult.config.sessionTtlSeconds,
    });

    const secure = isSecureRequest(c.req.url, c.req.header('x-forwarded-proto'), c.env);
    c.header(
      'Set-Cookie',
      buildSuperAdminSessionCookie(token, {
        maxAgeSeconds: cfgResult.config.sessionTtlSeconds,
        secure,
      })
    );

    await recordSuperAdminAuthAudit(serverSupabase, {
      actorUserId: adminRecord.user_id,
      action: 'SUPER_ADMIN_LOGIN_SUCCESS',
      targetId: adminRecord.user_id,
      metadata: {
        auth_method: 'super_admin_cookie',
        session_jti: payload.jti,
      },
      ip: clientIp,
      userAgent,
    });

    return c.json(
      {
        authenticated: true,
        isSuperAdmin: true,
        authMethod: 'super_admin_cookie',
        user: {
          id: adminRecord.user_id,
          email: adminRecord.email,
          loginIdentifier: adminRecord.email,
          fullName: adminRecord.full_name,
        },
        membership: null,
        companyAccessBlocked: false,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
      },
      200
    );
  } catch (err: any) {
    console.error('[SITEPOINT_SUPER_ADMIN] Unhandled error during Super Admin login:', err);
    return c.json({ error: 'Authentication service error.' }, 500);
  }
});

/**
 * GET /api/super-admin/session
 */
superAdminAuthRoute.get('/super-admin/session', async (c) => {
  c.header('Cache-Control', 'no-store');
  c.header('Pragma', 'no-cache');

  try {
    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync(
      'super_admin:session',
      clientIp,
      SUPER_ADMIN_AUTH_RATE_LIMITS.SESSION_CHECK,
      c.env
    );
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json({ error: 'Too many session checks. Please slow down.', code: 'RATE_LIMITED' }, 429);
    }

    const cookieToken = parseCookieHeader(c.req.header('cookie'), SUPER_ADMIN_SESSION_COOKIE);
    if (!cookieToken) {
      return c.json(
        {
          authenticated: false,
          isSuperAdmin: false,
          code: 'UNAUTHENTICATED',
        },
        401
      );
    }

    const serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      return c.json(
        {
          authenticated: false,
          isSuperAdmin: false,
          error: 'Supabase server configuration is missing.',
          code: 'SERVER_CONFIG_ERROR',
        },
        503
      );
    }

    const verified = await verifySuperAdminCookieSession(cookieToken, serverSupabase, c.env);
    if (!verified.success) {
      if (verified.status === 401) {
        const secure = isSecureRequest(c.req.url, c.req.header('x-forwarded-proto'), c.env);
        c.header('Set-Cookie', buildClearSuperAdminSessionCookie({ secure }));
      }
      return c.json(
        {
          authenticated: false,
          isSuperAdmin: false,
          error: verified.error,
          code: verified.code,
        },
        verified.status
      );
    }

    return c.json(
      {
        authenticated: true,
        isSuperAdmin: true,
        authMethod: 'super_admin_cookie',
        user: {
          id: verified.adminRecord.user_id,
          email: verified.adminRecord.email,
          loginIdentifier: verified.adminRecord.email,
          fullName: verified.adminRecord.full_name,
        },
        membership: null,
        companyAccessBlocked: false,
        expiresAt: new Date(verified.payload.exp * 1000).toISOString(),
      },
      200
    );
  } catch (err: any) {
    console.error('[SITEPOINT_SUPER_ADMIN] Unhandled error checking session:', err);
    return c.json({ authenticated: false, isSuperAdmin: false, error: 'Session verification failed.' }, 500);
  }
});

/**
 * POST /api/super-admin/logout
 */
superAdminAuthRoute.post('/super-admin/logout', async (c) => {
  c.header('Cache-Control', 'no-store');
  c.header('Pragma', 'no-cache');

  try {
    const secure = isSecureRequest(c.req.url, c.req.header('x-forwarded-proto'), c.env);
    const cookieToken = parseCookieHeader(c.req.header('cookie'), SUPER_ADMIN_SESSION_COOKIE);

    if (cookieToken) {
      const cfgResult = getSuperAdminAuthConfig(c.env);
      if (cfgResult.configured) {
        const verified = await verifySuperAdminSessionToken(cookieToken, {
          configuredLoginId: cfgResult.config.loginId,
          secret: cfgResult.config.sessionSecret,
        });
        if (verified.valid) {
          await revokeSuperAdminSession(verified.payload.jti, verified.payload.exp, c.env);
          const serverSupabase = getServerSupabaseClient(c.env);
          await recordSuperAdminAuthAudit(serverSupabase, {
            actorUserId: verified.payload.sub,
            action: 'SUPER_ADMIN_LOGOUT',
            targetId: verified.payload.sub,
            metadata: { session_jti: verified.payload.jti },
            ip: getClientIp(c.req.raw.headers),
            userAgent: c.req.header('user-agent') || null,
          });
        }
      }
    }

    c.header('Set-Cookie', buildClearSuperAdminSessionCookie({ secure }));
    return c.json({ success: true, message: 'Signed out successfully.' }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT_SUPER_ADMIN] Unhandled error during logout:', err);
    const secure = isSecureRequest(c.req.url, c.req.header('x-forwarded-proto'), c.env);
    c.header('Set-Cookie', buildClearSuperAdminSessionCookie({ secure }));
    return c.json({ success: true, message: 'Signed out.' }, 200);
  }
});
