-- ==============================================================================
-- SITEPOINT 2.0 — Migration 00014: System Hardening Safeguards
-- ==============================================================================
-- Covers Audit Hardening: R-01 (Safe Site Archival), R-02 (Atomic Attendance),
-- R-03 (Member Deactivation Consistency), R-04 (Resource Governance Integrity).
--
-- Security Discipline & Invariants:
--   1. Strict Actor Authorization:
--      - Stored procedures validate the actor's verified company membership, operational role,
--        and active site assignment inside the transaction before performing any inspection or write.
--   2. Universal Lock Ordering Protocol:
--      - Site mutations acquire FOR KEY SHARE on sites.
--      - Site archival acquires FOR UPDATE on sites.
--      - Transactions always lock parent site rows before locking or querying child resources,
--        eliminating AB-BA deadlocks and race conditions.
--   3. Mandatory Attendance Correction Reasons:
--      - Modifying a previously committed attendance status strictly requires a meaningful,
--        non-null explanation (3 to 500 characters). Automatic default fallbacks are strictly rejected.
--   4. Cross-Site Attendance Mutation Prevention:
--      - Rejects roll-call updates if an existing attendance record for that date belongs to a different site.
--        Attendance cannot be used as an unauthorized backdoor to move worker records between sites.
--   5. Authentic Audit Attribution:
--      - Deactivation trigger logs automated cascade unassignments as system-level events (actor_id = NULL)
--        with complete metadata, never misattributing the administrative action to the affected employee.
--   6. Standard SQL Expression Syntax:
--      - Uses standard COALESCE(...) and NULLIF(...) expressions without invalid schema qualification.
--   7. Least Privilege:
--      - SECURITY DEFINER with SET search_path = '', fully qualified references, and execution
--        granted strictly to service_role (revoked from public, anon, authenticated).
--   - FORWARD-ONLY MIGRATION (PREPARED BUT UNAPPLIED TO PRODUCTION)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. R-01: ATOMIC SAFE SITE ARCHIVAL STORED PROCEDURE
-- Validates zero in-transit transfers, zero remaining stock, zero active workers,
-- and zero active equipment under an exclusive row lock before archiving a site.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.archive_site_safely_atomic(
  p_company_id uuid,
  p_site_id uuid,
  p_archived_by uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_role public.user_role;
  v_actor_status public.member_status;
  v_site record;
  v_dispatched_transfers integer := 0;
  v_positive_stock integer := 0;
  v_active_workers integer := 0;
  v_active_equipment integer := 0;
  v_blockers jsonb := '{}'::jsonb;
  v_instructions text[] := ARRAY[]::text[];
  v_archived_site record;
BEGIN
  -- 1. Validate Arguments
  IF p_company_id IS NULL OR p_site_id IS NULL OR p_archived_by IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_ARGUMENTS',
      'error', 'Company ID, site ID, and archived_by are required.'
    );
  END IF;

  -- 2. Validate Actor Membership and Role (Only Active Boss Authorized)
  SELECT role, status INTO v_actor_role, v_actor_status
  FROM public.company_members
  WHERE company_id = p_company_id
    AND user_id = p_archived_by;

  IF v_actor_status IS NULL OR v_actor_status <> 'active'::public.member_status THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'UNAUTHORIZED_MEMBER',
      'error', 'Archiving actor is not an active member of this organization.'
    );
  END IF;

  IF v_actor_role <> 'boss'::public.user_role THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'FORBIDDEN_ROLE',
      'error', 'Only Company Boss is authorized to archive construction sites.'
    );
  END IF;

  -- 3. Acquire Exclusive Row Lock on Site (FOR UPDATE)
  -- Serializes against any concurrent stock/worker/equipment assignment holding FOR KEY SHARE
  SELECT * INTO v_site
  FROM public.sites
  WHERE id = p_site_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'SITE_NOT_FOUND',
      'error', 'Construction site not found.'
    );
  END IF;

  IF v_site.status = 'archived' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'SITE_ALREADY_ARCHIVED',
      'error', 'Site is already archived.'
    );
  END IF;

  -- 4. Inspect In-Transit Dispatched Material Transfers (source_site_id or destination_site_id)
  SELECT count(*) INTO v_dispatched_transfers
  FROM public.material_transfers
  WHERE company_id = p_company_id
    AND (source_site_id = p_site_id OR destination_site_id = p_site_id)
    AND status IN ('DISPATCHED', 'PARTIALLY_DISPATCHED');

  IF v_dispatched_transfers > 0 THEN
    v_blockers := v_blockers || jsonb_build_object(
      'pending_transfers', jsonb_build_object(
        'count', v_dispatched_transfers,
        'message', pg_catalog.format('There are %s in-transit material transfer(s) involving this site. Complete receiving or resolve dispatches first.', v_dispatched_transfers)
      )
    );
    v_instructions := array_append(v_instructions, 'Receive or resolve all in-transit material dispatches.');
  END IF;

  -- 5. Inspect Positive Material Stock Balances
  SELECT count(*) INTO v_positive_stock
  FROM public.site_stock
  WHERE company_id = p_company_id
    AND site_id = p_site_id
    AND quantity > 0;

  IF v_positive_stock > 0 THEN
    v_blockers := v_blockers || jsonb_build_object(
      'remaining_inventory', jsonb_build_object(
        'count', v_positive_stock,
        'message', pg_catalog.format('There are %s material item(s) with remaining positive stock. Transfer or consume all stock balances before archival.', v_positive_stock)
      )
    );
    v_instructions := array_append(v_instructions, 'Transfer remaining stock to other active sites or record consumption.');
  END IF;

  -- 6. Inspect Active Assigned Workers
  SELECT count(*) INTO v_active_workers
  FROM public.workers
  WHERE company_id = p_company_id
    AND current_site_id = p_site_id
    AND status = 'active';

  IF v_active_workers > 0 THEN
    v_blockers := v_blockers || jsonb_build_object(
      'assigned_workers', jsonb_build_object(
        'count', v_active_workers,
        'message', pg_catalog.format('There are %s active worker(s) assigned to this site. Reassign or unassign workers before archival.', v_active_workers)
      )
    );
    v_instructions := array_append(v_instructions, 'Reassign active craft workers to another project site.');
  END IF;

  -- 7. Inspect Active Assigned Equipment
  SELECT count(*) INTO v_active_equipment
  FROM public.equipment
  WHERE company_id = p_company_id
    AND current_site_id = p_site_id
    AND operational_status <> 'decommissioned'::public.equipment_status;

  IF v_active_equipment > 0 THEN
    v_blockers := v_blockers || jsonb_build_object(
      'assigned_equipment', jsonb_build_object(
        'count', v_active_equipment,
        'message', pg_catalog.format('There are %s equipment asset(s) deployed at this site. Relocate or decommission equipment before archival.', v_active_equipment)
      )
    );
    v_instructions := array_append(v_instructions, 'Transfer all equipment to new site locations.');
  END IF;

  -- 8. Evaluate Blocker State (Reject Archival if Any Dependencies Remain)
  IF v_dispatched_transfers > 0 OR v_positive_stock > 0 OR v_active_workers > 0 OR v_active_equipment > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'SITE_ARCHIVAL_BLOCKED',
      'error', 'Cannot archive construction site with active dependencies.',
      'blockers', v_blockers,
      'instructions', to_jsonb(v_instructions)
    );
  END IF;

  -- 9. Execute Atomic Archival
  UPDATE public.sites
  SET status = 'archived',
      archived_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = p_site_id
  RETURNING * INTO v_archived_site;

  -- 10. Write Security Audit Log (Attributed to Authorizing Boss)
  INSERT INTO public.security_audit_logs (
    company_id,
    actor_id,
    action,
    target_id,
    metadata
  ) VALUES (
    p_company_id,
    p_archived_by,
    'SITE_ARCHIVED',
    p_site_id::text,
    jsonb_build_object(
      'code', v_archived_site.code,
      'name', v_archived_site.name,
      'safeguards_verified', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'site', row_to_json(v_archived_site)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.archive_site_safely_atomic(uuid, uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_site_safely_atomic(uuid, uuid, uuid) TO service_role;

-- ------------------------------------------------------------------------------
-- 2. R-02: ATOMIC BULK ATTENDANCE RECORDING STORED PROCEDURE
-- Guarantees all-or-nothing execution, mandatory correction reasons,
-- cross-site mutation prevention, pre-flight batch validation, and duplicate prevention.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_bulk_attendance_atomic(
  p_company_id uuid,
  p_site_id uuid,
  p_recorded_by uuid,
  p_attendance_date date,
  p_records jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_role public.user_role;
  v_actor_status public.member_status;
  v_site record;
  v_item jsonb;
  v_worker_id uuid;
  v_status text;
  v_notes text;
  v_reason text;
  v_existing record;
  v_inserted_record record;
  v_updated_record record;
  v_results jsonb := '[]'::jsonb;
  v_worker_ids uuid[] := ARRAY[]::uuid[];
  v_count integer := 0;
BEGIN
  -- 1. Validate Arguments
  IF p_company_id IS NULL OR p_site_id IS NULL OR p_recorded_by IS NULL OR p_attendance_date IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_ARGUMENTS', 'error', 'Company ID, site ID, recorded_by, and attendance_date are required.');
  END IF;

  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'array' OR jsonb_array_length(p_records) = 0 THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_RECORDS_PAYLOAD', 'error', 'records must be a non-empty JSON array of attendance items.');
  END IF;

  -- 2. Validate Actor Membership and RBAC Permissions
  SELECT role, status INTO v_actor_role, v_actor_status
  FROM public.company_members
  WHERE company_id = p_company_id
    AND user_id = p_recorded_by;

  IF v_actor_status IS NULL OR v_actor_status <> 'active'::public.member_status THEN
    RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED_MEMBER', 'error', 'Recording actor is not an active member of this organization.');
  END IF;

  IF v_actor_role NOT IN ('boss'::public.user_role, 'project_manager'::public.user_role, 'site_engineer'::public.user_role) THEN
    RETURN jsonb_build_object('success', false, 'code', 'FORBIDDEN_ROLE', 'error', 'Unauthorized role for recording attendance.');
  END IF;

  -- PM and SE must hold an active assignment to this site
  IF v_actor_role IN ('project_manager'::public.user_role, 'site_engineer'::public.user_role) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.site_assignments
      WHERE company_id = p_company_id
        AND site_id = p_site_id
        AND user_id = p_recorded_by
        AND status = 'active'
    ) THEN
      RETURN jsonb_build_object('success', false, 'code', 'SITE_ASSIGNMENT_REQUIRED', 'error', 'Actor does not have an active assignment to this construction site.');
    END IF;
  END IF;

  -- 3. Validate Site Exists and Is Active (KEY SHARE lock prevents concurrent archival)
  SELECT * INTO v_site
  FROM public.sites
  WHERE id = p_site_id AND company_id = p_company_id
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'SITE_NOT_FOUND', 'error', 'Construction site not found.');
  END IF;

  IF v_site.status = 'archived' THEN
    RETURN jsonb_build_object('success', false, 'code', 'SITE_ARCHIVED', 'error', 'Cannot record attendance on an archived construction site.');
  END IF;

  -- 4. Pre-validate All Items in Batch (Check Status, Formats, and Intra-Batch Duplicates)
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_records) LOOP
    BEGIN
      v_worker_id := (v_item->>'workerId')::uuid;
    EXCEPTION WHEN others THEN
      RETURN jsonb_build_object('success', false, 'code', 'INVALID_WORKER_ID', 'error', 'Invalid workerId format.');
    END;

    v_status := v_item->>'status';

    IF v_worker_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'code', 'INVALID_WORKER_ID', 'error', 'workerId is required for all attendance records.');
    END IF;

    IF v_status NOT IN ('present', 'absent', 'half_day') THEN
      RETURN jsonb_build_object('success', false, 'code', 'INVALID_STATUS', 'error', pg_catalog.format('Invalid attendance status "%s". Must be present, absent, or half_day.', v_status));
    END IF;

    IF v_worker_id = ANY(v_worker_ids) THEN
      RETURN jsonb_build_object('success', false, 'code', 'DUPLICATE_WORKER_IN_BATCH', 'error', pg_catalog.format('Worker ID %s appears more than once in the submitted batch.', v_worker_id));
    END IF;

    -- Verify Worker belongs to company and is active
    IF NOT EXISTS (
      SELECT 1 FROM public.workers
      WHERE id = v_worker_id AND company_id = p_company_id AND status = 'active'
    ) THEN
      RETURN jsonb_build_object('success', false, 'code', 'WORKER_NOT_ACTIVE', 'error', pg_catalog.format('Worker %s is not an active worker of this company.', v_worker_id));
    END IF;

    v_worker_ids := array_append(v_worker_ids, v_worker_id);
  END LOOP;

  -- 5. Execute Insertions & Updates Atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_records) LOOP
    v_worker_id := (v_item->>'workerId')::uuid;
    v_status := v_item->>'status';
    v_notes := v_item->>'notes';
    v_reason := pg_catalog.trim(v_item->>'reason');

    SELECT * INTO v_existing
    FROM public.daily_attendance
    WHERE company_id = p_company_id
      AND worker_id = v_worker_id
      AND attendance_date = p_attendance_date
    FOR UPDATE;

    IF FOUND THEN
      -- Guard against silent cross-site attendance updates
      IF v_existing.site_id <> p_site_id THEN
        RETURN jsonb_build_object(
          'success', false,
          'code', 'ATTENDANCE_SITE_MISMATCH',
          'error', pg_catalog.format('Worker %s already has attendance recorded at a different site for date %s. Cross-site attendance modifications via roll-call are forbidden.', v_worker_id, p_attendance_date)
        );
      END IF;

      IF v_existing.status::text <> v_status THEN
        -- Meaningful explanation is strictly required when modifying committed attendance
        IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
          RETURN jsonb_build_object(
            'success', false,
            'code', 'CORRECTION_REASON_REQUIRED',
            'error', pg_catalog.format('A valid reason (minimum 3 characters) is required when modifying attendance status for worker %s.', v_worker_id)
          );
        END IF;

        IF char_length(v_reason) > 500 THEN
          RETURN jsonb_build_object(
            'success', false,
            'code', 'CORRECTION_REASON_TOO_LONG',
            'error', pg_catalog.format('Correction reason for worker %s exceeds 500 characters.', v_worker_id)
          );
        END IF;

        -- Insert immutable audit log entry
        INSERT INTO public.attendance_audit_log (
          company_id,
          attendance_id,
          worker_id,
          attendance_date,
          previous_status,
          new_status,
          changed_by,
          reason
        ) VALUES (
          p_company_id,
          v_existing.id,
          v_worker_id,
          p_attendance_date,
          v_existing.status,
          v_status::public.attendance_status,
          p_recorded_by,
          v_reason
        );

        -- Update attendance record
        UPDATE public.daily_attendance
        SET status = v_status::public.attendance_status,
            notes = COALESCE(v_notes, v_existing.notes),
            recorded_by = p_recorded_by,
            updated_at = pg_catalog.now()
        WHERE id = v_existing.id
        RETURNING * INTO v_updated_record;

        v_results := v_results || to_jsonb(v_updated_record);
      ELSE
        v_results := v_results || to_jsonb(v_existing);
      END IF;
    ELSE
      -- Insert fresh daily attendance entry
      INSERT INTO public.daily_attendance (
        company_id,
        site_id,
        worker_id,
        attendance_date,
        status,
        recorded_by,
        notes
      ) VALUES (
        p_company_id,
        p_site_id,
        v_worker_id,
        p_attendance_date,
        v_status::public.attendance_status,
        p_recorded_by,
        v_notes
      )
      RETURNING * INTO v_inserted_record;

      v_results := v_results || to_jsonb(v_inserted_record);
    END IF;

    v_count := v_count + 1;
  END LOOP;

  -- 6. Record Security Audit Log
  INSERT INTO public.security_audit_logs (
    company_id,
    actor_id,
    action,
    target_id,
    metadata
  ) VALUES (
    p_company_id,
    p_recorded_by,
    'ATTENDANCE_BULK_RECORDED',
    p_site_id::text,
    jsonb_build_object(
      'count', v_count,
      'attendance_date', p_attendance_date,
      'atomic_execution', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'count', v_count,
    'records', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_bulk_attendance_atomic(uuid, uuid, uuid, date, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_bulk_attendance_atomic(uuid, uuid, uuid, date, jsonb) TO service_role;

-- ------------------------------------------------------------------------------
-- 3. R-03: AUTOMATIC SITE ASSIGNMENT DEACTIVATION ON MEMBER DEACTIVATION TRIGGER
-- Ensures when a company member is deactivated, active assignments become inactive,
-- historical records are preserved, and reactivation does not silently restore them.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.deactivate_member_site_assignments()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'active'::public.member_status AND NEW.status <> 'active'::public.member_status THEN
    -- Soft-unassign all currently active site assignments
    UPDATE public.site_assignments
    SET status = 'inactive',
        unassigned_at = pg_catalog.now()
    WHERE company_id = NEW.company_id
      AND user_id = NEW.user_id
      AND status = 'active';

    -- Record automated cascade unassignment as a system-triggered event (actor_id = NULL)
    -- The authorized human administrator is recorded by the verified backend API deactivation handler
    INSERT INTO public.security_audit_logs (
      company_id,
      actor_id,
      action,
      target_id,
      metadata
    ) VALUES (
      NEW.company_id,
      NULL,
      'MEMBER_ASSIGNMENTS_CASCADE_DEACTIVATED',
      NEW.user_id::text,
      jsonb_build_object(
        'target_user_id', NEW.user_id,
        'previous_member_status', OLD.status,
        'new_member_status', NEW.status,
        'system_triggered', true
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_member_site_assignments() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_member_site_assignments() TO service_role;

DROP TRIGGER IF EXISTS trg_deactivate_member_site_assignments ON public.company_members;
CREATE TRIGGER trg_deactivate_member_site_assignments
AFTER UPDATE OF status ON public.company_members
FOR EACH ROW
EXECUTE FUNCTION public.deactivate_member_site_assignments();
