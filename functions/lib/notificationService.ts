/**
 * SITEPOINT — Centralized Notification Dispatcher & Recipient Resolution Service (Edge-Compatible)
 * Phase: Cloudflare Pages Migration
 */

import { NotificationEventType, NotificationEntityType } from '../../src/types/notification.ts';

export interface DispatchNotificationParams {
  serverSupabase: any;
  companyId: string;
  siteId?: string | null;
  eventType: NotificationEventType | string;
  title: string;
  message: string;
  entityType: NotificationEntityType | string;
  entityId: string;
  targetRoute: string;
  recipientUserIds: (string | null | undefined)[];
  actorId?: string | null;
  dedupKeyPrefix?: string;
}

export async function getCompanyBosses(serverSupabase: any, companyId: string): Promise<string[]> {
  try {
    const { data: bosses, error } = await serverSupabase
      .from('company_members')
      .select('user_id')
      .eq('company_id', companyId)
      .eq('role', 'boss')
      .eq('status', 'active');

    if (error || !bosses) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to query bosses:', error?.message);
      return [];
    }

    return bosses.map((b: any) => b.user_id).filter(Boolean);
  } catch (err) {
    console.warn('[SITEPOINT_NOTIFICATION] Exception querying bosses:', err);
    return [];
  }
}

export async function getSiteProjectManagers(serverSupabase: any, companyId: string, siteId: string): Promise<string[]> {
  try {
    const { data: assignments, error } = await serverSupabase
      .from('site_assignments')
      .select('user_id')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('assigned_role', 'project_manager')
      .eq('status', 'active');

    if (error || !assignments) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to query site PMs:', error?.message);
      return [];
    }

    return assignments.map((a: any) => a.user_id).filter(Boolean);
  } catch (err) {
    console.warn('[SITEPOINT_NOTIFICATION] Exception querying site PMs:', err);
    return [];
  }
}

export async function getSiteEngineers(serverSupabase: any, companyId: string, siteId: string): Promise<string[]> {
  try {
    const { data: assignments, error } = await serverSupabase
      .from('site_assignments')
      .select('user_id')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('assigned_role', 'site_engineer')
      .eq('status', 'active');

    if (error || !assignments) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to query site SEs:', error?.message);
      return [];
    }

    return assignments.map((a: any) => a.user_id).filter(Boolean);
  } catch (err) {
    console.warn('[SITEPOINT_NOTIFICATION] Exception querying site SEs:', err);
    return [];
  }
}

export async function getSiteAssignedCrew(serverSupabase: any, companyId: string, siteId: string): Promise<string[]> {
  try {
    const { data: assignments, error } = await serverSupabase
      .from('site_assignments')
      .select('user_id')
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .eq('status', 'active');

    if (error || !assignments) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to query site crew:', error?.message);
      return [];
    }

    return assignments.map((a: any) => a.user_id).filter(Boolean);
  } catch (err) {
    console.warn('[SITEPOINT_NOTIFICATION] Exception querying site crew:', err);
    return [];
  }
}

export async function dispatchNotifications(params: DispatchNotificationParams): Promise<number> {
  const {
    serverSupabase,
    companyId,
    siteId = null,
    eventType,
    title,
    message,
    entityType,
    entityId,
    targetRoute,
    recipientUserIds,
    actorId,
    dedupKeyPrefix,
  } = params;

  if (!serverSupabase) {
    console.warn('[SITEPOINT_NOTIFICATION] Skipping dispatch: serverSupabase is not configured.');
    return 0;
  }

  try {
    const uniqueRecipients = Array.from(
      new Set(
        recipientUserIds
          .filter((id): id is string => Boolean(id && typeof id === 'string'))
          .filter((id) => id !== actorId)
      )
    );

    if (uniqueRecipients.length === 0) {
      return 0;
    }

    const rows = uniqueRecipients.map((recipientId) => {
      const dedupKey = dedupKeyPrefix 
        ? `${dedupKeyPrefix}:${recipientId}` 
        : `${eventType}:${entityType}:${entityId}:${recipientId}`;

      return {
        company_id: companyId,
        recipient_user_id: recipientId,
        site_id: siteId || null,
        event_type: eventType,
        title,
        message,
        entity_type: entityType,
        entity_id: entityId,
        target_route: targetRoute,
        is_read: false,
        read_at: null,
        created_at: new Date().toISOString(),
        dedup_key: dedupKey,
      };
    });

    let query = serverSupabase
      .from('notifications')
      .upsert(rows, { onConflict: 'company_id, recipient_user_id, dedup_key', ignoreDuplicates: true });

    if (query && typeof query.select === 'function') {
      query = query.select('id');
    }

    const { data, error } = await query;

    if (error) {
      console.warn('[SITEPOINT_NOTIFICATION] Non-blocking upsert error:', error.message);
      return 0;
    }

    return data ? data.length : rows.length;
  } catch (err: any) {
    console.warn('[SITEPOINT_NOTIFICATION] Non-blocking dispatch exception:', err?.message || err);
    return 0;
  }
}
