import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
  const { setSelectedSiteId, hasSiteAccess } = useSiteContext();

  const displayedNotifications = filter === 'unread' 
    ? notifications.filter((n) => !n.isRead) 
    : notifications;

  // Format relative timestamp
  const formatTimeAgo = (dateStr: string) => {
    try {
      const diffMs = Date.now() - new Date(dateStr).getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return 'Recently';
    }
  };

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

  const handleNotificationClick = async (n: AppNotification) => {
    if (!n.isRead) {
      await onMarkAsRead(n.id);
    }

    if (n.siteId) {
      if (!hasSiteAccess(n.siteId)) {
        setAccessWarning('You do not currently have access to this construction site.');
        return;
      }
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
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-40"
            onClick={onClose}
          />

          {/* Slide-out Drawer */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-y-0 right-0 w-full max-w-md bg-white text-[#111827] shadow-2xl z-50 flex flex-col border-l border-[#EAECEF] font-sans"
          >
        {/* Header */}
        <div className="p-4 border-b border-[#EAECEF] flex items-center justify-between bg-white">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#6B7280] flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-[#111827] text-sm flex items-center space-x-2">
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#FECACA] text-[#111827] text-[10px] font-bold">
                    {unreadCount}
                  </span>
                )}
              </h3>
              <p className="text-xs text-[#6B7280]">Real-time field alerts & activity</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] transition-colors cursor-pointer"
            aria-label="Close notification drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Access warning banner if site is no longer accessible */}
        {accessWarning && (
          <div className="p-3 bg-[#FEF2F2] border-b border-[#FECACA] flex items-start space-x-2 text-xs text-[#B91C1C]">
            <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
            <div className="flex-1">{accessWarning}</div>
            <button 
              onClick={() => setAccessWarning(null)} 
              className="text-[#B91C1C] hover:text-[#111827] font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Filter controls and Mark All Read */}
        <div className="px-4 py-2.5 border-b border-[#EAECEF] flex items-center justify-between text-xs bg-[#F6F7F9]">
          <div className="flex items-center space-x-1 bg-[#F6F7F9] p-0.5 rounded-lg border border-[#EAECEF]">
            <button
              type="button"
              data-solid-active={filter === 'all' ? 'true' : 'false'}
              onClick={() => setFilter('all')}
              className={`sp-no-hover sp-nav-pill px-3 py-1 rounded-md font-medium cursor-pointer ${
                filter === 'all'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50 font-semibold'
                  : 'text-[#6B7280]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              data-solid-active={filter === 'unread' ? 'true' : 'false'}
              onClick={() => setFilter('unread')}
              className={`sp-no-hover sp-nav-pill px-3 py-1 rounded-md font-medium cursor-pointer ${
                filter === 'unread'
                  ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] border border-[#FED7AA] dark:border-[#F97316]/50 font-semibold'
                  : 'text-[#6B7280]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              onClick={onMarkAllAsRead}
              className="inline-flex items-center space-x-1 text-xs font-semibold text-[#6B7280] hover:text-[#111827] transition-colors cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#EAECEF] p-2">
          {loading && (
            <div className="p-6 text-center text-xs text-[#6B7280]">Loading notifications...</div>
          )}

          {!loading && displayedNotifications.length === 0 && (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280] flex items-center justify-center mb-3">
                <Bell className="w-6 h-6 text-[#6B7280]" />
              </div>
              <p className="text-sm font-semibold text-[#111827] mb-1">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-[#6B7280] max-w-xs">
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
                className={`p-3 rounded-lg transition-all cursor-pointer relative group flex items-start space-x-3 ${
                  n.isRead
                    ? 'hover:bg-[#F6F7F9]/60 opacity-80 hover:opacity-100 border-l-4 border-transparent'
                    : 'bg-[#FDF6F6] hover:bg-[#FCEEEE] border-l-4 border-[#FECACA] shadow-2xs'
                }`}
              >
                {/* Unread indicator dot */}
                {!n.isRead && (
                  <span className="absolute top-3.5 right-3 w-2 h-2 rounded-full bg-[#B91C1C]" />
                )}

                {/* Event Type Icon */}
                <div className="mt-0.5 w-7 h-7 rounded-lg bg-white border border-[#EAECEF] shadow-2xs flex items-center justify-center shrink-0">
                  {badge.icon}
                </div>

                <div className="flex-1 min-w-0 pr-3">
                  <div className="flex items-center space-x-2 mb-1">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.bg}`}>
                      {badge.label}
                    </span>
                    {n.siteCode && (
                      <span className="text-[10px] font-mono text-[#6B7280] bg-[#F6F7F9] border border-[#EAECEF] px-1 py-0.5 rounded">
                        [{n.siteCode}]
                      </span>
                    )}
                    <span className="text-[10px] text-[#6B7280] flex items-center space-x-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{formatTimeAgo(n.createdAt)}</span>
                    </span>
                  </div>

                  <h4 className={`text-xs leading-snug truncate ${n.isRead ? 'font-semibold text-[#111827]' : 'font-bold text-[#111827]'}`}>
                    {n.title}
                  </h4>
                  <p className="text-xs text-[#6B7280] line-clamp-2 mt-0.5 leading-relaxed">
                    {n.message}
                  </p>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="text-[#6B7280] font-medium inline-flex items-center space-x-1 group-hover:underline">
                      <span>View details</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>

                    {!n.isRead && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkAsRead(n.id);
                        }}
                        className="text-[10px] text-[#6B7280] hover:text-[#111827] underline cursor-pointer"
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
        <div className="p-3 border-t border-[#EAECEF] text-center text-[11px] text-[#6B7280] bg-[#F6F7F9]">
          Notifications are retained securely for your active company.
        </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
