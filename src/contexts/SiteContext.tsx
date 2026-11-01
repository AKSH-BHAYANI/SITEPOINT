/**
 * SITEPOINT — Global Construction Site Context
 * Phase: 6 (Persistent Notifications + Global Site Context)
 * 
 * Provides unified, role-aware site selection across all operational modules:
 * - Boss: Can select 'all' (company-wide) or any specific active site.
 * - Project Manager & Site Engineer: Can only select from their assigned active sites.
 * - Auto-resolves stale or archived site selections to safe defaults.
 * - Persists active selection in localStorage per company & user.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Site } from '../types/site.ts';
import { UserRole } from '../types/auth.ts';
import { getSupabaseClient } from '../lib/supabase.ts';

export interface SiteContextValue {
  selectedSiteId: string | null; // 'all' or site UUID or null
  selectedSite: Site | null;
  setSelectedSiteId: (siteId: string | null) => void;
  sites: Site[]; // Accessible active sites
  loading: boolean;
  isAllSites: boolean;
  refreshSites: () => Promise<void>;
  hasSiteAccess: (siteId: string) => boolean;
}

const SiteContext = createContext<SiteContextValue | undefined>(undefined);

interface SiteProviderProps {
  children: React.ReactNode;
  userRole?: UserRole;
  companyId?: string;
  userId?: string;
}

export const SiteProvider: React.FC<SiteProviderProps> = ({
  children,
  userRole,
  companyId,
  userId,
}) => {
  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSiteId, setSelectedSiteIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const storageKey = useMemo(() => {
    if (companyId && userId) {
      return `sitepoint_active_site_${companyId}_${userId}`;
    }
    return null;
  }, [companyId, userId]);

  // Fetch active accessible sites
  const refreshSites = useCallback(async () => {
    if (!companyId) {
      setSites([]);
      setLoading(false);
      return;
    }

    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setSites([]);
        setLoading(false);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setSites([]);
        setLoading(false);
        return;
      }

      const res = await fetch('/api/sites', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        setSites([]);
        setLoading(false);
        return;
      }

      const data = await res.json();
      // Only active sites can be part of active operational site context
      const activeSites: Site[] = (data.sites || []).filter((s: Site) => s.status === 'active');
      setSites(activeSites);

      // Validate or resolve selectedSiteId
      setSelectedSiteIdState((prev) => {
        let savedVal: string | null = null;
        if (storageKey && typeof window !== 'undefined') {
          try {
            savedVal = localStorage.getItem(storageKey);
          } catch {
            savedVal = null;
          }
        }

        const candidate = prev || savedVal;

        if (userRole === 'boss') {
          // Boss: 'all' is valid, or an active site ID
          if (!candidate || candidate === 'all') {
            return 'all';
          }
          const exists = activeSites.some((s) => s.id === candidate);
          return exists ? candidate : 'all';
        }

        // PM or SE: must be one of the assigned active sites
        if (activeSites.length === 0) {
          return null;
        }

        const exists = activeSites.some((s) => s.id === candidate);
        return exists ? candidate : activeSites[0].id;
      });
    } catch (err) {
      console.warn('[SITEPOINT_CONTEXT] Failed to fetch sites for context:', err);
    } finally {
      setLoading(false);
    }
  }, [companyId, userRole, storageKey]);

  useEffect(() => {
    refreshSites();
  }, [refreshSites]);

  // Set selected site and persist
  const setSelectedSiteId = useCallback(
    (newSiteId: string | null) => {
      setSelectedSiteIdState((prev) => {
        let target = newSiteId;

        // Boss can use 'all' or specific site
        if (userRole === 'boss') {
          if (!target) target = 'all';
        } else {
          // PM or SE cannot select 'all'
          if (target === 'all' || !target) {
            target = sites.length > 0 ? sites[0].id : null;
          }
        }

        // Persist to localStorage
        if (storageKey && typeof window !== 'undefined' && target) {
          try {
            localStorage.setItem(storageKey, target);
          } catch {
            // Ignore storage quota errors
          }
        }

        return target;
      });
    },
    [userRole, sites, storageKey]
  );

  const selectedSite = useMemo(() => {
    if (!selectedSiteId || selectedSiteId === 'all') return null;
    return sites.find((s) => s.id === selectedSiteId) || null;
  }, [selectedSiteId, sites]);

  const isAllSites = useMemo(() => {
    return selectedSiteId === 'all' || !selectedSiteId;
  }, [selectedSiteId]);

  const hasSiteAccess = useCallback(
    (siteId: string) => {
      if (userRole === 'boss') return true;
      return sites.some((s) => s.id === siteId);
    },
    [userRole, sites]
  );

  const contextValue = useMemo(
    () => ({
      selectedSiteId,
      selectedSite,
      setSelectedSiteId,
      sites,
      loading,
      isAllSites,
      refreshSites,
      hasSiteAccess,
    }),
    [selectedSiteId, selectedSite, setSelectedSiteId, sites, loading, isAllSites, refreshSites, hasSiteAccess]
  );

  return <SiteContext.Provider value={contextValue}>{children}</SiteContext.Provider>;
};

export const useSiteContext = (): SiteContextValue => {
  const context = useContext(SiteContext);
  if (!context) {
    throw new Error('useSiteContext must be used within a SiteProvider');
  }
  return context;
};

export const useSite = useSiteContext;
