/**
 * SITEPOINT — Global Construction Site Selector Component
 * Reference: Modern Enterprise SaaS light theme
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
      <div className="h-8 w-36 bg-[#E5EDED] rounded-xl animate-pulse hidden sm:block" />
    );
  }

  // Handle PM / SE with no assigned sites
  if (userRole !== 'boss' && sites.length === 0) {
    return (
      <div className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs font-medium">
        <AlertCircle className="w-3.5 h-3.5 text-[#E07A5F] shrink-0" />
        <span className="hidden sm:inline">No Assigned Sites</span>
        <span className="sm:hidden">Unassigned</span>
      </div>
    );
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center space-x-2 px-3 py-1.5 rounded-xl border border-[#D5E5E5] bg-white hover:bg-[#F1F7F7] text-[#2C3636] text-xs font-semibold transition-all shadow-2xs hover:border-[#B0D7D8] cursor-pointer max-w-[200px] sm:max-w-[280px]"
        title="Switch construction site context"
      >
        <div className="w-5 h-5 rounded-lg bg-[#E8F4F4] border border-[#B0D7D8] text-[#5D6B6B] flex items-center justify-center shrink-0">
          {isAllSites ? <Globe className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
        </div>

        <div className="flex items-center space-x-1.5 truncate text-left min-w-0">
          {isAllSites ? (
            <span className="font-bold text-[#2C3636] truncate">All Sites</span>
          ) : (
            <>
              <span className="font-mono text-[10px] font-bold text-[#5D6B6B] bg-[#F1F7F7] px-1.5 py-0.5 rounded-md border border-[#D5E5E5] shrink-0">
                {selectedSite?.code || 'SITE'}
              </span>
              <span className="font-semibold text-[#2C3636] truncate">
                {selectedSite?.name || 'Selected Site'}
              </span>
            </>
          )}
        </div>

        <ChevronDown className={`w-3.5 h-3.5 text-[#5D6B6B] shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-72 max-w-[90vw] bg-white border border-[#D5E5E5] rounded-2xl shadow-lg z-50 py-1.5 overflow-hidden animate-in fade-in slide-in-from-top-1 text-[#2C3636]">
          <div className="px-3.5 py-2 border-b border-[#E5EDED] text-[10px] font-bold tracking-wider text-[#5D6B6B] uppercase">
            Active Site Context
          </div>

          <div className="max-h-64 overflow-y-auto py-1 divide-y divide-[#E5EDED]">
            {/* Boss: "All Sites" option */}
            {userRole === 'boss' && (
              <button
                onClick={() => {
                  setSelectedSiteId('all');
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2 text-xs transition-colors cursor-pointer text-left ${
                  isAllSites
                    ? 'bg-[#E8F4F4] text-[#2C3636] font-bold'
                    : 'text-[#5D6B6B] hover:bg-[#F1F7F7] hover:text-[#2C3636]'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <Globe className="w-3.5 h-3.5 text-[#5D6B6B]" />
                  <span>All Sites (Portfolio View)</span>
                </div>
                {isAllSites && <Check className="w-3.5 h-3.5 text-[#5D6B6B]" />}
              </button>
            )}

            {sites.map((site) => {
              const isSelected = selectedSiteId === site.id;
              return (
                <button
                  key={site.id}
                  onClick={() => {
                    setSelectedSiteId(site.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2 text-xs transition-colors cursor-pointer text-left ${
                    isSelected
                      ? 'bg-[#E8F4F4] text-[#2C3636] font-bold'
                      : 'text-[#5D6B6B] hover:bg-[#F1F7F7] hover:text-[#2C3636]'
                  }`}
                >
                  <div className="flex flex-col min-w-0 pr-2">
                    <div className="flex items-center space-x-1.5">
                      <span className="font-mono text-[10px] font-bold px-1 rounded bg-[#F1F7F7] border border-[#D5E5E5] text-[#5D6B6B]">
                        {site.code}
                      </span>
                      <span className="font-semibold truncate">{site.name}</span>
                    </div>
                    {site.location && (
                      <span className="text-[10px] text-[#5D6B6B]/80 truncate mt-0.5">
                        {site.location}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#5D6B6B] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
