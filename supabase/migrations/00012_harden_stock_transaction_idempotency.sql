-- ==============================================================================
-- SITEPOINT — Migration 00012: Harden Stock Transaction Idempotency & Concurrency
-- ==============================================================================
-- Phase: 5A Remediation (Master Second-Pass Critical Hardening)
-- Description:
--   Hardens public.record_stock_transaction_atomic() with:
--   1. Schema adjustment: Idempotently ensures the adjustment_mode column and check
--      constraint exist on public.stock_transactions while reconciling historical rows.
--   2. Strict authorization-first execution order:
--      - Validates basic arguments.
--      - Validates performer active company membership.
--      - Validates performer operational role.
--      - Validates PM/SE active site assignment (status = 'active') to p_site_id.
--      - Validates transaction-type permissions (Site Engineers forbidden from stock adjustments).
--      * CRITICAL SECURITY INVARIANT: Unauthorized actors can NEVER discover or
--        retrieve an existing transaction by supplying its idempotency key.
--   3. Concurrency serialization & documented advisory locking:
--      - Uses 2-integer pg_advisory_xact_lock(hashtext(company_id::text), hashtext(trim(idempotency_key)))
--        to serialize concurrent requests within the tenant.
--      - Documented collision behavior: In the event of a 32-bit hash collision, transactions
--        serialize sequentially without error or data corruption, as subsequent queries and
--        unique constraints evaluate exact string equality.
--   4. Deep, semantically complete payload validation:
--      - Compares site_id, material_item_id, transaction_type, quantity, adjustment_mode,
--        reference, notes, and performed_by.
--      - Reusing an idempotency key with different business parameters or from a different
--        actor is rejected with IDEMPOTENCY_KEY_PAYLOAD_MISMATCH (HTTP 409).
--   5. Scope restriction to inventory movements:
--      - Strictly permits 'RECEIPT', 'CONSUMPTION', and 'ADJUSTMENT'.
--      - Inter-site transfers (TRANSFER_IN, TRANSFER_OUT) execute via dedicated Phase 5B
--        atomic RPCs (dispatch_transfer_truck_atomic, receive_transfer_truck_items_atomic)
--        and cannot be bypassed via this general inventory RPC.
--   6. Standard SQL expression syntax:
--      - Uses standard COALESCE(...) and NULLIF(...) expressions without invalid pg_catalog qualification.
--   7. Subtransaction unique_violation isolation:
--      - Inspects GET STACKED DIAGNOSTICS constraint_name = 'unique_company_stock_tx_idempotency'.
--      - Only intercepts genuine idempotency race collisions and re-raises any other error.
--
-- Security Discipline & Invariants:
--   - Preserves SECURITY DEFINER, SET search_path = '', and service_role execute permissions.
--   - Does NOT drop or recreate tables or wipe historical data.
--   - Fully backwards compatible with existing Phase 5A and 5B schemas and API routes.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Schema Enhancement: adjustment_mode Column & Constraint
-- ------------------------------------------------------------------------------

ALTER TABLE public.stock_transactions
  ADD COLUMN IF NOT EXISTS adjustment_mode text;

DO $$
BEGIN
  -- Reconcile any historical ADJUSTMENT rows where adjustment_mode is null
  UPDATE public.stock_transactions
  SET adjustment_mode = 'ADD'
  WHERE transaction_type = 'ADJUSTMENT' AND adjustment_mode IS NULL;

  -- Add check constraint if not already present
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.stock_transactions'::pg_catalog.regclass
      AND conname = 'chk_stock_transactions_adjustment_mode'
  ) THEN
    ALTER TABLE public.stock_transactions
      ADD CONSTRAINT chk_stock_transactions_adjustment_mode
      CHECK (
        (transaction_type = 'ADJUSTMENT' AND adjustment_mode IN ('ADD', 'DEDUCT'))
        OR
        (transaction_type <> 'ADJUSTMENT' AND adjustment_mode IS NULL)
      );
  END IF;
END $$;

COMMENT ON COLUMN public.stock_transactions.adjustment_mode IS 'Directional mode for stock adjustments: ADD or DEDUCT (null for other transaction types).';

-- ------------------------------------------------------------------------------
-- 2. Hardened Stored Procedure: record_stock_transaction_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_stock_transaction_atomic(
  p_company_id uuid,
  p_site_id uuid,
  p_material_item_id uuid,
  p_transaction_type text,
  p_quantity numeric,
  p_performed_by uuid,
  p_adjustment_mode text DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_site record;
  v_material record;
  v_performer_status public.member_status;
  v_performer_role public.user_role;
  v_current_stock public.site_stock%rowtype;
  v_current_balance numeric(14, 4) := 0.0000;
  v_new_balance numeric(14, 4);
  v_existing_tx public.stock_transactions%rowtype;
  v_inserted_tx public.stock_transactions%rowtype;
  v_constraint_name text;
  v_expected_adj_mode text;
BEGIN
  -- 1. Validate Basic Arguments
  IF p_company_id IS NULL OR p_site_id IS NULL OR p_material_item_id IS NULL OR p_performed_by IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Company ID, site ID, material ID, and performed_by are required.',
      'code', 'INVALID_ARGUMENTS'
    );
  END IF;

  -- Strictly restrict to standard site inventory transaction types
  -- Inter-site transfers (TRANSFER_IN, TRANSFER_OUT) are restricted to dedicated logistics RPCs
  IF p_transaction_type IS NULL OR p_transaction_type NOT IN ('RECEIPT', 'CONSUMPTION', 'ADJUSTMENT') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Invalid transaction type. Must be RECEIPT, CONSUMPTION, or ADJUSTMENT.',
      'code', 'INVALID_TRANSACTION_TYPE'
    );
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Transaction quantity must be strictly greater than zero.',
      'code', 'INVALID_QUANTITY'
    );
  END IF;

  IF p_transaction_type = 'ADJUSTMENT' AND (p_adjustment_mode IS NULL OR p_adjustment_mode NOT IN ('ADD', 'DEDUCT')) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Stock adjustments require an adjustment mode of ADD or DEDUCT.',
      'code', 'INVALID_ADJUSTMENT_MODE'
    );
  END IF;

  v_expected_adj_mode := CASE WHEN p_transaction_type = 'ADJUSTMENT' THEN p_adjustment_mode ELSE NULL END;

  -- 2. AUTHORIZATION FIRST: Verify Actor Active Membership and Role Permissions
  -- Information-disclosure guard: Actor must be proven authorized BEFORE checking idempotency
  SELECT status, role INTO v_performer_status, v_performer_role
  FROM public.company_members
  WHERE company_id = p_company_id
    AND user_id = p_performed_by;

  IF v_performer_status IS NULL OR v_performer_status <> 'active'::public.member_status THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Performing actor is not an active member of this organization.',
      'code', 'UNAUTHORIZED_MEMBER'
    );
  END IF;

  IF v_performer_role NOT IN ('boss'::public.user_role, 'project_manager'::public.user_role, 'site_engineer'::public.user_role) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Actor does not have a recognized operational role in this company.',
      'code', 'UNAUTHORIZED_ROLE'
    );
  END IF;

  -- Project Managers and Site Engineers require an active site assignment
  IF v_performer_role IN ('project_manager'::public.user_role, 'site_engineer'::public.user_role) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.site_assignments
      WHERE company_id = p_company_id
        AND site_id = p_site_id
        AND user_id = p_performed_by
        AND status = 'active'
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Actor does not hold an active assignment to this construction site.',
        'code', 'SITE_ASSIGNMENT_REQUIRED'
      );
    END IF;
  END IF;

  -- Site Engineers are strictly forbidden from executing stock adjustments
  IF p_transaction_type = 'ADJUSTMENT' AND v_performer_role = 'site_engineer'::public.user_role THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Site Engineers are not permitted to perform inventory stock adjustments.',
      'code', 'FORBIDDEN_ROLE'
    );
  END IF;

  -- 3. Verify & Lock Site (KEY SHARE)
  SELECT id, status, company_id INTO v_site
  FROM public.sites
  WHERE id = p_site_id
    AND company_id = p_company_id
  FOR KEY SHARE;

  IF v_site.id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Construction site not found or belongs to another company.',
      'code', 'SITE_NOT_FOUND'
    );
  END IF;

  IF v_site.status = 'archived' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Cannot perform stock transactions on an archived construction site.',
      'code', 'SITE_ARCHIVED'
    );
  END IF;

  -- 4. Verify & Lock Material (KEY SHARE)
  SELECT id, status, company_id INTO v_material
  FROM public.material_items
  WHERE id = p_material_item_id
    AND company_id = p_company_id
  FOR KEY SHARE;

  IF v_material.id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Material item not found or belongs to another company.',
      'code', 'MATERIAL_NOT_FOUND'
    );
  END IF;

  IF v_material.status = 'inactive' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Cannot perform transactions on an inactive material item.',
      'code', 'MATERIAL_INACTIVE'
    );
  END IF;

  -- 5. Concurrency-Safe Idempotency Check & Advisory Lock (POST-AUTHORIZATION)
  IF p_idempotency_key IS NOT NULL AND pg_catalog.trim(p_idempotency_key) <> '' THEN
    -- Serialize concurrent operations with the exact same company-scoped idempotency key.
    -- Documented behavior: In the event of a 32-bit hash collision between two distinct keys
    -- within the same tenant, transactions serialize sequentially without error or false replay,
    -- as subsequent lookups and unique constraints evaluate exact string equality.
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(p_company_id::text),
      pg_catalog.hashtext(pg_catalog.trim(p_idempotency_key))
    );

    SELECT * INTO v_existing_tx
    FROM public.stock_transactions
    WHERE company_id = p_company_id
      AND idempotency_key = pg_catalog.trim(p_idempotency_key);

    IF FOUND THEN
      -- Validate that the existing transaction matches the complete business payload.
      -- Reusing an idempotency key with mismatched parameters or by a different actor must be rejected.
      IF v_existing_tx.site_id <> p_site_id OR
         v_existing_tx.material_item_id <> p_material_item_id OR
         v_existing_tx.transaction_type <> p_transaction_type OR
         v_existing_tx.quantity <> p_quantity OR
         COALESCE(v_existing_tx.adjustment_mode, '') <> COALESCE(v_expected_adj_mode, '') OR
         COALESCE(pg_catalog.trim(v_existing_tx.reference), '') <> COALESCE(pg_catalog.trim(p_reference), '') OR
         COALESCE(pg_catalog.trim(v_existing_tx.notes), '') <> COALESCE(pg_catalog.trim(p_notes), '') OR
         v_existing_tx.performed_by <> p_performed_by THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'Idempotency key was previously used with a different transaction payload.',
          'code', 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        );
      END IF;

      RETURN jsonb_build_object(
        'success', true,
        'idempotent_replay', true,
        'transaction', row_to_json(v_existing_tx),
        'balance_after', v_existing_tx.balance_after,
        'message', 'Transaction already executed.'
      );
    END IF;
  END IF;

  -- 6. Lock Stock Row (FOR UPDATE)
  SELECT * INTO v_current_stock
  FROM public.site_stock
  WHERE company_id = p_company_id
    AND site_id = p_site_id
    AND material_item_id = p_material_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Insert initial stock row with 0 if it doesn't exist
    INSERT INTO public.site_stock (
      company_id,
      site_id,
      material_item_id,
      quantity
    ) VALUES (
      p_company_id,
      p_site_id,
      p_material_item_id,
      0.0000
    )
    ON CONFLICT (company_id, site_id, material_item_id) DO NOTHING;

    -- Re-select with row lock
    SELECT * INTO v_current_stock
    FROM public.site_stock
    WHERE company_id = p_company_id
      AND site_id = p_site_id
      AND material_item_id = p_material_item_id
    FOR UPDATE;

    v_current_balance := COALESCE(v_current_stock.quantity, 0.0000);
  ELSE
    v_current_balance := v_current_stock.quantity;
  END IF;

  -- 7. Calculate Resulting Balance & Validate Non-Negative Constraint
  IF p_transaction_type = 'RECEIPT' THEN
    v_new_balance := v_current_balance + p_quantity;

  ELSIF p_transaction_type = 'CONSUMPTION' THEN
    IF v_current_balance < p_quantity THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', pg_catalog.format('Insufficient stock balance. Available: %s, requested: %s.', v_current_balance, p_quantity),
        'code', 'INSUFFICIENT_STOCK',
        'available_quantity', v_current_balance
      );
    END IF;
    v_new_balance := v_current_balance - p_quantity;

  ELSIF p_transaction_type = 'ADJUSTMENT' THEN
    IF p_adjustment_mode = 'ADD' THEN
      v_new_balance := v_current_balance + p_quantity;
    ELSIF p_adjustment_mode = 'DEDUCT' THEN
      IF v_current_balance < p_quantity THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', pg_catalog.format('Insufficient stock balance for downward adjustment. Available: %s, deduct: %s.', v_current_balance, p_quantity),
          'code', 'INSUFFICIENT_STOCK',
          'available_quantity', v_current_balance
        );
      END IF;
      v_new_balance := v_current_balance - p_quantity;
    END IF;
  END IF;

  -- 8. Atomic Mutation: Update Site Stock & Insert Ledger Record
  BEGIN
    UPDATE public.site_stock
    SET quantity = v_new_balance,
        updated_at = pg_catalog.now()
    WHERE id = v_current_stock.id;

    -- 9. Insert Stock Transaction Ledger Record
    INSERT INTO public.stock_transactions (
      company_id,
      site_id,
      material_item_id,
      transaction_type,
      quantity,
      balance_after,
      adjustment_mode,
      reference,
      notes,
      performed_by,
      idempotency_key
    ) VALUES (
      p_company_id,
      p_site_id,
      p_material_item_id,
      p_transaction_type,
      p_quantity,
      v_new_balance,
      v_expected_adj_mode,
      pg_catalog.trim(p_reference),
      pg_catalog.trim(p_notes),
      p_performed_by,
      NULLIF(pg_catalog.trim(p_idempotency_key), '')
    )
    RETURNING * INTO v_inserted_tx;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
      -- In case of concurrent race hitting unique_company_stock_tx_idempotency,
      -- retrieve the committed winner and validate payload rather than raising an unhandled error.
      IF v_constraint_name = 'unique_company_stock_tx_idempotency' AND p_idempotency_key IS NOT NULL AND pg_catalog.trim(p_idempotency_key) <> '' THEN
        SELECT * INTO v_existing_tx
        FROM public.stock_transactions
        WHERE company_id = p_company_id
          AND idempotency_key = pg_catalog.trim(p_idempotency_key);

        IF FOUND THEN
          IF v_existing_tx.site_id <> p_site_id OR
             v_existing_tx.material_item_id <> p_material_item_id OR
             v_existing_tx.transaction_type <> p_transaction_type OR
             v_existing_tx.quantity <> p_quantity OR
             COALESCE(v_existing_tx.adjustment_mode, '') <> COALESCE(v_expected_adj_mode, '') OR
             COALESCE(pg_catalog.trim(v_existing_tx.reference), '') <> COALESCE(pg_catalog.trim(p_reference), '') OR
             COALESCE(pg_catalog.trim(v_existing_tx.notes), '') <> COALESCE(pg_catalog.trim(p_notes), '') OR
             v_existing_tx.performed_by <> p_performed_by THEN
            RETURN jsonb_build_object(
              'success', false,
              'error', 'Idempotency key was previously used with a different transaction payload.',
              'code', 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
            );
          END IF;

          RETURN jsonb_build_object(
            'success', true,
            'idempotent_replay', true,
            'transaction', row_to_json(v_existing_tx),
            'balance_after', v_existing_tx.balance_after,
            'message', 'Transaction already executed.'
          );
        END IF;
      END IF;

      RAISE;
  END;

  -- 10. Return Result
  RETURN jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'transaction', row_to_json(v_inserted_tx),
    'previous_balance', v_current_balance,
    'balance_after', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_stock_transaction_atomic(uuid, uuid, uuid, text, numeric, uuid, text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_stock_transaction_atomic(uuid, uuid, uuid, text, numeric, uuid, text, text, text, text) TO service_role;
