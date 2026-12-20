/**
 * SITEPOINT 2.0 — Central Hono Application for Cloudflare Pages Functions
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { AppEnv } from './lib/types.ts';
import { getCorsConfigStatus, isOriginAllowedForCors } from './lib/url.ts';

import { healthRoute } from './routes/health.ts';
import { authRoute } from './routes/auth.ts';
import { superAdminAuthRoute } from './routes/super-admin-auth.ts';
import { onboardingRoute } from './routes/onboarding.ts';
import { adminOnboardingRoute } from './routes/admin-onboarding.ts';
import { adminCompaniesRoute } from './routes/admin-companies.ts';
import { invitationsRoute } from './routes/invitations.ts';
import { sitesRoute } from './routes/sites.ts';
import { tasksRoute } from './routes/tasks.ts';
import { materialsRoute } from './routes/materials.ts';
import { materialsLogisticsRoute } from './routes/materials-logistics.ts';
import { resourcesRoute } from './routes/resources.ts';
import { notificationsRoute } from './routes/notifications.ts';
import { analyticsRoute } from './routes/analytics.ts';
import { evidenceRoute } from './routes/evidence.ts';
import { contactRoute } from './routes/contact.ts';

export const app = new Hono<AppEnv>();

// Explicit allowlist CORS middleware (no origin reflection, no wildcard fallback)
app.use('*', async (c, next) => {
  const origin = c.req.header('origin');

  if (origin !== undefined) {
    c.header('Vary', 'Origin');

    if (!isOriginAllowedForCors(origin, c.env)) {
      const corsStatus = getCorsConfigStatus(c.env);
      const safeOriginForLog = origin.replace(/[\r\n\t]+/g, ' ').slice(0, 200);
      console.warn(
        `[SITEPOINT_CORS] Origin rejected (origin=${safeOriginForLog}, allowedAppOriginsConfigured=${corsStatus.hasAllowedAppOrigins}, appBaseUrlConfigured=${corsStatus.hasAppBaseUrl})`
      );
      return c.json(
        {
          error: 'Origin not allowed by CORS policy.',
          code: 'CORS_ORIGIN_FORBIDDEN',
        },
        403
      );
    }

    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    c.header('Access-Control-Expose-Headers', 'Content-Length, Content-Type, ETag');
    c.header('Access-Control-Max-Age', '86400');

    if (c.req.method === 'OPTIONS') {
      return c.body(null, 204);
    }
  } else if (c.req.method === 'OPTIONS') {
    return c.body(null, 204);
  }

  await next();
});

// Global error handler
app.onError((err, c) => {
  console.error('[SITEPOINT_HONO_ERROR]', err);
  return c.json({
    error: 'Internal server error',
    message: err.message || 'Unknown error occurred',
  }, 500);
});

// Explicit JSON 404 handler for unmatched API routes
app.notFound((c) => {
  return c.json(
    {
      error: 'API route not found.',
      code: 'NOT_FOUND',
    },
    404
  );
});

// Helper router with all API routes
const api = new Hono<AppEnv>();
api.route('/', healthRoute);
api.route('/', authRoute);
api.route('/', superAdminAuthRoute);
api.route('/', onboardingRoute);
api.route('/', adminOnboardingRoute);
api.route('/', adminCompaniesRoute);
api.route('/', invitationsRoute);
api.route('/', sitesRoute);
api.route('/', tasksRoute);
api.route('/', materialsRoute);
api.route('/', materialsLogisticsRoute);
api.route('/', resourcesRoute);
api.route('/', notificationsRoute);
api.route('/', analyticsRoute);
api.route('/', evidenceRoute);
api.route('/', contactRoute);

// Mount under both '/api' and '/' so requests to /api/* or direct /* resolve cleanly
app.route('/api', api);
app.route('/', api);

export default app;
