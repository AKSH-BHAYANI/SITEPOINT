/**
 * SITEPOINT — Authentication & Organization Type Definitions
 * Phase: 2B (Authentication & Organization Schema)
 */

export type UserRole = 'boss' | 'project_manager' | 'site_engineer';

export type MemberStatus = 'active' | 'suspended' | 'deactivated';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface Company {
  id: string;
  name: string;
  slug: string;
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
    };
  } | null;
}

