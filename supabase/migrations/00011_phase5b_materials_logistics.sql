-- ==============================================================================
-- SITEPOINT — Migration 00011: Phase 5B Materials Management Foundation (v2.4)
-- ==============================================================================
-- Phase: 5B (Material Requests, Multi-Truck Transfers, Partial Receipts & Evidence)
-- Description:
--   Establishes material requests, request items, multi-truck material transfers,
--   truck items, append-only receipt ledger, private storage staging, and
--   trusted race-safe idempotency tracking.
--
-- Security Invariants & Compliance:
--   1. Strict Tenant Isolation: Every record scoped by company_id.
--      Every RLS Boss policy strictly scoped to the row's company_id.
--   2. Phase 5A Compatibility: Reconciles with Migration 00010:
--      - Uses site_stock.quantity (not current_stock)
--      - Uses site_stock.material_item_id (not material_id)
--      - Uses stock_transactions.material_item_id, performed_by, and balance_after
--   3. Stock Transactions Constraint Extension:
--      - Expands transaction_type to include 'TRANSFER_IN' and 'TRANSFER_OUT'
--   4. Immutable Receipt Ledger:
--      - Enforces append-only discipline on material_transfer_truck_receipt_events.
--      - UPDATE and DELETE are blocked via database trigger.
--      - Truck finality is pre-calculated prior to insertion.
--   5. Authenticated R2 Evidence Ownership:
--      - Evidence bound directly to material_transfer_truck_receipt_events.id.
--      - Single-binding guarantee prevents reuse and cleanup races.
--      - Evidence viewing restricted exclusively to Company Boss.
--   6. Return Inventory Accounting:
--      - Returned materials restore stock at source site (TRANSFER_IN).
--      - Destination site stock increments only by received quantity.
--      - Only Company Boss or Project Manager may authorize returns (SE forbidden).
--   7. Strict Request Reservation Accounting & Lineage:
--      - Mandatory request-line linkage: every transfer item under a request-linked
--        transfer must have a valid request_item_id matching request, company, and material.
--      - Enforced at both transfer creation and dispatch. Never silently skipped.
--      - Rejects reservation underflow without silent clamping.
--   8. Service-Role Actor Authorization:
--      - has_member_site_access checks actor's active membership and site assignment
--        without relying on auth.uid(), fully supporting Express service_role calls.
--      - Transfer creation and dispatch require Boss company-wide access or PM
--        actively assigned to BOTH source and destination sites. SE forbidden.
--   9. Dispatch Completeness State Machine:
--      - Adds PARTIALLY_DISPATCHED state.
--      - A transfer can reach COMPLETED only when all items are 100% dispatched AND
--        all dispatched trucks are accounted for in RECEIVED status.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Extend Stock Transaction Types Constraint for Phase 5B Transfers
-- ------------------------------------------------------------------------------

ALTER TABLE public.stock_transactions
    DROP CONSTRAINT IF EXISTS stock_transactions_transaction_type_check;

ALTER TABLE public.stock_transactions
    ADD CONSTRAINT stock_transactions_transaction_type_check
    CHECK (transaction_type IN ('RECEIPT', 'CONSUMPTION', 'ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT'));

-- ------------------------------------------------------------------------------
-- 2. Shared Foundation: Idempotent Operations Table (Hardened)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.idempotent_operations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    idempotency_key text NOT NULL,
    actor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    operation_type text NOT NULL,
    entity_id uuid,
    payload_hash text NOT NULL,
    status text NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'FAILED')),
    response_payload jsonb,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    CONSTRAINT unique_company_idempotency_key UNIQUE (company_id, idempotency_key)
);

COMMENT ON TABLE public.idempotent_operations IS 'Shared system idempotency tracking preventing duplicate mutating operations.';

CREATE INDEX IF NOT EXISTS idx_idempotent_operations_lookup 
    ON public.idempotent_operations (company_id, idempotency_key, status);

ALTER TABLE public.idempotent_operations ENABLE ROW LEVEL SECURITY;

-- Hardened least-privilege: direct mutations and reads revoked from authenticated; accessible strictly via service_role and SECURITY DEFINER RPCs
REVOKE ALL ON TABLE public.idempotent_operations FROM public, anon, authenticated;
GRANT ALL ON TABLE public.idempotent_operations TO service_role;

-- ------------------------------------------------------------------------------
-- 3. Shared Foundation: R2 Staged Uploads Infrastructure
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.r2_staged_uploads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    uploaded_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    object_key text NOT NULL UNIQUE,
    original_filename text NOT NULL,
    mime_type text NOT NULL,
    file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
    sha256_checksum text NOT NULL,
    validation_status text NOT NULL DEFAULT 'PENDING' CHECK (validation_status IN ('PENDING', 'VALIDATED', 'REJECTED')),
    is_committed boolean NOT NULL DEFAULT false,
    attached_entity_type text,
    attached_entity_id uuid,
    committed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now())
);

COMMENT ON TABLE public.r2_staged_uploads IS 'Staging registry for Cloudflare R2 uploads ensuring binary validation before entity binding.';

CREATE INDEX IF NOT EXISTS idx_r2_staged_uploads_tenant 
    ON public.r2_staged_uploads (company_id, validation_status, is_committed);

ALTER TABLE public.r2_staged_uploads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.r2_staged_uploads FROM public, anon;
GRANT SELECT ON TABLE public.r2_staged_uploads TO authenticated;
GRANT ALL ON TABLE public.r2_staged_uploads TO service_role;

-- Strictly restrict evidence viewing to Company Boss, scoped to the row's company_id
DROP POLICY IF EXISTS "Tenant scoped upload staging access" ON public.r2_staged_uploads;
CREATE POLICY "Tenant scoped upload staging access"
    ON public.r2_staged_uploads
    FOR SELECT
    TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = r2_staged_uploads.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR uploaded_by = auth.uid()
        )
    );

-- ------------------------------------------------------------------------------
-- 4. Material Requests Header Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    request_number text NOT NULL,
    site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'DRAFT' 
        CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED', 'ARCHIVED')),
    urgency text NOT NULL DEFAULT 'ROUTINE' 
        CHECK (urgency IN ('LOW', 'ROUTINE', 'URGENT', 'CRITICAL')),
    required_by_date date NOT NULL,
    notes text,
    created_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    submitted_at timestamptz,
    approved_by uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    approved_at timestamptz,
    rejected_by uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    rejected_at timestamptz,
    rejection_reason text,
    archived_at timestamptz,
    archived_by uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    CONSTRAINT unique_company_request_number UNIQUE (company_id, request_number)
);

COMMENT ON TABLE public.material_requests IS 'Formal site material requisitions submitted by Site Engineers and approved by Boss or PM.';

CREATE INDEX IF NOT EXISTS idx_material_requests_site ON public.material_requests (company_id, site_id, status);
CREATE INDEX IF NOT EXISTS idx_material_requests_created ON public.material_requests (company_id, created_at DESC);

DROP TRIGGER IF EXISTS set_material_requests_updated_at ON public.material_requests;
CREATE TRIGGER set_material_requests_updated_at
BEFORE UPDATE ON public.material_requests
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 5. Material Request Items Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_request_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    request_id uuid NOT NULL REFERENCES public.material_requests(id) ON DELETE CASCADE,
    material_item_id uuid NOT NULL REFERENCES public.material_items(id) ON DELETE RESTRICT,
    requested_quantity numeric(14,4) NOT NULL CHECK (requested_quantity > 0),
    approved_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (approved_quantity >= 0),
    reserved_in_flight_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (reserved_in_flight_quantity >= 0),
    fulfilled_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (fulfilled_quantity >= 0),
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    CONSTRAINT unique_request_material UNIQUE (request_id, material_item_id),
    CONSTRAINT chk_request_item_bounds CHECK ((fulfilled_quantity + reserved_in_flight_quantity) <= approved_quantity)
);

COMMENT ON TABLE public.material_request_items IS 'Line items under a material request tracking requested, approved, in-flight, and fulfilled quantities.';

CREATE INDEX IF NOT EXISTS idx_material_request_items_req ON public.material_request_items (request_id);
CREATE INDEX IF NOT EXISTS idx_material_request_items_mat ON public.material_request_items (company_id, material_item_id);

DROP TRIGGER IF EXISTS set_material_request_items_updated_at ON public.material_request_items;
CREATE TRIGGER set_material_request_items_updated_at
BEFORE UPDATE ON public.material_request_items
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 6. Material Request Activity Log Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_request_activity_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    request_id uuid NOT NULL REFERENCES public.material_requests(id) ON DELETE CASCADE,
    actor_id uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    event_type text NOT NULL 
        CHECK (event_type IN ('CREATED', 'UPDATED', 'SUBMITTED', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'CANCELLED', 'RESTORED', 'ARCHIVED')),
    event_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now())
);

COMMENT ON TABLE public.material_request_activity_log IS 'Append-only audit ledger of all lifecycle events on material requests.';

CREATE INDEX IF NOT EXISTS idx_request_activity_log_lookup 
    ON public.material_request_activity_log (request_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 7. Material Transfers Header Table (Supporting PARTIALLY_DISPATCHED)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_transfers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    transfer_number text NOT NULL,
    source_request_id uuid REFERENCES public.material_requests(id) ON DELETE RESTRICT,
    source_site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
    destination_site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'DRAFT' 
        CHECK (status IN ('DRAFT', 'PENDING_DISPATCH', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED')),
    notes text,
    created_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    dispatched_by uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    dispatched_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    CONSTRAINT unique_company_transfer_number UNIQUE (company_id, transfer_number),
    CONSTRAINT chk_different_sites CHECK (source_site_id <> destination_site_id)
);

COMMENT ON TABLE public.material_transfers IS 'Inter-site material transfers dispatching bulk materials across multiple vehicles.';

CREATE INDEX IF NOT EXISTS idx_transfers_lookup 
    ON public.material_transfers (company_id, source_site_id, destination_site_id, status);

DROP TRIGGER IF EXISTS set_material_transfers_updated_at ON public.material_transfers;
CREATE TRIGGER set_material_transfers_updated_at
BEFORE UPDATE ON public.material_transfers
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 8. Material Transfer Items Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_transfer_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    transfer_id uuid NOT NULL REFERENCES public.material_transfers(id) ON DELETE CASCADE,
    request_item_id uuid REFERENCES public.material_request_items(id) ON DELETE RESTRICT,
    material_item_id uuid NOT NULL REFERENCES public.material_items(id) ON DELETE RESTRICT,
    requested_quantity numeric(14,4) NOT NULL CHECK (requested_quantity > 0),
    dispatched_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (dispatched_quantity >= 0),
    received_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (received_quantity >= 0),
    variance_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (variance_quantity >= 0),
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    CONSTRAINT unique_transfer_material UNIQUE (transfer_id, material_item_id)
);

COMMENT ON TABLE public.material_transfer_items IS 'Line items scheduled for inter-site transfer with cumulative dispatched, received, and variance quantities.';

CREATE INDEX IF NOT EXISTS idx_transfer_items_transfer ON public.material_transfer_items (transfer_id);

DROP TRIGGER IF EXISTS set_material_transfer_items_updated_at ON public.material_transfer_items;
CREATE TRIGGER set_material_transfer_items_updated_at
BEFORE UPDATE ON public.material_transfer_items
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 9. Material Transfer Trucks Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_transfer_trucks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    transfer_id uuid NOT NULL REFERENCES public.material_transfers(id) ON DELETE CASCADE,
    truck_number text NOT NULL CHECK (char_length(trim(truck_number)) >= 2),
    driver_name text NOT NULL CHECK (char_length(trim(driver_name)) >= 2),
    driver_contact text,
    status text NOT NULL DEFAULT 'DISPATCHED' 
        CHECK (status IN ('DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED')),
    waybill_evidence_id uuid REFERENCES public.r2_staged_uploads(id) ON DELETE RESTRICT,
    dispatched_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now())
);

COMMENT ON TABLE public.material_transfer_trucks IS 'Physical vehicles carrying material shipments under a transfer. Truck number and driver name are mandatory.';

CREATE INDEX IF NOT EXISTS idx_transfer_trucks_transfer ON public.material_transfer_trucks (transfer_id, status);

DROP TRIGGER IF EXISTS set_material_transfer_trucks_updated_at ON public.material_transfer_trucks;
CREATE TRIGGER set_material_transfer_trucks_updated_at
BEFORE UPDATE ON public.material_transfer_trucks
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 10. Material Transfer Truck Items Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_transfer_truck_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    truck_id uuid NOT NULL REFERENCES public.material_transfer_trucks(id) ON DELETE CASCADE,
    transfer_item_id uuid NOT NULL REFERENCES public.material_transfer_items(id) ON DELETE RESTRICT,
    dispatched_quantity numeric(14,4) NOT NULL CHECK (dispatched_quantity > 0),
    received_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (received_quantity >= 0),
    variance_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (variance_quantity >= 0),
    returned_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (returned_quantity >= 0),
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    updated_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    CONSTRAINT unique_truck_transfer_item UNIQUE (truck_id, transfer_item_id),
    CONSTRAINT chk_truck_item_bounds CHECK ((received_quantity + variance_quantity + returned_quantity) <= dispatched_quantity)
);

COMMENT ON TABLE public.material_transfer_truck_items IS 'Item quantities allocated to a specific vehicle with cumulative receipt, variance, and return tracking.';

CREATE INDEX IF NOT EXISTS idx_truck_items_truck ON public.material_transfer_truck_items (truck_id);

DROP TRIGGER IF EXISTS set_material_transfer_truck_items_updated_at ON public.material_transfer_truck_items;
CREATE TRIGGER set_material_transfer_truck_items_updated_at
BEFORE UPDATE ON public.material_transfer_truck_items
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 11. Material Transfer Truck Receipt Events Table (Immutable Ledger)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_transfer_truck_receipt_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    transfer_id uuid NOT NULL REFERENCES public.material_transfers(id) ON DELETE RESTRICT,
    truck_id uuid NOT NULL REFERENCES public.material_transfer_trucks(id) ON DELETE RESTRICT,
    transfer_item_id uuid NOT NULL REFERENCES public.material_transfer_items(id) ON DELETE RESTRICT,
    receipt_sequence integer NOT NULL CHECK (receipt_sequence >= 1),
    received_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (received_quantity >= 0),
    variance_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (variance_quantity >= 0),
    returned_quantity numeric(14,4) NOT NULL DEFAULT 0.0000 CHECK (returned_quantity >= 0),
    variance_reason text,
    is_final_for_truck boolean NOT NULL DEFAULT false,
    received_by uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    received_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now()),
    evidence_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
    CONSTRAINT chk_receipt_event_positive CHECK ((received_quantity + variance_quantity + returned_quantity) > 0)
);

COMMENT ON TABLE public.material_transfer_truck_receipt_events IS 'Append-only ledger of receiving events per truck. UPDATE and DELETE are strictly prohibited.';

CREATE INDEX IF NOT EXISTS idx_receipt_events_lookup 
    ON public.material_transfer_truck_receipt_events (truck_id, receipt_sequence DESC);
CREATE INDEX IF NOT EXISTS idx_receipt_events_transfer 
    ON public.material_transfer_truck_receipt_events (transfer_id);

-- Enforce Immutability Trigger on Receipt Events
CREATE OR REPLACE FUNCTION public.trg_enforce_receipt_ledger_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'IMMUTABLE_LEDGER_VIOLATION: Updates and deletions on material_transfer_truck_receipt_events are strictly prohibited'
        USING ERRCODE = '42888';
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_receipt_events ON public.material_transfer_truck_receipt_events;
CREATE TRIGGER trg_protect_receipt_events
    BEFORE UPDATE OR DELETE ON public.material_transfer_truck_receipt_events
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_enforce_receipt_ledger_immutability();

REVOKE UPDATE, DELETE, TRUNCATE ON public.material_transfer_truck_receipt_events FROM public, anon, authenticated;
GRANT SELECT ON public.material_transfer_truck_receipt_events TO authenticated;

-- ------------------------------------------------------------------------------
-- 12. Material Transfer Activity Log Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.material_transfer_activity_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    transfer_id uuid NOT NULL REFERENCES public.material_transfers(id) ON DELETE CASCADE,
    actor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    event_type text NOT NULL 
        CHECK (event_type IN ('CREATED', 'UPDATED', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED')),
    event_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.timezone('utc'::text, pg_catalog.now())
);

COMMENT ON TABLE public.material_transfer_activity_log IS 'Append-only audit trail of material transfer state changes.';

CREATE INDEX IF NOT EXISTS idx_transfer_activity_log_lookup 
    ON public.material_transfer_activity_log (transfer_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 13. Row Level Security Policies (Strictly Scoped by Company ID)
-- ------------------------------------------------------------------------------

ALTER TABLE public.material_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_request_activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_transfer_trucks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_transfer_truck_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_transfer_truck_receipt_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_transfer_activity_log ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE ON public.material_requests FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_request_items FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_request_activity_log FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_transfers FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_transfer_items FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_transfer_trucks FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_transfer_truck_items FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_transfer_truck_receipt_events FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.material_transfer_activity_log FROM authenticated;

GRANT SELECT ON public.material_requests TO authenticated;
GRANT SELECT ON public.material_request_items TO authenticated;
GRANT SELECT ON public.material_request_activity_log TO authenticated;
GRANT SELECT ON public.material_transfers TO authenticated;
GRANT SELECT ON public.material_transfer_items TO authenticated;
GRANT SELECT ON public.material_transfer_trucks TO authenticated;
GRANT SELECT ON public.material_transfer_truck_items TO authenticated;
GRANT SELECT ON public.material_transfer_truck_receipt_events TO authenticated;
GRANT SELECT ON public.material_transfer_activity_log TO authenticated;

GRANT ALL ON public.material_requests TO service_role;
GRANT ALL ON public.material_request_items TO service_role;
GRANT ALL ON public.material_request_activity_log TO service_role;
GRANT ALL ON public.material_transfers TO service_role;
GRANT ALL ON public.material_transfer_items TO service_role;
GRANT ALL ON public.material_transfer_trucks TO service_role;
GRANT ALL ON public.material_transfer_truck_items TO service_role;
GRANT ALL ON public.material_transfer_truck_receipt_events TO service_role;
GRANT ALL ON public.material_transfer_activity_log TO service_role;

DROP POLICY IF EXISTS "Material requests select policy" ON public.material_requests;
CREATE POLICY "Material requests select policy"
    ON public.material_requests FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_requests.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR public.has_site_access(site_id)
        )
    );

DROP POLICY IF EXISTS "Material request items select policy" ON public.material_request_items;
CREATE POLICY "Material request items select policy"
    ON public.material_request_items FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_request_items.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_requests mr
                WHERE mr.id = material_request_items.request_id
                  AND mr.company_id = material_request_items.company_id
                  AND public.has_site_access(mr.site_id)
            )
        )
    );

DROP POLICY IF EXISTS "Material transfers select policy" ON public.material_transfers;
CREATE POLICY "Material transfers select policy"
    ON public.material_transfers FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_transfers.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR public.has_site_access(source_site_id)
            OR public.has_site_access(destination_site_id)
        )
    );

DROP POLICY IF EXISTS "Material transfer items select policy" ON public.material_transfer_items;
CREATE POLICY "Material transfer items select policy"
    ON public.material_transfer_items FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_transfer_items.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_transfers mt
                WHERE mt.id = material_transfer_items.transfer_id
                  AND mt.company_id = material_transfer_items.company_id
                  AND (
                      public.has_site_access(mt.source_site_id)
                      OR public.has_site_access(mt.destination_site_id)
                  )
            )
        )
    );

DROP POLICY IF EXISTS "Material transfer trucks select policy" ON public.material_transfer_trucks;
CREATE POLICY "Material transfer trucks select policy"
    ON public.material_transfer_trucks FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_transfer_trucks.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_transfers mt
                WHERE mt.id = material_transfer_trucks.transfer_id
                  AND mt.company_id = material_transfer_trucks.company_id
                  AND (
                      public.has_site_access(mt.source_site_id)
                      OR public.has_site_access(mt.destination_site_id)
                  )
            )
        )
    );

DROP POLICY IF EXISTS "Material transfer truck items select policy" ON public.material_transfer_truck_items;
CREATE POLICY "Material transfer truck items select policy"
    ON public.material_transfer_truck_items FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_transfer_truck_items.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_transfer_trucks mtt
                JOIN public.material_transfers mt ON mt.id = mtt.transfer_id
                WHERE mtt.id = material_transfer_truck_items.truck_id
                  AND mtt.company_id = material_transfer_truck_items.company_id
                  AND (
                      public.has_site_access(mt.source_site_id)
                      OR public.has_site_access(mt.destination_site_id)
                  )
            )
        )
    );

DROP POLICY IF EXISTS "Receipt events select policy" ON public.material_transfer_truck_receipt_events;
CREATE POLICY "Receipt events select policy"
    ON public.material_transfer_truck_receipt_events FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_transfer_truck_receipt_events.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_transfers mt
                WHERE mt.id = material_transfer_truck_receipt_events.transfer_id
                  AND mt.company_id = material_transfer_truck_receipt_events.company_id
                  AND (
                      public.has_site_access(mt.source_site_id)
                      OR public.has_site_access(mt.destination_site_id)
                  )
            )
        )
    );

DROP POLICY IF EXISTS "Request activity log select policy" ON public.material_request_activity_log;
CREATE POLICY "Request activity log select policy"
    ON public.material_request_activity_log FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_request_activity_log.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_requests mr
                WHERE mr.id = material_request_activity_log.request_id
                  AND mr.company_id = material_request_activity_log.company_id
                  AND public.has_site_access(mr.site_id)
            )
        )
    );

DROP POLICY IF EXISTS "Transfer activity log select policy" ON public.material_transfer_activity_log;
CREATE POLICY "Transfer activity log select policy"
    ON public.material_transfer_activity_log FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT cm.company_id FROM public.company_members cm
            WHERE cm.user_id = auth.uid() AND cm.status = 'active'
        )
        AND (
            EXISTS (
                SELECT 1 FROM public.company_members cm
                WHERE cm.company_id = material_transfer_activity_log.company_id
                  AND cm.user_id = auth.uid()
                  AND cm.role = 'boss'
                  AND cm.status = 'active'
            )
            OR EXISTS (
                SELECT 1 FROM public.material_transfers mt
                WHERE mt.id = material_transfer_activity_log.transfer_id
                  AND mt.company_id = material_transfer_activity_log.company_id
                  AND (
                      public.has_site_access(mt.source_site_id)
                      OR public.has_site_access(mt.destination_site_id)
                  )
            )
        )
    );

-- ------------------------------------------------------------------------------
-- 14. Helper Functions: Member Site Access & Trusted Actor Resolution
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.has_member_site_access(
    p_company_id uuid,
    p_user_id uuid,
    p_site_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role public.user_role;
    v_status public.member_status;
    v_site_status text;
BEGIN
    SELECT role, status INTO v_role, v_status
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = p_user_id;

    IF v_status IS NULL OR v_status <> 'active' THEN
        RETURN false;
    END IF;

    -- Company Boss has full company-wide access across all sites
    IF v_role = 'boss' THEN
        RETURN EXISTS (
            SELECT 1 FROM public.sites
            WHERE id = p_site_id AND company_id = p_company_id
        );
    END IF;

    -- PM and SE: Site must be active and belonging to the same company
    SELECT status INTO v_site_status
    FROM public.sites
    WHERE id = p_site_id AND company_id = p_company_id;

    IF v_site_status IS NULL OR v_site_status <> 'active' THEN
        RETURN false;
    END IF;

    -- Must hold an active site assignment
    RETURN EXISTS (
        SELECT 1 FROM public.site_assignments
        WHERE company_id = p_company_id
          AND site_id = p_site_id
          AND user_id = p_user_id
          AND status = 'active'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.has_member_site_access(uuid, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_member_site_access(uuid, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.resolve_trusted_actor(
    p_company_id uuid,
    p_actor_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_status public.member_status;
BEGIN
    IF auth.uid() IS NOT NULL THEN
        v_actor_id := auth.uid();
    ELSIF current_user = 'service_role' OR auth.role() = 'service_role' THEN
        IF p_actor_id IS NULL THEN
            RAISE EXCEPTION 'ACTOR_ID_REQUIRED: service_role execution must provide p_actor_id'
                USING ERRCODE = '28000';
        END IF;
        v_actor_id := p_actor_id;
    ELSE
        RAISE EXCEPTION 'UNAUTHENTICATED: Caller identity is unauthenticated'
            USING ERRCODE = '28000';
    END IF;

    SELECT status INTO v_status
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    IF v_status IS NULL OR v_status <> 'active' THEN
        RAISE EXCEPTION 'FORBIDDEN: Actor is not an active company member'
            USING ERRCODE = '42501';
    END IF;

    RETURN v_actor_id;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_trusted_actor(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.resolve_trusted_actor(uuid, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 15. Atomic Staged Upload Binding Function (Verified Receipt Event ID Binding)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bind_r2_staged_uploads_atomic(
    p_company_id uuid,
    p_upload_ids uuid[],
    p_entity_type text,
    p_entity_id uuid,
    p_actor_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_actor_role public.user_role;
    v_upload record;
    v_entity_company uuid;
    v_distinct_count integer;
    v_existing_count integer;
BEGIN
    IF array_length(p_upload_ids, 1) IS NULL OR array_length(p_upload_ids, 1) = 0 THEN
        RETURN true;
    END IF;

    SELECT count(DISTINCT u) INTO v_distinct_count FROM unnest(p_upload_ids) AS u;
    IF v_distinct_count <> array_length(p_upload_ids, 1) THEN
        RAISE EXCEPTION 'DUPLICATE_UPLOAD_IDS: Duplicate upload IDs detected in attachment payload'
            USING ERRCODE = '23505';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    SELECT role INTO v_actor_role
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    IF p_entity_type = 'TRANSFER_RECEIPT_EVENT' THEN
        SELECT company_id INTO v_entity_company
        FROM public.material_transfer_truck_receipt_events
        WHERE id = p_entity_id;
    ELSIF p_entity_type = 'TRANSFER_WAYBILL' THEN
        SELECT company_id INTO v_entity_company
        FROM public.material_transfer_trucks
        WHERE id = p_entity_id;
    ELSIF p_entity_type = 'MATERIAL_REQUEST' THEN
        SELECT company_id INTO v_entity_company
        FROM public.material_requests
        WHERE id = p_entity_id;
    ELSE
        RAISE EXCEPTION 'INVALID_ENTITY_TYPE: Destination entity type % is unrecognized', p_entity_type;
    END IF;

    IF v_entity_company IS NULL OR v_entity_company <> p_company_id THEN
        RAISE EXCEPTION 'DESTINATION_TENANT_MISMATCH: Target entity does not belong to company'
            USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_existing_count
    FROM public.r2_staged_uploads
    WHERE id = ANY(p_upload_ids);

    IF v_existing_count <> array_length(p_upload_ids, 1) THEN
        RAISE EXCEPTION 'UPLOAD_NOT_FOUND: One or more requested upload IDs do not exist in staging'
            USING ERRCODE = '02000';
    END IF;

    FOR v_upload IN
        SELECT *
        FROM public.r2_staged_uploads
        WHERE id = ANY(p_upload_ids)
        FOR UPDATE
    LOOP
        IF v_upload.company_id <> p_company_id THEN
            RAISE EXCEPTION 'CROSS_TENANT_UPLOAD: Upload % does not belong to company', v_upload.id;
        END IF;

        IF v_upload.uploaded_by <> v_actor_id AND v_actor_role <> 'boss' THEN
            RAISE EXCEPTION 'UNAUTHORIZED_ATTACHMENT: Cannot bind evidence uploaded by another actor';
        END IF;

        IF v_upload.validation_status <> 'VALIDATED' THEN
            RAISE EXCEPTION 'UNVERIFIED_EVIDENCE: Upload % has not passed binary verification', v_upload.id;
        END IF;

        IF v_upload.is_committed OR v_upload.attached_entity_id IS NOT NULL THEN
            RAISE EXCEPTION 'ALREADY_BOUND: Upload % has already been attached to an entity', v_upload.id;
        END IF;

        UPDATE public.r2_staged_uploads
        SET is_committed = true,
            attached_entity_type = p_entity_type,
            attached_entity_id = p_entity_id,
            committed_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE id = v_upload.id;
    END LOOP;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.bind_r2_staged_uploads_atomic(uuid, uuid[], text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bind_r2_staged_uploads_atomic(uuid, uuid[], text, uuid, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 16. Atomic Request Creation RPC: create_material_request_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_material_request_atomic(
    p_company_id uuid,
    p_site_id uuid,
    p_required_by_date date,
    p_urgency text,
    p_notes text,
    p_items jsonb,
    p_idempotency_key text,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_req_id uuid;
    v_req_number text;
    v_elem jsonb;
    v_mat_id uuid;
    v_qty numeric(14,4);
    v_mat_record record;
    v_seen_mats uuid[] := ARRAY[]::uuid[];
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    IF NOT public.has_member_site_access(p_company_id, v_actor_id, p_site_id) THEN
        RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: Caller does not have authorized access to site'
            USING ERRCODE = '42501';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_REQUEST_ITEMS: At least one material line item is required'
            USING ERRCODE = '22023';
    END IF;

    v_payload_hash := encode(digest(
        'OP:CREATE_REQUEST|COMP:' || p_company_id::text ||
        '|SITE:' || p_site_id::text ||
        '|REQBY:' || p_required_by_date::text ||
        '|URGENCY:' || coalesce(p_urgency, 'ROUTINE') ||
        '|NOTES:' || coalesce(p_notes, '') ||
        '|ITEMS:' || p_items::text,
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'CREATE_REQUEST',
        NULL,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    v_req_number := 'REQ-' || to_char(pg_catalog.timezone('utc'::text, pg_catalog.now()), 'YYYYMMDD') || '-' || substring(gen_random_uuid()::text, 1, 8);

    INSERT INTO public.material_requests (
        company_id,
        request_number,
        site_id,
        status,
        urgency,
        required_by_date,
        notes,
        created_by,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        v_req_number,
        p_site_id,
        'DRAFT',
        coalesce(p_urgency, 'ROUTINE'),
        p_required_by_date,
        p_notes,
        v_actor_id,
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    RETURNING id INTO v_req_id;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_mat_id := (v_elem->>'material_item_id')::uuid;
        v_qty := (v_elem->>'requested_quantity')::numeric(14,4);

        IF v_mat_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'INVALID_ITEM_SPECIFICATION: Valid material_item_id and positive requested_quantity required'
                USING ERRCODE = '22023';
        END IF;

        IF v_mat_id = ANY(v_seen_mats) THEN
            RAISE EXCEPTION 'DUPLICATE_MATERIAL_IN_REQUEST: Material item % specified multiple times' , v_mat_id
                USING ERRCODE = '23505';
        END IF;
        v_seen_mats := array_append(v_seen_mats, v_mat_id);

        SELECT * INTO v_mat_record
        FROM public.material_items
        WHERE id = v_mat_id AND company_id = p_company_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'MATERIAL_NOT_FOUND: Material % not found in company', v_mat_id;
        END IF;

        IF v_mat_record.status <> 'active' THEN
            RAISE EXCEPTION 'MATERIAL_INACTIVE: Cannot request inactive material %', v_mat_record.material_code;
        END IF;

        INSERT INTO public.material_request_items (
            company_id,
            request_id,
            material_item_id,
            requested_quantity,
            approved_quantity,
            reserved_in_flight_quantity,
            fulfilled_quantity,
            created_at,
            updated_at
        ) VALUES (
            p_company_id,
            v_req_id,
            v_mat_id,
            v_qty,
            0.0000,
            0.0000,
            0.0000,
            pg_catalog.timezone('utc'::text, pg_catalog.now()),
            pg_catalog.timezone('utc'::text, pg_catalog.now())
        );
    END LOOP;

    INSERT INTO public.material_request_activity_log (
        company_id,
        request_id,
        actor_id,
        event_type,
        event_payload,
        created_at
    ) VALUES (
        p_company_id,
        v_req_id,
        v_actor_id,
        'CREATED',
        jsonb_build_object('item_count', array_length(v_seen_mats, 1)),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    v_result := jsonb_build_object(
        'success', true,
        'request_id', v_req_id,
        'request_number', v_req_number,
        'status', 'DRAFT',
        'created_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        entity_id = v_req_id,
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_material_request_atomic(uuid, uuid, date, text, text, jsonb, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_material_request_atomic(uuid, uuid, date, text, text, jsonb, text, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 17. Atomic Request Submission RPC: submit_material_request_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.submit_material_request_atomic(
    p_company_id uuid,
    p_request_id uuid,
    p_idempotency_key text,
    p_notes text DEFAULT NULL,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_request record;
    v_item_count integer;
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    v_payload_hash := encode(digest(
        'OP:SUBMIT_REQUEST|COMP:' || p_company_id::text ||
        '|ACTOR:' || v_actor_id::text ||
        '|REQ:' || p_request_id::text ||
        '|NOTES:' || coalesce(p_notes, ''),
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'SUBMIT_REQUEST',
        p_request_id,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    SELECT * INTO v_request
    FROM public.material_requests
    WHERE id = p_request_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'REQUEST_NOT_FOUND: Request % does not exist', p_request_id;
    END IF;

    IF NOT public.has_member_site_access(p_company_id, v_actor_id, v_request.site_id) THEN
        RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: Caller does not have access to site'
            USING ERRCODE = '42501';
    END IF;

    IF v_request.status <> 'DRAFT' THEN
        RAISE EXCEPTION 'INVALID_REQUEST_STATE: Only DRAFT requests can be submitted';
    END IF;

    SELECT count(*) INTO v_item_count
    FROM public.material_request_items
    WHERE request_id = p_request_id;

    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'EMPTY_REQUEST_ITEMS: Cannot submit a material request without line items'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.material_requests
    SET status = 'SUBMITTED',
        submitted_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
        notes = coalesce(p_notes, notes),
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE id = p_request_id;

    INSERT INTO public.material_request_activity_log (
        company_id,
        request_id,
        actor_id,
        event_type,
        event_payload,
        created_at
    ) VALUES (
        p_company_id,
        p_request_id,
        v_actor_id,
        'SUBMITTED',
        jsonb_build_object('submitted_by', v_actor_id, 'item_count', v_item_count),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    v_result := jsonb_build_object(
        'success', true,
        'request_id', p_request_id,
        'status', 'SUBMITTED',
        'submitted_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_material_request_atomic(uuid, uuid, text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_material_request_atomic(uuid, uuid, text, text, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 18. Atomic Request Approval RPC: approve_material_request_atomic (Validated & Partial Support)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.approve_material_request_atomic(
    p_company_id uuid,
    p_request_id uuid,
    p_idempotency_key text,
    p_approved_items jsonb,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_actor_role public.user_role;
    v_request record;
    v_req_item record;
    v_elem jsonb;
    v_item_id uuid;
    v_app_qty numeric(14,4);
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
    v_seen_item_ids uuid[] := ARRAY[]::uuid[];
    v_total_approved numeric(14,4) := 0.0000;
    v_is_partial boolean := false;
    v_new_status text;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    SELECT role INTO v_actor_role
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    IF v_actor_role NOT IN ('boss', 'project_manager') THEN
        RAISE EXCEPTION 'FORBIDDEN_APPROVAL: Only Boss or PM can approve material requests'
            USING ERRCODE = '42501';
    END IF;

    IF p_approved_items IS NULL OR jsonb_typeof(p_approved_items) <> 'array' OR jsonb_array_length(p_approved_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_APPROVAL_PAYLOAD: Approval must contain at least one item entry'
            USING ERRCODE = '22023';
    END IF;

    v_payload_hash := encode(digest(
        'OP:APPROVE_REQUEST|COMP:' || p_company_id::text ||
        '|ACTOR:' || v_actor_id::text ||
        '|REQ:' || p_request_id::text ||
        '|ITEMS:' || p_approved_items::text,
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'APPROVE_REQUEST',
        p_request_id,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    SELECT * INTO v_request
    FROM public.material_requests
    WHERE id = p_request_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'REQUEST_NOT_FOUND: Request % does not exist', p_request_id;
    END IF;

    IF NOT public.has_member_site_access(p_company_id, v_actor_id, v_request.site_id) THEN
        RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: PM does not have access to request site'
            USING ERRCODE = '42501';
    END IF;

    IF v_request.status <> 'SUBMITTED' THEN
        RAISE EXCEPTION 'INVALID_REQUEST_STATE: Only SUBMITTED requests can be approved';
    END IF;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_approved_items)
    LOOP
        v_item_id := (v_elem->>'request_item_id')::uuid;
        v_app_qty := (v_elem->>'approved_quantity')::numeric(14,4);

        IF v_item_id IS NULL THEN
            RAISE EXCEPTION 'INVALID_PAYLOAD: request_item_id must be a valid UUID';
        END IF;

        IF v_item_id = ANY(v_seen_item_ids) THEN
            RAISE EXCEPTION 'DUPLICATE_REQUEST_ITEM_ID: Request item % specified multiple times in approval', v_item_id
                USING ERRCODE = '23505';
        END IF;
        v_seen_item_ids := array_append(v_seen_item_ids, v_item_id);

        IF v_app_qty < 0 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Approved quantity cannot be negative';
        END IF;

        SELECT * INTO v_req_item
        FROM public.material_request_items
        WHERE id = v_item_id AND request_id = p_request_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'ITEM_NOT_IN_REQUEST: Item % does not belong to request %', v_item_id, p_request_id;
        END IF;

        IF v_app_qty > v_req_item.requested_quantity THEN
            RAISE EXCEPTION 'APPROVED_EXCEEDS_REQUESTED: Approved quantity (%) exceeds requested quantity (%) for item %',
                v_app_qty, v_req_item.requested_quantity, v_item_id
                USING ERRCODE = '22023';
        END IF;

        IF v_app_qty < v_req_item.requested_quantity THEN
            v_is_partial := true;
        END IF;

        v_total_approved := v_total_approved + v_app_qty;

        UPDATE public.material_request_items
        SET approved_quantity = v_app_qty,
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE id = v_item_id;
    END LOOP;

    IF EXISTS (
        SELECT 1 FROM public.material_request_items
        WHERE request_id = p_request_id AND NOT (id = ANY(v_seen_item_ids))
    ) THEN
        v_is_partial := true;
    END IF;

    IF v_total_approved <= 0 THEN
        RAISE EXCEPTION 'ZERO_TOTAL_APPROVAL: Total approved quantity across all items must be greater than zero'
            USING ERRCODE = '22023';
    END IF;

    v_new_status := CASE WHEN v_is_partial THEN 'PARTIALLY_APPROVED' ELSE 'APPROVED' END;

    UPDATE public.material_requests
    SET status = v_new_status,
        approved_by = v_actor_id,
        approved_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE id = p_request_id;

    INSERT INTO public.material_request_activity_log (
        company_id,
        request_id,
        actor_id,
        event_type,
        event_payload,
        created_at
    ) VALUES (
        p_company_id,
        p_request_id,
        v_actor_id,
        v_new_status,
        jsonb_build_object('approved_by', v_actor_id, 'total_approved', v_total_approved, 'is_partial', v_is_partial),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    v_result := jsonb_build_object(
        'success', true,
        'request_id', p_request_id,
        'status', v_new_status,
        'total_approved', v_total_approved,
        'is_partial', v_is_partial,
        'approved_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_material_request_atomic(uuid, uuid, text, jsonb, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.approve_material_request_atomic(uuid, uuid, text, jsonb, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 19. Atomic Request Rejection RPC: reject_material_request_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reject_material_request_atomic(
    p_company_id uuid,
    p_request_id uuid,
    p_idempotency_key text,
    p_rejection_reason text,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_actor_role public.user_role;
    v_request record;
    v_reason text := trim(p_rejection_reason);
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF v_reason IS NULL OR char_length(v_reason) < 2 THEN
        RAISE EXCEPTION 'REJECTION_REASON_REQUIRED: A valid rejection reason is mandatory'
            USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    SELECT role INTO v_actor_role
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    IF v_actor_role NOT IN ('boss', 'project_manager') THEN
        RAISE EXCEPTION 'FORBIDDEN_REJECTION: Only Boss or PM can reject material requests'
            USING ERRCODE = '42501';
    END IF;

    v_payload_hash := encode(digest(
        'OP:REJECT_REQUEST|COMP:' || p_company_id::text ||
        '|ACTOR:' || v_actor_id::text ||
        '|REQ:' || p_request_id::text ||
        '|REASON:' || v_reason,
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'REJECT_REQUEST',
        p_request_id,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    SELECT * INTO v_request
    FROM public.material_requests
    WHERE id = p_request_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'REQUEST_NOT_FOUND: Request % does not exist', p_request_id;
    END IF;

    IF NOT public.has_member_site_access(p_company_id, v_actor_id, v_request.site_id) THEN
        RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: PM does not have access to request site'
            USING ERRCODE = '42501';
    END IF;

    IF v_request.status <> 'SUBMITTED' THEN
        RAISE EXCEPTION 'INVALID_REQUEST_STATE: Only SUBMITTED requests can be rejected';
    END IF;

    UPDATE public.material_requests
    SET status = 'REJECTED',
        rejected_by = v_actor_id,
        rejected_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
        rejection_reason = v_reason,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE id = p_request_id;

    INSERT INTO public.material_request_activity_log (
        company_id,
        request_id,
        actor_id,
        event_type,
        event_payload,
        created_at
    ) VALUES (
        p_company_id,
        p_request_id,
        v_actor_id,
        'REJECTED',
        jsonb_build_object('rejected_by', v_actor_id, 'reason', v_reason),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    v_result := jsonb_build_object(
        'success', true,
        'request_id', p_request_id,
        'status', 'REJECTED',
        'rejection_reason', v_reason,
        'rejected_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.reject_material_request_atomic(uuid, uuid, text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reject_material_request_atomic(uuid, uuid, text, text, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 20. Atomic Request Restore (Genuinely Idempotent & Authorized)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.restore_material_request_atomic(
    p_company_id uuid,
    p_request_id uuid,
    p_idempotency_key text,
    p_reason text DEFAULT NULL,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_request record;
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    v_payload_hash := encode(digest(
        'OP:RESTORE_REQUEST|COMP:' || p_company_id::text ||
        '|ACTOR:' || v_actor_id::text ||
        '|REQ:' || p_request_id::text ||
        '|REASON:' || coalesce(p_reason, ''),
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'RESTORE_REQUEST',
        p_request_id,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    SELECT * INTO v_request
    FROM public.material_requests
    WHERE id = p_request_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'REQUEST_NOT_FOUND: Request % does not exist', p_request_id;
    END IF;

    IF NOT public.has_member_site_access(p_company_id, v_actor_id, v_request.site_id) THEN
        RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: Caller does not have site access'
            USING ERRCODE = '42501';
    END IF;

    IF v_request.status = 'DRAFT' THEN
        v_result := jsonb_build_object(
            'success', true,
            'request_id', p_request_id,
            'status', 'DRAFT',
            'restored_at', v_request.updated_at,
            'idempotent_replay', true
        );
    ELSIF v_request.status IN ('ARCHIVED', 'CANCELLED') THEN
        UPDATE public.material_requests
        SET status = 'DRAFT',
            archived_at = NULL,
            archived_by = NULL,
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE id = p_request_id;

        INSERT INTO public.material_request_activity_log (
            company_id,
            request_id,
            actor_id,
            event_type,
            event_payload,
            created_at
        ) VALUES (
            p_company_id,
            p_request_id,
            v_actor_id,
            'RESTORED',
            jsonb_build_object('reason', p_reason),
            pg_catalog.timezone('utc'::text, pg_catalog.now())
        );

        v_result := jsonb_build_object(
            'success', true,
            'request_id', p_request_id,
            'status', 'DRAFT',
            'restored_at', pg_catalog.timezone('utc'::text, pg_catalog.now()),
            'idempotent_replay', false
        );
    ELSE
        RAISE EXCEPTION 'INVALID_REQUEST_STATE: Only ARCHIVED or CANCELLED requests can be restored';
    END IF;

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_material_request_atomic(uuid, uuid, text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.restore_material_request_atomic(uuid, uuid, text, text, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 21. Atomic Transfer Creation RPC: create_material_transfer_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_material_transfer_atomic(
    p_company_id uuid,
    p_source_site_id uuid,
    p_destination_site_id uuid,
    p_source_request_id uuid,
    p_notes text,
    p_items jsonb,
    p_idempotency_key text,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_actor_role public.user_role;
    v_transfer_id uuid;
    v_transfer_number text;
    v_elem jsonb;
    v_mat_id uuid;
    v_qty numeric(14,4);
    v_req_item_id uuid;
    v_req_item record;
    v_seen_mats uuid[] := ARRAY[]::uuid[];
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF p_source_site_id = p_destination_site_id THEN
        RAISE EXCEPTION 'SAME_SITE_TRANSFER: Source and destination sites must be different'
            USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    SELECT role INTO v_actor_role
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    -- Transfer Authorization: SE forbidden; PM must have access to BOTH sites; Boss has company-wide access
    IF v_actor_role = 'site_engineer' THEN
        RAISE EXCEPTION 'FORBIDDEN_TRANSFER: Site Engineers are not authorized to create or authorize material transfers'
            USING ERRCODE = '42501';
    ELSIF v_actor_role = 'project_manager' THEN
        IF NOT public.has_member_site_access(p_company_id, v_actor_id, p_source_site_id) OR
           NOT public.has_member_site_access(p_company_id, v_actor_id, p_destination_site_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: Project Manager must be actively assigned to both source and destination sites'
                USING ERRCODE = '42501';
        END IF;
    ELSIF v_actor_role = 'boss' THEN
        -- Verify both sites belong to company
        IF NOT EXISTS (SELECT 1 FROM public.sites WHERE id = p_source_site_id AND company_id = p_company_id) OR
           NOT EXISTS (SELECT 1 FROM public.sites WHERE id = p_destination_site_id AND company_id = p_company_id) THEN
            RAISE EXCEPTION 'SITE_NOT_FOUND: One or both sites do not belong to company'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_TRANSFER_ITEMS: At least one material transfer item is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_source_request_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.material_requests
            WHERE id = p_source_request_id 
              AND company_id = p_company_id 
              AND site_id = p_destination_site_id
              AND status IN ('APPROVED', 'PARTIALLY_APPROVED', 'PARTIALLY_FULFILLED')
        ) THEN
            RAISE EXCEPTION 'INVALID_SOURCE_REQUEST: Linked material request does not exist, belongs to another company/site, or is not approved'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    v_payload_hash := encode(digest(
        'OP:CREATE_TRANSFER|COMP:' || p_company_id::text ||
        '|SRC:' || p_source_site_id::text ||
        '|DST:' || p_destination_site_id::text ||
        '|REQ:' || coalesce(p_source_request_id::text, '') ||
        '|NOTES:' || coalesce(p_notes, '') ||
        '|ITEMS:' || p_items::text,
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'CREATE_TRANSFER',
        NULL,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    v_transfer_number := 'TRF-' || to_char(pg_catalog.timezone('utc'::text, pg_catalog.now()), 'YYYYMMDD') || '-' || substring(gen_random_uuid()::text, 1, 8);

    INSERT INTO public.material_transfers (
        company_id,
        transfer_number,
        source_request_id,
        source_site_id,
        destination_site_id,
        status,
        notes,
        created_by,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        v_transfer_number,
        p_source_request_id,
        p_source_site_id,
        p_destination_site_id,
        'DRAFT',
        p_notes,
        v_actor_id,
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    RETURNING id INTO v_transfer_id;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_mat_id := (v_elem->>'material_item_id')::uuid;
        v_qty := (v_elem->>'requested_quantity')::numeric(14,4);
        v_req_item_id := (v_elem->>'request_item_id')::uuid;

        IF v_mat_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'INVALID_ITEM_SPECIFICATION: Valid material_item_id and positive requested_quantity required'
                USING ERRCODE = '22023';
        END IF;

        IF v_mat_id = ANY(v_seen_mats) THEN
            RAISE EXCEPTION 'DUPLICATE_MATERIAL_IN_TRANSFER: Material % specified multiple times' , v_mat_id
                USING ERRCODE = '23505';
        END IF;
        v_seen_mats := array_append(v_seen_mats, v_mat_id);

        -- Enforce strict request-line linkage
        IF p_source_request_id IS NOT NULL THEN
            IF v_req_item_id IS NULL THEN
                RAISE EXCEPTION 'MISSING_REQUEST_ITEM_LINKAGE: Every item under a request-linked transfer must specify request_item_id'
                    USING ERRCODE = '22023';
            END IF;

            SELECT * INTO v_req_item
            FROM public.material_request_items
            WHERE id = v_req_item_id 
              AND request_id = p_source_request_id
              AND company_id = p_company_id;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'INVALID_REQUEST_ITEM_LINKAGE: Request item % does not exist in request %', v_req_item_id, p_source_request_id
                    USING ERRCODE = '22023';
            END IF;

            IF v_req_item.material_item_id <> v_mat_id THEN
                RAISE EXCEPTION 'MATERIAL_MISMATCH: Transfer item material % does not match request item material %', v_mat_id, v_req_item.material_item_id
                    USING ERRCODE = '22023';
            END IF;
        END IF;

        INSERT INTO public.material_transfer_items (
            company_id,
            transfer_id,
            request_item_id,
            material_item_id,
            requested_quantity,
            dispatched_quantity,
            received_quantity,
            variance_quantity,
            created_at,
            updated_at
        ) VALUES (
            p_company_id,
            v_transfer_id,
            v_req_item_id,
            v_mat_id,
            v_qty,
            0.0000,
            0.0000,
            0.0000,
            pg_catalog.timezone('utc'::text, pg_catalog.now()),
            pg_catalog.timezone('utc'::text, pg_catalog.now())
        );
    END LOOP;

    INSERT INTO public.material_transfer_activity_log (
        company_id,
        transfer_id,
        actor_id,
        event_type,
        event_payload,
        created_at
    ) VALUES (
        p_company_id,
        v_transfer_id,
        v_actor_id,
        'CREATED',
        jsonb_build_object('item_count', array_length(v_seen_mats, 1)),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    v_result := jsonb_build_object(
        'success', true,
        'transfer_id', v_transfer_id,
        'transfer_number', v_transfer_number,
        'status', 'DRAFT',
        'created_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        entity_id = v_transfer_id,
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_material_transfer_atomic(uuid, uuid, uuid, uuid, text, jsonb, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_material_transfer_atomic(uuid, uuid, uuid, uuid, text, jsonb, text, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 22. Atomic Dispatch RPC: dispatch_material_transfer_atomic (Completeness & State Machine)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.dispatch_material_transfer_atomic(
    p_company_id uuid,
    p_transfer_id uuid,
    p_idempotency_key text,
    p_trucks jsonb,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_actor_role public.user_role;
    v_transfer record;
    v_item record;
    v_req_item record;
    v_truck_elem jsonb;
    v_item_elem jsonb;
    v_truck_number text;
    v_driver_name text;
    v_driver_contact text;
    v_waybill_id uuid;
    v_new_truck_id uuid;
    v_transfer_item_id uuid;
    v_disp_qty numeric(14,4);
    v_current_source_stock numeric(14,4);
    v_new_source_stock numeric(14,4);
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
    v_total_planned_dispatch numeric(14,4);
    v_truck_item_ids uuid[];
    v_all_items_fully_dispatched boolean := true;
    v_new_transfer_status text;
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED: Mutating dispatch RPC requires an idempotency key'
            USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    SELECT role INTO v_actor_role
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    -- Transfer Authorization: SE forbidden; PM must have access to BOTH sites; Boss has company-wide access
    IF v_actor_role = 'site_engineer' THEN
        RAISE EXCEPTION 'FORBIDDEN_TRANSFER: Site Engineers are not authorized to dispatch transfers'
            USING ERRCODE = '42501';
    END IF;

    IF p_trucks IS NULL OR jsonb_typeof(p_trucks) <> 'array' OR jsonb_array_length(p_trucks) = 0 THEN
        RAISE EXCEPTION 'EMPTY_TRUCKS_PAYLOAD: At least one dispatch truck is mandatory'
            USING ERRCODE = '22023';
    END IF;

    v_payload_hash := encode(digest(
        'OP:DISPATCH_TRANSFER|COMP:' || p_company_id::text ||
        '|ACTOR:' || v_actor_id::text ||
        '|TRANS:' || p_transfer_id::text ||
        '|TRUCKS:' || p_trucks::text,
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'DISPATCH_TRANSFER',
        p_transfer_id,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT: Key reused with different payload'
            USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    SELECT * INTO v_transfer
    FROM public.material_transfers
    WHERE id = p_transfer_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'TRANSFER_NOT_FOUND: Transfer % does not exist', p_transfer_id;
    END IF;

    IF v_transfer.status IN ('CANCELLED', 'COMPLETED') THEN
        RAISE EXCEPTION 'INVALID_TRANSFER_STATE: Cannot dispatch transfer in status %', v_transfer.status
            USING ERRCODE = '22023';
    END IF;

    IF v_transfer.status NOT IN ('DRAFT', 'PENDING_DISPATCH', 'PARTIALLY_DISPATCHED', 'PARTIALLY_RECEIVED') THEN
        RAISE EXCEPTION 'INVALID_TRANSFER_STATE: Cannot dispatch transfer in status %', v_transfer.status
            USING ERRCODE = '22023';
    END IF;

    -- Never permit dispatch after all quantities have already been dispatched
    IF NOT EXISTS (
        SELECT 1 FROM public.material_transfer_items
        WHERE transfer_id = p_transfer_id AND company_id = p_company_id AND dispatched_quantity < requested_quantity
    ) THEN
        RAISE EXCEPTION 'ALREADY_FULLY_DISPATCHED: All items in this transfer have already been fully dispatched'
            USING ERRCODE = '22023';
    END IF;

    IF v_actor_role = 'project_manager' THEN
        IF NOT public.has_member_site_access(p_company_id, v_actor_id, v_transfer.source_site_id) OR
           NOT public.has_member_site_access(p_company_id, v_actor_id, v_transfer.destination_site_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: Project Manager must be actively assigned to both source and destination sites'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Pre-validation: Enforce cumulative dispatch quantity <= requested quantity across all trucks
    FOR v_item IN
        SELECT id, requested_quantity, dispatched_quantity, material_item_id, request_item_id
        FROM public.material_transfer_items
        WHERE transfer_id = p_transfer_id AND company_id = p_company_id
        FOR UPDATE
    LOOP
        IF v_transfer.source_request_id IS NOT NULL AND v_item.request_item_id IS NULL THEN
            RAISE EXCEPTION 'UNLINKED_TRANSFER_ITEM: Transfer item % under request-linked transfer has no request_item_id', v_item.id
                USING ERRCODE = '22023';
        END IF;

        SELECT coalesce(sum((item_elem->>'dispatched_quantity')::numeric(14,4)), 0.0000)
        INTO v_total_planned_dispatch
        FROM jsonb_array_elements(p_trucks) AS truck_elem,
             jsonb_array_elements(truck_elem->'items') AS item_elem
        WHERE (item_elem->>'transfer_item_id')::uuid = v_item.id;

        IF v_total_planned_dispatch > 0 THEN
            IF (v_item.dispatched_quantity + v_total_planned_dispatch) > v_item.requested_quantity THEN
                RAISE EXCEPTION 'DISPATCH_EXCEEDS_REQUESTED: Transfer item % planned dispatch (%) plus already dispatched (%) exceeds requested (%)',
                    v_item.id, v_total_planned_dispatch, v_item.dispatched_quantity, v_item.requested_quantity
                    USING ERRCODE = '22023';
            END IF;
        END IF;
    END LOOP;

    -- Process each truck
    FOR v_truck_elem IN SELECT * FROM jsonb_array_elements(p_trucks)
    LOOP
        v_truck_number := trim(v_truck_elem->>'truck_number');
        v_driver_name  := trim(v_truck_elem->>'driver_name');
        v_driver_contact := trim(v_truck_elem->>'driver_contact');
        v_waybill_id := (v_truck_elem->>'waybill_evidence_id')::uuid;

        IF v_truck_number IS NULL OR char_length(v_truck_number) < 2 THEN
            RAISE EXCEPTION 'MANDATORY_TRUCK_NUMBER: Every truck requires a valid registration number'
                USING ERRCODE = '22023';
        END IF;

        IF v_driver_name IS NULL OR char_length(v_driver_name) < 2 THEN
            RAISE EXCEPTION 'MANDATORY_DRIVER_NAME: Every truck requires a valid driver name'
                USING ERRCODE = '22023';
        END IF;

        IF v_truck_elem->'items' IS NULL OR jsonb_typeof(v_truck_elem->'items') <> 'array' OR jsonb_array_length(v_truck_elem->'items') = 0 THEN
            RAISE EXCEPTION 'EMPTY_TRUCK_ITEMS: Truck % must be assigned at least one material item', v_truck_number
                USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.material_transfer_trucks (
            company_id,
            transfer_id,
            truck_number,
            driver_name,
            driver_contact,
            status,
            waybill_evidence_id,
            dispatched_at,
            created_at,
            updated_at
        ) VALUES (
            p_company_id,
            p_transfer_id,
            v_truck_number,
            v_driver_name,
            v_driver_contact,
            'DISPATCHED',
            v_waybill_id,
            pg_catalog.timezone('utc'::text, pg_catalog.now()),
            pg_catalog.timezone('utc'::text, pg_catalog.now()),
            pg_catalog.timezone('utc'::text, pg_catalog.now())
        )
        RETURNING id INTO v_new_truck_id;

        IF v_waybill_id IS NOT NULL THEN
            PERFORM public.bind_r2_staged_uploads_atomic(
                p_company_id,
                ARRAY[v_waybill_id],
                'TRANSFER_WAYBILL',
                v_new_truck_id,
                v_actor_id
            );
        END IF;

        v_truck_item_ids := ARRAY[]::uuid[];
        FOR v_item_elem IN SELECT * FROM jsonb_array_elements(v_truck_elem->'items')
        LOOP
            v_transfer_item_id := (v_item_elem->>'transfer_item_id')::uuid;
            v_disp_qty := (v_item_elem->>'dispatched_quantity')::numeric(14,4);

            IF v_disp_qty <= 0 THEN
                RAISE EXCEPTION 'INVALID_QUANTITY: Dispatched quantity must be greater than zero';
            END IF;

            IF v_transfer_item_id = ANY(v_truck_item_ids) THEN
                RAISE EXCEPTION 'DUPLICATE_TRUCK_ITEM: Transfer item % allocated multiple times to truck %',
                    v_transfer_item_id, v_truck_number
                    USING ERRCODE = '23505';
            END IF;
            v_truck_item_ids := array_append(v_truck_item_ids, v_transfer_item_id);

            SELECT * INTO v_item
            FROM public.material_transfer_items
            WHERE id = v_transfer_item_id AND transfer_id = p_transfer_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'TRANSFER_ITEM_NOT_FOUND: Item % does not belong to transfer', v_transfer_item_id;
            END IF;

            SELECT quantity INTO v_current_source_stock
            FROM public.site_stock
            WHERE company_id = p_company_id 
              AND site_id = v_transfer.source_site_id 
              AND material_item_id = v_item.material_item_id
            FOR UPDATE;

            IF NOT FOUND OR v_current_source_stock < v_disp_qty THEN
                RAISE EXCEPTION 'INSUFFICIENT_SOURCE_STOCK: Available stock (%) is less than requested dispatch (%)',
                    coalesce(v_current_source_stock, 0.0000), v_disp_qty
                    USING ERRCODE = '55P03';
            END IF;

            v_new_source_stock := v_current_source_stock - v_disp_qty;

            UPDATE public.site_stock
            SET quantity = v_new_source_stock,
                updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
            WHERE company_id = p_company_id 
              AND site_id = v_transfer.source_site_id 
              AND material_item_id = v_item.material_item_id;

            INSERT INTO public.stock_transactions (
                company_id,
                site_id,
                material_item_id,
                transaction_type,
                quantity,
                balance_after,
                reference,
                notes,
                performed_by,
                idempotency_key,
                created_at
            ) VALUES (
                p_company_id,
                v_transfer.source_site_id,
                v_item.material_item_id,
                'TRANSFER_OUT',
                v_disp_qty,
                v_new_source_stock,
                'TRANSFER:' || p_transfer_id::text,
                'Dispatched on Truck ' || v_truck_number,
                v_actor_id,
                p_idempotency_key || ':SRC_OUT:' || v_new_truck_id::text || ':' || v_item.material_item_id::text,
                pg_catalog.timezone('utc'::text, pg_catalog.now())
            );

            UPDATE public.material_transfer_items
            SET dispatched_quantity = dispatched_quantity + v_disp_qty,
                updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
            WHERE id = v_transfer_item_id;

            INSERT INTO public.material_transfer_truck_items (
                company_id,
                truck_id,
                transfer_item_id,
                dispatched_quantity,
                received_quantity,
                variance_quantity,
                returned_quantity,
                created_at,
                updated_at
            ) VALUES (
                p_company_id,
                v_new_truck_id,
                v_transfer_item_id,
                v_disp_qty,
                0.0000,
                0.0000,
                0.0000,
                pg_catalog.timezone('utc'::text, pg_catalog.now()),
                pg_catalog.timezone('utc'::text, pg_catalog.now())
            );

            -- Reservation accounting on linked request item with full lineage revalidation
            IF v_transfer.source_request_id IS NOT NULL THEN
                SELECT * INTO v_req_item
                FROM public.material_request_items
                WHERE id = v_item.request_item_id
                FOR UPDATE;

                IF NOT FOUND THEN
                    RAISE EXCEPTION 'REQUEST_ITEM_NOT_FOUND: Request item % not found', v_item.request_item_id;
                END IF;

                IF v_req_item.request_id <> v_transfer.source_request_id THEN
                    RAISE EXCEPTION 'REQUEST_ID_MISMATCH: Request item % does not belong to transfer request %', v_req_item.id, v_transfer.source_request_id;
                END IF;

                IF v_req_item.company_id <> p_company_id THEN
                    RAISE EXCEPTION 'CROSS_TENANT_REQUEST_ITEM: Request item % belongs to different company', v_req_item.id;
                END IF;

                IF v_req_item.material_item_id <> v_item.material_item_id THEN
                    RAISE EXCEPTION 'MATERIAL_MISMATCH: Request item material does not match transfer item material';
                END IF;

                IF (v_req_item.fulfilled_quantity + v_req_item.reserved_in_flight_quantity + v_disp_qty) > v_req_item.approved_quantity THEN
                    RAISE EXCEPTION 'RESERVATION_LIMIT_EXCEEDED: Total dispatch would exceed approved request quantity';
                END IF;

                UPDATE public.material_request_items
                SET reserved_in_flight_quantity = reserved_in_flight_quantity + v_disp_qty,
                    updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
                WHERE id = v_item.request_item_id;
            END IF;
        END LOOP;
    END LOOP;

    -- Evaluate whether ALL transfer items are 100% dispatched across all trucks
    v_all_items_fully_dispatched := true;
    FOR v_item IN
        SELECT requested_quantity, dispatched_quantity
        FROM public.material_transfer_items
        WHERE transfer_id = p_transfer_id
    LOOP
        IF v_item.dispatched_quantity < v_item.requested_quantity THEN
            v_all_items_fully_dispatched := false;
            EXIT;
        END IF;
    END LOOP;

    -- Check if any truck on this transfer has already arrived / been received (partially or fully)
    IF EXISTS (
        SELECT 1 FROM public.material_transfer_trucks
        WHERE transfer_id = p_transfer_id AND status IN ('PARTIALLY_RECEIVED', 'RECEIVED')
    ) THEN
        v_new_transfer_status := 'PARTIALLY_RECEIVED';
    ELSE
        v_new_transfer_status := CASE WHEN v_all_items_fully_dispatched THEN 'DISPATCHED' ELSE 'PARTIALLY_DISPATCHED' END;
    END IF;

    UPDATE public.material_transfers
    SET status = v_new_transfer_status,
        dispatched_by = v_actor_id,
        dispatched_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE id = p_transfer_id;

    INSERT INTO public.material_transfer_activity_log (
        company_id,
        transfer_id,
        actor_id,
        event_type,
        event_payload,
        created_at
    ) VALUES (
        p_company_id,
        p_transfer_id,
        v_actor_id,
        v_new_transfer_status,
        jsonb_build_object('trucks_count', jsonb_array_length(p_trucks), 'is_fully_dispatched', v_all_items_fully_dispatched),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    v_result := jsonb_build_object(
        'success', true,
        'transfer_id', p_transfer_id,
        'status', v_new_transfer_status,
        'is_fully_dispatched', v_all_items_fully_dispatched,
        'dispatched_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_material_transfer_atomic(uuid, uuid, text, jsonb, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.dispatch_material_transfer_atomic(uuid, uuid, text, jsonb, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 23. Atomic Receipt RPC: receive_material_transfer_truck_atomic_v2 (Consistent Evidence Ownership)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.receive_material_transfer_truck_atomic_v2(
    p_company_id uuid,
    p_transfer_id uuid,
    p_truck_id uuid,
    p_idempotency_key text,
    p_receipt_items jsonb,
    p_evidence_ids uuid[] DEFAULT ARRAY[]::uuid[],
    p_recipient_notes text DEFAULT NULL,
    p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_actor_id uuid;
    v_actor_role public.user_role;
    v_transfer record;
    v_truck record;
    v_item record;
    v_req_item record;
    v_truck_item record;
    v_elem jsonb;
    v_transfer_item_id uuid;
    v_delta_recv numeric(14,4);
    v_delta_var numeric(14,4);
    v_delta_ret numeric(14,4);
    v_variance_reason text;
    v_total_delta numeric(14,4);
    v_next_seq integer;
    v_is_final_for_truck boolean := true;
    v_dest_stock_before numeric(14,4);
    v_dest_stock_after numeric(14,4);
    v_src_stock_before numeric(14,4);
    v_src_stock_after numeric(14,4);
    v_payload_hash text;
    v_idemp_record record;
    v_result jsonb;
    v_truck_status text;
    v_transfer_status text;
    v_item_accounted numeric(14,4);
    v_seen_item_ids uuid[] := ARRAY[]::uuid[];
    v_matched_truck_item_count integer := 0;
    v_primary_receipt_event_id uuid := NULL;
    v_new_event_id uuid;
    v_row_evidence_ids uuid[];
BEGIN
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED: Mutating receipt RPC requires an idempotency key'
            USING ERRCODE = '22023';
    END IF;

    v_actor_id := public.resolve_trusted_actor(p_company_id, p_actor_id);

    SELECT role INTO v_actor_role
    FROM public.company_members
    WHERE company_id = p_company_id AND user_id = v_actor_id;

    IF p_receipt_items IS NULL OR jsonb_typeof(p_receipt_items) <> 'array' OR jsonb_array_length(p_receipt_items) = 0 THEN
        RAISE EXCEPTION 'EMPTY_RECEIPT_PAYLOAD: Receipt submission must contain at least one item entry'
            USING ERRCODE = '22023';
    END IF;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_receipt_items)
    LOOP
        v_transfer_item_id := (v_elem->>'transfer_item_id')::uuid;
        IF v_transfer_item_id IS NULL THEN
            RAISE EXCEPTION 'INVALID_PAYLOAD_STRUCTURE: transfer_item_id must be a valid UUID';
        END IF;

        IF v_transfer_item_id = ANY(v_seen_item_ids) THEN
            RAISE EXCEPTION 'DUPLICATE_TRANSFER_ITEM_ID: Item % is specified multiple times in payload', v_transfer_item_id
                USING ERRCODE = '23505';
        END IF;
        v_seen_item_ids := array_append(v_seen_item_ids, v_transfer_item_id);

        v_delta_recv := coalesce((v_elem->>'received_qty')::numeric(14,4), 0.0000);
        v_delta_var  := coalesce((v_elem->>'variance_qty')::numeric(14,4), 0.0000);
        v_delta_ret  := coalesce((v_elem->>'returned_qty')::numeric(14,4), 0.0000);

        IF v_delta_recv < 0 OR v_delta_var < 0 OR v_delta_ret < 0 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantities cannot be negative';
        END IF;

        v_total_delta := v_delta_recv + v_delta_var + v_delta_ret;
        IF v_total_delta = 0 THEN
            RAISE EXCEPTION 'ZERO_TOTAL_ITEM_ENTRY: Receipt entry for item % specifies zero total movement', v_transfer_item_id
                USING ERRCODE = '22023';
        END IF;

        IF v_delta_ret > 0 AND v_actor_role NOT IN ('boss', 'project_manager') THEN
            RAISE EXCEPTION 'FORBIDDEN_RETURN: Only Company Boss or Project Manager can authorize transfer returns'
                USING ERRCODE = '42501';
        END IF;
    END LOOP;

    v_payload_hash := encode(digest(
        'OP:RECEIVE_TRUCK|COMP:' || p_company_id::text ||
        '|ACTOR:' || v_actor_id::text ||
        '|TRANS:' || p_transfer_id::text ||
        '|TRUCK:' || p_truck_id::text ||
        '|ITEMS:' || (
            SELECT string_agg(
                (elem->>'transfer_item_id') || ':' ||
                coalesce(elem->>'received_qty', '0') || ':' ||
                coalesce(elem->>'variance_qty', '0') || ':' ||
                coalesce(elem->>'returned_qty', '0') || ':' ||
                coalesce(elem->>'variance_reason', ''),
                ',' ORDER BY (elem->>'transfer_item_id')
            ) FROM jsonb_array_elements(p_receipt_items) AS elem
        ) ||
        '|EVID:' || array_to_string(ARRAY(SELECT unnest(p_evidence_ids) ORDER BY 1), ','),
        'sha256'
    ), 'hex');

    INSERT INTO public.idempotent_operations (
        company_id,
        idempotency_key,
        actor_id,
        operation_type,
        entity_id,
        payload_hash,
        status,
        created_at,
        updated_at
    ) VALUES (
        p_company_id,
        p_idempotency_key,
        v_actor_id,
        'RECEIVE_TRUCK',
        p_truck_id,
        v_payload_hash,
        'IN_PROGRESS',
        pg_catalog.timezone('utc'::text, pg_catalog.now()),
        pg_catalog.timezone('utc'::text, pg_catalog.now())
    )
    ON CONFLICT (company_id, idempotency_key) DO NOTHING;

    SELECT * INTO v_idemp_record
    FROM public.idempotent_operations
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF v_idemp_record.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT: Key reused with different payload'
            USING ERRCODE = '23505';
    END IF;

    IF v_idemp_record.status = 'COMPLETED' THEN
        RETURN v_idemp_record.response_payload;
    END IF;

    SELECT * INTO v_transfer
    FROM public.material_transfers
    WHERE id = p_transfer_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'TRANSFER_NOT_FOUND: Transfer % does not exist in this company', p_transfer_id;
    END IF;

    IF v_transfer.status NOT IN ('PARTIALLY_DISPATCHED', 'DISPATCHED', 'PARTIALLY_RECEIVED') THEN
        RAISE EXCEPTION 'INVALID_TRANSFER_STATE: Transfer status % cannot receive items', v_transfer.status;
    END IF;

    IF NOT public.has_member_site_access(p_company_id, v_actor_id, v_transfer.destination_site_id) THEN
        RAISE EXCEPTION 'FORBIDDEN_SITE_ACCESS: Caller does not have assigned access to destination site'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_truck
    FROM public.material_transfer_trucks
    WHERE id = p_truck_id AND transfer_id = p_transfer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'TRUCK_NOT_FOUND: Truck % is not part of transfer %', p_truck_id, p_transfer_id;
    END IF;

    IF v_truck.status = 'RECEIVED' THEN
        RAISE EXCEPTION 'TRUCK_ALREADY_TERMINAL: Truck % has already been fully received', p_truck_id;
    END IF;

    SELECT count(*) INTO v_matched_truck_item_count
    FROM public.material_transfer_truck_items
    WHERE truck_id = p_truck_id AND transfer_item_id = ANY(v_seen_item_ids);

    IF v_matched_truck_item_count <> array_length(v_seen_item_ids, 1) THEN
        RAISE EXCEPTION 'ITEM_NOT_ON_TRUCK: One or more submitted items are not assigned to truck %', p_truck_id
            USING ERRCODE = '42883';
    END IF;

    FOR v_truck_item IN 
        SELECT mtti.* 
        FROM public.material_transfer_truck_items mtti
        WHERE mtti.truck_id = p_truck_id
        FOR UPDATE
    LOOP
        v_delta_recv := 0.0000;
        v_delta_var  := 0.0000;
        v_delta_ret  := 0.0000;

        FOR v_elem IN SELECT * FROM jsonb_array_elements(p_receipt_items)
        LOOP
            IF (v_elem->>'transfer_item_id')::uuid = v_truck_item.transfer_item_id THEN
                v_delta_recv := coalesce((v_elem->>'received_qty')::numeric(14,4), 0.0000);
                v_delta_var  := coalesce((v_elem->>'variance_qty')::numeric(14,4), 0.0000);
                v_delta_ret  := coalesce((v_elem->>'returned_qty')::numeric(14,4), 0.0000);
                EXIT;
            END IF;
        END LOOP;

        v_item_accounted := v_truck_item.received_quantity + v_truck_item.variance_quantity + 
                            v_truck_item.returned_quantity + v_delta_recv + v_delta_var + v_delta_ret;

        IF v_item_accounted < v_truck_item.dispatched_quantity THEN
            v_is_final_for_truck := false;
        ELSIF v_item_accounted > v_truck_item.dispatched_quantity THEN
            RAISE EXCEPTION 'QUANTITY_EXCEEDS_DISPATCHED: Item % cumulative total (%) exceeds dispatched (%)',
                v_truck_item.transfer_item_id, v_item_accounted, v_truck_item.dispatched_quantity;
        END IF;
    END LOOP;

    SELECT coalesce(max(receipt_sequence), 0) + 1 INTO v_next_seq
    FROM public.material_transfer_truck_receipt_events
    WHERE truck_id = p_truck_id;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_receipt_items)
    LOOP
        v_transfer_item_id := (v_elem->>'transfer_item_id')::uuid;
        v_delta_recv := coalesce((v_elem->>'received_qty')::numeric(14,4), 0.0000);
        v_delta_var  := coalesce((v_elem->>'variance_qty')::numeric(14,4), 0.0000);
        v_delta_ret  := coalesce((v_elem->>'returned_qty')::numeric(14,4), 0.0000);
        v_variance_reason := v_elem->>'variance_reason';

        UPDATE public.material_transfer_truck_items
        SET received_quantity = received_quantity + v_delta_recv,
            variance_quantity = variance_quantity + v_delta_var,
            returned_quantity = returned_quantity + v_delta_ret,
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE truck_id = p_truck_id AND transfer_item_id = v_transfer_item_id;

        SELECT * INTO v_item
        FROM public.material_transfer_items
        WHERE id = v_transfer_item_id
        FOR UPDATE;

        UPDATE public.material_transfer_items
        SET received_quantity = received_quantity + v_delta_recv,
            variance_quantity = variance_quantity + v_delta_var,
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE id = v_transfer_item_id;

        -- Evidence Ownership Model: Primary event row stores evidence_ids; subsequent rows in same batch store empty array
        v_row_evidence_ids := CASE WHEN v_primary_receipt_event_id IS NULL THEN p_evidence_ids ELSE ARRAY[]::uuid[] END;

        INSERT INTO public.material_transfer_truck_receipt_events (
            company_id,
            transfer_id,
            truck_id,
            transfer_item_id,
            receipt_sequence,
            received_quantity,
            variance_quantity,
            returned_quantity,
            variance_reason,
            is_final_for_truck,
            received_by,
            received_at,
            evidence_ids
        ) VALUES (
            p_company_id,
            p_transfer_id,
            p_truck_id,
            v_transfer_item_id,
            v_next_seq,
            v_delta_recv,
            v_delta_var,
            v_delta_ret,
            v_variance_reason,
            v_is_final_for_truck,
            v_actor_id,
            pg_catalog.timezone('utc'::text, pg_catalog.now()),
            v_row_evidence_ids
        )
        RETURNING id INTO v_new_event_id;

        IF v_primary_receipt_event_id IS NULL THEN
            v_primary_receipt_event_id := v_new_event_id;
        END IF;

        -- 7A: Destination Site Stock Increment (Atomic INSERT ... ON CONFLICT DO UPDATE)
        IF v_delta_recv > 0 THEN
            INSERT INTO public.site_stock (
                company_id,
                site_id,
                material_item_id,
                quantity,
                updated_at
            ) VALUES (
                p_company_id,
                v_transfer.destination_site_id,
                v_item.material_item_id,
                v_delta_recv,
                pg_catalog.timezone('utc'::text, pg_catalog.now())
            )
            ON CONFLICT (company_id, site_id, material_item_id)
            DO UPDATE SET
                quantity = public.site_stock.quantity + EXCLUDED.quantity,
                updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
            RETURNING (quantity - v_delta_recv), quantity
            INTO v_dest_stock_before, v_dest_stock_after;

            INSERT INTO public.stock_transactions (
                company_id,
                site_id,
                material_item_id,
                transaction_type,
                quantity,
                balance_after,
                reference,
                notes,
                performed_by,
                idempotency_key,
                created_at
            ) VALUES (
                p_company_id,
                v_transfer.destination_site_id,
                v_item.material_item_id,
                'TRANSFER_IN',
                v_delta_recv,
                v_dest_stock_after,
                'TRANSFER:' || p_transfer_id::text,
                'Partial receipt from Truck ' || v_truck.truck_number,
                v_actor_id,
                p_idempotency_key || ':DEST:' || v_item.material_item_id::text,
                pg_catalog.timezone('utc'::text, pg_catalog.now())
            );
        END IF;

        -- 7B: Source Site Stock Restoration (Atomic INSERT ... ON CONFLICT DO UPDATE)
        IF v_delta_ret > 0 THEN
            INSERT INTO public.site_stock (
                company_id,
                site_id,
                material_item_id,
                quantity,
                updated_at
            ) VALUES (
                p_company_id,
                v_transfer.source_site_id,
                v_item.material_item_id,
                v_delta_ret,
                pg_catalog.timezone('utc'::text, pg_catalog.now())
            )
            ON CONFLICT (company_id, site_id, material_item_id)
            DO UPDATE SET
                quantity = public.site_stock.quantity + EXCLUDED.quantity,
                updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
            RETURNING (quantity - v_delta_ret), quantity
            INTO v_src_stock_before, v_src_stock_after;

            INSERT INTO public.stock_transactions (
                company_id,
                site_id,
                material_item_id,
                transaction_type,
                quantity,
                balance_after,
                reference,
                notes,
                performed_by,
                idempotency_key,
                created_at
            ) VALUES (
                p_company_id,
                v_transfer.source_site_id,
                v_item.material_item_id,
                'TRANSFER_IN',
                v_delta_ret,
                v_src_stock_after,
                'RETURN:TRANSFER:' || p_transfer_id::text,
                'Material return from Truck ' || v_truck.truck_number || ' - ' || coalesce(v_variance_reason, 'Rejected'),
                v_actor_id,
                p_idempotency_key || ':SRC:' || v_item.material_item_id::text,
                pg_catalog.timezone('utc'::text, pg_catalog.now())
            );
        END IF;

        -- 7C: Exact Request-Line Reservation Accounting (Mandatory Linkage Enforced)
        IF v_transfer.source_request_id IS NOT NULL THEN
            IF v_item.request_item_id IS NULL THEN
                RAISE EXCEPTION 'UNLINKED_TRANSFER_ITEM: Transfer item % under request-linked transfer has no request_item_id', v_item.id
                    USING ERRCODE = '22023';
            END IF;

            SELECT * INTO v_req_item
            FROM public.material_request_items
            WHERE id = v_item.request_item_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'REQUEST_ITEM_NOT_FOUND: Linked request item % not found', v_item.request_item_id;
            END IF;

            IF v_req_item.request_id <> v_transfer.source_request_id OR
               v_req_item.company_id <> p_company_id OR
               v_req_item.material_item_id <> v_item.material_item_id THEN
                RAISE EXCEPTION 'REQUEST_LINEAGE_VIOLATION: Lineage mismatch between transfer item and request item';
            END IF;

            IF v_req_item.reserved_in_flight_quantity < (v_delta_recv + v_delta_var + v_delta_ret) THEN
                RAISE EXCEPTION 'RESERVATION_UNDERFLOW: In-flight reservation (%) is less than accounted quantity (%)',
                    v_req_item.reserved_in_flight_quantity, (v_delta_recv + v_delta_var + v_delta_ret);
            END IF;

            IF (v_req_item.fulfilled_quantity + v_delta_recv + 
                (v_req_item.reserved_in_flight_quantity - (v_delta_recv + v_delta_var + v_delta_ret))) > v_req_item.approved_quantity THEN
                RAISE EXCEPTION 'RESERVATION_INVARIANT_VIOLATION: Fulfilled plus in-flight exceeds approved quantity';
            END IF;

            UPDATE public.material_request_items
            SET reserved_in_flight_quantity = reserved_in_flight_quantity - (v_delta_recv + v_delta_var + v_delta_ret),
                fulfilled_quantity = fulfilled_quantity + v_delta_recv,
                updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
            WHERE id = v_req_item.id;
        END IF;
    END LOOP;

    -- 8. Atomically Update Truck and Transfer Status
    IF v_is_final_for_truck THEN
        v_truck_status := 'RECEIVED';
        UPDATE public.material_transfer_trucks
        SET status = 'RECEIVED',
            completed_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE id = p_truck_id;
    ELSE
        v_truck_status := 'PARTIALLY_RECEIVED';
        UPDATE public.material_transfer_trucks
        SET status = 'PARTIALLY_RECEIVED',
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE id = p_truck_id;
    END IF;

    -- Completeness State Machine: Ensure COMPLETED cannot be reached while any transfer-item quantity
    -- remains undispatched or any dispatched truck remains unaccounted for
    IF EXISTS (
        SELECT 1 FROM public.material_transfer_items
        WHERE transfer_id = p_transfer_id AND dispatched_quantity < requested_quantity
    ) THEN
        IF EXISTS (
            SELECT 1 FROM public.material_transfer_trucks
            WHERE transfer_id = p_transfer_id AND status IN ('RECEIVED', 'PARTIALLY_RECEIVED')
        ) THEN
            v_transfer_status := 'PARTIALLY_RECEIVED';
        ELSE
            v_transfer_status := 'PARTIALLY_DISPATCHED';
        END IF;
    ELSIF EXISTS (
        SELECT 1 FROM public.material_transfer_trucks
        WHERE transfer_id = p_transfer_id AND status <> 'RECEIVED'
    ) THEN
        v_transfer_status := 'PARTIALLY_RECEIVED';
    ELSE
        v_transfer_status := 'COMPLETED';
    END IF;

    UPDATE public.material_transfers
    SET status = v_new_transfer_status,
        completed_at = CASE WHEN v_transfer_status = 'COMPLETED' THEN pg_catalog.timezone('utc'::text, pg_catalog.now()) ELSE completed_at END,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE id = p_transfer_id;

    -- 9. R2 Private Evidence Binding to Actual Primary Receipt Event ID
    IF array_length(p_evidence_ids, 1) > 0 AND v_primary_receipt_event_id IS NOT NULL THEN
        PERFORM public.bind_r2_staged_uploads_atomic(
            p_company_id,
            p_evidence_ids,
            'TRANSFER_RECEIPT_EVENT',
            v_primary_receipt_event_id,
            v_actor_id
        );
    END IF;

    -- 10. Construct Final Result & Seal Idempotency Record
    v_result := jsonb_build_object(
        'success', true,
        'transfer_id', p_transfer_id,
        'truck_id', p_truck_id,
        'receipt_sequence', v_next_seq,
        'is_final_for_truck', v_is_final_for_truck,
        'truck_status', v_truck_status,
        'transfer_status', v_transfer_status,
        'receipt_event_id', v_primary_receipt_event_id,
        'processed_at', pg_catalog.timezone('utc'::text, pg_catalog.now())
    );

    UPDATE public.idempotent_operations
    SET status = 'COMPLETED',
        response_payload = v_result,
        updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.receive_material_transfer_truck_atomic_v2(uuid, uuid, uuid, text, jsonb, uuid[], text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.receive_material_transfer_truck_atomic_v2(uuid, uuid, uuid, text, jsonb, uuid[], text, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 24. 30-Day Non-Destructive Inactive Draft Archival Procedure (Secured)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.archive_inactive_draft_material_requests(
    p_company_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_target_company_id uuid := p_company_id;
    v_count integer := 0;
    v_archived_ids uuid[];
    v_req_id uuid;
    v_is_service_role boolean;
    v_actor_role public.user_role;
    v_actor_status public.member_status;
    v_actor_id uuid := NULL;
    v_actor_type text := 'SYSTEM';
    v_system_identifier text := 'SYSTEM_CRON_AUTO_ARCHIVE';
BEGIN
    v_is_service_role := (current_user = 'service_role' OR auth.role() = 'service_role');

    IF auth.role() = 'authenticated' THEN
        IF p_company_id IS NULL THEN
            RAISE EXCEPTION 'COMPANY_ID_REQUIRED: Authenticated users must explicitly provide their company_id'
                USING ERRCODE = '42501';
        END IF;

        SELECT role, status INTO v_actor_role, v_actor_status
        FROM public.company_members
        WHERE company_id = p_company_id AND user_id = auth.uid();

        IF v_actor_status <> 'active' OR v_actor_role <> 'boss' THEN
            RAISE EXCEPTION 'FORBIDDEN_ARCHIVAL: Only an active Company Boss can trigger draft archival'
                USING ERRCODE = '42501';
        END IF;

        v_target_company_id := p_company_id;
        v_actor_id := auth.uid();
        v_actor_type := 'COMPANY_BOSS';
        v_system_identifier := NULL;
    ELSIF v_is_service_role THEN
        v_target_company_id := p_company_id;
        v_actor_id := NULL;
        v_actor_type := 'SYSTEM';
        v_system_identifier := 'SYSTEM_CRON_AUTO_ARCHIVE';
    ELSE
        RAISE EXCEPTION 'UNAUTHORIZED: archive_inactive_draft_material_requests can only be invoked by service_role or authenticated Company Boss'
            USING ERRCODE = '42501';
    END IF;

    WITH to_archive AS (
        UPDATE public.material_requests
        SET status = 'ARCHIVED',
            archived_at = pg_catalog.timezone('utc'::text, pg_catalog.now()),
            archived_by = v_actor_id,
            updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now())
        WHERE status = 'DRAFT'
          AND updated_at < (pg_catalog.timezone('utc'::text, pg_catalog.now()) - interval '30 days')
          AND (v_target_company_id IS NULL OR company_id = v_target_company_id)
        RETURNING id, company_id
    )
    SELECT array_agg(id) INTO v_archived_ids FROM to_archive;

    IF v_archived_ids IS NOT NULL THEN
        v_count := array_length(v_archived_ids, 1);
        FOREACH v_req_id IN ARRAY v_archived_ids
        LOOP
            INSERT INTO public.material_request_activity_log (
                company_id,
                request_id,
                actor_id,
                event_type,
                event_payload,
                created_at
            )
            SELECT company_id, id, v_actor_id, 'ARCHIVED', 
                   jsonb_build_object(
                       'archival_reason', '30_DAYS_INACTIVITY_CRON',
                       'actor_type', v_actor_type,
                       'system_identifier', v_system_identifier
                   ), 
                   pg_catalog.timezone('utc'::text, pg_catalog.now())
            FROM public.material_requests WHERE id = v_req_id;
        END LOOP;
    END IF;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_inactive_draft_material_requests(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.archive_inactive_draft_material_requests(uuid) TO authenticated, service_role;
