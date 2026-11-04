-- ==============================================================================
-- SITEPOINT — Migration 00013: Workforce, Daily Attendance, Equipment & Resources
-- ==============================================================================
-- Phase: 5C (Workforce, Daily Attendance, Equipment & Resource Management - Second-Pass Hardened)
-- Description:
--   Establishes trade worker roster, inter-site worker movements, daily roll-call
--   attendance with append-only audit corrections, equipment fleet register,
--   machinery inter-site transfers, breakdown reports, and maintenance servicing logs.
--
-- Security Invariants & Relational Integrity Hardening:
--   1. Tenant Isolation & Relational Integrity:
--      - Every worker, attendance, and equipment record is strictly bound to company_id.
--      - Composite foreign keys enforce that current_site_id, from_site_id, and to_site_id
--        reference sites belonging to the identical company_id.
--      - ON DELETE RESTRICT on composite site references guarantees that company_id is never
--        nullified (preventing NOT NULL violations) and protects referenced sites against accidental deletion.
--   2. Permanent History Preservation (Zero Cascade Loss):
--      - Worker movement history, equipment movements, maintenance logs, and attendance audit logs
--        use ON DELETE RESTRICT against their parent entities. Historical records are immutable and
--        must not silently disappear if parent entities are deleted.
--   3. Complete Attendance Audit Relational Integrity:
--      - daily_attendance defines UNIQUE(company_id, id, worker_id, attendance_date).
--      - attendance_audit_log references (company_id, attendance_id, worker_id, attendance_date)
--        via composite foreign key, mathematically ensuring company_id, worker_id, and attendance_date
--        match the parent daily_attendance record exactly.
--   4. Schema-Qualified Type Guard:
--      - Enum checks explicitly query pg_catalog.pg_namespace ('public') to prevent namespace collisions.
--   5. Site Archival Concurrency Guard:
--      - check_resource_site_active() trigger acquires FOR KEY SHARE on sites whenever current_site_id
--        is set or updated on workers or equipment, conflicting with archive_site_safely_atomic's
--        FOR UPDATE lock and eliminating race conditions.
--   6. Fine-Grained Least Privilege & RLS:
--      - Direct table mutations are revoked from authenticated users (must execute via backend API).
--      - Boss has full company-wide visibility across all workers, equipment, and audit ledgers.
--      - PM and SE visibility is strictly scoped via public.has_site_access() to assigned active sites.
--      - Unassigned records (current_site_id IS NULL) are restricted to Boss-only view.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Ensure Composite Unique Constraint on Sites (company_id, id)
-- ------------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.sites'::pg_catalog.regclass
      AND conname = 'unique_company_site_id'
  ) THEN
    ALTER TABLE public.sites ADD CONSTRAINT unique_company_site_id UNIQUE (company_id, id);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Workers & Trade Roster
-- ------------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_type t
    JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'worker_trade'
  ) THEN
    CREATE TYPE public.worker_trade AS ENUM (
      'mason', 'electrician', 'carpenter', 'plumber', 
      'welder', 'bar_bender', 'painter', 'helper', 'foreman', 'other'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_type t
    JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'attendance_status'
  ) THEN
    CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'half_day');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_type t
    JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'equipment_ownership'
  ) THEN
    CREATE TYPE public.equipment_ownership AS ENUM ('owned', 'rented', 'leased');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_type t
    JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'equipment_status'
  ) THEN
    CREATE TYPE public.equipment_status AS ENUM ('operational', 'under_maintenance', 'broken_down', 'decommissioned');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  worker_code text NOT NULL CHECK (worker_code ~ '^[A-Z0-9_-]+$' AND char_length(worker_code) >= 2 AND char_length(worker_code) <= 50),
  full_name text NOT NULL CHECK (char_length(pg_catalog.trim(full_name)) >= 2 AND char_length(full_name) <= 200),
  trade public.worker_trade NOT NULL DEFAULT 'helper',
  phone text CHECK (phone IS NULL OR char_length(pg_catalog.trim(phone)) <= 25),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  current_site_id uuid,
  created_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT unique_company_worker_code UNIQUE (company_id, worker_code),
  CONSTRAINT unique_worker_company_id UNIQUE (company_id, id),
  CONSTRAINT fk_worker_current_site FOREIGN KEY (company_id, current_site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.workers IS 'Craft labor workers and trade roster per tenant company (no login credentials in V1).';
COMMENT ON COLUMN public.workers.worker_code IS 'Unique worker identifier code within the company.';
COMMENT ON COLUMN public.workers.current_site_id IS 'Currently assigned site for physical deployment; must belong to the same company.';

CREATE INDEX IF NOT EXISTS idx_workers_company ON public.workers(company_id);
CREATE INDEX IF NOT EXISTS idx_workers_site ON public.workers(company_id, current_site_id);
CREATE INDEX IF NOT EXISTS idx_workers_trade ON public.workers(company_id, trade);

-- Worker site movement history (Audit trail: RESTRICT deletion to preserve permanent history)
CREATE TABLE IF NOT EXISTS public.worker_site_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  worker_id uuid NOT NULL,
  from_site_id uuid,
  to_site_id uuid,
  transferred_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  reason text CHECK (reason IS NULL OR char_length(pg_catalog.trim(reason)) <= 500),
  transferred_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT fk_worker_history_worker FOREIGN KEY (company_id, worker_id) 
    REFERENCES public.workers(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_worker_history_from_site FOREIGN KEY (company_id, from_site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_worker_history_to_site FOREIGN KEY (company_id, to_site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.worker_site_history IS 'Audit log of worker reassignments between construction sites.';

CREATE INDEX IF NOT EXISTS idx_worker_history_worker ON public.worker_site_history(worker_id);
CREATE INDEX IF NOT EXISTS idx_worker_history_company ON public.worker_site_history(company_id, transferred_at DESC);

-- ------------------------------------------------------------------------------
-- 2. Daily Attendance & Immutable Audit Log
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.daily_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  site_id uuid NOT NULL,
  worker_id uuid NOT NULL,
  attendance_date date NOT NULL DEFAULT pg_catalog.CURRENT_DATE,
  status public.attendance_status NOT NULL,
  recorded_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  notes text CHECK (notes IS NULL OR char_length(pg_catalog.trim(notes)) <= 500),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT unique_worker_daily_attendance UNIQUE (company_id, worker_id, attendance_date),
  CONSTRAINT unique_daily_attendance_composite UNIQUE (company_id, id, worker_id, attendance_date),
  CONSTRAINT fk_attendance_site FOREIGN KEY (company_id, site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_attendance_worker FOREIGN KEY (company_id, worker_id) 
    REFERENCES public.workers(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.daily_attendance IS 'Daily physical roll-call attendance records per worker and date (zero payroll calculations).';

CREATE INDEX IF NOT EXISTS idx_attendance_site_date ON public.daily_attendance(company_id, site_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_worker ON public.daily_attendance(company_id, worker_id);

CREATE TABLE IF NOT EXISTS public.attendance_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  attendance_id uuid NOT NULL,
  worker_id uuid NOT NULL,
  attendance_date date NOT NULL,
  previous_status public.attendance_status NOT NULL,
  new_status public.attendance_status NOT NULL,
  changed_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (char_length(pg_catalog.trim(reason)) >= 3 AND char_length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT fk_attendance_audit_attendance FOREIGN KEY (company_id, attendance_id, worker_id, attendance_date) 
    REFERENCES public.daily_attendance(company_id, id, worker_id, attendance_date) ON DELETE RESTRICT,
  CONSTRAINT fk_attendance_audit_worker FOREIGN KEY (company_id, worker_id) 
    REFERENCES public.workers(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.attendance_audit_log IS 'Append-only audit trail tracking modifications to committed roll-call attendance.';

CREATE INDEX IF NOT EXISTS idx_attendance_audit_att ON public.attendance_audit_log(attendance_id);
CREATE INDEX IF NOT EXISTS idx_attendance_audit_company ON public.attendance_audit_log(company_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Equipment Register, Movements & Maintenance
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  asset_code text NOT NULL CHECK (asset_code ~ '^[A-Z0-9_-]+$' AND char_length(asset_code) >= 2 AND char_length(asset_code) <= 50),
  name text NOT NULL CHECK (char_length(pg_catalog.trim(name)) >= 2 AND char_length(name) <= 200),
  category text NOT NULL CHECK (char_length(pg_catalog.trim(category)) >= 2 AND char_length(category) <= 50),
  serial_number text CHECK (serial_number IS NULL OR char_length(pg_catalog.trim(serial_number)) <= 100),
  ownership_type public.equipment_ownership NOT NULL DEFAULT 'owned',
  current_site_id uuid,
  operational_status public.equipment_status NOT NULL DEFAULT 'operational',
  next_maintenance_due date,
  notes text CHECK (notes IS NULL OR char_length(pg_catalog.trim(notes)) <= 1000),
  created_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT unique_company_asset_code UNIQUE (company_id, asset_code),
  CONSTRAINT unique_equipment_company_id UNIQUE (company_id, id),
  CONSTRAINT fk_equipment_current_site FOREIGN KEY (company_id, current_site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.equipment IS 'Master equipment fleet register per tenant company.';
COMMENT ON COLUMN public.equipment.asset_code IS 'Unique machinery asset code within the company.';
COMMENT ON COLUMN public.equipment.current_site_id IS 'Currently assigned jobsite or central yard; must belong to the same company.';

CREATE INDEX IF NOT EXISTS idx_equipment_company ON public.equipment(company_id);
CREATE INDEX IF NOT EXISTS idx_equipment_site ON public.equipment(company_id, current_site_id);
CREATE INDEX IF NOT EXISTS idx_equipment_status ON public.equipment(company_id, operational_status);

CREATE TABLE IF NOT EXISTS public.equipment_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  equipment_id uuid NOT NULL,
  from_site_id uuid,
  to_site_id uuid,
  dispatched_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  received_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  movement_date date NOT NULL DEFAULT pg_catalog.CURRENT_DATE,
  notes text CHECK (notes IS NULL OR char_length(pg_catalog.trim(notes)) <= 500),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT fk_equipment_movement_equipment FOREIGN KEY (company_id, equipment_id) 
    REFERENCES public.equipment(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_equipment_movement_from_site FOREIGN KEY (company_id, from_site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_equipment_movement_to_site FOREIGN KEY (company_id, to_site_id) 
    REFERENCES public.sites(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.equipment_movements IS 'Audit ledger of equipment transfers between sites and central yard.';

CREATE INDEX IF NOT EXISTS idx_equipment_movements_eq ON public.equipment_movements(equipment_id);
CREATE INDEX IF NOT EXISTS idx_equipment_movements_comp ON public.equipment_movements(company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.equipment_maintenance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  equipment_id uuid NOT NULL,
  log_type text NOT NULL CHECK (log_type IN ('ROUTINE_SERVICE', 'BREAKDOWN_REPAIR', 'INSPECTION')),
  reported_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  service_date date NOT NULL DEFAULT pg_catalog.CURRENT_DATE,
  issue_description text CHECK (issue_description IS NULL OR char_length(pg_catalog.trim(issue_description)) <= 1000),
  action_taken text CHECK (action_taken IS NULL OR char_length(pg_catalog.trim(action_taken)) <= 1000),
  serviced_by text CHECK (serviced_by IS NULL OR char_length(pg_catalog.trim(serviced_by)) <= 200),
  status_after public.equipment_status NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT fk_equipment_maintenance_equipment FOREIGN KEY (company_id, equipment_id) 
    REFERENCES public.equipment(company_id, id) ON DELETE RESTRICT
);

COMMENT ON TABLE public.equipment_maintenance_logs IS 'Equipment servicing, repairs, and breakdown incidents history.';

CREATE INDEX IF NOT EXISTS idx_equipment_maint_eq ON public.equipment_maintenance_logs(equipment_id);
CREATE INDEX IF NOT EXISTS idx_equipment_maint_comp ON public.equipment_maintenance_logs(company_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 4. Site Archival Concurrency Guard on Resource Assignment
-- Locks sites row FOR KEY SHARE to serialize against archive_site_safely_atomic's FOR UPDATE
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_resource_site_active()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_site_status text;
BEGIN
  IF NEW.current_site_id IS NOT NULL THEN
    SELECT status INTO v_site_status
    FROM public.sites
    WHERE id = NEW.current_site_id AND company_id = NEW.company_id
    FOR KEY SHARE;

    IF v_site_status IS NULL THEN
      RAISE EXCEPTION 'SITE_NOT_FOUND' USING errcode = '22000';
    END IF;

    IF v_site_status = 'archived' THEN
      RAISE EXCEPTION 'CANNOT_ASSIGN_TO_ARCHIVED_SITE' USING errcode = '22000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_resource_site_active() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_resource_site_active() TO service_role;

DROP TRIGGER IF EXISTS trg_check_worker_site_active ON public.workers;
CREATE TRIGGER trg_check_worker_site_active
BEFORE INSERT OR UPDATE OF current_site_id ON public.workers
FOR EACH ROW
EXECUTE FUNCTION public.check_resource_site_active();

DROP TRIGGER IF EXISTS trg_check_equipment_site_active ON public.equipment;
CREATE TRIGGER trg_check_equipment_site_active
BEFORE INSERT OR UPDATE OF current_site_id ON public.equipment
FOR EACH ROW
EXECUTE FUNCTION public.check_resource_site_active();

-- ------------------------------------------------------------------------------
-- 5. Automatic Updated At Triggers
-- ------------------------------------------------------------------------------

DROP TRIGGER IF EXISTS set_workers_updated_at ON public.workers;
CREATE TRIGGER set_workers_updated_at
BEFORE UPDATE ON public.workers
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_daily_attendance_updated_at ON public.daily_attendance;
CREATE TRIGGER set_daily_attendance_updated_at
BEFORE UPDATE ON public.daily_attendance
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_equipment_updated_at ON public.equipment;
CREATE TRIGGER set_equipment_updated_at
BEFORE UPDATE ON public.equipment
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 6. Row Level Security (RLS) & Permissions
-- ------------------------------------------------------------------------------

ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_site_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_maintenance_logs ENABLE ROW LEVEL SECURITY;

-- Revoke default public/anon table grants
REVOKE ALL ON TABLE public.workers FROM public, anon;
REVOKE ALL ON TABLE public.worker_site_history FROM public, anon;
REVOKE ALL ON TABLE public.daily_attendance FROM public, anon;
REVOKE ALL ON TABLE public.attendance_audit_log FROM public, anon;
REVOKE ALL ON TABLE public.equipment FROM public, anon;
REVOKE ALL ON TABLE public.equipment_movements FROM public, anon;
REVOKE ALL ON TABLE public.equipment_maintenance_logs FROM public, anon;

-- Direct mutations revoked from authenticated users (must execute via Express backend API)
REVOKE INSERT, UPDATE, DELETE ON TABLE public.workers FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.worker_site_history FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.daily_attendance FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.attendance_audit_log FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.equipment FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.equipment_movements FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.equipment_maintenance_logs FROM authenticated;

-- Service role full access
GRANT ALL ON TABLE public.workers TO service_role;
GRANT ALL ON TABLE public.worker_site_history TO service_role;
GRANT ALL ON TABLE public.daily_attendance TO service_role;
GRANT ALL ON TABLE public.attendance_audit_log TO service_role;
GRANT ALL ON TABLE public.equipment TO service_role;
GRANT ALL ON TABLE public.equipment_movements TO service_role;
GRANT ALL ON TABLE public.equipment_maintenance_logs TO service_role;

-- Authenticated read permissions
GRANT SELECT ON TABLE public.workers TO authenticated;
GRANT SELECT ON TABLE public.worker_site_history TO authenticated;
GRANT SELECT ON TABLE public.daily_attendance TO authenticated;
GRANT SELECT ON TABLE public.attendance_audit_log TO authenticated;
GRANT SELECT ON TABLE public.equipment TO authenticated;
GRANT SELECT ON TABLE public.equipment_movements TO authenticated;
GRANT SELECT ON TABLE public.equipment_maintenance_logs TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. Hardened RLS Read Policies (Tenant-Scoped & Role-Constrained)
-- ------------------------------------------------------------------------------

-- Workers SELECT: Boss sees all company workers; PM/SE see only workers assigned to their active sites; unassigned are Boss-only
DROP POLICY IF EXISTS "Authenticated members can view company workers" ON public.workers;
DROP POLICY IF EXISTS "Scoped access to company workers" ON public.workers;
CREATE POLICY "Scoped access to company workers"
ON public.workers
FOR SELECT
TO authenticated
USING (
  -- Company Boss has full company-wide visibility
  EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = workers.company_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
  )
  OR
  -- PM/SE can view workers currently deployed to sites where the caller holds active access
  (
    current_site_id IS NOT NULL
    AND public.has_site_access(current_site_id)
  )
);

-- Worker Site History SELECT: Boss sees all; PM/SE see transfers involving their assigned sites
DROP POLICY IF EXISTS "Scoped access to worker site history" ON public.worker_site_history;
CREATE POLICY "Scoped access to worker site history"
ON public.worker_site_history
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = worker_site_history.company_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
  )
  OR
  (from_site_id IS NOT NULL AND public.has_site_access(from_site_id))
  OR
  (to_site_id IS NOT NULL AND public.has_site_access(to_site_id))
);

-- Daily Attendance SELECT: Governed by site access (Boss or actively assigned PM/SE)
DROP POLICY IF EXISTS "Authenticated members can view company attendance" ON public.daily_attendance;
DROP POLICY IF EXISTS "Scoped access to daily attendance" ON public.daily_attendance;
CREATE POLICY "Scoped access to daily attendance"
ON public.daily_attendance
FOR SELECT
TO authenticated
USING (
  public.has_site_access(site_id)
);

-- Attendance Audit Log SELECT: Boss sees all; PM/SE see logs for sites they have access to
DROP POLICY IF EXISTS "Scoped access to attendance audit log" ON public.attendance_audit_log;
CREATE POLICY "Scoped access to attendance audit log"
ON public.attendance_audit_log
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = attendance_audit_log.company_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
  )
  OR
  attendance_id IN (
    SELECT da.id FROM public.daily_attendance da
    WHERE public.has_site_access(da.site_id)
  )
);

-- Equipment SELECT: Boss sees all; PM/SE see equipment assigned to their sites; unassigned are Boss-only
DROP POLICY IF EXISTS "Authenticated members can view company equipment" ON public.equipment;
DROP POLICY IF EXISTS "Scoped access to company equipment" ON public.equipment;
CREATE POLICY "Scoped access to company equipment"
ON public.equipment
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = equipment.company_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
  )
  OR
  (
    current_site_id IS NOT NULL
    AND public.has_site_access(current_site_id)
  )
);

-- Equipment Movements SELECT: Boss sees all; PM/SE see movements involving their sites
DROP POLICY IF EXISTS "Scoped access to equipment movements" ON public.equipment_movements;
CREATE POLICY "Scoped access to equipment movements"
ON public.equipment_movements
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = equipment_movements.company_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
  )
  OR
  (from_site_id IS NOT NULL AND public.has_site_access(from_site_id))
  OR
  (to_site_id IS NOT NULL AND public.has_site_access(to_site_id))
);

-- Equipment Maintenance Logs SELECT: Boss sees all; PM/SE see logs for equipment assigned to their sites
DROP POLICY IF EXISTS "Scoped access to equipment maintenance logs" ON public.equipment_maintenance_logs;
CREATE POLICY "Scoped access to equipment maintenance logs"
ON public.equipment_maintenance_logs
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = equipment_maintenance_logs.company_id
      AND cm.user_id = auth.uid()
      AND cm.role = 'boss'::public.user_role
      AND cm.status = 'active'::public.member_status
  )
  OR
  equipment_id IN (
    SELECT eq.id FROM public.equipment eq
    WHERE eq.current_site_id IS NOT NULL AND public.has_site_access(eq.current_site_id)
  )
);

-- ------------------------------------------------------------------------------
-- 8. Refresh PostgREST Schema Cache
-- ------------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';

