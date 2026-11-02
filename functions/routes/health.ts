/**
 * SITEPOINT 2.0 — Health Route (Hono)
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { getSupabaseCredentials } from '../lib/supabase.ts';

export const healthRoute = new Hono<AppEnv>();

healthRoute.get('/health', (c) => {
  const { isConfigured } = getSupabaseCredentials(c.env);
  return c.json({
    status: 'ok',
    service: 'sitepoint-api',
    version: '2.0.0-cloudflare',
    timestamp: new Date().toISOString(),
    platform: 'cloudflare-pages',
    edge: true,
    supabaseConfigured: isConfigured,
  });
});
