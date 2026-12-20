import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  Bell, 
  CheckCheck, 
  CheckCircle2, 
  Clock, 
  Filter, 
  Search, 
  Truck, 
  Package, 
  AlertTriangle, 
  Wrench, 
  CheckSquare, 
  ArrowRight,
  ShieldAlert,
  Building2,
  RefreshCw
} from 'lucide-react';
import { AppNotification } from '../../types/notification.ts';
import { getValidAuthToken } from '../../lib/supabase.ts';
import { useSiteContext } from '../../contexts/SiteContext.tsx';
import { WorkspaceTab } from '../shell/Sidebar.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';

interface NotificationsManagerProps {
  onNavigateTab: (tab: WorkspaceTab, targetRoute?: string) => void;
}

export const NotificationsManager: React.FC<NotificationsManagerProps> = ({ onNavigateTab }) => {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'critical'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const { setSelectedSiteId, hasSiteAccess } = useSiteContext();

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const token = await getValidAuthToken();
      if (!token) return;

      const res = await fetch('/api/notifications?limit=50', {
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
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.isRead).length;
  }, [notifications]);

  const handleMarkAsRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );

    try {
      const token = await getValidAuthToken();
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

    try {
      const token = await getValidAuthToken();
      if (!token) return;

      await fetch('/api/notifications/mark-all-read', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.warn('[SITEPOINT_NOTIFICATION] Failed to mark all read:', err);
    }
  };

  const handleNotificationClick = async (n: AppNotification) => {
    if (!n.isRead) {
      await handleMarkAsRead(n.id);
    }

    if (n.siteId && hasSiteAccess(n.siteId)) {
      setSelectedSiteId(n.siteId);
    }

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
  };

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread' && n.isRead) return false;
      if (filter === 'critical') {
        const isCrit = n.eventType.includes('CANCEL') || n.eventType.includes('ANOMALY') || n.eventType.includes('REJECT');
        if (!isCrit) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q);
      }
      return true;
    });
  }, [notifications, filter, searchQuery]);

  const getEventBadge = (n: AppNotification) => {
    switch (n.eventType) {
      case 'TRANSFER_DISPATCHED':
        return { label: 'Transfer Dispatched', icon: <Truck className="w-3.5 h-3.5 text-[#6B7280]" />, bg: 'bg-[#FFF7ED] text-[#6B7280] border-[#F97316]' };
      case 'TRANSFER_RECEIVED':
        return { label: 'Transfer Received', icon: <Package className="w-3.5 h-3.5 text-[#6B7280]" />, bg: 'bg-[#FFF7ED] text-[#6B7280] border-[#F97316]' };
      case 'TRANSFER_CANCELLED':
        return { label: 'Transfer Cancelled', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#B91C1C]" />, bg: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' };
      case 'REQUEST_SUBMITTED':
        return { label: 'Material Request', icon: <Package className="w-3.5 h-3.5 text-[#6B7280]" />, bg: 'bg-[#FFF7ED] text-[#6B7280] border-[#F97316]' };
      case 'REQUEST_APPROVED':
        return { label: 'Request Approved', icon: <CheckSquare className="w-3.5 h-3.5 text-[#6B7280]" />, bg: 'bg-[#FFF7ED] text-[#6B7280] border-[#F97316]' };
      case 'REQUEST_REJECTED':
        return { label: 'Request Rejected', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#B91C1C]" />, bg: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' };
      case 'EQUIPMENT_MAINTENANCE_LOGGED':
        return { label: 'Equipment Maintenance', icon: <Wrench className="w-3.5 h-3.5 text-[#B91C1C]" />, bg: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' };
      case 'ATTENDANCE_ANOMALY':
        return { label: 'Attendance Anomaly', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#B91C1C]" />, bg: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' };
      default:
        return { label: 'Operational Alert', icon: <Bell className="w-3.5 h-3.5 text-[#6B7280]" />, bg: 'bg-[#F6F7F9] text-[#6B7280] border-[#EAECEF]' };
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tabular-nums text-[#111827] tracking-tight flex items-center space-x-2.5">
            <span>Notifications & Activity Center</span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#FECACA] text-[#111827] text-xs font-bold">
                {unreadCount} unread
              </span>
            )}
          </h1>
          <p className="text-xs sm:text-sm text-[#6B7280] mt-1 font-medium">
            Real-time audit alerts, cross-site transfer dispatches, approvals, and crew activity across your company.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {unreadCount > 0 && (
            <Button
              onClick={handleMarkAllAsRead}
              variant="outline"
              className="text-xs font-bold text-[#6B7280] hover:text-[#111827] border-[#EAECEF] bg-white cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 mr-1" />
              <span>Mark All as Read</span>
            </Button>
          )}

          <Button
            onClick={fetchNotifications}
            variant="outline"
            className="p-2 border-[#EAECEF] bg-white text-[#6B7280] hover:text-[#111827] cursor-pointer"
            title="Refresh notifications"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-lg bg-white border border-[#EAECEF] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-2 flex-1 min-w-0">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notifications by title or message..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-[#111827] placeholder-[#6B7280] focus:outline-none focus:border-[#6B7280]"
            />
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <div className="flex items-center space-x-1 bg-[#F6F7F9] p-0.5 rounded-lg border border-[#EAECEF] text-xs">
            <button
              type="button"
              data-solid-active={filter === 'all' ? 'true' : 'false'}
              onClick={() => setFilter('all')}
              className={`sp-no-hover sp-nav-pill px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                filter === 'all'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50 font-bold'
                  : 'text-[#6B7280]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              data-solid-active={filter === 'unread' ? 'true' : 'false'}
              onClick={() => setFilter('unread')}
              className={`sp-no-hover sp-nav-pill px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                filter === 'unread'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50 font-bold'
                  : 'text-[#6B7280]'
              }`}
            >
              Unread ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('critical')}
              className={`sp-btn-danger px-3 py-1.5 rounded-lg font-medium border border-transparent transition-all cursor-pointer ${
                filter === 'critical'
                  ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] font-bold'
                  : 'text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2]'
              }`}
            >
              Critical
            </button>
          </div>
        </div>
      </div>

      {/* Notification Cards List */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-12 text-center text-xs text-[#6B7280]">
            Loading notifications...
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="p-12 rounded-lg bg-white border border-[#EAECEF] text-center">
            <div className="w-12 h-12 rounded-full bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] flex items-center justify-center mx-auto mb-3">
              <Bell className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#111827]">
              {filter === 'unread' ? 'All caught up' : 'No notifications'}
            </h3>
            <p className="text-xs text-[#6B7280] max-w-sm mx-auto mt-1">
              {filter === 'unread'
                ? 'You have reviewed all outstanding notifications.'
                : 'Activity and audit logs will automatically populate here as crew members perform actions.'}
            </p>
          </div>
        ) : (
          filteredNotifications.map((n) => {
            const badge = getEventBadge(n);
            return (
              <div
                key={n.id}
                onClick={() => handleNotificationClick(n)}
                className={`p-4 rounded-lg bg-white border transition-all cursor-pointer flex items-start space-x-3.5 shadow-2xs group ${
                  n.isRead
                    ? 'border-[#EAECEF] opacity-80 hover:opacity-100 hover:border-[#F97316]'
                    : 'border-[#FECACA] bg-[#FDF6F6] hover:bg-[#FCEEEE] shadow-xs'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-white border border-[#EAECEF] shadow-2xs flex items-center justify-center shrink-0 mt-0.5">
                  {badge.icon}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.bg}`}>
                      {badge.label}
                    </span>
                    {n.siteCode && (
                      <span className="text-[10px] font-mono text-[#6B7280] bg-[#F6F7F9] border border-[#EAECEF] px-1.5 py-0.5 rounded">
                        [{n.siteCode}]
                      </span>
                    )}
                    <span className="text-[10px] text-[#6B7280] flex items-center space-x-1 ml-auto">
                      <Clock className="w-3 h-3 text-[#6B7280]" />
                      <span>{new Date(n.createdAt).toLocaleDateString()} at {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </span>
                  </div>

                  <h3 className={`text-xs sm:text-sm leading-snug ${n.isRead ? 'font-semibold text-[#111827]' : 'font-extrabold text-[#111827]'}`}>
                    {n.title}
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                    {n.message}
                  </p>

                  <div className="mt-2.5 flex items-center justify-between text-xs">
                    <span className="text-[#6B7280] font-semibold inline-flex items-center space-x-1 group-hover:underline">
                      <span>View related record</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </span>

                    {!n.isRead && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMarkAsRead(n.id);
                        }}
                        className="text-[11px] font-medium text-[#6B7280] hover:text-[#111827] underline cursor-pointer"
                      >
                        Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
