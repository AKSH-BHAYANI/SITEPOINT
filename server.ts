import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { healthRouter } from './server/routes/health.ts';
import { authRouter } from './server/routes/auth.ts';
import { superAdminAuthRouter } from './server/routes/super-admin-auth.ts';
import { onboardingRouter } from './server/routes/onboarding.ts';
import { adminOnboardingRouter } from './server/routes/admin-onboarding.ts';
import { adminCompaniesRouter } from './server/routes/admin-companies.ts';
import { invitationsRouter } from './server/routes/invitations.ts';
import { sitesRouter } from './server/routes/sites.ts';
import { tasksRouter } from './server/routes/tasks.ts';
import { materialsRouter } from './server/routes/materials.ts';
import { materialsLogisticsRouter } from './server/routes/materials-logistics.ts';
import { resourcesRouter } from './server/routes/resources.ts';
import { notificationsRouter } from './server/routes/notifications.ts';
import { analyticsRouter } from './server/routes/analytics.ts';
import { evidenceRouter } from './server/routes/evidence.ts';
import { contactRouter } from './server/routes/contact.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  // Dev server must always run on port 3000 in AI Studio
  const PORT = 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  // Core middleware
  app.use(express.json());

  // Security headers & basic request handling
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // API Routes
  app.use('/api', healthRouter);
  app.use('/api', authRouter);
  app.use('/api', superAdminAuthRouter);
  app.use('/api', onboardingRouter);
  app.use('/api', adminOnboardingRouter);
  app.use('/api', adminCompaniesRouter);
  app.use('/api', invitationsRouter);
  app.use('/api', sitesRouter);
  app.use('/api', tasksRouter);
  app.use('/api', materialsRouter);
  app.use('/api', materialsLogisticsRouter);
  app.use('/api', resourcesRouter);
  app.use('/api', notificationsRouter);
  app.use('/api', analyticsRouter);
  app.use('/api', evidenceRouter);
  app.use('/api', contactRouter);

  // Frontend integration: Vite middleware in dev, static build in production
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
      },
      appType: 'spa',
    });

    // Dedicated standalone /demo webpage
    app.get(['/demo', '/demo/'], async (req, res, next) => {
      try {
        const demoHtmlPath = path.resolve(__dirname, 'demo/index.html');
        const template = fs.readFileSync(demoHtmlPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(['/demo', '/demo/'], (_req, res) => {
      res.sendFile(path.resolve(distPath, 'demo', 'index.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SITEPOINT] Server running on http://0.0.0.0:${PORT} (env: ${process.env.NODE_ENV || 'development'})`);
    console.log(`[SITEPOINT] Health endpoint ready at http://0.0.0.0:${PORT}/api/health`);
  });

  // Graceful shutdown
  const handleShutdown = (signal: string) => {
    console.log(`[SITEPOINT] Received ${signal}, closing server...`);
    server.close(() => {
      console.log('[SITEPOINT] Server closed gracefully.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

startServer().catch((error) => {
  console.error('[SITEPOINT] Failed to start server:', error);
  process.exit(1);
});
