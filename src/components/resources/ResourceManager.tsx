import React, { useState, useEffect } from 'react';
import { Users, Truck, LayoutDashboard, HardHat, RefreshCw, AlertCircle } from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Site } from '../../types/site.ts';
import { PageHeader } from '../shell/PageHeader.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { WorkersAttendanceTab } from './WorkersAttendanceTab.tsx';
import { EquipmentRegisterTab } from './EquipmentRegisterTab.tsx';
import { ResourceOverviewTab } from './ResourceOverviewTab.tsx';
import { useSiteContext } from '../../contexts/SiteContext.tsx';

interface ResourceManagerProps {
  userRole?: UserRole;
  currentUserId?: string;
  initialSiteId?: string | null;
  onNavigateSites?: () => void;
  onNavigateMaterials?: () => void;
}

export type ResourceSubTab = 'attendance' | 'equipment' | 'overview';

export const ResourceManager: React.FC<ResourceManagerProps> = ({
  userRole = 'site_engineer',
  currentUserId,
  initialSiteId,
  onNavigateSites,
  onNavigateMaterials,
}) => {
  const [activeTab, setActiveTab] = useState<ResourceSubTab>('attendance');
  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const { selectedSiteId: globalSiteId } = useSiteContext();

  useEffect(() => {
    if (globalSiteId && globalSiteId !== 'all' && globalSiteId !== selectedSiteId) {
      setSelectedSiteId(globalSiteId);
    }
  }, [globalSiteId, selectedSiteId]);

  const fetchSites = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/sites');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch sites.');

      const activeSites: Site[] = (data.sites || []).filter((s: Site) => s.status === 'active');
      setSites(activeSites);

      if (initialSiteId && activeSites.some((s) => s.id === initialSiteId)) {
        setSelectedSiteId(initialSiteId);
      } else if (activeSites.length > 0 && !selectedSiteId) {
        setSelectedSiteId(activeSites[0].id);
      }
    } catch (err: any) {
      setError(err.message || 'Error loading sites.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSites();
  }, [initialSiteId]);

  const roleTitle = userRole === 'boss'
    ? 'Company Executive'
    : userRole === 'project_manager'
    ? 'Project Manager'
    : 'Site Engineer';

  const roleVariant = userRole === 'boss'
    ? 'amber'
    : userRole === 'project_manager'
    ? 'sky'
    : 'emerald';

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <PageHeader
        title="Workforce, Equipment & Resource Management"
        description="Daily jobsite labor attendance roll-call, craft worker rosters, heavy equipment register, breakdown reports, and cross-site resource visibility."
        badge={
          <Badge variant={roleVariant} size="sm">
            {roleTitle}
          </Badge>
        }
      />

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="flex border-b border-[#8CA98C]/15 gap-1 bg-[#111613] px-3 pt-2.5 rounded-t-xl border-t border-x shadow-xs">
        <button
          onClick={() => setActiveTab('attendance')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
            activeTab === 'attendance'
              ? 'border-[#B08D57] text-[#F5F2EB] bg-[#141C15] rounded-t-md'
              : 'border-transparent text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#141C15]/40 rounded-t-md'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Workers & Daily Attendance</span>
        </button>

        <button
          onClick={() => setActiveTab('equipment')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
            activeTab === 'equipment'
              ? 'border-[#B08D57] text-[#F5F2EB] bg-[#141C15] rounded-t-md'
              : 'border-transparent text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#141C15]/40 rounded-t-md'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Equipment Fleet Register</span>
        </button>

        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
            activeTab === 'overview'
              ? 'border-[#B08D57] text-[#F5F2EB] bg-[#141C15] rounded-t-md'
              : 'border-transparent text-[#8CA98C] hover:text-[#F5F2EB] hover:bg-[#141C15]/40 rounded-t-md'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>Cross-Site Resource Overview</span>
        </button>
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'attendance' && (
          <WorkersAttendanceTab
            userRole={userRole}
            currentUserId={currentUserId}
            sites={sites}
            selectedSiteId={selectedSiteId}
            onSelectSiteId={setSelectedSiteId}
          />
        )}

        {activeTab === 'equipment' && (
          <EquipmentRegisterTab
            userRole={userRole}
            sites={sites}
            selectedSiteId={selectedSiteId}
            onSelectSiteId={setSelectedSiteId}
          />
        )}

        {activeTab === 'overview' && (
          <ResourceOverviewTab
            onSelectSite={(siteId, subTab) => {
              setSelectedSiteId(siteId);
              if (subTab) setActiveTab(subTab);
            }}
            onNavigateMaterials={onNavigateMaterials}
          />
        )}
      </div>
    </div>
  );
};
