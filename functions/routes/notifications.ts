/**
 * SITEPOINT — Persistent Notifications Route Handler (Hono on Cloudflare)
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { verifyActiveSession } from '../lib/auth-middleware.ts';
import { AppNotification } from '../../src/types/notification.ts';

export const notificationsRoute = new Hono<AppEnv>();

/**
 * GET /api/notifications
 * Returns paginated notifications for the authenticated user within their active company.
 */
notificationsRoute.get('/notifications', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, serverSupabase } = auth;
    const is_read = c.req.query('is_read');
    const limit = c.req.query('limit') || '50';
    const page = c.req.query('page') || '1';

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    let query = serverSupabase
      .from('notifications')
      .select('*', { count: 'exact' })
      .eq('company_id', companyId)
      .eq('recipient_user_id', user.id)
      .order('created_at', { ascending: false });

    if (is_read === 'true') {
      query = query.eq('is_read', true);
    } else if (is_read === 'false') {
      query = query.eq('is_read', false);
    }

    query = query.range(offset, offset + parsedLimit - 1);

    const { data: rows, error, count } = await query;

    if (error) {
      return c.json({ error: `Failed to load notifications: ${error.message}` }, 500);
    }

    const items = rows || [];

    const { count: unreadCount, error: countErr } = await serverSupabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('recipient_user_id', user.id)
      .eq('is_read', false);

    if (countErr) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to fetch unread count:', countErr.message);
    }

    const siteIds = Array.from(new Set(items.map((n: any) => n.site_id).filter(Boolean)));
    const siteMap = new Map<string, { name: string; code: string }>();

    if (siteIds.length > 0) {
      const { data: sites } = await serverSupabase
        .from('sites')
        .select('id, name, code')
        .in('id', siteIds);

      if (sites) {
        for (const s of sites) {
          siteMap.set(s.id, { name: s.name, code: s.code });
        }
      }
    }

    const mapped: AppNotification[] = items.map((row: any) => {
      const siteInfo = row.site_id ? siteMap.get(row.site_id) : undefined;
      return {
        id: row.id,
        companyId: row.company_id,
        recipientUserId: row.recipient_user_id,
        siteId: row.site_id,
        eventType: row.event_type,
        title: row.title,
        message: row.message,
        entityType: row.entity_type,
        entityId: row.entity_id,
        targetRoute: row.target_route,
        isRead: Boolean(row.is_read),
        readAt: row.read_at,
        createdAt: row.created_at,
        dedupKey: row.dedup_key,
        siteName: siteInfo?.name,
        siteCode: siteInfo?.code,
      };
    });

    return c.json({
      success: true,
      notifications: mapped,
      total: count || mapped.length,
      unreadCount: unreadCount ?? 0,
    }, 200);
  } catch (err: any) {
    return c.json({ error: `Internal server error: ${err.message || 'Unknown error'}` }, 500);
  }
});

/**
 * GET /api/notifications/unread-count
 * Returns fast count of unread notifications for badge rendering.
 */
notificationsRoute.get('/notifications/unread-count', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, serverSupabase } = auth;

    const { count, error } = await serverSupabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('recipient_user_id', user.id)
      .eq('is_read', false);

    if (error) {
      return c.json({ error: `Failed to count unread notifications: ${error.message}` }, 500);
    }

    return c.json({ count: count || 0 }, 200);
  } catch (err: any) {
    return c.json({ error: `Internal server error: ${err.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification as read.
 */
notificationsRoute.patch('/notifications/:id/read', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, serverSupabase } = auth;
    const id = c.req.param('id');

    const { data: existing, error: findErr } = await serverSupabase
      .from('notifications')
      .select('id, recipient_user_id, company_id, is_read')
      .eq('id', id)
      .maybeSingle();

    if (findErr || !existing) {
      return c.json({ error: 'Notification not found.' }, 404);
    }

    if (existing.recipient_user_id !== user.id || existing.company_id !== companyId) {
      return c.json({ error: 'Access denied: You do not own this notification.' }, 403);
    }

    const readAt = new Date().toISOString();
    const { data: updated, error: updateErr } = await serverSupabase
      .from('notifications')
      .update({
        is_read: true,
        read_at: readAt,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      return c.json({ error: `Failed to mark notification as read: ${updateErr.message}` }, 500);
    }

    return c.json({
      success: true,
      notification: {
        id: updated.id,
        isRead: true,
        readAt: updated.read_at,
      },
    }, 200);
  } catch (err: any) {
    return c.json({ error: `Internal server error: ${err.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/notifications/mark-all-read
 * Marks all unread notifications for the caller as read.
 */
notificationsRoute.post('/notifications/mark-all-read', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, serverSupabase } = auth;
    const readAt = new Date().toISOString();

    const { data: updated, error } = await serverSupabase
      .from('notifications')
      .update({
        is_read: true,
        read_at: readAt,
      })
      .eq('company_id', companyId)
      .eq('recipient_user_id', user.id)
      .eq('is_read', false)
      .select('id');

    if (error) {
      return c.json({ error: `Failed to mark notifications as read: ${error.message}` }, 500);
    }

    const count = updated ? updated.length : 0;
    return c.json({ success: true, count }, 200);
  } catch (err: any) {
    return c.json({ error: `Internal server error: ${err.message || 'Unknown error'}` }, 500);
  }
});
