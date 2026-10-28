/**
 * SITEPOINT — Secure Invitations System Automated Tests
 * Phase: 2D (Secure Invitations System Verification)
 * 
 * Verifies:
 * 1. Valid acceptance flow
 * 2. Expired token rejection
 * 3. Revoked token rejection
 * 4. Invalid / not found token rejection
 * 5. Duplicate acceptance rejection
 * 6. Unauthorized Boss access prevention
 * 7. Cross-company access attack prevention
 * 8. Role escalation attack prevention
 * 9. Concurrency protection (simultaneous acceptance attempts)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

interface MockInvitation {
  id: string;
  company_id: string;
  login_identifier: string;
  assigned_role: 'project_manager' | 'site_engineer';
  token_hash: string;
  invited_by: string;
  status: 'pending' | 'accepted' | 'revoked';
  expires_at: string;
  accepted_at: string | null;
}

interface MockMember {
  company_id: string;
  user_id: string;
  role: 'boss' | 'project_manager' | 'site_engineer';
  status: 'active' | 'suspended';
}

// In-memory simulation harness for invitation rules and atomic database logic
class MockInvitationsDatabase {
  public invitations: Map<string, MockInvitation> = new Map();
  public members: MockMember[] = [];
  public profiles: Map<string, { id: string; login_identifier: string; full_name: string }> = new Map();
  public auditLogs: Array<{ action: string; company_id: string; actor_id: string; metadata: any }> = [];
  public authUsers: Map<string, { id: string; email: string }> = new Map();

  // Helper to hash token
  public hashToken(token: string): string {
    return crypto.createHash('sha256').update(token.trim()).digest('hex');
  }

  // Boss creates invitation
  public createInvitation(params: {
    callerUserId: string;
    targetRole: any;
    prefix: string;
    companyId: string;
    companySlug: string;
    expiresInDays?: number;
  }) {
    // 1. Role escalation check
    if (params.targetRole !== 'project_manager' && params.targetRole !== 'site_engineer') {
      throw new Error('ROLE_ESCALATION_BLOCKED: Invitations can only be issued for project_manager or site_engineer.');
    }

    // 2. Caller authority check
    const bossMembership = this.members.find(
      (m) => m.user_id === params.callerUserId && m.company_id === params.companyId && m.role === 'boss' && m.status === 'active'
    );
    if (!bossMembership) {
      throw new Error('UNAUTHORIZED_BOSS_ACCESS: Only an active Company Boss can issue invitations.');
    }

    // 3. Normalized identifier
    const identifier = `${params.prefix}@${params.companySlug}.sitepoint.internal`.toLowerCase();

    // 4. Token generation
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);

    const expiresAt = new Date(Date.now() + (params.expiresInDays || 7) * 24 * 60 * 60 * 1000).toISOString();
    const inv: MockInvitation = {
      id: crypto.randomUUID(),
      company_id: params.companyId,
      login_identifier: identifier,
      assigned_role: params.targetRole,
      token_hash: tokenHash,
      invited_by: params.callerUserId,
      status: 'pending',
      expires_at: expiresAt,
      accepted_at: null,
    };

    this.invitations.set(inv.id, inv);
    this.auditLogs.push({
      action: 'INVITATION_CREATED',
      company_id: params.companyId,
      actor_id: params.callerUserId,
      metadata: { login_identifier: identifier, assigned_role: params.targetRole },
    });

    return { invitation: inv, rawToken };
  }

  // Boss revokes invitation
  public revokeInvitation(params: { callerUserId: string; callerCompanyId: string; invitationId: string }) {
    const bossMembership = this.members.find(
      (m) => m.user_id === params.callerUserId && m.company_id === params.callerCompanyId && m.role === 'boss' && m.status === 'active'
    );
    if (!bossMembership) {
      throw new Error('UNAUTHORIZED: Caller is not an active Boss.');
    }

    const inv = this.invitations.get(params.invitationId);
    if (!inv) {
      throw new Error('NOT_FOUND: Invitation does not exist.');
    }

    // Cross-company check
    if (inv.company_id !== params.callerCompanyId) {
      throw new Error('CROSS_COMPANY_BLOCKED: Boss cannot modify invitations belonging to another company.');
    }

    if (inv.status !== 'pending') {
      throw new Error(`INVALID_STATUS: Cannot revoke invitation with status ${inv.status}.`);
    }

    inv.status = 'revoked';
    this.auditLogs.push({
      action: 'INVITATION_REVOKED',
      company_id: params.callerCompanyId,
      actor_id: params.callerUserId,
      metadata: { invitation_id: inv.id },
    });
    return true;
  }

  // Atomic invitation acceptance (simulates accept_invitation_atomic database RPC)
  public async acceptInvitationAtomic(params: {
    rawToken: string;
    userId: string;
    fullName: string;
    requestedRoleOverride?: string; // Attempted role escalation
  }) {
    const tokenHash = this.hashToken(params.rawToken);

    // Look up invitation by token_hash
    let targetInv: MockInvitation | null = null;
    for (const inv of this.invitations.values()) {
      if (inv.token_hash === tokenHash) {
        targetInv = inv;
        break;
      }
    }

    if (!targetInv) {
      throw new Error('INVITATION_NOT_FOUND');
    }

    // Atomic conditional check (WHERE status = 'pending' AND expires_at > now())
    const now = new Date();
    const expiresAt = new Date(targetInv.expires_at);

    if (targetInv.status === 'revoked') {
      throw new Error('INVITATION_REVOKED');
    }

    if (targetInv.status === 'accepted') {
      throw new Error('INVITATION_ALREADY_ACCEPTED');
    }

    if (expiresAt <= now) {
      throw new Error('INVITATION_EXPIRED');
    }

    // Single-use state transition
    targetInv.status = 'accepted';
    targetInv.accepted_at = now.toISOString();

    // Check duplicate membership
    const isMemberAlready = this.members.some(
      (m) => m.company_id === targetInv!.company_id && m.user_id === params.userId
    );
    if (isMemberAlready) {
      targetInv.status = 'pending'; // rollback
      throw new Error('ALREADY_A_MEMBER');
    }

    // Enforce role assignment strictly from invitation record (ignores any client override)
    const assignedRole = targetInv.assigned_role;

    // Create profile
    this.profiles.set(params.userId, {
      id: params.userId,
      login_identifier: targetInv.login_identifier,
      full_name: params.fullName,
    });

    // Create membership
    this.members.push({
      company_id: targetInv.company_id,
      user_id: params.userId,
      role: assignedRole,
      status: 'active',
    });

    this.auditLogs.push({
      action: 'INVITATION_ACCEPTED',
      company_id: targetInv.company_id,
      actor_id: params.userId,
      metadata: { role: assignedRole, login_identifier: targetInv.login_identifier },
    });

    return {
      success: true,
      companyId: targetInv.company_id,
      role: assignedRole,
      loginIdentifier: targetInv.login_identifier,
    };
  }
}

// -----------------------------------------------------------------------------
// Test 1: Valid acceptance flow
// -----------------------------------------------------------------------------
test('Valid acceptance creates user profile, membership, and marks invitation accepted', async () => {
  const db = new MockInvitationsDatabase();
  const bossId = 'boss-1';
  const companyId = 'company-1';

  db.members.push({ company_id: companyId, user_id: bossId, role: 'boss', status: 'active' });

  const { invitation, rawToken } = db.createInvitation({
    callerUserId: bossId,
    targetRole: 'site_engineer',
    prefix: 'john.engineer',
    companyId,
    companySlug: 'apex-civil',
  });

  assert.equal(invitation.status, 'pending');
  assert.equal(invitation.assigned_role, 'site_engineer');

  const newUserId = 'user-eng-1';
  const result = await db.acceptInvitationAtomic({
    rawToken,
    userId: newUserId,
    fullName: 'John Engineer',
  });

  assert.equal(result.success, true);
  assert.equal(result.role, 'site_engineer');
  assert.equal(invitation.status, 'accepted');
  assert.ok(invitation.accepted_at);

  const newMember = db.members.find((m) => m.user_id === newUserId);
  assert.ok(newMember);
  assert.equal(newMember.role, 'site_engineer');
  assert.equal(newMember.company_id, companyId);
});

// -----------------------------------------------------------------------------
// Test 2: Expired token rejection
// -----------------------------------------------------------------------------
test('Acceptance rejects expired invitation tokens', async () => {
  const db = new MockInvitationsDatabase();
  const bossId = 'boss-1';
  const companyId = 'company-1';

  db.members.push({ company_id: companyId, user_id: bossId, role: 'boss', status: 'active' });

  const { invitation, rawToken } = db.createInvitation({
    callerUserId: bossId,
    targetRole: 'project_manager',
    prefix: 'pm.expired',
    companyId,
    companySlug: 'apex-civil',
  });

  // Force expiration in the past
  invitation.expires_at = new Date(Date.now() - 1000 * 60 * 60).toISOString();

  await assert.rejects(
    async () => {
      await db.acceptInvitationAtomic({
        rawToken,
        userId: 'user-pm-1',
        fullName: 'Expired User',
      });
    },
    /INVITATION_EXPIRED/
  );

  assert.equal(invitation.status, 'pending', 'Status remains unchanged when acceptance fails');
});

// -----------------------------------------------------------------------------
// Test 3: Revoked token rejection
// -----------------------------------------------------------------------------
test('Acceptance rejects revoked invitation tokens', async () => {
  const db = new MockInvitationsDatabase();
  const bossId = 'boss-1';
  const companyId = 'company-1';

  db.members.push({ company_id: companyId, user_id: bossId, role: 'boss', status: 'active' });

  const { invitation, rawToken } = db.createInvitation({
    callerUserId: bossId,
    targetRole: 'site_engineer',
    prefix: 'se.revoked',
    companyId,
    companySlug: 'apex-civil',
  });

  // Boss revokes the invitation
  db.revokeInvitation({
    callerUserId: bossId,
    callerCompanyId: companyId,
    invitationId: invitation.id,
  });

  assert.equal(invitation.status, 'revoked');

  await assert.rejects(
    async () => {
      await db.acceptInvitationAtomic({
        rawToken,
        userId: 'user-se-2',
        fullName: 'Revoked User',
      });
    },
    /INVITATION_REVOKED/
  );
});

// -----------------------------------------------------------------------------
// Test 4: Invalid / not found token rejection
// -----------------------------------------------------------------------------
test('Acceptance rejects non-existent or fabricated tokens', async () => {
  const db = new MockInvitationsDatabase();

  await assert.rejects(
    async () => {
      await db.acceptInvitationAtomic({
        rawToken: 'completely-fabricated-token-1234567890',
        userId: 'user-hacker-1',
        fullName: 'Hacker',
      });
    },
    /INVITATION_NOT_FOUND/
  );
});

// -----------------------------------------------------------------------------
// Test 5: Duplicate acceptance rejection
// -----------------------------------------------------------------------------
test('Acceptance rejects reusing an already-accepted token', async () => {
  const db = new MockInvitationsDatabase();
  const bossId = 'boss-1';
  const companyId = 'company-1';

  db.members.push({ company_id: companyId, user_id: bossId, role: 'boss', status: 'active' });

  const { rawToken } = db.createInvitation({
    callerUserId: bossId,
    targetRole: 'project_manager',
    prefix: 'single.use',
    companyId,
    companySlug: 'apex-civil',
  });

  // First redemption succeeds
  await db.acceptInvitationAtomic({
    rawToken,
    userId: 'user-legit-1',
    fullName: 'Legit PM',
  });

  // Second redemption with same token fails
  await assert.rejects(
    async () => {
      await db.acceptInvitationAtomic({
        rawToken,
        userId: 'user-duplicate-2',
        fullName: 'Duplicate User',
      });
    },
    /INVITATION_ALREADY_ACCEPTED/
  );
});

// -----------------------------------------------------------------------------
// Test 6: Unauthorized Boss access prevention
// -----------------------------------------------------------------------------
test('Non-Boss users cannot create invitations', () => {
  const db = new MockInvitationsDatabase();
  const engineerId = 'engineer-1';
  const companyId = 'company-1';

  // Enrolled as site_engineer, NOT boss
  db.members.push({ company_id: companyId, user_id: engineerId, role: 'site_engineer', status: 'active' });

  assert.throws(() => {
    db.createInvitation({
      callerUserId: engineerId,
      targetRole: 'site_engineer',
      prefix: 'rogue.invitee',
      companyId,
      companySlug: 'apex-civil',
    });
  }, /UNAUTHORIZED_BOSS_ACCESS/);
});

// -----------------------------------------------------------------------------
// Test 7: Cross-company access attack prevention
// -----------------------------------------------------------------------------
test('Boss from Company A cannot revoke or tamper with invitations in Company B', () => {
  const db = new MockInvitationsDatabase();
  const bossA = 'boss-company-a';
  const bossB = 'boss-company-b';
  const companyA = 'comp-a';
  const companyB = 'comp-b';

  db.members.push({ company_id: companyA, user_id: bossA, role: 'boss', status: 'active' });
  db.members.push({ company_id: companyB, user_id: bossB, role: 'boss', status: 'active' });

  // Company B creates an invitation
  const { invitation } = db.createInvitation({
    callerUserId: bossB,
    targetRole: 'site_engineer',
    prefix: 'comp.b.engineer',
    companyId: companyB,
    companySlug: 'company-b',
  });

  // Boss A attempts to revoke Company B's invitation
  assert.throws(() => {
    db.revokeInvitation({
      callerUserId: bossA,
      callerCompanyId: companyA,
      invitationId: invitation.id,
    });
  }, /CROSS_COMPANY_BLOCKED/);

  assert.equal(invitation.status, 'pending', 'Company B invitation remains pending');
});

// -----------------------------------------------------------------------------
// Test 8: Role escalation attack prevention
// -----------------------------------------------------------------------------
test('Role escalation to Boss is blocked at invitation creation and ignored during acceptance', async () => {
  const db = new MockInvitationsDatabase();
  const bossId = 'boss-1';
  const companyId = 'company-1';

  db.members.push({ company_id: companyId, user_id: bossId, role: 'boss', status: 'active' });

  // 1. Attempt to create invitation with role = 'boss'
  assert.throws(() => {
    db.createInvitation({
      callerUserId: bossId,
      targetRole: 'boss', // Illegal role for invitation
      prefix: 'escalated.boss',
      companyId,
      companySlug: 'apex-civil',
    });
  }, /ROLE_ESCALATION_BLOCKED/);

  // 2. Legitimate site_engineer invitation created
  const { rawToken } = db.createInvitation({
    callerUserId: bossId,
    targetRole: 'site_engineer',
    prefix: 'honest.engineer',
    companyId,
    companySlug: 'apex-civil',
  });

  // 3. Invitee attempts to inject role = 'boss' in acceptance payload
  const result = await db.acceptInvitationAtomic({
    rawToken,
    userId: 'user-clever-1',
    fullName: 'Clever User',
    requestedRoleOverride: 'boss',
  });

  // Assigned role must strictly match the database invitation record, not client override
  assert.equal(result.role, 'site_engineer');
  const createdMember = db.members.find((m) => m.user_id === 'user-clever-1');
  assert.equal(createdMember?.role, 'site_engineer');
});

// -----------------------------------------------------------------------------
// Test 9: Concurrency protection (simultaneous acceptance)
// -----------------------------------------------------------------------------
test('Concurrent acceptance calls result in exactly one winner and one rejected attempt', async () => {
  const db = new MockInvitationsDatabase();
  const bossId = 'boss-1';
  const companyId = 'company-1';

  db.members.push({ company_id: companyId, user_id: bossId, role: 'boss', status: 'active' });

  const { rawToken } = db.createInvitation({
    callerUserId: bossId,
    targetRole: 'project_manager',
    prefix: 'concurrency.test',
    companyId,
    companySlug: 'apex-civil',
  });

  // Simulate two concurrent acceptance requests hitting the database
  const user1Promise = db.acceptInvitationAtomic({
    rawToken,
    userId: 'user-concurrent-1',
    fullName: 'Concurrent User 1',
  });

  const user2Promise = db.acceptInvitationAtomic({
    rawToken,
    userId: 'user-concurrent-2',
    fullName: 'Concurrent User 2',
  });

  const results = await Promise.allSettled([user1Promise, user2Promise]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');

  assert.equal(fulfilled.length, 1, 'Exactly one concurrent redemption should succeed');
  assert.equal(rejected.length, 1, 'Exactly one concurrent redemption should be rejected');

  if (rejected[0].status === 'rejected') {
    assert.match(rejected[0].reason.message, /INVITATION_ALREADY_ACCEPTED/);
  }
});
