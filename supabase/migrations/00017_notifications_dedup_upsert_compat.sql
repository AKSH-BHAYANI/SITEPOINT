-- SITEPOINT 2.0 — Migration 00017: Notifications PostgREST upsert compatibility
-- Forward-only patch for databases where the original 00015 partial index was applied.
-- Fresh installs should use the corrected 00015 migration; this patch is safe to run
-- after 00015 on existing databases. It does not delete notification rows.

BEGIN;

DO $migration$
DECLARE
  v_duplicate_count bigint;
BEGIN
  IF to_regclass('public.notifications') IS NULL THEN
    RAISE EXCEPTION 'SITEPOINT 00017: public.notifications does not exist; apply migration 00015 first';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.notifications'::pg_catalog.regclass
      AND attname = 'dedup_key'
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'SITEPOINT 00017: public.notifications.dedup_key is missing';
  END IF;

  -- A previously valid partial unique index should already guarantee this,
  -- but explicitly preflight before adding the stronger full constraint.
  SELECT count(*)
    INTO v_duplicate_count
  FROM (
    SELECT company_id, recipient_user_id, dedup_key
    FROM public.notifications
    WHERE dedup_key IS NOT NULL
    GROUP BY company_id, recipient_user_id, dedup_key
    HAVING count(*) > 1
  ) duplicates;

  IF v_duplicate_count > 0 THEN
    RAISE EXCEPTION
      'SITEPOINT 00017: found % duplicate notification dedup groups; reconcile before retrying',
      v_duplicate_count;
  END IF;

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
$migration$;

-- The unconditional UNIQUE constraint now serves PostgREST ON CONFLICT inference.
-- Drop only the obsolete partial index after the constraint exists.
DROP INDEX IF EXISTS public.idx_notifications_recipient_dedup;

COMMIT;
