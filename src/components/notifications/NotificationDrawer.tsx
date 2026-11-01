/**
 * SITEPOINT — Notification Center Drawer / Popover
 * Phase: 6 (Persistent Notifications + Global Site Context)
 * 
 * Features:
 * - Tabbed view: "All" / "Unread"
 * - Mark all read action with optimistic badge update
 * - Single notification read transition
 * - Automatic global site context switching on notification click
 * - Safe fallback if user has lost access to target site
 * - Clean relative timestamps & category-based color styling
 */

import React, { useState } from 'react';
import { 
  X, 
  CheckCheck, 
  Bell, 
  Package, 
  Truck, 
  Wrench, 
  CheckSquare, 
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Clock
} from 'lucide-react';
import { AppNotification } from '../../types/notification.ts';
import { useSiteContext } from '../../contexts/SiteContext.tsx';
import { WorkspaceTab } from '../shell/Sidebar.tsx';

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  unreadCount: number;
  onMarkAsRead: (id: string) => Promise<void>;
  onMarkAllAsRead: () => Promise<void>;
  onNavigateTab: (tab: WorkspaceTab, targetRoute?: string) => void;
  loading: boolean;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  unreadCount,
  onMarkAsRead,
  onMarkAllAsRead,
  onNavigateTab,
  loading,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [accessWarning, setAccessWarning] = useState<string | null>(null);
  const { setSelectedSiteId, hasSiteAccess, sites } = useSiteContext();

  if (!isOpen) return null;

  const displayedNotifications = filter === 'unread' 
    ? notifications.filter((n) => !n.isRead) 
    : notifications;

  // Format relative timestamp
  const formatTimeAgo = (dateStr: string) => {
    try {
      const now = new Date();
      const past = new Date(dateStr);
      const diffMs = now.getTime() - past.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      if (diffDays === 1) return 'Yesterday';
      return `${diffDays}d ago`;
    } catch {
      return '';
    }
  };

  // Resolve icon and badge color by notification type
  const getEventBadge = (n: AppNotification) => {
    switch (n.entityType) {
      case 'material_request':
        return {
          icon: <Package className="w-3.5 h-3.5 text-amber-600" />,
          bg: 'bg-amber-50 text-amber-800 border-amber-200',
          label: 'Material Request',
        };
      case 'material_transfer':
        return {
          icon: <Truck className="w-3.5 h-3.5 text-sky-600" />,
          bg: 'bg-sky-50 text-sky-800 border-sky-200',
          label: 'Material Transfer',
        };
      case 'equipment':
        return {
          icon: <Wrench className="w-3.5 h-3.5 text-orange-600" />,
          bg: 'bg-orange-50 text-orange-800 border-orange-200',
          label: 'Equipment',
        };
      case 'task':
        return {
          icon: <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />,
          bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          label: 'Task',
        };
      default:
        return {
          icon: <Bell className="w-3.5 h-3.5 text-slate-600" />,
          bg: 'bg-slate-50 text-slate-800 border-slate-200',
          label: 'Notification',
        };
    }
  };

  // Handle clicking a notification
  const handleNotificationClick = async (n: AppNotification) => {
    setAccessWarning(null);

    // 1. Mark as read if not already read
    if (!n.isRead) {
      await onMarkAsRead(n.id);
    }

    // 2. Switch site context if notification is associated with a site
    if (n.siteId) {
      if (hasSiteAccess(n.siteId)) {
        setSelectedSiteId(n.siteId);
      } else {
        setAccessWarning(
          `You are no longer assigned to site "${n.siteName || n.siteCode || n.siteId}". Viewing company-level context.`
        );
      }
    }

    // 3. Navigate to target workspace tab
    let targetTab: WorkspaceTab = 'tasks';
    if (n.targetRoute?.includes('/materials')) {
      targetTab = 'materials';
    } else if (n.targetRoute?.includes('/resources')) {
      targetTab = 'resources';
    } else if (n.targetRoute?.includes('/sites')) {
      targetTab = 'sites';
    } else if (n.targetRoute?.includes('/tasks')) {
      targetTab = 'tasks';
    }

    onNavigateTab(targetTab, n.targetRoute);
    onClose();
  };

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-2xs z-40 transition-opacity"
        onClick={onClose}
      />

      {/* Slide-out Drawer */}
      <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200 font-sans">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                    {unreadCount}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500">Real-time alerts and activity</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close notification drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Access warning banner if site is no longer accessible */}
        {accessWarning && (
          <div className="p-3 bg-amber-50 border-b border-amber-200 flex items-start space-x-2 text-xs text-amber-800">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1">{accessWarning}</div>
            <button 
              onClick={() => setAccessWarning(null)} 
              className="text-amber-600 hover:text-amber-900 font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Filter controls and Mark All Read */}
        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs bg-white">
          <div className="flex items-center space-x-1 bg-slate-100 p-0.5 rounded-lg">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                filter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                filter === 'unread'
                  ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              onClick={onMarkAllAsRead}
              className="inline-flex items-center space-x-1 text-xs font-semibold text-amber-600 hover:text-amber-700 transition-colors cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
          {loading && (
            <div className="p-6 text-center text-xs text-slate-400">Loading notifications...</div>
          )}

          {!loading && displayedNotifications.length === 0 && (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <Bell className="w-6 h-6 text-slate-300" />
              </div>
              <p className="text-sm font-semibold text-slate-700 mb-1">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-slate-400 max-w-xs">
                {filter === 'unread' 
                  ? 'You are all caught up! New updates will appear here.'
                  : 'When team members submit requests, dispatch shipments, or log events, you will be notified.'}
              </p>
            </div>
          )}

          {!loading && displayedNotifications.map((n) => {
            const badge = getEventBadge(n);
            return (
              <div
                key={n.id}
                onClick={() => handleNotificationClick(n)}
                className={`p-3 rounded-xl transition-all cursor-pointer relative group flex items-start space-x-3 ${
                  n.isRead
                    ? 'hover:bg-slate-50/80 opacity-75 hover:opacity-100'
                    : 'bg-amber-50/30 hover:bg-amber-50/60 border border-amber-100/60 shadow-2xs'
                }`}
              >
                {/* Unread indicator dot */}
                {!n.isRead && (
                  <span className="absolute top-3.5 right-3 w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                )}

                {/* Event Type Icon */}
                <div className="mt-0.5 w-7 h-7 rounded-lg bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center shrink-0">
                  {badge.icon}
                </div>

                <div className="flex-1 min-w-0 pr-3">
                  <div className="flex items-center space-x-2 mb-1">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.bg}`}>
                      {badge.label}
                    </span>
                    {n.siteCode && (
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1 py-0.5 rounded">
                        [{n.siteCode}]
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 flex items-center space-x-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{formatTimeAgo(n.createdAt)}</span>
                    </span>
                  </div>

                  <h4 className={`text-xs leading-snug truncate ${n.isRead ? 'font-semibold text-slate-800' : 'font-bold text-slate-900'}`}>
                    {n.title}
                  </h4>
                  <p className="text-xs text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                    {n.message}
                  </p>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="text-amber-700 font-medium inline-flex items-center space-x-1 group-hover:underline">
                      <span>View details</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>

                    {!n.isRead && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkAsRead(n.id);
                        }}
                        className="text-[10px] text-slate-400 hover:text-slate-700 underline cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 text-center text-[11px] text-slate-400 bg-slate-50/50">
          Notifications are retained securely for your active company.
        </div>
      </div>
    </>
  );
};
