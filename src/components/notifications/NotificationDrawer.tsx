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
          icon: <Package className="w-3.5 h-3.5 text-[#D9C7A3]" />,
          bg: 'bg-[#3E5A3F]/50 text-[#D9C7A3] border-[#8CA98C]/30',
          label: 'Material Request',
        };
      case 'material_transfer':
        return {
          icon: <Truck className="w-3.5 h-3.5 text-[#8CA98C]" />,
          bg: 'bg-[#243625] text-[#8CA98C] border-[#8CA98C]/30',
          label: 'Material Transfer',
        };
      case 'equipment':
        return {
          icon: <Wrench className="w-3.5 h-3.5 text-[#B08D57]" />,
          bg: 'bg-[#3B2B1B] text-[#D9C7A3] border-[#B08D57]/30',
          label: 'Equipment',
        };
      case 'attendance':
        return {
          icon: <CheckSquare className="w-3.5 h-3.5 text-[#A3D9A5]" />,
          bg: 'bg-[#3E5A3F]/40 text-[#A3D9A5] border-[#8CA98C]/30',
          label: 'Attendance',
        };
      default:
        return {
          icon: <Bell className="w-3.5 h-3.5 text-[#8CA98C]" />,
          bg: 'bg-[#162017] text-[#C9D6C9] border-[#8CA98C]/20',
          label: 'Update',
        };
    }
  };

  // Handle notification click with auto-switch
  const handleNotificationClick = (n: AppNotification) => {
    if (!n.isRead) {
      onMarkAsRead(n.id);
    }

    if (n.siteId) {
      if (hasSiteAccess(n.siteId)) {
        setSelectedSiteId(n.siteId);
      } else {
        setAccessWarning(
          `You are no longer assigned to site "${n.siteName || n.siteCode || n.siteId}". Viewing company-level context.`
        );
      }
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
        className="fixed inset-0 bg-[#0B0F0D]/75 backdrop-blur-xs z-40 transition-opacity"
        onClick={onClose}
      />

      {/* Slide-out Drawer */}
      <div className="fixed inset-y-0 right-0 w-full max-w-md bg-[#1F2A1F] text-[#F5F2EB] shadow-2xl z-50 flex flex-col border-l border-[#8CA98C]/20 animate-in slide-in-from-right duration-200 font-sans">
        {/* Header */}
        <div className="p-4 border-b border-[#8CA98C]/20 flex items-center justify-between bg-[#182319]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#3E5A3F] border border-[#B08D57]/40 text-[#D9C7A3] flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-[#F5F2EB] text-sm flex items-center space-x-2">
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#B08D57] text-[#0B0F0D] text-[10px] font-bold">
                    {unreadCount}
                  </span>
                )}
              </h3>
              <p className="text-xs text-[#8CA98C]">Real-time field alerts & activity</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#3E5A3F]/50 transition-colors cursor-pointer"
            aria-label="Close notification drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Access warning banner if site is no longer accessible */}
        {accessWarning && (
          <div className="p-3 bg-[#3B281B] border-b border-[#B08D57]/30 flex items-start space-x-2 text-xs text-[#D9C7A3]">
            <AlertTriangle className="w-4 h-4 text-[#B08D57] shrink-0 mt-0.5" />
            <div className="flex-1">{accessWarning}</div>
            <button 
              onClick={() => setAccessWarning(null)} 
              className="text-[#D9C7A3] hover:text-white font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Filter controls and Mark All Read */}
        <div className="px-4 py-2.5 border-b border-[#8CA98C]/20 flex items-center justify-between text-xs bg-[#1A251A]">
          <div className="flex items-center space-x-1 bg-[#151E16] p-0.5 rounded-lg border border-[#8CA98C]/20">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                filter === 'all'
                  ? 'bg-[#3E5A3F] text-[#F5F2EB] shadow-xs font-semibold'
                  : 'text-[#8CA98C] hover:text-[#F5F2EB]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                filter === 'unread'
                  ? 'bg-[#3E5A3F] text-[#F5F2EB] shadow-xs font-semibold'
                  : 'text-[#8CA98C] hover:text-[#F5F2EB]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              onClick={onMarkAllAsRead}
              className="inline-flex items-center space-x-1 text-xs font-semibold text-[#D9C7A3] hover:text-[#B08D57] transition-colors cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#8CA98C]/15 p-2">
          {loading && (
            <div className="p-6 text-center text-xs text-[#8CA98C]">Loading notifications...</div>
          )}

          {!loading && displayedNotifications.length === 0 && (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-[#162017] border border-[#8CA98C]/20 text-[#8CA98C] flex items-center justify-center mb-3">
                <Bell className="w-6 h-6 text-[#8CA98C]" />
              </div>
              <p className="text-sm font-semibold text-[#F5F2EB] mb-1">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-[#8CA98C] max-w-xs">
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
                    ? 'hover:bg-[#162017]/80 opacity-75 hover:opacity-100 border-l-4 border-transparent'
                    : 'bg-[#3E5A3F]/30 hover:bg-[#3E5A3F]/50 border-l-4 border-[#B08D57] shadow-xs'
                }`}
              >
                {/* Unread indicator dot */}
                {!n.isRead && (
                  <span className="absolute top-3.5 right-3 w-2 h-2 rounded-full bg-[#B08D57] animate-pulse" />
                )}

                {/* Event Type Icon */}
                <div className="mt-0.5 w-7 h-7 rounded-lg bg-[#162017] border border-[#8CA98C]/30 shadow-2xs flex items-center justify-center shrink-0">
                  {badge.icon}
                </div>

                <div className="flex-1 min-w-0 pr-3">
                  <div className="flex items-center space-x-2 mb-1">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.bg}`}>
                      {badge.label}
                    </span>
                    {n.siteCode && (
                      <span className="text-[10px] font-mono text-[#D9C7A3] bg-[#162017] border border-[#8CA98C]/20 px-1 py-0.5 rounded">
                        [{n.siteCode}]
                      </span>
                    )}
                    <span className="text-[10px] text-[#8CA98C] flex items-center space-x-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{formatTimeAgo(n.createdAt)}</span>
                    </span>
                  </div>

                  <h4 className={`text-xs leading-snug truncate ${n.isRead ? 'font-semibold text-[#F5F2EB]' : 'font-bold text-[#F5F2EB]'}`}>
                    {n.title}
                  </h4>
                  <p className="text-xs text-[#C9D6C9] line-clamp-2 mt-0.5 leading-relaxed">
                    {n.message}
                  </p>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="text-[#D9C7A3] font-medium inline-flex items-center space-x-1 group-hover:underline">
                      <span>View details</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>

                    {!n.isRead && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkAsRead(n.id);
                        }}
                        className="text-[10px] text-[#8CA98C] hover:text-[#F5F2EB] underline cursor-pointer"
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
        <div className="p-3 border-t border-[#8CA98C]/20 text-center text-[11px] text-[#8CA98C] bg-[#162017]">
          Notifications are retained securely for your active company.
        </div>
      </div>
    </>
  );
};
