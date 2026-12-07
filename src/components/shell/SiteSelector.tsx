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
      <div className="h-8 w-36 bg-[#E2E8F0] rounded-lg animate-pulse hidden sm:block" />
    );
  }

  // Handle PM / SE with no assigned sites
  if (userRole !== 'boss' && sites.length === 0) {
    return (
      <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium">
        <AlertCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
        <span className="hidden sm:inline">No Assigned Sites</span>
        <span className="sm:hidden">Unassigned</span>
      </div>
    );
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-xs font-medium transition-colors hover:border-[#CBD5E1] cursor-pointer max-w-[200px] sm:max-w-[280px]"
        title="Switch construction site context"
      >
        <div className="w-5 h-5 rounded-md bg-[#F1F5F9] border border-[#E2E8F0] text-[#475569] flex items-center justify-center shrink-0">
          {isAllSites ? <Globe className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
        </div>

        <div className="flex items-center space-x-1.5 truncate text-left min-w-0">
          {isAllSites ? (
            <span className="font-semibold text-[#0F172A] truncate">All Sites</span>
          ) : (
            <>
              <span className="font-mono text-[10px] font-semibold text-[#475569] bg-[#F1F5F9] px-1.5 py-0.5 rounded border border-[#E2E8F0] shrink-0">
                {selectedSite?.code || 'SITE'}
              </span>
              <span className="font-medium text-[#0F172A] truncate">
                {selectedSite?.name || 'Selected Site'}
              </span>
            </>
          )}
        </div>

        <ChevronDown className={`w-3.5 h-3.5 text-[#64748B] shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-72 max-w-[90vw] bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-50 py-1 overflow-hidden text-[#0F172A]">
          <div className="px-3 py-1.5 border-b border-[#E2E8F0] text-[10px] font-semibold tracking-wider text-[#64748B] uppercase">
            Active Site Context
          </div>

          <div className="max-h-64 overflow-y-auto py-1 divide-y divide-[#F1F5F9]">
            {/* Boss: "All Sites" option */}
            {userRole === 'boss' && (
              <button
                onClick={() => {
                  setSelectedSiteId('all');
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors cursor-pointer text-left ${
                  isAllSites
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold'
                    : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <Globe className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>All Sites (Portfolio View)</span>
                </div>
                {isAllSites && <Check className="w-3.5 h-3.5 text-[#475569]" />}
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
                      ? 'bg-[#EFF6FF] text-[#0F172A] font-bold'
                      : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  <div className="flex flex-col min-w-0 pr-2">
                    <div className="flex items-center space-x-1.5">
                      <span className="font-mono text-[10px] font-bold px-1 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
                        {site.code}
                      </span>
                      <span className="font-semibold truncate">{site.name}</span>
                    </div>
                    {site.location && (
                      <span className="text-[10px] text-[#475569]/80 truncate mt-0.5">
                        {site.location}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#475569] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
