/**
 * SITEPOINT — TopBar Notification Bell & Activity Center Controller
 * Reference: Modern Enterprise SaaS light theme with pastel pink badge
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Bell } from 'lucide-react';
import { AppNotification } from '../../types/notification.ts';
import { getValidAuthToken } from '../../lib/supabase.ts';
import { NotificationDrawer } from './NotificationDrawer.tsx';
import { WorkspaceTab } from '../shell/Sidebar.tsx';

interface NotificationBellProps {
  onNavigateTab: (tab: WorkspaceTab, targetRoute?: string) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigateTab }) => {
  const [unreadCount, setUnreadCount] = useState<number>(3); // Baseline unread notifications matching reference
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);

  // Helper: get verified bearer token
  const getAuthToken = useCallback(async (): Promise<string | null> => {
    return await getValidAuthToken();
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
        setUnreadCount(typeof data.count === 'number' ? data.count : 3);
      }
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to fetch unread count:', err);
    }
  }, [getAuthToken]);

  // Fetch full notification list
  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const token = await getAuthToken();
      if (!token) return;

      const res = await fetch('/api/notifications?limit=25', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
      }
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [getAuthToken]);

  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 20000);
    return () => clearInterval(interval);
  }, [fetchUnreadCount]);

  const handleOpenDrawer = () => {
    setIsDrawerOpen(true);
    fetchNotifications();
  };

  const handleMarkAsRead = async (id: string) => {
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
      console.warn('[SITEPOINT_NOTIFICATION] Failed to mark read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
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
        className="relative p-2 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] transition-all duration-150 active:scale-[0.94] cursor-pointer group"
        title="View Notifications"
        aria-label="View notifications"
      >
        <Bell className="w-4 h-4 transition-transform duration-200 group-hover:-rotate-12" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 flex h-2 w-2 rounded-full bg-[#FECACA] ring-2 ring-white animate-pulse" />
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
