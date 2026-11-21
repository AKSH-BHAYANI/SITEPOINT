/**
 * SITEPOINT — Authentication & Organization Type Definitions
 * Phase: 2B (Authentication & Organization Schema)
 */

export type UserRole = 'boss' | 'project_manager' | 'site_engineer';

export type MemberStatus = 'active' | 'suspended' | 'deactivated';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export type CompanyStatus = 'active' | 'suspended' | 'archived';

export type AdminCompanyStatus = CompanyStatus | 'unknown';

export interface Company {
  id: string;
  name: string;
  slug: string;
  status?: CompanyStatus;
  statusReason?: string | null;
  statusUpdatedAt?: string | null;
  statusUpdatedBy?: string | null;
  archivedAt?: string | null;
  archivedBy?: string | null;
  archiveReason?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  loginIdentifier: string;
  fullName: string;
  phoneNumber?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyMember {
  id: string;
  companyId: string;
  userId: string;
  role: UserRole;
  status: MemberStatus;
  createdAt: string;
  updatedAt: string;
  profile?: UserProfile;
}

export interface Invitation {
  id: string;
  companyId: string;
  loginIdentifier: string;
  assignedRole: Extract<UserRole, 'project_manager' | 'site_engineer'>;
  tokenHash: string;
  invitedBy: string;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt?: string | null;
  createdAt: string;
}

export interface PasswordRecoveryRequest {
  id: string;
  companyId: string;
  targetUserId: string;
  tokenHash: string;
  createdBy: string;
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

export interface SecurityAuditLog {
  id: string;
  companyId?: string | null;
  actorId?: string | null;
  action: string;
  targetId?: string | null;
  metadata: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

export interface RegisterBossRequest {
  companyName: string;
  companySlug?: string;
  fullName: string;
  identifierPrefix?: string;
  password: string;
}

export interface RegisterBossResponse {
  success: boolean;
  message: string;
  user: {
    id: string;
    loginIdentifier: string;
    email?: string;
    fullName: string;
  };
  company: {
    id: string;
    name: string;
    slug: string;
  };
  recoveryCode: string;
  correlationId?: string;
}

export interface AuthSessionState {
  authenticated: boolean;
  isSuperAdmin?: boolean;
  authMethod?: 'super_admin_cookie' | 'supabase_jwt';
  sessionExpiresAt?: string;
  companyAccessBlocked?: boolean;
  accessToken?: string;
  user: {
    id: string;
    email?: string;
    loginIdentifier: string;
    fullName: string;
    phoneNumber?: string | null;
  } | null;
  membership: {
    role: UserRole;
    status: MemberStatus;
    company: {
      id: string;
      name: string;
      slug: string;
      status?: CompanyStatus | null;
      statusReason?: string | null;
      statusUpdatedAt?: string | null;
      archivedAt?: string | null;
      archiveReason?: string | null;
    } | null;
  } | null;
}

export type OnboardingRequestStatus = 'pending' | 'approved' | 'rejected' | 'completed';

export interface CompanyAccessRequestPayload {
  companyName: string;
  requestedSlug: string;
  bossFullName: string;
  businessEmail: string;
  phoneNumber?: string;
  notes?: string;
}

export interface OnboardingTokenSummary {
  id: string;
  boundEmail?: string;
  status: InvitationStatus;
  expiresAt: string;
  usedAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface OnboardingRequestItem {
  id: string;
  companyName: string;
  requestedSlug: string;
  bossFullName: string;
  businessEmail: string;
  phoneNumber?: string | null;
  notes?: string | null;
  status: OnboardingRequestStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  approvedCompanyId?: string | null;
  createdAt: string;
  updatedAt: string;
  latestToken?: OnboardingTokenSummary | null;
}

export interface OnboardingAuditLogItem {
  id: string;
  actorUserId?: string | null;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOnboardingCounts {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
  completed: number;
}

export interface ApproveOnboardingResponse {
  success: boolean;
  message: string;
  request: OnboardingRequestItem;
  onboardingUrl: string;
  expiresAt: string;
  tokenId: string | null;
  invalidatedPriorTokens?: number;
  emailSent: boolean;
  deliveryMode: 'manual_copy';
}

export interface ValidateOnboardingResponse {
  valid: boolean;
  onboarding?: {
    companyName: string;
    companySlug: string;
    bossFullName: string;
    businessEmail: string;
    phoneNumber?: string | null;
    expiresAt: string;
  };
  error?: string;
  reason?: 'NOT_FOUND' | 'REVOKED' | 'EXPIRED' | 'ALREADY_USED' | 'REQUEST_NOT_APPROVED' | 'RATE_LIMITED';
}

export interface CreateInvitationRequest {
  assignedRole: 'project_manager' | 'site_engineer';
  identifierPrefix: string;
  expiresInDays?: number;
}

export interface CreateInvitationResponse {
  success: boolean;
  message: string;
  invitation: {
    id: string;
    companyId: string;
    loginIdentifier: string;
    assignedRole: 'project_manager' | 'site_engineer';
    status: InvitationStatus;
    expiresAt: string;
    createdAt: string;
  };
  rawToken: string;
  inviteLink: string;
}

export interface ValidateInvitationResponse {
  valid: boolean;
  invitation?: {
    id: string;
    companyName: string;
    companySlug: string;
    assignedRole: 'project_manager' | 'site_engineer';
    loginIdentifier: string;
    expiresAt: string;
    status: InvitationStatus;
  };
  error?: string;
  reason?:
    | 'NOT_FOUND'
    | 'REVOKED'
    | 'EXPIRED'
    | 'ALREADY_ACCEPTED'
    | 'COMPANY_SUSPENDED'
    | 'COMPANY_ARCHIVED'
    | 'COMPANY_INACTIVE';
}

export interface AcceptInvitationRequest {
  token: string;
  fullName: string;
  password: string;
  phoneNumber?: string;
}

export interface AcceptInvitationResponse {
  success: boolean;
  message: string;
  user: {
    id: string;
    loginIdentifier: string;
    fullName: string;
  };
  membership: {
    companyId: string;
    role: UserRole;
    status: MemberStatus;
  };
}

export interface InvitationListItem {
  id: string;
  loginIdentifier: string;
  assignedRole: 'project_manager' | 'site_engineer';
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  acceptedAt?: string | null;
}

export interface AdminActorSummary {
  userId: string;
  fullName: string;
  email: string;
}

export interface AdminCompanyOwnerSummary {
  id: string;
  fullName: string;
  loginIdentifier: string;
  phoneNumber?: string | null;
}

export interface AdminCompanyCounts {
  all: number;
  active: number;
  suspended: number;
  archived: number;
  unknown: number;
}

export interface AdminCompanyListItem {
  id: string;
  name: string;
  slug: string;
  status: AdminCompanyStatus;
  statusReason: string | null;
  statusUpdatedAt: string | null;
  statusUpdatedBy: string | null;
  statusUpdatedByAdmin?: AdminActorSummary | null;
  archivedAt: string | null;
  archivedBy: string | null;
  archivedByAdmin?: AdminActorSummary | null;
  archiveReason: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  owner: AdminCompanyOwnerSummary | null;
  memberCount: number;
  activeMemberCount: number;
  siteCount: number;
  activeSiteCount: number;
}

export interface AdminCompanyMemberItem {
  id: string;
  userId: string;
  role: UserRole;
  status: MemberStatus;
  fullName: string;
  loginIdentifier: string;
  phoneNumber?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformAuditLogItem {
  id: string;
  actorUserId: string | null;
  actorAdmin?: AdminActorSummary | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminCompanyDetailResponse {
  success: boolean;
  company: {
    id: string;
    name: string;
    slug: string;
    status: AdminCompanyStatus;
    statusReason: string | null;
    statusUpdatedAt: string | null;
    statusUpdatedBy: string | null;
    statusUpdatedByAdmin?: AdminActorSummary | null;
    archivedAt: string | null;
    archivedBy: string | null;
    archivedByAdmin?: AdminActorSummary | null;
    archiveReason: string | null;
    createdBy: string | null;
    createdAt: string;
    updatedAt: string;
  };
  owner: AdminCompanyOwnerSummary | null;
  members: AdminCompanyMemberItem[];
  sitesSummary: {
    total: number;
    active: number;
    archived: number;
  };
  onboardingRequest: {
    id: string;
    businessEmail: string;
    bossFullName: string;
    status: OnboardingRequestStatus;
    reviewedAt: string | null;
    createdAt: string;
  } | null;
  auditLogs: PlatformAuditLogItem[];
}

export interface UpdateCompanyStatusResponse {
  success: boolean;
  message: string;
  auditAction: 'COMPANY_SUSPENDED' | 'COMPANY_ARCHIVED' | 'COMPANY_REACTIVATED' | 'COMPANY_RESTORED';
  company: {
    id: string;
    name: string;
    slug: string;
    previousStatus: CompanyStatus;
    status: CompanyStatus;
    statusReason: string | null;
    statusUpdatedAt: string | null;
    statusUpdatedBy: string | null;
    archivedAt: string | null;
  };
}


