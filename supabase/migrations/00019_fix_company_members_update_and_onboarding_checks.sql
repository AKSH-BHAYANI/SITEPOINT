-- ==============================================================================
-- SITEPOINT 2.0 — Migration 00019: Fix company_members service_role UPDATE Grant,
--                                  PostgreSQL pg_catalog.btrim() RPC Compatibility,
--                                  & Harden Onboarding Email Collision Checks
-- ==============================================================================
-- Audit & Pre-Staging Remediation:
--   1. Migration 00003 granted SELECT, DELETE and Migration 00004 granted INSERT
--      on public.company_members to service_role, while Migration 00018 revoked
--      INSERT, UPDATE, DELETE from public, anon, authenticated.
--      PATCH /api/company/members/:userId/status executes:
--        .from('company_members').update({ status }).eq('user_id', ...).eq('company_id', ...).select('*')
--      and trigger `update_company_members_timestamp` (calling `public.handle_updated_at()`)
--      writes `NEW.updated_at`.
--      Grant minimum required column-level UPDATE (status, updated_at) to
--      service_role while keeping public, anon, and authenticated revoked.
--   2. PostgreSQL does NOT provide a `pg_catalog.trim(...)` function (`TRIM(...)` is SQL
--      parser syntax rewritten to `pg_catalog.btrim(...)`). Under `SET search_path = ''`,
--      calling `pg_catalog.trim(...)` raises `function pg_catalog.trim(...) does not exist`.
--      Use `pg_catalog.btrim(...)` across `approve_company_request_atomic`,
--      `reject_company_request_atomic`, and `accept_company_onboarding_atomic`.
--   3. Upgrade `public.approve_company_request_atomic` to reject onboarding approval
--      if the business email already exists in `public.sitepoint_admins` or `auth.users`
--      (in addition to `public.user_profiles`).
-- ==============================================================================

BEGIN;

-- 1. Preserve strict client restrictions and grant minimum UPDATE columns to service_role
REVOKE UPDATE ON TABLE public.company_members FROM public, anon, authenticated;
GRANT UPDATE (status, updated_at) ON TABLE public.company_members TO service_role;

-- 2. Harden approve_company_request_atomic with pg_catalog.btrim & Super Admin / auth.users collision checks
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

  -- 4. Verify business email does not belong to an existing user profile, Super Admin, or Auth user
  IF EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE login_identifier = v_req.business_email
  ) OR EXISTS (
    SELECT 1 FROM public.sitepoint_admins
    WHERE email = v_req.business_email
  ) OR EXISTS (
    SELECT 1 FROM auth.users
    WHERE pg_catalog.lower(pg_catalog.btrim(COALESCE(email::pg_catalog.text, ''))) = v_req.business_email
  ) THEN
    RETURN jsonb_build_object('success', false, 'code', 'BOSS_EMAIL_CONFLICT', 'error', 'An account or administrator email using this business email already exists.');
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
    p_request_id::pg_catalog.text,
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

-- 3. Fix pg_catalog.trim -> pg_catalog.btrim in reject_company_request_atomic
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
  v_clean_reason text := pg_catalog.btrim(COALESCE(p_rejection_reason, ''));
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
    p_request_id::pg_catalog.text,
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

-- 4. Fix pg_catalog.trim -> pg_catalog.btrim in accept_company_onboarding_atomic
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
  v_clean_email text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
  v_clean_name text := pg_catalog.btrim(COALESCE(p_full_name, ''));
  v_now timestamptz := pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now());
BEGIN
  IF p_token_hash IS NULL OR p_user_id IS NULL OR v_clean_email = '' OR char_length(v_clean_name) < 2 OR p_recovery_code_hash IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_ARGUMENTS', 'error', 'Missing required onboarding completion fields.');
  END IF;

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

  IF v_token.bound_email <> v_clean_email THEN
    RETURN jsonb_build_object('success', false, 'code', 'EMAIL_MISMATCH', 'error', 'Business email does not match the approved onboarding invitation.');
  END IF;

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

  IF EXISTS (SELECT 1 FROM public.companies WHERE slug = v_req.requested_slug) THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMPANY_SLUG_EXISTS', 'error', 'Company slug is already registered.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE id = p_user_id OR login_identifier = v_clean_email) THEN
    RETURN jsonb_build_object('success', false, 'code', 'USER_ALREADY_EXISTS', 'error', 'An account for this user already exists.');
  END IF;

  UPDATE public.company_onboarding_tokens
  SET status = 'accepted'::public.invitation_status,
      used_at = v_now,
      used_by_user_id = p_user_id
  WHERE id = v_token.id
    AND status = 'pending'::public.invitation_status;

  INSERT INTO public.user_profiles (
    id,
    login_identifier,
    full_name,
    phone_number
  ) VALUES (
    p_user_id,
    v_clean_email,
    v_clean_name,
    COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_phone_number, '')), ''), v_req.phone_number)
  );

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

  INSERT INTO public.boss_recovery_codes (
    company_id,
    user_id,
    code_hash
  ) VALUES (
    v_company.id,
    p_user_id,
    p_recovery_code_hash
  );

  UPDATE public.company_onboarding_requests
  SET status = 'completed'::public.onboarding_request_status,
      approved_company_id = v_company.id,
      updated_at = v_now
  WHERE id = v_req.id;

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
    v_company.id::pg_catalog.text,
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
    v_req.id::pg_catalog.text,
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
