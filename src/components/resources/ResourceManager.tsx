import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Truck, 
  LayoutDashboard, 
  HardHat, 
  RefreshCw, 
  AlertCircle,
  Calendar,
  ArrowRightLeft,
  Wrench,
  CheckCircle2
} from 'lucide-react';
import { UserRole } from '../../types/auth.ts';
import { Site } from '../../types/site.ts';
import { PageHeader } from '../shell/PageHeader.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { WorkersAttendanceTab } from './WorkersAttendanceTab.tsx';
import { WorkforceRosterTab } from './WorkforceRosterTab.tsx';
import { EquipmentRegisterTab } from './EquipmentRegisterTab.tsx';
import { EquipmentMovementsTab } from './EquipmentMovementsTab.tsx';
import { EquipmentMaintenanceTab } from './EquipmentMaintenanceTab.tsx';
import { ResourceOverviewTab } from './ResourceOverviewTab.tsx';
import { useSiteContext } from '../../contexts/SiteContext.tsx';
import { getValidAuthToken } from '../../lib/supabase.ts';

interface ResourceManagerProps {
  userRole?: UserRole;
  currentUserId?: string;
  initialSiteId?: string | null;
  initialSubtab?: string;
  onSubtabChange?: (subtab: string) => void;
  onNavigateSites?: () => void;
  onNavigateMaterials?: () => void;
}

export type ResourceSubTab = 'workforce' | 'attendance' | 'equipment' | 'movements' | 'maintenance' | 'overview';

export const ResourceManager: React.FC<ResourceManagerProps> = ({
  userRole = 'site_engineer',
  currentUserId,
  initialSiteId,
  initialSubtab,
  onSubtabChange,
  onNavigateSites,
  onNavigateMaterials,
}) => {
  const [activeTab, setActiveTab] = useState<ResourceSubTab>(() => {
    if (initialSubtab && ['workforce', 'attendance', 'equipment', 'movements', 'maintenance', 'overview'].includes(initialSubtab)) {
      return initialSubtab as ResourceSubTab;
    }
    return 'workforce';
  });

  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const { selectedSiteId: globalSiteId } = useSiteContext();

  useEffect(() => {
    if (initialSubtab && ['workforce', 'attendance', 'equipment', 'movements', 'maintenance', 'overview'].includes(initialSubtab)) {
      setActiveTab(initialSubtab as ResourceSubTab);
    }
  }, [initialSubtab]);

  const handleTabChange = (tab: ResourceSubTab) => {
    setActiveTab(tab);
    if (onSubtabChange) {
      onSubtabChange(tab);
    }
  };

  useEffect(() => {
    if (globalSiteId && globalSiteId !== 'all' && globalSiteId !== selectedSiteId) {
      setSelectedSiteId(globalSiteId);
    }
  }, [globalSiteId, selectedSiteId]);

  const fetchSites = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getValidAuthToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const res = await fetch('/api/sites', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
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
    <div className="space-y-5 font-sans">
      {/* Page Header */}
      <PageHeader
        title="Workforce & Equipment Management"
        description="Daily jobsite labor attendance roll-call, craft worker rosters, heavy equipment register, location transfers, and maintenance logs."
      />

      {error && (
        <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#B91C1C]" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs Navigation in Strict Pastel Palette */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-2 rounded-lg border border-[#EAECEF] shadow-2xs">
        <button
          onClick={() => handleTabChange('workforce')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            activeTab === 'workforce'
              ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
              : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Workforce</span>
        </button>

        <button
          onClick={() => handleTabChange('attendance')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            activeTab === 'attendance'
              ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
              : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Attendance</span>
        </button>

        <button
          onClick={() => handleTabChange('equipment')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            activeTab === 'equipment'
              ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
              : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Equipment</span>
        </button>

        <button
          onClick={() => handleTabChange('movements')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            activeTab === 'movements'
              ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
              : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
          }`}
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>Equipment Movements</span>
        </button>

        <button
          onClick={() => handleTabChange('maintenance')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            activeTab === 'maintenance'
              ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
              : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>Maintenance History</span>
        </button>

        <button
          onClick={() => handleTabChange('overview')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            activeTab === 'overview'
              ? 'bg-[#4F46E5] text-white font-semibold shadow-2xs'
              : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>Resource Overview</span>
        </button>
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'workforce' && (
          <WorkforceRosterTab
            userRole={userRole}
            sites={sites}
            selectedSiteId={selectedSiteId}
            onSelectSiteId={setSelectedSiteId}
          />
        )}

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

        {activeTab === 'movements' && (
          <EquipmentMovementsTab
            userRole={userRole}
            sites={sites}
            selectedSiteId={selectedSiteId}
            onSelectSiteId={setSelectedSiteId}
          />
        )}

        {activeTab === 'maintenance' && (
          <EquipmentMaintenanceTab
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
              if (subTab === 'attendance') handleTabChange('attendance');
              else if (subTab === 'equipment') handleTabChange('equipment');
            }}
            onNavigateMaterials={onNavigateMaterials}
          />
        )}
      </div>
    </div>
  );
};
