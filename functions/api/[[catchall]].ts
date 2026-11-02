/**
 * SITEPOINT 2.0 — Cloudflare Pages Functions Entry Point for /api/*
 */

import { handle } from 'hono/cloudflare-pages';
import { app } from '../app.ts';

export const onRequest = handle(app);
