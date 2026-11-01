/**
 * SITEPOINT — Global Construction Site Selector Component
 * Phase: 6 (Persistent Notifications + Global Site Context)
 * 
 * Provides responsive, role-aware site switcher mounted in TopBar:
 * - Boss: "All Sites (Company-wide)" option + list of active construction sites.
 * - PM / SE: Assigned active sites list only.
 * - Unassigned state: Informative badge with guidance.
 */

import React, { useState, useRef, useEffect } from 'react';
import { Building2, ChevronDown, Check, Globe, AlertCircle } from 'lucide-react';
import { useSiteContext } from '../../contexts/SiteContext.tsx';
import { UserRole } from '../../types/auth.ts';

interface SiteSelectorProps {
  userRole?: UserRole;
}

export const SiteSelector: React.FC<SiteSelectorProps> = ({ userRole }) => {
  const { selectedSiteId, selectedSite, setSelectedSiteId, sites, loading, isAllSites } = useSiteContext();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (loading) {
    return (
      <div className="h-8 w-36 bg-slate-100 rounded-lg animate-pulse hidden sm:block" />
    );
  }

  // Handle PM / SE with no assigned sites
  if (userRole !== 'boss' && sites.length === 0) {
    return (
      <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        <span className="hidden sm:inline">No Assigned Sites</span>
        <span className="sm:hidden">Unassigned</span>
      </div>
    );
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/80 hover:bg-slate-100/90 text-slate-800 text-xs font-medium transition-all shadow-2xs hover:border-slate-300 cursor-pointer max-w-[200px] sm:max-w-[280px]"
        title="Switch construction site context"
      >
        <div className="w-5 h-5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center shrink-0">
          {isAllSites ? <Globe className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
        </div>

        <div className="flex items-center space-x-1.5 truncate text-left min-w-0">
          {isAllSites ? (
            <span className="font-semibold text-slate-900 truncate">All Sites</span>
          ) : (
            <>
              <span className="font-mono text-[10px] font-bold text-amber-700 bg-amber-100/80 px-1 py-0.5 rounded shrink-0">
                {selectedSite?.code || 'SITE'}
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {selectedSite?.name || 'Selected Site'}
              </span>
            </>
          )}
        </div>

        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 sm:right-0 sm:left-auto mt-1.5 w-72 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-xl z-50 py-1.5 overflow-hidden animate-in fade-in slide-in-from-top-1">
          <div className="px-3 py-1.5 border-b border-slate-100 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Active Site Context
          </div>

          <div className="max-h-64 overflow-y-auto py-1 divide-y divide-slate-50">
            {/* Boss: "All Sites" option */}
            {userRole === 'boss' && (
              <button
                onClick={() => {
                  setSelectedSiteId('all');
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors cursor-pointer text-left ${
                  isAllSites
                    ? 'bg-amber-50/70 text-amber-950 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center space-x-2.5 truncate">
                  <div className="w-6 h-6 rounded-md bg-amber-500/10 text-amber-700 flex items-center justify-center shrink-0">
                    <Globe className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="font-medium text-slate-900">All Sites</div>
                    <div className="text-[10px] text-slate-500">Company-wide view</div>
                  </div>
                </div>
                {isAllSites && <Check className="w-4 h-4 text-amber-600 shrink-0 ml-2" />}
              </button>
            )}

            {/* List of active sites */}
            {sites.map((site) => {
              const isSelected = selectedSiteId === site.id;
              return (
                <button
                  key={site.id}
                  onClick={() => {
                    setSelectedSiteId(site.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors cursor-pointer text-left ${
                    isSelected
                      ? 'bg-amber-50/70 text-amber-950 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 truncate">
                    <div className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 font-mono text-[10px] font-bold">
                      {site.code.slice(0, 3)}
                    </div>
                    <div className="truncate">
                      <div className="font-medium text-slate-900 truncate">{site.name}</div>
                      <div className="text-[10px] text-slate-500 font-mono flex items-center space-x-1.5">
                        <span>[{site.code}]</span>
                        {site.location && <span>• {site.location}</span>}
                      </div>
                    </div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-amber-600 shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
