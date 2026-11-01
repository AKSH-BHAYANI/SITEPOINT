/**
 * SITEPOINT — Construction Site Management Types
 * Phase: 3A (Site Management Foundation)
 */

export type SiteStatus = 'active' | 'archived';
export type AssignmentStatus = 'active' | 'inactive';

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

export interface SiteAssignment {
  id: string;
  companyId: string;
  siteId: string;
  userId: string;
  assignedRole: 'project_manager' | 'site_engineer';
  assignedBy: string;
  status: AssignmentStatus;
  createdAt: string;
  unassignedAt: string | null;
  // Enriched presentation fields
  userName?: string;
  userLoginIdentifier?: string;
  siteName?: string;
  siteCode?: string;
}

export interface AssignableMember {
  userId: string;
  fullName: string;
  loginIdentifier: string;
  role: 'project_manager' | 'site_engineer';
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

export interface CreateAssignmentRequest {
  userId: string;
  assignedRole?: 'project_manager' | 'site_engineer';
}

export interface SiteResponse {
  success: boolean;
  message?: string;
  site: Site;
}

export interface SitesListResponse {
  success: boolean;
  sites: Site[];
  notice?: string;
}

export interface AssignmentResponse {
  success: boolean;
  message?: string;
  assignment: SiteAssignment;
}

export interface AssignmentsListResponse {
  success: boolean;
  assignments: SiteAssignment[];
}

export interface AssignableMembersResponse {
  success: boolean;
  members: AssignableMember[];
}

export interface ArchivalBlockerDetails {
  count: number;
  message: string;
}

export interface SiteArchivalBlockers {
  pending_transfers?: ArchivalBlockerDetails;
  remaining_inventory?: ArchivalBlockerDetails;
  assigned_workers?: ArchivalBlockerDetails;
  assigned_equipment?: ArchivalBlockerDetails;
}

export interface SiteArchivalErrorResponse {
  error: string;
  code: 'SITE_ARCHIVAL_BLOCKED';
  blockers: SiteArchivalBlockers;
  instructions: string[];
}

