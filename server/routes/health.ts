import { Router, type Request, type Response } from 'express';
import { isServerSupabaseConfigured } from '../lib/supabase.ts';

export const healthRouter = Router();

healthRouter.get('/health', (_req: Request, res: Response) => {
  const memoryUsage = process.memoryUsage();
  
  res.status(200).json({
    status: 'ok',
    service: 'SITEPOINT API',
    version: '1.2.0-phase2b',
    phase: 'Phase 2B - Auth & Org Foundation',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV || 'development',
    system: {
      nodeVersion: process.version,
      platform: process.platform,
      memoryUsedMb: Math.round((memoryUsage.heapUsed / 1024 / 1024) * 100) / 100,
    },
    database: {
      provider: 'Supabase PostgreSQL',
      configured: isServerSupabaseConfigured,
      schema: 'Phase 2B Ready (Migration 00002)',
    },
  });
});
