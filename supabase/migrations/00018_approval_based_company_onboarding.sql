-- ==============================================================================
-- SITEPOINT 2.0 — Migration 00018: Approval-Based Company Onboarding & Platform Admins
-- ==============================================================================
-- Description:
--   Implements server-authoritative, Super-Admin-approved company onboarding:
--   1. Dedicated `public.sitepoint_admins` allowlist (strictly separated from tenant
--      `company_members` roles and user-editable JWT `user_metadata`).
--   2. `public.company_onboarding_requests` table for public access requests.
--   3. `public.company_onboarding_tokens` table storing SHA-256 hashes of 72-hour,
--      single-use, email-bound onboarding tokens.
--   4. `public.platform_audit_logs` table for immutable administrative audit trails.
--   5. Atomic, concurrency-safe `SECURITY DEFINER` stored procedures for approval,
--      rejection, link regeneration, and Boss + Company provisioning.
--   6. Defense-in-depth RLS & grant hardening: closes direct PostgREST inserts into
--      `companies`, `user_profiles`, `company_members`, and `invitations` by
--      `anon`/`authenticated`, and restricts `accept_invitation_atomic` to `service_role`.
--
-- Compatibility:
--   - Preserves all existing companies, users, sites, recovery codes, and PM/SE invites.
--   - Reuses existing `on_company_created_assign_boss` trigger on `public.companies`
--     without creating duplicate `company_members` rows.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Custom Types
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'onboarding_request_status' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.onboarding_request_status AS ENUM (
      'pending',
      'approved',
      'rejected',
      'completed'
    );
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Platform Super Admin Allowlist (`public.sitepoint_admins`)
-- ------------------------------------------------------------------------------
-- Strictly isolated from `anon` and `authenticated`. Verified only via `service_role`
-- on backend APIs after cryptographic JWT verification (`auth.getUser(token)`).
CREATE TABLE IF NOT EXISTS public.sitepoint_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL CHECK (email = lower(trim(email))),
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now()),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
);

COMMENT ON TABLE public.sitepoint_admins IS
  'Database-backed allowlist of SITEPOINT platform Super Admins. Never exposed to anon or authenticated roles.';

ALTER TABLE public.sitepoint_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sitepoint_admins FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.sitepoint_admins TO service_role;

DROP TRIGGER IF EXISTS update_sitepoint_admins_timestamp ON public.sitepoint_admins;
CREATE TRIGGER update_sitepoint_admins_timestamp
BEFORE UPDATE ON public.sitepoint_admins
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Public Company Onboarding Requests (`public.company_onboarding_requests`)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_onboarding_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL CHECK (char_length(trim(company_name)) >= 2 AND char_length(trim(company_name)) <= 120),
  requested_slug text NOT NULL CHECK (requested_slug ~ '^[a-z0-9-]+$' AND char_length(requested_slug) BETWEEN 2 AND 64),
  boss_full_name text NOT NULL CHECK (char_length(trim(boss_full_name)) >= 2 AND char_length(trim(boss_full_name)) <= 120),
  business_email text NOT NULL CHECK (
    business_email = lower(trim(business_email)) AND
    business_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND
    char_length(business_email) <= 254
  ),
  phone_number text CHECK (phone_number IS NULL OR char_length(trim(phone_number)) <= 40),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  status public.onboarding_request_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.sitepoint_admins(user_id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  rejection_reason text CHECK (rejection_reason IS NULL OR char_length(trim(rejection_reason)) <= 1000),
  approved_company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  submitted_ip inet,
  submitted_user_agent text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now()),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
);

COMMENT ON TABLE public.company_onboarding_requests IS
  'Public company onboarding requests awaiting manual Super Admin review.';

-- Prevent duplicate concurrent open requests (pending or approved) for the same slug or email
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_open_onboarding_slug
  ON public.company_onboarding_requests (requested_slug)
  WHERE status IN ('pending', 'approved');

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_open_onboarding_email
  ON public.company_onboarding_requests (business_email)
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_onboarding_requests_status_created
  ON public.company_onboarding_requests (status, created_at DESC);

ALTER TABLE public.company_onboarding_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.company_onboarding_requests FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.company_onboarding_requests TO service_role;

DROP TRIGGER IF EXISTS update_company_onboarding_requests_timestamp ON public.company_onboarding_requests;
CREATE TRIGGER update_company_onboarding_requests_timestamp
BEFORE UPDATE ON public.company_onboarding_requests
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Single-Use Onboarding Tokens (`public.company_onboarding_tokens`)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_onboarding_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.company_onboarding_requests(id) ON DELETE CASCADE,
  bound_email text NOT NULL CHECK (bound_email = lower(trim(bound_email))),
  token_hash text UNIQUE NOT NULL,
  status public.invitation_status NOT NULL DEFAULT 'pending',
  issued_by uuid NOT NULL REFERENCES public.sitepoint_admins(user_id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now()),
  CONSTRAINT chk_onboarding_token_usage CHECK (
    (status = 'accepted' AND used_at IS NOT NULL) OR
    (status <> 'accepted')
  )
);

COMMENT ON TABLE public.company_onboarding_tokens IS
  'SHA-256 hashes of 72-hour, single-use, email-bound Boss onboarding tokens.';

-- At most one active unused ('pending') onboarding token per request
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_onboarding_token_per_request
  ON public.company_onboarding_tokens (request_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_onboarding_tokens_hash
  ON public.company_onboarding_tokens (token_hash);

CREATE INDEX IF NOT EXISTS idx_onboarding_tokens_request
  ON public.company_onboarding_tokens (request_id, created_at DESC);

ALTER TABLE public.company_onboarding_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.company_onboarding_tokens FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.company_onboarding_tokens TO service_role;

-- ------------------------------------------------------------------------------
-- 5. Platform Administrative Audit Logs (`public.platform_audit_logs`)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
);

COMMENT ON TABLE public.platform_audit_logs IS
  'Immutable platform-level audit log for onboarding requests, approvals, rejections, token generation, and completion.';

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_created
  ON public.platform_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_target
  ON public.platform_audit_logs (target_type, target_id);

ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_audit_logs FROM public, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.platform_audit_logs TO service_role;

-- ------------------------------------------------------------------------------
-- 6. Harden Existing Company & Profile Tables Against Direct Client Registration
-- ------------------------------------------------------------------------------
-- Close direct PostgREST insert paths discovered in Migration 00002 & 00004.
-- All company provisioning and team invitations route exclusively through verified server APIs.

DROP POLICY IF EXISTS "Authenticated users can register a company" ON public.companies;
DROP POLICY IF EXISTS "Boss can delete their company" ON public.companies;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.companies FROM public, anon, authenticated;

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.user_profiles;
REVOKE INSERT, DELETE ON TABLE public.user_profiles FROM public, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.company_members FROM public, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.invitations FROM public, anon, authenticated;

-- Restrict accept_invitation_atomic and handle_new_company_boss execution away from authenticated
REVOKE EXECUTE ON FUNCTION public.accept_invitation_atomic(text, uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_invitation_atomic(text, uuid, text, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.handle_new_company_boss() FROM public, anon, authenticated;

-- Ensure service_role has SELECT on security_audit_logs for administrative diagnostics if needed
GRANT SELECT ON TABLE public.security_audit_logs TO service_role;

-- ------------------------------------------------------------------------------
-- 7. Atomic Approval / Token Issuance Stored Procedure (Super Admin Only)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_company_request_atomic(
  p_request_id uuid,
  p_admin_user_id uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_is_regeneration boolean DEFAULT false,
  p_ip inet DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin record;
  v_req record;
  v_token record;
  v_now timestamptz := pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now());
  v_revoked_count integer := 0;
BEGIN
  IF p_request_id IS NULL OR p_admin_user_id IS NULL OR p_token_hash IS NULL OR p_expires_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_ARGUMENTS', 'error', 'Missing required approval parameters.');
  END IF;

  -- 1. Verify caller is an active platform Super Admin in database allowlist
  SELECT user_id, email, is_active INTO v_admin
  FROM public.sitepoint_admins
  WHERE user_id = p_admin_user_id
    AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED_ADMIN', 'error', 'Forbidden: Active SITEPOINT Super Admin authorization required.');
  END IF;

  -- 2. Lock target onboarding request row exclusively
  SELECT * INTO v_req
  FROM public.company_onboarding_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'REQUEST_NOT_FOUND', 'error', 'Onboarding request not found.');
  END IF;

  IF p_is_regeneration THEN
    IF v_req.status <> 'approved'::public.onboarding_request_status THEN
      RETURN jsonb_build_object('success', false, 'code', 'INVALID_STATUS_FOR_REGENERATE', 'error', 'Only approved requests awaiting onboarding can regenerate a link.');
    END IF;
  ELSE
    IF v_req.status <> 'pending'::public.onboarding_request_status THEN
      RETURN jsonb_build_object('success', false, 'code', 'REQUEST_ALREADY_REVIEWED', 'error', pg_catalog.format('Cannot approve request with status "%s".', v_req.status));
    END IF;
  END IF;

  -- 3. Verify slug is not already taken by a live company
  IF EXISTS (
    SELECT 1 FROM public.companies
    WHERE slug = v_req.requested_slug
  ) THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMPANY_SLUG_CONFLICT', 'error', 'A company with this slug already exists.');
  END IF;

  -- 4. Verify business email does not already belong to an existing profile
  IF EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE login_identifier = v_req.business_email
  ) THEN
    RETURN jsonb_build_object('success', false, 'code', 'BOSS_EMAIL_CONFLICT', 'error', 'An account using this business email already exists.');
  END IF;

  -- 5. Invalidate any prior unused ('pending') tokens for this request
  UPDATE public.company_onboarding_tokens
  SET status = 'revoked'::public.invitation_status,
      revoked_at = v_now
  WHERE request_id = p_request_id
    AND status = 'pending'::public.invitation_status;
  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  -- 6. Update request status and review metadata
  UPDATE public.company_onboarding_requests
  SET status = 'approved'::public.onboarding_request_status,
      reviewed_by = p_admin_user_id,
      reviewed_at = COALESCE(reviewed_at, v_now),
      rejection_reason = NULL,
      updated_at = v_now
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  -- 7. Insert new single-use 72-hour SHA-256 token hash bound to request + exact email
  INSERT INTO public.company_onboarding_tokens (
    request_id,
    bound_email,
    token_hash,
    status,
    issued_by,
    expires_at
  ) VALUES (
    p_request_id,
    v_req.business_email,
    p_token_hash,
    'pending'::public.invitation_status,
    p_admin_user_id,
    p_expires_at
  )
  RETURNING id, request_id, bound_email, status, expires_at, created_at INTO v_token;

  -- 8. Record immutable platform audit log (never logs raw tokens)
  INSERT INTO public.platform_audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata,
    ip_address,
    user_agent
  ) VALUES (
    p_admin_user_id,
    CASE WHEN p_is_regeneration THEN 'ONBOARDING_LINK_REGENERATED' ELSE 'ONBOARDING_REQUEST_APPROVED' END,
    'company_onboarding_request',
    p_request_id::text,
    jsonb_build_object(
      'company_name', v_req.company_name,
      'requested_slug', v_req.requested_slug,
      'bound_email', v_req.business_email,
      'token_id', v_token.id,
      'expires_at', p_expires_at,
      'invalidated_prior_tokens', v_revoked_count
    ),
    p_ip,
    p_user_agent
  );

  RETURN jsonb_build_object(
    'success', true,
    'request', row_to_json(v_req),
    'token', row_to_json(v_token),
    'invalidatedPriorTokens', v_revoked_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_company_request_atomic(uuid, uuid, text, timestamptz, boolean, inet, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_company_request_atomic(uuid, uuid, text, timestamptz, boolean, inet, text) TO service_role;

-- ------------------------------------------------------------------------------
-- 8. Atomic Rejection Stored Procedure (Super Admin Only)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_company_request_atomic(
  p_request_id uuid,
  p_admin_user_id uuid,
  p_rejection_reason text,
  p_ip inet DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin record;
  v_req record;
  v_clean_reason text := pg_catalog.trim(COALESCE(p_rejection_reason, ''));
  v_now timestamptz := pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now());
BEGIN
  IF p_request_id IS NULL OR p_admin_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_ARGUMENTS', 'error', 'Request ID and admin user ID are required.');
  END IF;

  IF char_length(v_clean_reason) < 3 OR char_length(v_clean_reason) > 1000 THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_REASON', 'error', 'A rejection reason (3 to 1000 characters) is required.');
  END IF;

  SELECT user_id INTO v_admin
  FROM public.sitepoint_admins
  WHERE user_id = p_admin_user_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED_ADMIN', 'error', 'Forbidden: Active SITEPOINT Super Admin authorization required.');
  END IF;

  SELECT * INTO v_req
  FROM public.company_onboarding_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'REQUEST_NOT_FOUND', 'error', 'Onboarding request not found.');
  END IF;

  IF v_req.status NOT IN ('pending'::public.onboarding_request_status, 'approved'::public.onboarding_request_status) THEN
    RETURN jsonb_build_object('success', false, 'code', 'REQUEST_CANNOT_BE_REJECTED', 'error', pg_catalog.format('Cannot reject request with status "%s".', v_req.status));
  END IF;

  -- Revoke any active unused tokens if rejecting an approved-but-unredeemed request
  UPDATE public.company_onboarding_tokens
  SET status = 'revoked'::public.invitation_status,
      revoked_at = v_now
  WHERE request_id = p_request_id
    AND status = 'pending'::public.invitation_status;

  UPDATE public.company_onboarding_requests
  SET status = 'rejected'::public.onboarding_request_status,
      reviewed_by = p_admin_user_id,
      reviewed_at = v_now,
      rejection_reason = v_clean_reason,
      updated_at = v_now
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  INSERT INTO public.platform_audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata,
    ip_address,
    user_agent
  ) VALUES (
    p_admin_user_id,
    'ONBOARDING_REQUEST_REJECTED',
    'company_onboarding_request',
    p_request_id::text,
    jsonb_build_object(
      'company_name', v_req.company_name,
      'requested_slug', v_req.requested_slug,
      'business_email', v_req.business_email,
      'rejection_reason', v_clean_reason
    ),
    p_ip,
    p_user_agent
  );

  RETURN jsonb_build_object(
    'success', true,
    'request', row_to_json(v_req)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reject_company_request_atomic(uuid, uuid, text, inet, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_company_request_atomic(uuid, uuid, text, inet, text) TO service_role;

-- ------------------------------------------------------------------------------
-- 9. Atomic Company & Boss Onboarding Acceptance Procedure (`service_role` Only)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_company_onboarding_atomic(
  p_token_hash text,
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_recovery_code_hash text,
  p_phone_number text DEFAULT NULL,
  p_ip inet DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token record;
  v_req record;
  v_company record;
  v_member record;
  v_clean_email text := lower(pg_catalog.trim(COALESCE(p_email, '')));
  v_clean_name text := pg_catalog.trim(COALESCE(p_full_name, ''));
  v_now timestamptz := pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now());
BEGIN
  IF p_token_hash IS NULL OR p_user_id IS NULL OR v_clean_email = '' OR char_length(v_clean_name) < 2 OR p_recovery_code_hash IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_ARGUMENTS', 'error', 'Missing required onboarding completion fields.');
  END IF;

  -- 1. Lock token row exclusively first
  SELECT * INTO v_token
  FROM public.company_onboarding_tokens
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'TOKEN_NOT_FOUND', 'error', 'Onboarding link is invalid.');
  END IF;

  IF v_token.status = 'revoked'::public.invitation_status THEN
    RETURN jsonb_build_object('success', false, 'code', 'TOKEN_REVOKED', 'error', 'This onboarding link has been revoked or superseded by a newer link.');
  END IF;

  IF v_token.status = 'accepted'::public.invitation_status THEN
    RETURN jsonb_build_object('success', false, 'code', 'TOKEN_ALREADY_USED', 'error', 'This onboarding link has already been used.');
  END IF;

  IF v_token.status = 'expired'::public.invitation_status OR v_token.expires_at <= v_now THEN
    RETURN jsonb_build_object('success', false, 'code', 'TOKEN_EXPIRED', 'error', 'This onboarding link has expired. Please request a new link from your SITEPOINT administrator.');
  END IF;

  -- 2. Enforce exact email binding
  IF v_token.bound_email <> v_clean_email THEN
    RETURN jsonb_build_object('success', false, 'code', 'EMAIL_MISMATCH', 'error', 'Business email does not match the approved onboarding invitation.');
  END IF;

  -- 3. Lock parent request row and confirm status = 'approved'
  SELECT * INTO v_req
  FROM public.company_onboarding_requests
  WHERE id = v_token.request_id
  FOR UPDATE;

  IF NOT FOUND OR v_req.status <> 'approved'::public.onboarding_request_status THEN
    RETURN jsonb_build_object('success', false, 'code', 'REQUEST_NOT_APPROVED', 'error', 'Onboarding request is not in an approved state.');
  END IF;

  IF v_req.business_email <> v_clean_email THEN
    RETURN jsonb_build_object('success', false, 'code', 'EMAIL_MISMATCH', 'error', 'Business email does not match the approved onboarding request.');
  END IF;

  -- 4. Guard against duplicate company slug or duplicate profile
  IF EXISTS (SELECT 1 FROM public.companies WHERE slug = v_req.requested_slug) THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMPANY_SLUG_EXISTS', 'error', 'Company slug is already registered.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE id = p_user_id OR login_identifier = v_clean_email) THEN
    RETURN jsonb_build_object('success', false, 'code', 'USER_ALREADY_EXISTS', 'error', 'An account for this user already exists.');
  END IF;

  -- 5. Consume token atomically
  UPDATE public.company_onboarding_tokens
  SET status = 'accepted'::public.invitation_status,
      used_at = v_now,
      used_by_user_id = p_user_id
  WHERE id = v_token.id
    AND status = 'pending'::public.invitation_status;

  -- 6. Create User Profile
  INSERT INTO public.user_profiles (
    id,
    login_identifier,
    full_name,
    phone_number
  ) VALUES (
    p_user_id,
    v_clean_email,
    v_clean_name,
    COALESCE(NULLIF(pg_catalog.trim(COALESCE(p_phone_number, '')), ''), v_req.phone_number)
  );

  -- 7. Create Company Record
  -- NOTE: Existing trigger `on_company_created_assign_boss` automatically inserts the active Boss membership.
  INSERT INTO public.companies (
    name,
    slug,
    created_by
  ) VALUES (
    v_req.company_name,
    v_req.requested_slug,
    p_user_id
  )
  RETURNING id, name, slug, created_at INTO v_company;

  -- Verify Boss membership was created by trigger (fallback insert only if trigger was absent)
  SELECT * INTO v_member
  FROM public.company_members
  WHERE company_id = v_company.id
    AND user_id = p_user_id
    AND role = 'boss'::public.user_role
    AND status = 'active'::public.member_status;

  IF NOT FOUND THEN
    INSERT INTO public.company_members (company_id, user_id, role, status)
    VALUES (v_company.id, p_user_id, 'boss'::public.user_role, 'active'::public.member_status)
    RETURNING * INTO v_member;
  END IF;

  -- 8. Store Master Boss Recovery Code Hash
  INSERT INTO public.boss_recovery_codes (
    company_id,
    user_id,
    code_hash
  ) VALUES (
    v_company.id,
    p_user_id,
    p_recovery_code_hash
  );

  -- 9. Mark onboarding request completed
  UPDATE public.company_onboarding_requests
  SET status = 'completed'::public.onboarding_request_status,
      approved_company_id = v_company.id,
      updated_at = v_now
  WHERE id = v_req.id;

  -- 10. Write Tenant & Platform Audit Logs (never logging raw tokens or recovery codes)
  INSERT INTO public.security_audit_logs (
    company_id,
    actor_id,
    action,
    target_id,
    metadata,
    ip_address,
    user_agent
  ) VALUES (
    v_company.id,
    p_user_id,
    'COMPANY_ONBOARDED',
    v_company.id::text,
    jsonb_build_object(
      'company_name', v_company.name,
      'slug', v_company.slug,
      'login_identifier', v_clean_email,
      'onboarding_request_id', v_req.id
    ),
    p_ip,
    p_user_agent
  );

  INSERT INTO public.platform_audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata,
    ip_address,
    user_agent
  ) VALUES (
    p_user_id,
    'ONBOARDING_COMPLETED',
    'company_onboarding_request',
    v_req.id::text,
    jsonb_build_object(
      'company_id', v_company.id,
      'company_name', v_company.name,
      'slug', v_company.slug,
      'token_id', v_token.id
    ),
    p_ip,
    p_user_agent
  );

  RETURN jsonb_build_object(
    'success', true,
    'company', row_to_json(v_company),
    'user', jsonb_build_object(
      'id', p_user_id,
      'email', v_clean_email,
      'loginIdentifier', v_clean_email,
      'fullName', v_clean_name
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_company_onboarding_atomic(text, uuid, text, text, text, text, inet, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_company_onboarding_atomic(text, uuid, text, text, text, text, inet, text) TO service_role;

COMMIT;
