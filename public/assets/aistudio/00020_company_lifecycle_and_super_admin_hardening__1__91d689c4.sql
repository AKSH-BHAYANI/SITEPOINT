-- =============================================================================
-- SITEPOINT Migration 00020
-- Company lifecycle management + database-level tenant suspension enforcement
--
-- Prerequisites:
--   - 00018_approval_based_company_onboarding.sql
--   - 00019_fix_company_members_update_and_onboarding_checks.sql
--
-- Lifecycle:
--   active    -> normal tenant access
--   suspended -> tenant access blocked; reversible by Super Admin
--   archived  -> terminated/archived; tenant access blocked; reversible ONLY
--                by Super Admin. No company data is deleted.
--
-- IMPORTANT:
--   Apply to STAGING first. This migration has not been executed against your
--   Supabase project and must be reviewed/tested before production.
-- =============================================================================

BEGIN;

-- 1. Lifecycle enum (idempotent for safe migration re-runs in controlled tooling)
DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_type t
    JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'company_status'
  ) THEN
    CREATE TYPE public.company_status AS ENUM (
      'active',
      'suspended',
      'archived'
    );
  END IF;
END;
$migration$;

-- 2. Company lifecycle columns.
-- Existing companies are backfilled as active; no tenant data is changed/deleted.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS status public.company_status
    NOT NULL DEFAULT 'active'::public.company_status,
  ADD COLUMN IF NOT EXISTS status_reason text,
  ADD COLUMN IF NOT EXISTS status_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS status_updated_by uuid
    REFERENCES public.sitepoint_admins(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid
    REFERENCES public.sitepoint_admins(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archive_reason text;

UPDATE public.companies
SET status = 'active'::public.company_status
WHERE status IS NULL;

ALTER TABLE public.companies
  ALTER COLUMN status SET DEFAULT 'active'::public.company_status,
  ALTER COLUMN status SET NOT NULL;

COMMENT ON COLUMN public.companies.status IS
  'Tenant lifecycle state. Only active companies may use tenant application features.';
COMMENT ON COLUMN public.companies.status_reason IS
  'Reason supplied for the most recent lifecycle status transition.';
COMMENT ON COLUMN public.companies.status_updated_at IS
  'Timestamp of the most recent lifecycle status transition.';
COMMENT ON COLUMN public.companies.status_updated_by IS
  'SITEPOINT Super Admin user ID responsible for the most recent lifecycle transition.';
COMMENT ON COLUMN public.companies.archived_at IS
  'Timestamp of the most recent archive/termination action; cleared on restoration.';
COMMENT ON COLUMN public.companies.archived_by IS
  'SITEPOINT Super Admin responsible for the current archive; cleared on restoration.';
COMMENT ON COLUMN public.companies.archive_reason IS
  'Reason for the current archive/termination; cleared on restoration.';

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.companies'::pg_catalog.regclass
      AND conname = 'companies_status_reason_length_check'
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_status_reason_length_check
      CHECK (
        status_reason IS NULL
        OR pg_catalog.char_length(pg_catalog.btrim(status_reason)) BETWEEN 3 AND 1000
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.companies'::pg_catalog.regclass
      AND conname = 'companies_archive_reason_length_check'
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_archive_reason_length_check
      CHECK (
        archive_reason IS NULL
        OR pg_catalog.char_length(pg_catalog.btrim(archive_reason)) BETWEEN 3 AND 1000
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.companies'::pg_catalog.regclass
      AND conname = 'companies_archive_metadata_consistency_check'
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_archive_metadata_consistency_check
      CHECK (
        (
          status = 'archived'::public.company_status
          AND archived_at IS NOT NULL
          AND archive_reason IS NOT NULL
        )
        OR
        (
          status <> 'archived'::public.company_status
          AND archived_at IS NULL
          AND archived_by IS NULL
          AND archive_reason IS NULL
        )
      ) NOT VALID;
  END IF;
END;
$migration$;

-- Validate after existing rows have been backfilled. Existing companies are active,
-- so they satisfy the archive metadata constraint.
ALTER TABLE public.companies
  VALIDATE CONSTRAINT companies_archive_metadata_consistency_check;

CREATE INDEX IF NOT EXISTS idx_companies_status_created_at
  ON public.companies (status, created_at DESC);

-- 3. Replace RLS helper functions so tenant membership is valid only when the
-- parent company is active. SECURITY DEFINER prevents recursive companies RLS
-- evaluation when these helpers are called by companies policies.
CREATE OR REPLACE FUNCTION public.is_company_member(comp_id pg_catalog.uuid)
RETURNS pg_catalog.bool
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_members AS cm
    JOIN public.companies AS c
      ON c.id = cm.company_id
    WHERE cm.company_id = comp_id
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'::public.member_status
      AND c.status = 'active'::public.company_status
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_company_boss(comp_id pg_catalog.uuid)
RETURNS pg_catalog.bool
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_members AS cm
    JOIN public.companies AS c
      ON c.id = cm.company_id
    WHERE cm.company_id = comp_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
      AND c.status = 'active'::public.company_status
  );
$function$;

REVOKE EXECUTE ON FUNCTION public.is_company_member(pg_catalog.uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_company_member(pg_catalog.uuid)
  TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_company_boss(pg_catalog.uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_company_boss(pg_catalog.uuid)
  TO authenticated;

-- 4. Atomic lifecycle transition RPC.
-- Only service_role may execute this function. The API must first authenticate
-- the caller's Supabase JWT and verify that its user ID is the p_admin_user_id.
-- The function independently verifies that this ID is an active sitepoint_admin.
--
-- Allowed transitions:
--   active    -> suspended | archived
--   suspended -> active    | archived
--   archived  -> active
-- No-op and archived -> suspended transitions are rejected.
CREATE OR REPLACE FUNCTION public.update_company_status_atomic(
  p_company_id pg_catalog.uuid,
  p_admin_user_id pg_catalog.uuid,
  p_new_status public.company_status,
  p_reason text,
  p_ip inet DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_admin_user_id uuid;
  v_company_id uuid;
  v_old_status public.company_status;
  v_clean_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_now timestamptz := pg_catalog.now();
  v_action text;
  v_company_name text;
  v_company_slug text;
BEGIN
  IF p_company_id IS NULL
     OR p_admin_user_id IS NULL
     OR p_new_status IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_ARGUMENTS',
      'error', 'Company, administrator and target status are required.'
    );
  END IF;

  IF pg_catalog.char_length(v_clean_reason) < 3
     OR pg_catalog.char_length(v_clean_reason) > 1000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_REASON',
      'error', 'A reason between 3 and 1000 characters is required.'
    );
  END IF;

  SELECT sa.user_id
  INTO v_admin_user_id
  FROM public.sitepoint_admins AS sa
  WHERE sa.user_id = p_admin_user_id
    AND sa.is_active = true;

  IF v_admin_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'UNAUTHORIZED_ADMIN',
      'error', 'An active SITEPOINT Super Admin is required.'
    );
  END IF;

  SELECT c.id, c.status, c.name, c.slug
  INTO v_company_id, v_old_status, v_company_name, v_company_slug
  FROM public.companies AS c
  WHERE c.id = p_company_id
  FOR UPDATE;

  IF v_company_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'COMPANY_NOT_FOUND',
      'error', 'Company was not found.'
    );
  END IF;

  IF v_old_status = p_new_status THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'STATUS_UNCHANGED',
      'error', 'Company is already in the requested status.'
    );
  END IF;

  IF NOT (
    (v_old_status = 'active'::public.company_status
      AND p_new_status IN (
        'suspended'::public.company_status,
        'archived'::public.company_status
      ))
    OR
    (v_old_status = 'suspended'::public.company_status
      AND p_new_status IN (
        'active'::public.company_status,
        'archived'::public.company_status
      ))
    OR
    (v_old_status = 'archived'::public.company_status
      AND p_new_status = 'active'::public.company_status)
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_STATUS_TRANSITION',
      'error', 'The requested company lifecycle transition is not allowed.'
    );
  END IF;

  IF p_new_status = 'suspended'::public.company_status THEN
    v_action := 'COMPANY_SUSPENDED';
  ELSIF p_new_status = 'archived'::public.company_status THEN
    v_action := 'COMPANY_ARCHIVED';
  ELSIF v_old_status = 'archived'::public.company_status THEN
    v_action := 'COMPANY_RESTORED';
  ELSE
    v_action := 'COMPANY_REACTIVATED';
  END IF;

  UPDATE public.companies
  SET
    status = p_new_status,
    status_reason = v_clean_reason,
    status_updated_at = v_now,
    status_updated_by = p_admin_user_id,
    archived_at = CASE
      WHEN p_new_status = 'archived'::public.company_status THEN v_now
      WHEN v_old_status = 'archived'::public.company_status THEN NULL
      ELSE archived_at
    END,
    archived_by = CASE
      WHEN p_new_status = 'archived'::public.company_status THEN p_admin_user_id
      WHEN v_old_status = 'archived'::public.company_status THEN NULL
      ELSE archived_by
    END,
    archive_reason = CASE
      WHEN p_new_status = 'archived'::public.company_status THEN v_clean_reason
      WHEN v_old_status = 'archived'::public.company_status THEN NULL
      ELSE archive_reason
    END
  WHERE id = p_company_id;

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
    v_action,
    'company',
    p_company_id::pg_catalog.text,
    jsonb_build_object(
      'company_id', p_company_id,
      'company_name', v_company_name,
      'company_slug', v_company_slug,
      'previous_status', v_old_status,
      'new_status', p_new_status,
      'reason', v_clean_reason,
      'transitioned_at', v_now
    ),
    p_ip,
    p_user_agent
  );

  RETURN jsonb_build_object(
    'success', true,
    'company', jsonb_build_object(
      'id', p_company_id,
      'name', v_company_name,
      'slug', v_company_slug,
      'previousStatus', v_old_status,
      'status', p_new_status,
      'statusReason', v_clean_reason,
      'statusUpdatedAt', v_now,
      'statusUpdatedBy', p_admin_user_id,
      'archivedAt', CASE
        WHEN p_new_status = 'archived'::public.company_status THEN v_now
        WHEN v_old_status = 'archived'::public.company_status THEN NULL
        ELSE NULL
      END
    ),
    'auditAction', v_action
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_company_status_atomic(
  pg_catalog.uuid,
  pg_catalog.uuid,
  public.company_status,
  text,
  inet,
  text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_company_status_atomic(
  pg_catalog.uuid,
  pg_catalog.uuid,
  public.company_status,
  text,
  inet,
  text
) TO service_role;

COMMENT ON FUNCTION public.update_company_status_atomic(
  pg_catalog.uuid,
  pg_catalog.uuid,
  public.company_status,
  text,
  inet,
  text
) IS
  'Atomically changes company lifecycle state, preserves tenant data, and records an immutable platform audit event. Service-role only; caller must authenticate and authorize the Super Admin before invocation.';

COMMIT;

-- =============================================================================
-- END MIGRATION 00020
--
-- Rollback guidance (manual, NOT an automatic down migration):
--   1. Do not drop company_status or lifecycle columns after any company has
--      been suspended/archived. Doing so would erase lifecycle state.
--   2. If rollback is required before any lifecycle transition has occurred:
--        - restore the prior is_company_member/is_company_boss definitions
--        - DROP FUNCTION public.update_company_status_atomic(uuid, uuid,
--            public.company_status, text, inet, text);
--        - DROP INDEX public.idx_companies_status_created_at;
--        - remove the added companies constraints and columns;
--        - DROP TYPE public.company_status;
--   3. If lifecycle transitions have occurred, first export/retain audit history
--      and explicitly decide how to return each tenant to active. Never silently
--      mass-reactivate tenants as part of a schema rollback.
--   4. Keep platform_audit_logs records. They are the historical record of
--      suspension, archival and restoration.
-- =============================================================================
