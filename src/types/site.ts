/**
 * SITEPOINT — Construction Site Management Types
 * Phase: 3A (Site Management Foundation)
 */

export type SiteStatus = 'active' | 'archived';

export interface Site {
  id: string;
  companyId: string;
  name: string;
  code: string;
  location: string | null;
  description: string | null;
  status: SiteStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
}

export interface CreateSiteRequest {
  name: string;
  code: string;
  location?: string;
  description?: string;
}

export interface UpdateSiteRequest {
  name?: string;
  location?: string;
  description?: string;
}

export interface SiteResponse {
  success: boolean;
  message?: string;
  site: Site;
}

export interface SitesListResponse {
  success: boolean;
  sites: Site[];
}
