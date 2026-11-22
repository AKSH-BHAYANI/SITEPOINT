/**
 * SITEPOINT 2.0 — Dedicated Super Admin Authentication Routes (Express Local Dev & Test Parity)
 *
 * Mirrors functions/routes/super-admin-auth.ts for local Express dev server and unit tests.
 */

import { Router, Request, Response } from 'express';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';
import { checkRateLimit, getExpressClientIp, SUPER_ADMIN_AUTH_RATE_LIMITS } from '../lib/rate-limit.ts';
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
} from '../../functions/lib/super-admin-auth.ts';
import type { CloudflareBindings } from '../../functions/lib/types.ts';

function sanitizeIpForPostgres(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const trimmed = ip.trim();
  if (/^[0-9a-fA-F:.]+$/.test(trimmed)) return trimmed;
  return null;
}

function getExpressRequestUrl(req: Request): string {
  const proto = req.secure ? 'https' : 'http';
  const host = req.headers.host || 'localhost:3000';
  return `${proto}://${host}${req.originalUrl || req.url}`;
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

export function createSuperAdminAuthRouter(
  overrideClient?: any,
  overrideBindings?: CloudflareBindings
): Router {
  const router = Router();
  const resolveSupabase = () =>
    overrideClient || (isServerSupabaseConfigured ? getServerSupabaseClient() : null);

  router.post('/super-admin/login', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    try {
      const clientIp = getExpressClientIp(req);
      const ipRate = checkRateLimit('super_admin:login:ip', clientIp, SUPER_ADMIN_AUTH_RATE_LIMITS.LOGIN_PER_IP);
      const globalRate = checkRateLimit('super_admin:login:global', 'global', SUPER_ADMIN_AUTH_RATE_LIMITS.LOGIN_GLOBAL);

      if (!ipRate.allowed || !globalRate.allowed) {
        const retryAfter = Math.max(ipRate.retryAfterSeconds, globalRate.retryAfterSeconds, 60);
        res.setHeader('Retry-After', String(retryAfter));
        return res.status(429).json({
          error: 'Too many sign-in attempts. Please wait before trying again.',
          code: 'RATE_LIMITED',
        });
      }

      const loginId = typeof req.body?.loginId === 'string' ? req.body.loginId : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!loginId.trim() || !password) {
        return res.status(400).json({
          error: 'Login ID and password are required.',
          code: 'MISSING_CREDENTIALS',
        });
      }

      if (loginId.length > 256 || password.length > 256) {
        return res.status(401).json({
          error: 'Invalid credentials.',
          code: 'INVALID_CREDENTIALS',
        });
      }

      const cfgResult = getSuperAdminAuthConfig(overrideBindings);
      if (!cfgResult.configured) {
        const diagnostics = getSuperAdminConfigDiagnostics(overrideBindings, {
          method: req.method,
          route: req.originalUrl || req.url || '/api/super-admin/login',
        });
        console.error(
          '[SITEPOINT_SUPER_ADMIN] Auth not configured:',
          cfgResult.reason,
          JSON.stringify(diagnostics)
        );
        return res.status(503).json({
          error: 'Super Admin authentication is not configured on this server.',
          code: 'SUPER_ADMIN_NOT_CONFIGURED',
        });
      }

      const serverSupabase = resolveSupabase();
      if (!serverSupabase) {
        const diagnostics = getSuperAdminConfigDiagnostics(overrideBindings, {
          method: req.method,
          route: req.originalUrl || req.url || '/api/super-admin/login',
        });
        console.error(
          '[SITEPOINT_SUPER_ADMIN] Supabase server configuration missing:',
          JSON.stringify(diagnostics)
        );
        return res.status(503).json({
          error: 'Supabase server configuration is missing.',
          code: 'SERVER_CONFIG_ERROR',
        });
      }

      const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
      let checkResult;
      try {
        checkResult = await verifySuperAdminCredentialsDetailed(loginId, password, cfgResult.config);
      } catch (err: any) {
        if (err instanceof PasswordHashRuntimeError) {
          console.error('[SITEPOINT_SUPER_ADMIN] Password hash runtime error:', err.message);
          return res.status(503).json({
            error: err.message,
            code: err.code,
          });
        }
        throw err;
      }

      if (!checkResult.valid) {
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

        return res.status(401).json({
          error: 'Invalid credentials.',
          code: 'INVALID_CREDENTIALS',
        });
      }

      const adminRecord = await resolveConfiguredSuperAdminRecord(serverSupabase, cfgResult.config);
      if (!adminRecord) {
        return res.status(503).json({
          error: 'Active platform administrator record is not configured.',
          code: 'SUPER_ADMIN_PROFILE_MISSING',
        });
      }

      const { token, payload } = await createSuperAdminSessionToken({
        adminUserId: adminRecord.user_id,
        loginId: cfgResult.config.loginId,
        secret: cfgResult.config.sessionSecret,
        ttlSeconds: cfgResult.config.sessionTtlSeconds,
      });

      const forwardedProto =
        typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : null;
      const secure = isSecureRequest(getExpressRequestUrl(req), forwardedProto, overrideBindings);

      res.setHeader(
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

      return res.status(200).json({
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
      });
    } catch (err: any) {
      console.error('[SITEPOINT_SUPER_ADMIN] Unhandled error during Super Admin login:', err);
      return res.status(500).json({ error: 'Authentication service error.' });
    }
  });

  router.get('/super-admin/session', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    try {
      const clientIp = getExpressClientIp(req);
      const rate = checkRateLimit('super_admin:session', clientIp, SUPER_ADMIN_AUTH_RATE_LIMITS.SESSION_CHECK);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        return res.status(429).json({ error: 'Too many session checks. Please slow down.', code: 'RATE_LIMITED' });
      }

      const cookieToken = parseCookieHeader(req.headers.cookie, SUPER_ADMIN_SESSION_COOKIE);
      if (!cookieToken) {
        return res.status(401).json({
          authenticated: false,
          isSuperAdmin: false,
          code: 'UNAUTHENTICATED',
        });
      }

      const serverSupabase = resolveSupabase();
      if (!serverSupabase) {
        return res.status(503).json({
          authenticated: false,
          isSuperAdmin: false,
          error: 'Supabase server configuration is missing.',
          code: 'SERVER_CONFIG_ERROR',
        });
      }

      const verified = await verifySuperAdminCookieSession(cookieToken, serverSupabase, overrideBindings);
      if (!verified.success) {
        if (verified.status === 401) {
          const forwardedProto =
            typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : null;
          const secure = isSecureRequest(getExpressRequestUrl(req), forwardedProto, overrideBindings);
          res.setHeader('Set-Cookie', buildClearSuperAdminSessionCookie({ secure }));
        }
        return res.status(verified.status).json({
          authenticated: false,
          isSuperAdmin: false,
          error: verified.error,
          code: verified.code,
        });
      }

      return res.status(200).json({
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
      });
    } catch (err: any) {
      console.error('[SITEPOINT_SUPER_ADMIN] Unhandled error checking session:', err);
      return res.status(500).json({ authenticated: false, isSuperAdmin: false, error: 'Session verification failed.' });
    }
  });

  router.post('/super-admin/logout', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    const forwardedProto =
      typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : null;
    const secure = isSecureRequest(getExpressRequestUrl(req), forwardedProto, overrideBindings);

    try {
      const cookieToken = parseCookieHeader(req.headers.cookie, SUPER_ADMIN_SESSION_COOKIE);
      if (cookieToken) {
        const cfgResult = getSuperAdminAuthConfig(overrideBindings);
        if (cfgResult.configured) {
          const verified = await verifySuperAdminSessionToken(cookieToken, {
            configuredLoginId: cfgResult.config.loginId,
            secret: cfgResult.config.sessionSecret,
          });
          if (verified.valid) {
            await revokeSuperAdminSession(verified.payload.jti, verified.payload.exp, overrideBindings);
            const serverSupabase = resolveSupabase();
            await recordSuperAdminAuthAudit(serverSupabase, {
              actorUserId: verified.payload.sub,
              action: 'SUPER_ADMIN_LOGOUT',
              targetId: verified.payload.sub,
              metadata: { session_jti: verified.payload.jti },
              ip: getExpressClientIp(req),
              userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
            });
          }
        }
      }

      res.setHeader('Set-Cookie', buildClearSuperAdminSessionCookie({ secure }));
      return res.status(200).json({ success: true, message: 'Signed out successfully.' });
    } catch (err: any) {
      console.error('[SITEPOINT_SUPER_ADMIN] Unhandled error during logout:', err);
      res.setHeader('Set-Cookie', buildClearSuperAdminSessionCookie({ secure }));
      return res.status(200).json({ success: true, message: 'Signed out.' });
    }
  });

  return router;
}

export const superAdminAuthRouter = createSuperAdminAuthRouter();
