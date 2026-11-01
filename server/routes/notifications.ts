/**
 * SITEPOINT — Persistent Notifications Route Handler
 * Phase: 6 (Persistent Notifications + Global Site Context)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives actor identity strictly from verified session tokens.
 * 2. Recipient Isolation: Users can ONLY read and update notifications addressed to them.
 * 3. Company Boundary Isolation: Notifications are scoped to the active company.
 */

import { Router, Request, Response } from 'express';
import { verifyActiveSession } from '../lib/auth-middleware.ts';
import { AppNotification } from '../../src/types/notification.ts';

export const notificationsRouter = Router();

/**
 * GET /api/notifications
 * Returns paginated notifications for the authenticated user within their active company.
 * Query params:
 *   - is_read: 'true' | 'false' (optional)
 *   - limit: number (default 50)
 *   - page: number (default 1)
 */
notificationsRouter.get('/notifications', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, serverSupabase } = auth;
    const { is_read, limit = '50', page = '1' } = req.query;

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    // 1. Build query for caller's notifications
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

    // Apply pagination
    query = query.range(offset, offset + parsedLimit - 1);

    const { data: rows, error, count } = await query;

    if (error) {
      return res.status(500).json({ error: `Failed to load notifications: ${error.message}` });
    }

    const items = rows || [];

    // 2. Query total unread count for user in company
    const { count: unreadCount, error: countErr } = await serverSupabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('recipient_user_id', user.id)
      .eq('is_read', false);

    if (countErr) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to fetch unread count:', countErr.message);
    }

    // 3. Hydrate site metadata (name, code) if site_id is present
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

    return res.status(200).json({
      success: true,
      notifications: mapped,
      total: count || mapped.length,
      unreadCount: unreadCount ?? 0,
    });
  } catch (err: any) {
    return res.status(500).json({ error: `Internal server error: ${err.message || 'Unknown error'}` });
  }
});

/**
 * GET /api/notifications/unread-count
 * Returns fast count of unread notifications for badge rendering.
 */
notificationsRouter.get('/notifications/unread-count', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, serverSupabase } = auth;

    const { count, error } = await serverSupabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('recipient_user_id', user.id)
      .eq('is_read', false);

    if (error) {
      return res.status(500).json({ error: `Failed to count unread notifications: ${error.message}` });
    }

    return res.status(200).json({ count: count || 0 });
  } catch (err: any) {
    return res.status(500).json({ error: `Internal server error: ${err.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification as read.
 * Enforces recipient identity isolation (users cannot mark others' notifications as read).
 */
notificationsRouter.patch('/notifications/:id/read', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, serverSupabase } = auth;
    const { id } = req.params;

    // Check notification ownership
    const { data: existing, error: findErr } = await serverSupabase
      .from('notifications')
      .select('id, recipient_user_id, company_id, is_read')
      .eq('id', id)
      .maybeSingle();

    if (findErr || !existing) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    if (existing.recipient_user_id !== user.id || existing.company_id !== companyId) {
      return res.status(403).json({ error: 'Access denied: You do not own this notification.' });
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
      return res.status(500).json({ error: `Failed to mark notification as read: ${updateErr.message}` });
    }

    return res.status(200).json({
      success: true,
      notification: {
        id: updated.id,
        isRead: true,
        readAt: updated.read_at,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: `Internal server error: ${err.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/notifications/mark-all-read
 * Marks all unread notifications for the caller as read.
 */
notificationsRouter.post('/notifications/mark-all-read', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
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
      return res.status(500).json({ error: `Failed to mark notifications as read: ${error.message}` });
    }

    const count = updated ? updated.length : 0;
    return res.status(200).json({ success: true, count });
  } catch (err: any) {
    return res.status(500).json({ error: `Internal server error: ${err.message || 'Unknown error'}` });
  }
});
