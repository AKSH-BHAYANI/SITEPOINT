-- ==============================================================================
-- SITEPOINT 2.0 — Migration 00015: Persistent In-App Notifications
-- ==============================================================================
-- Description:
--   Establishes persistent in-app notifications, company-scoped event deduplication,
--   recipient membership verification, column-level least-privilege mutation limits,
--   and fine-grained Row Level Security.
--
-- Security Discipline & Invariants:
--   1. Tenant Isolation & Relational Integrity:
--      - Every notification belongs to a single company_id.
--      - fk_notifications_site uses ON DELETE RESTRICT on (company_id, site_id), guaranteeing
--        that referenced sites cannot be deleted while notifications exist, and preventing NOT NULL
--        violations on company_id.
--      - Database trigger validates that recipient_user_id is an active or registered member
--        of the company before any notification can be created.
--   2. Tenant-Scoped Deduplication:
--      - Unique index on (company_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL
--        ensures notifications never collide across different companies.
--   3. Column-Level Least Privilege:
--      - Authenticated users receive SELECT and column-level UPDATE strictly on (is_read, read_at).
--      - Direct INSERT and DELETE are revoked from authenticated users.
--   4. Immutability Enforcement:
--      - Database trigger locks core notification fields (event_type, title, message, entity_type,
--        entity_id, target_route, dedup_key, created_at) against any post-creation mutation.
--   5. State Consistency Constraints:
--      - (is_read = false AND read_at IS NULL) OR (is_read = true AND read_at IS NOT NULL)
--      - Relative target_route format regex validation prevents open-redirect vulnerabilities.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Create Notifications Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    recipient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    site_id UUID NULL,
    event_type VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id UUID NOT NULL,
    target_route VARCHAR(255) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    dedup_key VARCHAR(255) NULL,
    CONSTRAINT chk_notification_read_state CHECK (
      (is_read = false AND read_at IS NULL) OR
      (is_read = true AND read_at IS NOT NULL)
    ),
    CONSTRAINT chk_notification_target_route CHECK (
      target_route ~ '^/[a-zA-Z0-9_/?=&.:#%-]+$' AND target_route NOT LIKE '//%'
    ),
    CONSTRAINT fk_notifications_site FOREIGN KEY (company_id, site_id) 
      REFERENCES public.sites(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.notifications IS 'Persistent in-app notification ledger with tenant scoping and recipient-level deduplication.';
COMMENT ON COLUMN public.notifications.recipient_user_id IS 'Target user receiving the notification.';
COMMENT ON COLUMN public.notifications.dedup_key IS 'Idempotent deduplication key scoped to tenant and recipient preventing duplicate delivery.';
COMMENT ON COLUMN public.notifications.target_route IS 'Safe relative URL pathname for in-app navigation on click.';

-- ------------------------------------------------------------------------------
-- 2. Indexes for Query Optimization & Deduplication
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread 
    ON public.notifications(recipient_user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_company_site 
    ON public.notifications(company_id, site_id);

CREATE INDEX IF NOT EXISTS idx_notifications_created_at 
    ON public.notifications(created_at DESC);

-- Unconditional unique constraint (superseding legacy partial idx_notifications_recipient_dedup index)
-- is required for PostgREST onConflict inference.
-- PostgreSQL UNIQUE constraints allow multiple NULL dedup_key values by default,
-- while enforcing tenant-scoped uniqueness for every non-NULL dedup_key.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.notifications'::pg_catalog.regclass
      AND conname = 'unique_company_recipient_dedup'
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT unique_company_recipient_dedup
      UNIQUE (company_id, recipient_user_id, dedup_key);
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Tenant Integrity Trigger: Validate Recipient Membership on Insert
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_notification_tenant_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- 1. Ensure recipient_user_id belongs to the company
  IF NOT EXISTS (
    SELECT 1 FROM public.company_members
    WHERE company_id = NEW.company_id AND user_id = NEW.recipient_user_id
  ) THEN
    RAISE EXCEPTION 'NOTIFICATION_RECIPIENT_NOT_MEMBER' USING errcode = '22000';
  END IF;

  -- 2. If site_id is specified, ensure it belongs to the same company
  IF NEW.site_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.sites
      WHERE id = NEW.site_id AND company_id = NEW.company_id
    ) THEN
      RAISE EXCEPTION 'NOTIFICATION_SITE_COMPANY_MISMATCH' USING errcode = '22000';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_notification_tenant_integrity() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_notification_tenant_integrity() TO service_role;

DROP TRIGGER IF EXISTS trg_enforce_notification_tenant_integrity ON public.notifications;
CREATE TRIGGER trg_enforce_notification_tenant_integrity
BEFORE INSERT OR UPDATE OF company_id, recipient_user_id, site_id ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_notification_tenant_integrity();

-- ------------------------------------------------------------------------------
-- 4. Immutability Trigger on Core Notification Fields
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_notification_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR
     NEW.company_id IS DISTINCT FROM OLD.company_id OR
     NEW.recipient_user_id IS DISTINCT FROM OLD.recipient_user_id OR
     NEW.site_id IS DISTINCT FROM OLD.site_id OR
     NEW.event_type IS DISTINCT FROM OLD.event_type OR
     NEW.title IS DISTINCT FROM OLD.title OR
     NEW.message IS DISTINCT FROM OLD.message OR
     NEW.entity_type IS DISTINCT FROM OLD.entity_type OR
     NEW.entity_id IS DISTINCT FROM OLD.entity_id OR
     NEW.target_route IS DISTINCT FROM OLD.target_route OR
     NEW.dedup_key IS DISTINCT FROM OLD.dedup_key OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'CANNOT_MODIFY_IMMUTABLE_NOTIFICATION_FIELDS' USING errcode = '22000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_notification_immutability() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_notification_immutability() TO service_role;

DROP TRIGGER IF EXISTS trg_enforce_notification_immutability ON public.notifications;
CREATE TRIGGER trg_enforce_notification_immutability
BEFORE UPDATE ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_notification_immutability();

-- ------------------------------------------------------------------------------
-- 5. Row-Level Security (RLS) Policies
-- ------------------------------------------------------------------------------

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Revoke default public/anon table grants
REVOKE ALL ON TABLE public.notifications FROM public, anon;

-- Direct mutations revoked from authenticated users
REVOKE INSERT, UPDATE, DELETE ON TABLE public.notifications FROM authenticated;

-- Service role full access
GRANT ALL ON TABLE public.notifications TO service_role;

-- Authenticated users receive SELECT and column-level UPDATE on read state
GRANT SELECT ON TABLE public.notifications TO authenticated;
GRANT UPDATE (is_read, read_at) ON TABLE public.notifications TO authenticated;

-- Recipient-only SELECT: Users can only see notifications addressed to them
DROP POLICY IF EXISTS "Users can view their own notifications" ON public.notifications;
CREATE POLICY "Users can view their own notifications"
    ON public.notifications
    FOR SELECT
    TO authenticated
    USING (auth.uid() = recipient_user_id);

-- Recipient-only UPDATE: Users can only update their own notifications (e.g. mark read)
DROP POLICY IF EXISTS "Users can update read status of their own notifications" ON public.notifications;
CREATE POLICY "Users can update read status of their own notifications"
    ON public.notifications
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = recipient_user_id)
    WITH CHECK (auth.uid() = recipient_user_id);

-- Service role INSERT policy
DROP POLICY IF EXISTS "Service role can insert notifications" ON public.notifications;
CREATE POLICY "Service role can insert notifications"
    ON public.notifications
    FOR INSERT
    TO service_role
    WITH CHECK (true);
