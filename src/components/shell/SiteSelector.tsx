/**
 * SITEPOINT — Global Construction Site Selector Component
 * Reference: Modern Enterprise SaaS light theme
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
      <div className="h-8 w-36 bg-[#EAECEF] rounded-lg animate-pulse hidden sm:block" />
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
        className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#F6F7F9] text-[#111827] text-xs font-medium transition-all active:scale-[0.98] hover:border-[#E5E7EB] cursor-pointer max-w-[200px] sm:max-w-[280px]"
        title="Switch construction site context"
      >
        <div className="w-5 h-5 rounded-md bg-[#F3F4F6] border border-[#EAECEF] text-[#6B7280] flex items-center justify-center shrink-0">
          {isAllSites ? <Globe className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
        </div>

        <div className="flex items-center space-x-1.5 truncate text-left min-w-0">
          {isAllSites ? (
            <span className="font-semibold text-[#111827] truncate">All Sites</span>
          ) : (
            <>
              <span className="font-mono text-[10px] font-semibold text-[#6B7280] bg-[#F3F4F6] px-1.5 py-0.5 rounded border border-[#EAECEF] shrink-0">
                {selectedSite?.code || 'SITE'}
              </span>
              <span className="font-medium text-[#111827] truncate">
                {selectedSite?.name || 'Selected Site'}
              </span>
            </>
          )}
        </div>

        <ChevronDown className={`w-3.5 h-3.5 text-[#6B7280] shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 mt-1.5 w-72 max-w-[90vw] bg-white border border-[#EAECEF] rounded-lg shadow-lg z-50 py-1 overflow-hidden text-[#111827] origin-top-left"
          >
          <div className="px-3 py-1.5 border-b border-[#EAECEF] text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
            Active Site Context
          </div>

          <div className="max-h-64 overflow-y-auto py-1 divide-y divide-[#F3F4F6]">
            {/* Boss: "All Sites" option */}
            {userRole === 'boss' && (
              <button
                type="button"
                data-solid-active={isAllSites ? 'true' : 'false'}
                onClick={() => {
                  setSelectedSiteId('all');
                  setIsOpen(false);
                }}
                className={`sp-no-hover sp-nav-pill w-full flex items-center justify-between px-3 py-2 rounded-md text-xs cursor-pointer text-left ${
                  isAllSites
                    ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#EA580C] dark:text-[#FB923C] font-semibold border border-[#FED7AA] dark:border-[#F97316]/50'
                    : 'text-[#6B7280]'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <Globe className="w-3.5 h-3.5" />
                  <span>All Sites (Portfolio View)</span>
                </div>
                {isAllSites && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            )}

            {sites.map((site) => {
              const isSelected = selectedSiteId === site.id;
              return (
                <button
                  key={site.id}
                  type="button"
                  data-solid-active={isSelected ? 'true' : 'false'}
                  onClick={() => {
                    setSelectedSiteId(site.id);
                    setIsOpen(false);
                  }}
                  className={`sp-no-hover sp-nav-pill w-full flex items-center justify-between px-3 py-2 rounded-md text-xs cursor-pointer text-left ${
                    isSelected
                      ? 'bg-[#FFF7ED] dark:bg-[#F97316]/18 text-[#111827] dark:text-[#F4F4F5] font-bold border border-[#FED7AA] dark:border-[#F97316]/50'
                      : 'text-[#6B7280]'
                  }`}
                >
                  <div className="flex flex-col min-w-0 pr-2">
                    <div className="flex items-center space-x-1.5">
                      <span className="font-mono text-[10px] font-bold px-1 rounded bg-[#F6F7F9] border border-[#EAECEF] text-[#6B7280]">
                        {site.code}
                      </span>
                      <span className="font-semibold truncate">{site.name}</span>
                    </div>
                    {site.location && (
                      <span className="text-[10px] text-[#6B7280]/80 truncate mt-0.5">
                        {site.location}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#EA580C] dark:text-[#FB923C] shrink-0" />}
                </button>
              );
            })}
          </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
