/**
 * SITEPOINT — Persistent Notifications Type Definitions
 * Phase: 6 (Persistent Notifications + Global Site Context)
 */

export type NotificationEventType =
  | 'MATERIAL_REQUEST_SUBMITTED'
  | 'MATERIAL_REQUEST_APPROVED'
  | 'MATERIAL_REQUEST_REJECTED'
  | 'TRANSFER_DISPATCHED'
  | 'TRANSFER_RECEIVED'
  | 'TRANSFER_DISCREPANCY'
  | 'EQUIPMENT_BREAKDOWN'
  | 'EQUIPMENT_RESTORED'
  | 'TASK_ASSIGNED'
  | 'TASK_COMPLETED';

export type NotificationEntityType =
  | 'material_request'
  | 'material_transfer'
  | 'equipment'
  | 'task'
  | 'system';

export interface AppNotification {
  id: string;
  companyId: string;
  recipientUserId: string;
  siteId?: string | null;
  eventType: NotificationEventType | string;
  title: string;
  message: string;
  entityType: NotificationEntityType | string;
  entityId: string;
  targetRoute: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
  dedupKey?: string | null;
  // Enriched presentation fields
  siteName?: string;
  siteCode?: string;
}

export interface NotificationUnreadCountResponse {
  count: number;
}

export interface NotificationListResponse {
  success: boolean;
  notifications: AppNotification[];
  total: number;
  unreadCount: number;
}
