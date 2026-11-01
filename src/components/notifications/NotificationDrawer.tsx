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

  if (!isOpen) return null;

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
        return { label: 'Transfer Dispatched', icon: <Truck className="w-3.5 h-3.5 text-[#5D6B6B]" />, bg: 'bg-[#E8F4F4] text-[#5D6B6B] border-[#B0D7D8]' };
      case 'TRANSFER_RECEIVED':
        return { label: 'Transfer Received', icon: <Package className="w-3.5 h-3.5 text-[#5D6B6B]" />, bg: 'bg-[#E8F4F4] text-[#5D6B6B] border-[#B0D7D8]' };
      case 'TRANSFER_CANCELLED':
        return { label: 'Transfer Cancelled', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#C84B31]" />, bg: 'bg-[#FCF1F1] text-[#C84B31] border-[#F7CBCA]' };
      case 'REQUEST_SUBMITTED':
        return { label: 'Material Request', icon: <Package className="w-3.5 h-3.5 text-[#5D6B6B]" />, bg: 'bg-[#E8F4F4] text-[#5D6B6B] border-[#B0D7D8]' };
      case 'REQUEST_APPROVED':
        return { label: 'Request Approved', icon: <CheckSquare className="w-3.5 h-3.5 text-[#5D6B6B]" />, bg: 'bg-[#E8F4F4] text-[#5D6B6B] border-[#B0D7D8]' };
      case 'REQUEST_REJECTED':
        return { label: 'Request Rejected', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#C84B31]" />, bg: 'bg-[#FCF1F1] text-[#C84B31] border-[#F7CBCA]' };
      case 'EQUIPMENT_MAINTENANCE_LOGGED':
        return { label: 'Equipment Maintenance', icon: <Wrench className="w-3.5 h-3.5 text-[#C84B31]" />, bg: 'bg-[#FCF1F1] text-[#C84B31] border-[#F7CBCA]' };
      case 'ATTENDANCE_ANOMALY':
        return { label: 'Attendance Anomaly', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#C84B31]" />, bg: 'bg-[#FCF1F1] text-[#C84B31] border-[#F7CBCA]' };
      default:
        return { label: 'Operational Alert', icon: <Bell className="w-3.5 h-3.5 text-[#5D6B6B]" />, bg: 'bg-[#F1F7F7] text-[#5D6B6B] border-[#D5E5E5]' };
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
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-40 transition-opacity"
        onClick={onClose}
      />

      {/* Slide-out Drawer */}
      <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white text-[#2C3636] shadow-2xl z-50 flex flex-col border-l border-[#D5E5E5] animate-in slide-in-from-right duration-200 font-sans">
        {/* Header */}
        <div className="p-4 border-b border-[#D5E5E5] flex items-center justify-between bg-white">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] text-[#5D6B6B] flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-[#2C3636] text-sm flex items-center space-x-2">
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#F7CBCA] text-[#2C3636] text-[10px] font-bold">
                    {unreadCount}
                  </span>
                )}
              </h3>
              <p className="text-xs text-[#5D6B6B]">Real-time field alerts & activity</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7] transition-colors cursor-pointer"
            aria-label="Close notification drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Access warning banner if site is no longer accessible */}
        {accessWarning && (
          <div className="p-3 bg-[#FCF1F1] border-b border-[#F7CBCA] flex items-start space-x-2 text-xs text-[#C84B31]">
            <AlertTriangle className="w-4 h-4 text-[#C84B31] shrink-0 mt-0.5" />
            <div className="flex-1">{accessWarning}</div>
            <button 
              onClick={() => setAccessWarning(null)} 
              className="text-[#C84B31] hover:text-[#2C3636] font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Filter controls and Mark All Read */}
        <div className="px-4 py-2.5 border-b border-[#D5E5E5] flex items-center justify-between text-xs bg-[#FAFCFC]">
          <div className="flex items-center space-x-1 bg-[#F1F7F7] p-0.5 rounded-lg border border-[#D5E5E5]">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                filter === 'all'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-semibold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                filter === 'unread'
                  ? 'bg-white text-[#2C3636] shadow-2xs font-semibold'
                  : 'text-[#5D6B6B] hover:text-[#2C3636]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              onClick={onMarkAllAsRead}
              className="inline-flex items-center space-x-1 text-xs font-semibold text-[#5D6B6B] hover:text-[#2C3636] transition-colors cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#E5EDED] p-2">
          {loading && (
            <div className="p-6 text-center text-xs text-[#5D6B6B]">Loading notifications...</div>
          )}

          {!loading && displayedNotifications.length === 0 && (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-[#F1F7F7] border border-[#D5E5E5] text-[#5D6B6B] flex items-center justify-center mb-3">
                <Bell className="w-6 h-6 text-[#5D6B6B]" />
              </div>
              <p className="text-sm font-semibold text-[#2C3636] mb-1">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-[#5D6B6B] max-w-xs">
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
                    ? 'hover:bg-[#F1F7F7]/60 opacity-80 hover:opacity-100 border-l-4 border-transparent'
                    : 'bg-[#FDF6F6] hover:bg-[#FCEEEE] border-l-4 border-[#F7CBCA] shadow-2xs'
                }`}
              >
                {/* Unread indicator dot */}
                {!n.isRead && (
                  <span className="absolute top-3.5 right-3 w-2 h-2 rounded-full bg-[#C84B31]" />
                )}

                {/* Event Type Icon */}
                <div className="mt-0.5 w-7 h-7 rounded-lg bg-white border border-[#D5E5E5] shadow-2xs flex items-center justify-center shrink-0">
                  {badge.icon}
                </div>

                <div className="flex-1 min-w-0 pr-3">
                  <div className="flex items-center space-x-2 mb-1">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.bg}`}>
                      {badge.label}
                    </span>
                    {n.siteCode && (
                      <span className="text-[10px] font-mono text-[#5D6B6B] bg-[#F1F7F7] border border-[#D5E5E5] px-1 py-0.5 rounded">
                        [{n.siteCode}]
                      </span>
                    )}
                    <span className="text-[10px] text-[#5D6B6B] flex items-center space-x-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{formatTimeAgo(n.createdAt)}</span>
                    </span>
                  </div>

                  <h4 className={`text-xs leading-snug truncate ${n.isRead ? 'font-semibold text-[#2C3636]' : 'font-bold text-[#2C3636]'}`}>
                    {n.title}
                  </h4>
                  <p className="text-xs text-[#5D6B6B] line-clamp-2 mt-0.5 leading-relaxed">
                    {n.message}
                  </p>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="text-[#5D6B6B] font-medium inline-flex items-center space-x-1 group-hover:underline">
                      <span>View details</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>

                    {!n.isRead && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkAsRead(n.id);
                        }}
                        className="text-[10px] text-[#5D6B6B] hover:text-[#2C3636] underline cursor-pointer"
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
        <div className="p-3 border-t border-[#D5E5E5] text-center text-[11px] text-[#5D6B6B] bg-[#FAFCFC]">
          Notifications are retained securely for your active company.
        </div>
      </div>
    </>
  );
};
