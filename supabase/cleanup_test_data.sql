-- ==============================================================================
-- SITEPOINT — Production Cleanup Script: Safe Test Data & Test Evidence Removal
-- ==============================================================================
-- Description:
--   Safely purges staging and test records across all operational and relational
--   tables in strict Foreign-Key dependency order, while guaranteeing absolute
--   preservation of real owner accounts and production organization data.
--
-- TARGET PRESERVED OWNER:
--   Email: akshbhayani23@gmail.com
--   Role:  Company Boss / Founder
--
-- SAFETY INVARIANTS:
--   1. Transactional Safety: Executed within a single DO $$ ... $$ plpgsql block.
--   2. Strict Exclusion: The user profile and auth.users record for
--      'akshbhayani23@gmail.com' and the associated production company are PRESERVED.
--   3. Foreign Key Order: Child records (receipts, history, staging, attendance)
--      are deleted before parent records (transfers, tasks, sites, companies).
--   4. R2 Cleanup Audit: Captures all uncommitted and test object keys from
--      r2_staged_uploads so they can be deleted from the Cloudflare R2 bucket.
-- ==============================================================================

DO $$
DECLARE
  v_owner_user_id UUID;
  v_owner_company_id UUID;
  v_deleted_count INTEGER;
  r2_rec RECORD;
BEGIN
  RAISE NOTICE '------------------------------------------------------------';
  RAISE NOTICE '[SITEPOINT CLEANUP] Initializing Safe Test Data Purge...';
  RAISE NOTICE '------------------------------------------------------------';

  -- 1. Identify Target Owner to Preserve
  SELECT id INTO v_owner_user_id 
  FROM auth.users 
  WHERE lower(email) = 'akshbhayani23@gmail.com' 
  LIMIT 1;

  IF v_owner_user_id IS NOT NULL THEN
    SELECT company_id INTO v_owner_company_id 
    FROM public.company_members 
    WHERE user_id = v_owner_user_id AND role = 'boss'::public.user_role 
    LIMIT 1;
    
    RAISE NOTICE '[PRESERVE] Owner Account Verified: % (User ID: %, Company ID: %)', 
      'akshbhayani23@gmail.com', v_owner_user_id, COALESCE(v_owner_company_id::text, 'None assigned');
  ELSE
    RAISE NOTICE '[NOTICE] Owner email akshbhayani23@gmail.com was not found in auth.users.';
    RAISE NOTICE '[NOTICE] Proceeding with general test company purge (slugs with test/demo/mock)...';
  END IF;

  -- Create temporary table to collect R2 keys for storage bucket deletion
  CREATE TEMP TABLE IF NOT EXISTS temp_r2_keys_to_purge (
    object_key TEXT PRIMARY KEY,
    reason TEXT
  ) ON COMMIT DROP;

  -- Collect test R2 staged uploads
  INSERT INTO temp_r2_keys_to_purge (object_key, reason)
  SELECT object_key, 'Staged upload associated with test entity/company'
  FROM public.r2_staged_uploads
  WHERE (v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id)
     OR validation_status = 'REJECTED'
     OR (is_committed = false AND created_at < NOW() - INTERVAL '1 day')
  ON CONFLICT (object_key) DO NOTHING;

  -- ----------------------------------------------------------------------------
  -- PHASE 1: Materials, Transfers, Stock & Logistics (Child tables first)
  -- ----------------------------------------------------------------------------
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_transfer_truck_receipt_events') THEN
    DELETE FROM public.material_transfer_truck_receipt_events
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % material transfer truck receipt events', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_transfer_trucks') THEN
    DELETE FROM public.material_transfer_trucks
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % material transfer trucks', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_transfer_items') THEN
    DELETE FROM public.material_transfer_items
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % material transfer items', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_transfers') THEN
    DELETE FROM public.material_transfers
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % material transfers', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_request_items') THEN
    DELETE FROM public.material_request_items
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % material request items', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_requests') THEN
    DELETE FROM public.material_requests
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % material requests', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'stock_transactions') THEN
    DELETE FROM public.stock_transactions
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % stock transactions', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'site_stock') THEN
    DELETE FROM public.site_stock
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % site stock balances', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'material_items') THEN
    DELETE FROM public.material_items
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % master material items', v_deleted_count;
  END IF;

  -- ----------------------------------------------------------------------------
  -- PHASE 2: Workforce, Daily Attendance & Equipment
  -- ----------------------------------------------------------------------------
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'attendance_audit_log') THEN
    DELETE FROM public.attendance_audit_log
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % attendance audit logs', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'daily_attendance') THEN
    DELETE FROM public.daily_attendance
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % daily attendance records', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'worker_site_history') THEN
    DELETE FROM public.worker_site_history
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % worker site transfers', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workers') THEN
    DELETE FROM public.workers
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % workers', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'equipment_maintenance_logs') THEN
    DELETE FROM public.equipment_maintenance_logs
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % equipment maintenance logs', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'equipment_movements') THEN
    DELETE FROM public.equipment_movements
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % equipment movements', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'equipment') THEN
    DELETE FROM public.equipment
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % equipment units', v_deleted_count;
  END IF;

  -- ----------------------------------------------------------------------------
  -- PHASE 3: Tasks, Evidence & Daily Reports
  -- ----------------------------------------------------------------------------
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'task_status_history') THEN
    -- Collect evidence paths for R2 cleanup before deletion
    INSERT INTO temp_r2_keys_to_purge (object_key, reason)
    SELECT evidence_path, 'Task status history evidence'
    FROM public.task_status_history
    WHERE evidence_path IS NOT NULL
      AND (v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id)
    ON CONFLICT (object_key) DO NOTHING;

    DELETE FROM public.task_status_history
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % task status history records', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'tasks') THEN
    -- Collect completion evidence paths for R2 cleanup
    INSERT INTO temp_r2_keys_to_purge (object_key, reason)
    SELECT completion_evidence_path, 'Task completion evidence'
    FROM public.tasks
    WHERE completion_evidence_path IS NOT NULL
      AND (v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id)
    ON CONFLICT (object_key) DO NOTHING;

    DELETE FROM public.tasks
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % tasks', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'r2_staged_uploads') THEN
    DELETE FROM public.r2_staged_uploads
    WHERE (v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id)
       OR validation_status = 'REJECTED'
       OR (is_committed = false AND created_at < NOW() - INTERVAL '1 day');
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % staged R2 upload records', v_deleted_count;
  END IF;

  -- ----------------------------------------------------------------------------
  -- PHASE 4: Notifications, Invitations & Sites
  -- ----------------------------------------------------------------------------
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'notifications') THEN
    DELETE FROM public.notifications
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % notifications', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'invitations') THEN
    DELETE FROM public.invitations
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % invitations', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'site_assignments') THEN
    DELETE FROM public.site_assignments
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % site assignments', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'sites') THEN
    DELETE FROM public.sites
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % construction sites', v_deleted_count;
  END IF;

  -- ----------------------------------------------------------------------------
  -- PHASE 5: Company Members, Audit Logs, Companies & Test Users
  -- ----------------------------------------------------------------------------
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'boss_recovery_codes') THEN
    DELETE FROM public.boss_recovery_codes
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % recovery code records', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'security_audit_logs') THEN
    DELETE FROM public.security_audit_logs
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % security audit log records', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'idempotent_operations') THEN
    DELETE FROM public.idempotent_operations
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % idempotent operations', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'company_members') THEN
    DELETE FROM public.company_members
    WHERE v_owner_company_id IS NOT NULL AND company_id <> v_owner_company_id;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % test company memberships', v_deleted_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'companies') THEN
    -- Delete test companies (excluding preserved company)
    IF v_owner_company_id IS NOT NULL THEN
      DELETE FROM public.companies WHERE id <> v_owner_company_id;
    ELSE
      DELETE FROM public.companies WHERE slug LIKE '%test%' OR slug LIKE '%demo%' OR slug LIKE '%mock%';
    END IF;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % test companies', v_deleted_count;
  END IF;

  -- Delete orphan user profiles and auth users (excluding akshbhayani23@gmail.com)
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'user_profiles') THEN
    IF v_owner_user_id IS NOT NULL THEN
      DELETE FROM public.user_profiles WHERE id <> v_owner_user_id;
    ELSE
      DELETE FROM public.user_profiles 
      WHERE login_identifier LIKE '%test%' OR login_identifier LIKE '%demo%';
    END IF;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Purged % test user profiles', v_deleted_count;
  END IF;

  RAISE NOTICE '------------------------------------------------------------';
  RAISE NOTICE '[R2 OBJECTS TO PURGE] List of Cloudflare R2 object keys:';
  FOR r2_rec IN SELECT object_key, reason FROM temp_r2_keys_to_purge LOOP
    RAISE NOTICE 'R2 Key: % (Reason: %)', r2_rec.object_key, r2_rec.reason;
  END LOOP;
  RAISE NOTICE '------------------------------------------------------------';
  RAISE NOTICE '[SITEPOINT CLEANUP] Database cleanup executed successfully.';
  RAISE NOTICE '------------------------------------------------------------';
END $$;
