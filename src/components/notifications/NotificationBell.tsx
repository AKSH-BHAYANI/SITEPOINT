/**
 * SITEPOINT — TopBar Notification Bell & Activity Center Controller
 * Phase: 6 (Persistent Notifications + Global Site Context)
 * 
 * Features:
 * - Real-time unread count indicator with badge
 * - Polling every 20 seconds for unread alerts
 * - Triggerable NotificationDrawer with optimistic read states
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Bell } from 'lucide-react';
import { AppNotification } from '../../types/notification.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { NotificationDrawer } from './NotificationDrawer.tsx';
import { WorkspaceTab } from '../shell/Sidebar.tsx';

interface NotificationBellProps {
  onNavigateTab: (tab: WorkspaceTab, targetRoute?: string) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigateTab }) => {
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);

  // Helper: get verified bearer token
  const getAuthToken = useCallback(async (): Promise<string | null> => {
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return null;
      const { data: { session } } = await supabase.auth.getSession();
      return session?.access_token || null;
    } catch {
      return null;
    }
  }, []);

  // Fetch unread count
  const fetchUnreadCount = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!token) return;

      const res = await fetch('/api/notifications/unread-count', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.count || 0);
      }
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to fetch unread count:', err);
    }
  }, [getAuthToken]);

  // Fetch full notification list
  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) return;

      const res = await fetch('/api/notifications?limit=50', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to load notifications list:', err);
    } finally {
      setLoading(false);
    }
  }, [getAuthToken]);

  // Initial fetch and polling
  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 20000);
    return () => clearInterval(interval);
  }, [fetchUnreadCount]);

  // When drawer opens, fetch fresh notifications
  const handleOpenDrawer = () => {
    setIsDrawerOpen(true);
    fetchNotifications();
  };

  // Mark single notification as read
  const handleMarkAsRead = async (id: string) => {
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      const token = await getAuthToken();
      if (!token) return;

      await fetch(`/api/notifications/${id}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to mark notification read:', err);
    }
  };

  // Mark all notifications as read
  const handleMarkAllAsRead = async () => {
    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);

    try {
      const token = await getAuthToken();
      if (!token) return;

      await fetch('/api/notifications/mark-all-read', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to mark all read:', err);
    }
  };

  return (
    <>
      <button
        onClick={handleOpenDrawer}
        className="relative p-2 rounded-lg text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#3E5A3F]/50 transition-colors cursor-pointer"
        title="View Notifications"
        aria-label="View notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#B08D57] text-[#0B0F0D] text-[10px] font-bold ring-2 ring-[#1F2A1F]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <NotificationDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        notifications={notifications}
        unreadCount={unreadCount}
        onMarkAsRead={handleMarkAsRead}
        onMarkAllAsRead={handleMarkAllAsRead}
        onNavigateTab={onNavigateTab}
        loading={loading}
      />
    </>
  );
};
