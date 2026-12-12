/**
 * SITEPOINT — Secure Invitations System Route Handler
 * Phase: 2D (Secure Invitations System)
 */

import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '../lib/supabase.ts';
import { verifyActiveSession } from '../lib/auth-middleware.ts';
import { AppBaseUrlError, buildTokenLink, resolveValidatedAppBaseUrl } from '../lib/url.ts';

export const invitationsRouter = Router();

/**
 * Normalizes user identifier handle to safe lowercase token.
 */
function normalizeIdentifierPrefix(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

type VerifyBossResult = 
  | { success: true; user: any; companyId: string; serverSupabase: any }
  | { success: false; error: string; code?: string; status: number };

/**
 * Helper to verify calling user is an active Boss of an active company.
 * Strictly derives authority from the cryptographic session token and database state.
 */
async function verifyActiveBoss(req: Request): Promise<VerifyBossResult> {
  const session = await verifyActiveSession(req);
  if (!session.success) {
    return {
      success: false,
      error: session.error,
      code: session.code,
      status: session.status,
    };
  }

  if (session.role !== 'boss') {
    return {
      success: false,
      error: 'Access denied. Only an active Company Boss can manage invitations.',
      status: 403,
    };
  }

  return {
    success: true,
    user: session.user,
    companyId: session.companyId,
    serverSupabase: session.serverSupabase,
  };
}

/**
 * GET /api/invitations
 * Lists all invitations for the calling Boss's company.
 * Never exposes token_hash to the client.
 */
invitationsRouter.get('/invitations', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveBoss(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, serverSupabase } = auth;

    const { data: invitations, error } = await serverSupabase
      .from('invitations')
      .select('id, login_identifier, assigned_role, status, expires_at, created_at, accepted_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: `Failed to fetch invitations: ${error.message}` });
    }

    return res.status(200).json({
      success: true,
      invitations: (invitations || []).map((inv: any) => ({
        id: inv.id,
        loginIdentifier: inv.login_identifier,
        assignedRole: inv.assigned_role,
        status: inv.status,
        expiresAt: inv.expires_at,
        createdAt: inv.created_at,
        acceptedAt: inv.accepted_at
      }))
    });
  } catch (err: any) {
    console.error('[SITEPOINT] Error fetching invitations:', err);
    return res.status(500).json({ error: 'Internal server error fetching invitations.' });
  }
});

/**
 * POST /api/invitations
 * Creates a cryptographically secure, single-use invitation for a PM or Site Engineer.
 */
invitationsRouter.post('/invitations', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveBoss(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, serverSupabase } = auth;
    const { assignedRole, identifierPrefix, expiresInDays = 7 } = req.body;

    // 1. Role validation: Strictly prevent role escalation to 'boss'
    if (assignedRole !== 'project_manager' && assignedRole !== 'site_engineer') {
      return res.status(400).json({
        error: 'Invalid role. Invitations can only be issued for project_manager or site_engineer.'
      });
    }

    // 2. Prefix validation
    const cleanPrefix = normalizeIdentifierPrefix(identifierPrefix || '');
    if (!cleanPrefix || cleanPrefix.length < 2) {
      return res.status(400).json({
        error: 'Valid identifier handle prefix is required (minimum 2 characters).'
      });
    }

    // 3. Expiration duration validation
    const days = parseInt(String(expiresInDays), 10);
    if (isNaN(days) || days < 1 || days > 30) {
      return res.status(400).json({
        error: 'Expiration duration must be between 1 and 30 days.'
      });
    }

    // 4. Resolve company slug
    const { data: company, error: compError } = await serverSupabase
      .from('companies')
      .select('name, slug')
      .eq('id', companyId)
      .single();

    if (compError || !company) {
      return res.status(500).json({ error: 'Failed to resolve company details.' });
    }

    // 5. Build short login identifier: <prefix>@<short-company-slug>.app
    const cleanedSlug = String(company.slug || 'company')
      .toLowerCase()
      .replace(/-(pvt-ltd|private-limited|limited|ltd|llp|inc|corp)$/i, '')
      .replace(/-(construction|constructions|builders|infra|projects|enterprises)$/i, '')
      .replace(/-+$/, '');
    const shortSlug = (cleanedSlug || String(company.slug || 'company').toLowerCase()).slice(0, 14).replace(/-+$/, '') || 'co';
    const normalizedIdentifier = `${cleanPrefix}@${shortSlug}.app`.toLowerCase();

    // 6. Collision pre-checks
    const { data: existingProfile } = await serverSupabase
      .from('user_profiles')
      .select('id')
      .eq('login_identifier', normalizedIdentifier)
      .maybeSingle();

    if (existingProfile) {
      return res.status(400).json({
        error: `A user with login identifier '${normalizedIdentifier}' already exists.`
      });
    }

    const { data: activeInvite } = await serverSupabase
      .from('invitations')
      .select('id')
      .eq('company_id', companyId)
      .eq('login_identifier', normalizedIdentifier)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (activeInvite) {
      return res.status(400).json({
        error: `An active pending invitation for '${normalizedIdentifier}' is already open.`
      });
    }

    let baseOrigin: string;
    try {
      baseOrigin = resolveValidatedAppBaseUrl();
    } catch (urlErr: any) {
      return res.status(503).json({
        error: urlErr instanceof AppBaseUrlError ? urlErr.message : 'Invalid application base URL configuration.',
        code: 'APP_BASE_URL_INVALID',
      });
    }

    // 7. Cryptographically secure 256-bit random token generation
    const rawToken = crypto.randomBytes(32).toString('hex'); // 64 hex characters
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    // 8. Insert into public.invitations
    const { data: newInvitation, error: insertError } = await serverSupabase
      .from('invitations')
      .insert({
        company_id: companyId,
        login_identifier: normalizedIdentifier,
        assigned_role: assignedRole,
        token_hash: tokenHash,
        invited_by: user.id,
        status: 'pending',
        expires_at: expiresAt
      })
      .select('id, company_id, login_identifier, assigned_role, status, expires_at, created_at')
      .single();

    if (insertError || !newInvitation) {
      return res.status(500).json({
        error: `Failed to create invitation: ${insertError?.message || 'Database error'}`
      });
    }

    // 9. Record security audit log (RAW TOKEN IS NEVER RECORDED)
    await serverSupabase
      .from('security_audit_logs')
      .insert({
        company_id: companyId,
        actor_id: user.id,
        action: 'INVITATION_CREATED',
        target_id: newInvitation.id,
        metadata: {
          assigned_role: assignedRole,
          login_identifier: normalizedIdentifier,
          expires_at: expiresAt
        }
      });

    // 10. Generate full invite link
    const inviteLink = buildTokenLink(baseOrigin, 'token', rawToken);

    return res.status(201).json({
      success: true,
      message: 'Invitation generated successfully.',
      invitation: {
        id: newInvitation.id,
        companyId: newInvitation.company_id,
        loginIdentifier: newInvitation.login_identifier,
        assignedRole: newInvitation.assigned_role,
        status: newInvitation.status,
        expiresAt: newInvitation.expires_at,
        createdAt: newInvitation.created_at
      },
      rawToken,
      inviteLink
    });

  } catch (err: any) {
    console.error('[SITEPOINT] Error creating invitation:', err);
    return res.status(500).json({ error: 'Internal server error creating invitation.' });
  }
});

/**
 * POST /api/invitations/:id/revoke
 * Revokes a pending invitation for the Boss's company.
 */
invitationsRouter.post('/invitations/:id/revoke', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveBoss(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, serverSupabase } = auth;
    const invitationId = req.params.id;

    // 1. Verify invitation belongs to the Boss's company and is pending
    const { data: invitation, error: fetchError } = await serverSupabase
      .from('invitations')
      .select('id, status, login_identifier')
      .eq('id', invitationId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !invitation) {
      return res.status(404).json({ error: 'Invitation not found in your company.' });
    }

    if (invitation.status !== 'pending') {
      return res.status(400).json({
        error: `Cannot revoke invitation with status '${invitation.status}'. Only pending invitations can be revoked.`
      });
    }

    // 2. Update status to 'revoked'
    const { error: updateError } = await serverSupabase
      .from('invitations')
      .update({ status: 'revoked' })
      .eq('id', invitationId)
      .eq('company_id', companyId)
      .eq('status', 'pending');

    if (updateError) {
      return res.status(500).json({ error: `Failed to revoke invitation: ${updateError.message}` });
    }

    // 3. Write security audit log
    await serverSupabase
      .from('security_audit_logs')
      .insert({
        company_id: companyId,
        actor_id: user.id,
        action: 'INVITATION_REVOKED',
        target_id: invitationId,
        metadata: {
          login_identifier: invitation.login_identifier
        }
      });

    return res.status(200).json({
      success: true,
      message: 'Invitation successfully revoked.'
    });

  } catch (err: any) {
    console.error('[SITEPOINT] Error revoking invitation:', err);
    return res.status(500).json({ error: 'Internal server error revoking invitation.' });
  }
});

/**
 * GET /api/invitations/validate
 * Public verification endpoint to inspect invitation validity before displaying acceptance UI.
 * Never reveals sensitive token hashes.
 */
invitationsRouter.get('/invitations/validate', async (req: Request, res: Response) => {
  try {
    const rawToken = req.query.token;
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(400).json({
        valid: false,
        error: 'Missing or invalid invitation token.',
        reason: 'NOT_FOUND'
      });
    }

    if (!isServerSupabaseConfigured) {
      return res.status(503).json({
        valid: false,
        error: 'Supabase server configuration is missing.'
      });
    }

    const serverSupabase = getServerSupabaseClient();
    if (!serverSupabase) {
      return res.status(503).json({ valid: false, error: 'Database service unavailable.' });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');

    const { data: invitation, error } = await serverSupabase
      .from('invitations')
      .select('id, company_id, login_identifier, assigned_role, status, expires_at, company:companies(name, slug, status)')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (error || !invitation) {
      return res.status(404).json({
        valid: false,
        error: 'Invitation not found or invalid token.',
        reason: 'NOT_FOUND'
      });
    }

    const now = new Date();
    const expiresAt = new Date(invitation.expires_at);

    if (invitation.status === 'revoked') {
      return res.status(400).json({
        valid: false,
        error: 'This invitation has been revoked by the company Boss.',
        reason: 'REVOKED'
      });
    }

    if (invitation.status === 'accepted') {
      return res.status(400).json({
        valid: false,
        error: 'This invitation has already been accepted and redeemed.',
        reason: 'ALREADY_ACCEPTED'
      });
    }

    if (invitation.status === 'expired' || expiresAt <= now) {
      return res.status(400).json({
        valid: false,
        error: 'This invitation has expired. Please ask your company Boss to issue a new one.',
        reason: 'EXPIRED'
      });
    }

    const comp = Array.isArray(invitation.company) ? invitation.company[0] : invitation.company;

    if (!comp || comp.status !== 'active') {
      if (comp?.status === 'suspended') {
        return res.status(403).json({
          valid: false,
          error: 'This company account is currently suspended. Invitations cannot be accepted while suspended.',
          reason: 'COMPANY_SUSPENDED',
          code: 'COMPANY_SUSPENDED',
        });
      }
      if (comp?.status === 'archived') {
        return res.status(403).json({
          valid: false,
          error: 'This company account has been archived. Invitations are no longer active.',
          reason: 'COMPANY_ARCHIVED',
          code: 'COMPANY_ARCHIVED',
        });
      }
      return res.status(403).json({
        valid: false,
        error: 'This company account is unavailable or not active. Invitations cannot be accepted.',
        reason: 'COMPANY_INACTIVE',
        code: 'COMPANY_INACTIVE',
      });
    }

    return res.status(200).json({
      valid: true,
      invitation: {
        id: invitation.id,
        companyName: comp?.name || 'Company',
        companySlug: comp?.slug || 'company',
        assignedRole: invitation.assigned_role,
        loginIdentifier: invitation.login_identifier,
        expiresAt: invitation.expires_at,
        status: invitation.status
      }
    });

  } catch (err: any) {
    console.error('[SITEPOINT] Error validating invitation token:', err);
    return res.status(500).json({ valid: false, error: 'Internal server error validating invitation.' });
  }
});

/**
 * POST /api/invitations/accept
 * Redeems an invitation token, creates the user account in Supabase Auth,
 * and atomically commits profile and membership.
 */
invitationsRouter.post('/invitations/accept', async (req: Request, res: Response) => {
  const correlationId = crypto.randomUUID();
  let createdAuthUserId: string | null = null;
  let serverSupabase = null;

  try {
    const { token, fullName, password, phoneNumber } = req.body;

    // 1. Input Validation
    if (!token || typeof token !== 'string' || token.trim().length < 10) {
      return res.status(400).json({ error: 'Valid invitation token is required.' });
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    if (!isServerSupabaseConfigured) {
      return res.status(503).json({ error: 'Supabase server configuration is missing.' });
    }

    serverSupabase = getServerSupabaseClient();
    if (!serverSupabase) {
      return res.status(503).json({ error: 'Database service unavailable.' });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    // 2. Verify invitation state prior to user creation
    const { data: invitation, error: invError } = await serverSupabase
      .from('invitations')
      .select('id, company_id, login_identifier, assigned_role, status, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (invError || !invitation) {
      return res.status(404).json({ error: 'Invitation not found or invalid token.' });
    }

    const now = new Date();
    const expiresAt = new Date(invitation.expires_at);

    if (invitation.status === 'revoked') {
      return res.status(400).json({ error: 'This invitation has been revoked.' });
    }

    if (invitation.status === 'accepted') {
      return res.status(400).json({ error: 'This invitation has already been accepted.' });
    }

    if (invitation.status === 'expired' || expiresAt <= now) {
      return res.status(400).json({ error: 'This invitation has expired.' });
    }

    // Enforce company lifecycle status before creating any Supabase Auth account (strictly fail-closed)
    const { data: parentCompany, error: parentCompErr } = await serverSupabase
      .from('companies')
      .select('id, status')
      .eq('id', invitation.company_id)
      .maybeSingle();

    if (parentCompErr || !parentCompany || parentCompany.status !== 'active') {
      const code =
        !parentCompErr && parentCompany?.status === 'suspended'
          ? 'COMPANY_SUSPENDED'
          : !parentCompErr && parentCompany?.status === 'archived'
          ? 'COMPANY_ARCHIVED'
          : 'COMPANY_INACTIVE';
      return res.status(403).json({
        error:
          code === 'COMPANY_SUSPENDED'
            ? 'This company account is currently suspended. Invitations cannot be accepted.'
            : code === 'COMPANY_ARCHIVED'
            ? 'This company account has been archived. Invitations cannot be accepted.'
            : 'Unable to verify active company status for this invitation.',
        code,
      });
    }

    // 3. Create Auth user in Supabase GoTrue Auth
    const { data: authData, error: authError } = await serverSupabase.auth.admin.createUser({
      email: invitation.login_identifier,
      password: password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName.trim(),
        role: invitation.assigned_role
      }
    });

    if (authError || !authData.user) {
      return res.status(400).json({
        error: authError?.message || 'Failed to initialize authentication user account.'
      });
    }

    createdAuthUserId = authData.user.id;
    const userId = authData.user.id;

    // 4. Atomic Database Acceptance
    // Attempt database RPC 'accept_invitation_atomic' first
    let rpcSucceeded = false;
    let rpcErrorDetail: string | null = null;

    try {
      const { data: rpcResult, error: rpcErr } = await serverSupabase.rpc('accept_invitation_atomic', {
        p_token_hash: tokenHash,
        p_user_id: userId,
        p_full_name: fullName.trim(),
        p_phone_number: phoneNumber || null
      });

      if (!rpcErr && rpcResult?.success) {
        rpcSucceeded = true;
      } else if (rpcErr) {
        rpcErrorDetail = rpcErr.message;
      }
    } catch (e: any) {
      rpcErrorDetail = e?.message || 'RPC execution error';
    }

    // 5. Fallback conditional execution if RPC is not deployed in current database schema
    if (!rpcSucceeded) {
      // Execute conditional single-use update with pending check
      const { data: updatedRows, error: updateErr } = await serverSupabase
        .from('invitations')
        .update({
          status: 'accepted',
          accepted_at: new Date().toISOString()
        })
        .eq('token_hash', tokenHash)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .select('id, company_id, login_identifier, assigned_role');

      if (updateErr || !updatedRows || updatedRows.length === 0) {
        // Concurrency collision or invalid state — rollback created Auth user
        await serverSupabase.auth.admin.deleteUser(userId);
        return res.status(400).json({
          error: rpcErrorDetail || 'Invitation could not be accepted. It may have expired or already been accepted.'
        });
      }

      // Insert User Profile
      const { error: profErr } = await serverSupabase
        .from('user_profiles')
        .insert({
          id: userId,
          login_identifier: invitation.login_identifier,
          full_name: fullName.trim(),
          phone_number: phoneNumber || null
        });

      if (profErr) {
        // Rollback profile, invitation state, and Auth user
        await serverSupabase.from('invitations').update({ status: 'pending', accepted_at: null }).eq('id', invitation.id);
        await serverSupabase.auth.admin.deleteUser(userId);
        return res.status(500).json({ error: `Failed to create user profile: ${profErr.message}` });
      }

      // Insert Company Membership
      const { error: memberErr } = await serverSupabase
        .from('company_members')
        .insert({
          company_id: invitation.company_id,
          user_id: userId,
          role: invitation.assigned_role,
          status: 'active'
        });

      if (memberErr) {
        // Rollback
        await serverSupabase.from('user_profiles').delete().eq('id', userId);
        await serverSupabase.from('invitations').update({ status: 'pending', accepted_at: null }).eq('id', invitation.id);
        await serverSupabase.auth.admin.deleteUser(userId);
        return res.status(500).json({ error: `Failed to assign company membership: ${memberErr.message}` });
      }

      // Record Audit Log
      await serverSupabase
        .from('security_audit_logs')
        .insert({
          company_id: invitation.company_id,
          actor_id: userId,
          action: 'INVITATION_ACCEPTED',
          target_id: invitation.id,
          metadata: {
            assigned_role: invitation.assigned_role,
            login_identifier: invitation.login_identifier
          }
        });
    }

    return res.status(200).json({
      success: true,
      message: 'Invitation accepted and account successfully created.',
      user: {
        id: userId,
        loginIdentifier: invitation.login_identifier,
        fullName: fullName.trim()
      },
      membership: {
        companyId: invitation.company_id,
        role: invitation.assigned_role,
        status: 'active'
      }
    });

  } catch (err: any) {
    console.error(`[SITEPOINT] Error accepting invitation (CorrelationId=${correlationId}):`, err);

    if (serverSupabase && createdAuthUserId) {
      try {
        await serverSupabase.auth.admin.deleteUser(createdAuthUserId);
      } catch (cleanErr) {
        console.error('[SITEPOINT] Rollback error purging unredeemed Auth user:', cleanErr);
      }
    }

    return res.status(500).json({ error: 'Internal server error accepting invitation.' });
  }
});
