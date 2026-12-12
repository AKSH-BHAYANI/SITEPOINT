/**
 * SITEPOINT 2.0 — Secure Invitations Route Handler (Hono)
 * Phase: Cloudflare Pages Migration
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { getServerSupabaseClient } from '../lib/supabase.ts';
import { verifyActiveSession } from '../lib/auth-middleware.ts';
import { sha256Hex } from './auth.ts';
import { AppBaseUrlError, buildTokenLink, resolveValidatedAppBaseUrl } from '../lib/url.ts';

export const invitationsRoute = new Hono<AppEnv>();

function normalizeIdentifierPrefix(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

function generateRandomTokenHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

type VerifyBossResult =
  | { success: false; error: string; code?: string; status: 401 | 403 | 503 }
  | { success: true; user: any; companyId: string; serverSupabase: any };

async function verifyActiveBoss(c: any): Promise<VerifyBossResult> {
  const session = await verifyActiveSession(c);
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
      status: 403 as const,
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
 */
invitationsRoute.get('/invitations', async (c) => {
  try {
    const auth = await verifyActiveBoss(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, serverSupabase } = auth;

    const { data: invitations, error } = await serverSupabase
      .from('invitations')
      .select('id, login_identifier, assigned_role, status, expires_at, created_at, accepted_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false });

    if (error) {
      return c.json({ error: `Failed to fetch invitations: ${error.message}` }, 500);
    }

    return c.json({
      success: true,
      invitations: (invitations || []).map((inv: any) => ({
        id: inv.id,
        loginIdentifier: inv.login_identifier,
        assignedRole: inv.assigned_role,
        status: inv.status,
        expiresAt: inv.expires_at,
        createdAt: inv.created_at,
        acceptedAt: inv.accepted_at,
      })),
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Error fetching invitations:', err);
    return c.json({ error: 'Internal server error fetching invitations.' }, 500);
  }
});

/**
 * POST /api/invitations
 */
invitationsRoute.post('/invitations', async (c) => {
  try {
    const auth = await verifyActiveBoss(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const { assignedRole, identifierPrefix, expiresInDays = 7 } = body;

    if (assignedRole !== 'project_manager' && assignedRole !== 'site_engineer') {
      return c.json({
        error: 'Invalid role. Invitations can only be issued for project_manager or site_engineer.',
      }, 400);
    }

    const cleanPrefix = normalizeIdentifierPrefix(identifierPrefix || '');
    if (!cleanPrefix || cleanPrefix.length < 2) {
      return c.json({
        error: 'Valid identifier handle prefix is required (minimum 2 characters).',
      }, 400);
    }

    const days = parseInt(String(expiresInDays), 10);
    if (isNaN(days) || days < 1 || days > 30) {
      return c.json({
        error: 'Expiration duration must be between 1 and 30 days.',
      }, 400);
    }

    const { data: company, error: compError } = await serverSupabase
      .from('companies')
      .select('name, slug')
      .eq('id', companyId)
      .single();

    if (compError || !company) {
      return c.json({ error: 'Failed to resolve company details.' }, 500);
    }

    const cleanedSlug = String(company.slug || 'company')
      .toLowerCase()
      .replace(/-(pvt-ltd|private-limited|limited|ltd|llp|inc|corp)$/i, '')
      .replace(/-(construction|constructions|builders|infra|projects|enterprises)$/i, '')
      .replace(/-+$/, '');
    const shortSlug = (cleanedSlug || String(company.slug || 'company').toLowerCase()).slice(0, 14).replace(/-+$/, '') || 'co';
    const normalizedIdentifier = `${cleanPrefix}@${shortSlug}.app`.toLowerCase();

    const { data: existingProfile } = await serverSupabase
      .from('user_profiles')
      .select('id')
      .eq('login_identifier', normalizedIdentifier)
      .maybeSingle();

    if (existingProfile) {
      return c.json({
        error: `A user with login identifier '${normalizedIdentifier}' already exists.`,
      }, 400);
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
      return c.json({
        error: `An active pending invitation for '${normalizedIdentifier}' is already open.`,
      }, 400);
    }

    let baseOrigin: string;
    try {
      baseOrigin = resolveValidatedAppBaseUrl(c.env, c.req.url);
    } catch (urlErr: any) {
      return c.json({
        error: urlErr instanceof AppBaseUrlError ? urlErr.message : 'Invalid application base URL configuration.',
        code: 'APP_BASE_URL_INVALID',
      }, 503);
    }

    const rawToken = generateRandomTokenHex(32);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    const { data: newInvitation, error: insertError } = await serverSupabase
      .from('invitations')
      .insert({
        company_id: companyId,
        login_identifier: normalizedIdentifier,
        assigned_role: assignedRole,
        token_hash: tokenHash,
        invited_by: user.id,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('id, company_id, login_identifier, assigned_role, status, expires_at, created_at')
      .single();

    if (insertError || !newInvitation) {
      return c.json({
        error: `Failed to create invitation: ${insertError?.message || 'Database error'}`,
      }, 500);
    }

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
          expires_at: expiresAt,
        },
      });

    const inviteLink = buildTokenLink(baseOrigin, 'token', rawToken);

    return c.json({
      success: true,
      message: 'Invitation generated successfully.',
      invitation: {
        id: newInvitation.id,
        companyId: newInvitation.company_id,
        loginIdentifier: newInvitation.login_identifier,
        assignedRole: newInvitation.assigned_role,
        status: newInvitation.status,
        expiresAt: newInvitation.expires_at,
        createdAt: newInvitation.created_at,
      },
      rawToken,
      inviteLink,
    }, 201);
  } catch (err: any) {
    console.error('[SITEPOINT] Error creating invitation:', err);
    return c.json({ error: 'Internal server error creating invitation.' }, 500);
  }
});

/**
 * POST /api/invitations/:id/revoke
 */
invitationsRoute.post('/invitations/:id/revoke', async (c) => {
  try {
    const auth = await verifyActiveBoss(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, serverSupabase } = auth;
    const invitationId = c.req.param('id');

    const { data: invitation, error: fetchError } = await serverSupabase
      .from('invitations')
      .select('id, status, login_identifier')
      .eq('id', invitationId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !invitation) {
      return c.json({ error: 'Invitation not found in your company.' }, 404);
    }

    if (invitation.status !== 'pending') {
      return c.json({
        error: `Cannot revoke invitation with status '${invitation.status}'. Only pending invitations can be revoked.`,
      }, 400);
    }

    const { error: updateError } = await serverSupabase
      .from('invitations')
      .update({ status: 'revoked' })
      .eq('id', invitationId)
      .eq('company_id', companyId)
      .eq('status', 'pending');

    if (updateError) {
      return c.json({ error: `Failed to revoke invitation: ${updateError.message}` }, 500);
    }

    await serverSupabase
      .from('security_audit_logs')
      .insert({
        company_id: companyId,
        actor_id: user.id,
        action: 'INVITATION_REVOKED',
        target_id: invitationId,
        metadata: {
          login_identifier: invitation.login_identifier,
        },
      });

    return c.json({
      success: true,
      message: 'Invitation successfully revoked.',
    }, 200);
  } catch (err: any) {
    console.error('[SITEPOINT] Error revoking invitation:', err);
    return c.json({ error: 'Internal server error revoking invitation.' }, 500);
  }
});

/**
 * Validation logic shared by GET & POST /api/invitations/validate
 */
async function handleValidateInvitation(c: any, rawToken: string | undefined) {
  if (!rawToken || typeof rawToken !== 'string') {
    return c.json({
      valid: false,
      error: 'Missing or invalid invitation token.',
      reason: 'NOT_FOUND',
    }, 400);
  }

  const serverSupabase = getServerSupabaseClient(c.env);
  if (!serverSupabase) {
    return c.json({ valid: false, error: 'Database service unavailable.' }, 503);
  }

  const tokenHash = await sha256Hex(rawToken.trim());

  const { data: invitation, error } = await serverSupabase
    .from('invitations')
    .select('id, company_id, login_identifier, assigned_role, status, expires_at, company:companies(name, slug, status)')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !invitation) {
    return c.json({
      valid: false,
      error: 'Invitation not found or invalid token.',
      reason: 'NOT_FOUND',
    }, 404);
  }

  const now = new Date();
  const expiresAt = new Date(invitation.expires_at);

  if (invitation.status === 'revoked') {
    return c.json({
      valid: false,
      error: 'This invitation has been revoked by the company Boss.',
      reason: 'REVOKED',
    }, 400);
  }

  if (invitation.status === 'accepted') {
    return c.json({
      valid: false,
      error: 'This invitation has already been accepted and redeemed.',
      reason: 'ALREADY_ACCEPTED',
    }, 400);
  }

  if (invitation.status === 'expired' || expiresAt <= now) {
    return c.json({
      valid: false,
      error: 'This invitation has expired. Please ask your company Boss to issue a new one.',
      reason: 'EXPIRED',
    }, 400);
  }

  const comp = Array.isArray(invitation.company) ? invitation.company[0] : invitation.company;

  if (!comp || comp.status !== 'active') {
    if (comp?.status === 'suspended') {
      return c.json({
        valid: false,
        error: 'This company account is currently suspended. Invitations cannot be accepted while suspended.',
        reason: 'COMPANY_SUSPENDED',
        code: 'COMPANY_SUSPENDED',
      }, 403);
    }
    if (comp?.status === 'archived') {
      return c.json({
        valid: false,
        error: 'This company account has been archived. Invitations are no longer active.',
        reason: 'COMPANY_ARCHIVED',
        code: 'COMPANY_ARCHIVED',
      }, 403);
    }
    return c.json({
      valid: false,
      error: 'This company account is unavailable or not active. Invitations cannot be accepted.',
      reason: 'COMPANY_INACTIVE',
      code: 'COMPANY_INACTIVE',
    }, 403);
  }

  return c.json({
    valid: true,
    invitation: {
      id: invitation.id,
      companyName: comp?.name || 'Company',
      companySlug: comp?.slug || 'company',
      assignedRole: invitation.assigned_role,
      loginIdentifier: invitation.login_identifier,
      expiresAt: invitation.expires_at,
      status: invitation.status,
    },
  }, 200);
}

invitationsRoute.get('/invitations/validate', async (c) => {
  return handleValidateInvitation(c, c.req.query('token'));
});

invitationsRoute.post('/invitations/validate', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  return handleValidateInvitation(c, body.token);
});

/**
 * POST /api/invitations/accept
 */
invitationsRoute.post('/invitations/accept', async (c) => {
  const correlationId = crypto.randomUUID();
  let createdAuthUserId: string | null = null;
  let serverSupabase: any = null;

  try {
    const body = await c.req.json().catch(() => ({}));
    const { token, fullName, password, phoneNumber } = body;

    if (!token || typeof token !== 'string' || token.trim().length < 10) {
      return c.json({ error: 'Valid invitation token is required.' }, 400);
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return c.json({ error: 'Full name must be at least 2 characters.' }, 400);
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters long.' }, 400);
    }

    serverSupabase = getServerSupabaseClient(c.env);
    if (!serverSupabase) {
      return c.json({ error: 'Database service unavailable.' }, 503);
    }

    const tokenHash = await sha256Hex(token.trim());

    const { data: invitation, error: invError } = await serverSupabase
      .from('invitations')
      .select('id, company_id, login_identifier, assigned_role, status, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (invError || !invitation) {
      return c.json({ error: 'Invitation not found or invalid token.' }, 404);
    }

    const now = new Date();
    const expiresAt = new Date(invitation.expires_at);

    if (invitation.status === 'revoked') {
      return c.json({ error: 'This invitation has been revoked.' }, 400);
    }

    if (invitation.status === 'accepted') {
      return c.json({ error: 'This invitation has already been accepted.' }, 400);
    }

    if (invitation.status === 'expired' || expiresAt <= now) {
      return c.json({ error: 'This invitation has expired.' }, 400);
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
      return c.json({
        error:
          code === 'COMPANY_SUSPENDED'
            ? 'This company account is currently suspended. Invitations cannot be accepted.'
            : code === 'COMPANY_ARCHIVED'
            ? 'This company account has been archived. Invitations cannot be accepted.'
            : 'Unable to verify active company status for this invitation.',
        code,
      }, 403);
    }

    // Create Auth user in Supabase Auth
    const { data: authData, error: authError } = await serverSupabase.auth.admin.createUser({
      email: invitation.login_identifier,
      password: password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName.trim(),
        role: invitation.assigned_role,
      },
    });

    if (authError || !authData?.user) {
      return c.json({
        error: authError?.message || 'Failed to initialize authentication user account.',
      }, 400);
    }

    createdAuthUserId = authData.user.id;
    const userId = authData.user.id;

    // Database RPC 'accept_invitation_atomic'
    let rpcSucceeded = false;
    let rpcErrorDetail: string | null = null;

    try {
      const { data: rpcResult, error: rpcErr } = await serverSupabase.rpc('accept_invitation_atomic', {
        p_token_hash: tokenHash,
        p_user_id: userId,
        p_full_name: fullName.trim(),
        p_phone_number: phoneNumber || null,
      });

      if (!rpcErr && rpcResult?.success) {
        rpcSucceeded = true;
      } else if (rpcErr) {
        rpcErrorDetail = rpcErr.message;
      }
    } catch (e: any) {
      rpcErrorDetail = e?.message || 'RPC execution error';
    }

    if (!rpcSucceeded) {
      // Fallback conditional execution
      const { data: updatedRows, error: updateErr } = await serverSupabase
        .from('invitations')
        .update({
          status: 'accepted',
          accepted_at: new Date().toISOString(),
        })
        .eq('token_hash', tokenHash)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .select('id, company_id, login_identifier, assigned_role');

      if (updateErr || !updatedRows || updatedRows.length === 0) {
        await serverSupabase.auth.admin.deleteUser(userId);
        return c.json({
          error: rpcErrorDetail || 'Invitation could not be accepted. It may have expired or already been accepted.',
        }, 400);
      }

      const { error: profErr } = await serverSupabase
        .from('user_profiles')
        .insert({
          id: userId,
          login_identifier: invitation.login_identifier,
          full_name: fullName.trim(),
          phone_number: phoneNumber || null,
        });

      if (profErr) {
        await serverSupabase.from('invitations').update({ status: 'pending', accepted_at: null }).eq('id', invitation.id);
        await serverSupabase.auth.admin.deleteUser(userId);
        return c.json({ error: `Failed to create user profile: ${profErr.message}` }, 500);
      }

      const { error: memberErr } = await serverSupabase
        .from('company_members')
        .insert({
          company_id: invitation.company_id,
          user_id: userId,
          role: invitation.assigned_role,
          status: 'active',
        });

      if (memberErr) {
        await serverSupabase.from('user_profiles').delete().eq('id', userId);
        await serverSupabase.from('invitations').update({ status: 'pending', accepted_at: null }).eq('id', invitation.id);
        await serverSupabase.auth.admin.deleteUser(userId);
        return c.json({ error: `Failed to assign company membership: ${memberErr.message}` }, 500);
      }

      await serverSupabase
        .from('security_audit_logs')
        .insert({
          company_id: invitation.company_id,
          actor_id: userId,
          action: 'INVITATION_ACCEPTED',
          target_id: invitation.id,
          metadata: {
            assigned_role: invitation.assigned_role,
            login_identifier: invitation.login_identifier,
          },
        });
    }

    return c.json({
      success: true,
      message: 'Invitation accepted and account successfully created.',
      user: {
        id: userId,
        loginIdentifier: invitation.login_identifier,
        fullName: fullName.trim(),
      },
      membership: {
        companyId: invitation.company_id,
        role: invitation.assigned_role,
        status: 'active',
      },
    }, 200);
  } catch (err: any) {
    console.error(`[SITEPOINT] Error accepting invitation (CorrelationId=${correlationId}):`, err);

    if (serverSupabase && createdAuthUserId) {
      try {
        await serverSupabase.auth.admin.deleteUser(createdAuthUserId);
      } catch (cleanErr) {
        console.error('[SITEPOINT] Rollback error purging unredeemed Auth user:', cleanErr);
      }
    }

    return c.json({ error: 'Internal server error accepting invitation.' }, 500);
  }
});
