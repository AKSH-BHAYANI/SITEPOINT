-- ==============================================================================
-- SITEPOINT — Migration 00012: Harden Stock Transaction Idempotency & Concurrency
-- ==============================================================================
-- Phase: 5A Remediation & Hardening Pass
-- Description:
--   Hardens public.record_stock_transaction_atomic() with:
--   1. Authorization-First Execution: Validates caller membership, active status,
--      site assignment, and Site Engineer adjustment restrictions BEFORE checking
--      or returning any idempotency replay. An unauthorized actor can never probe
--      or retrieve transactions via replayed keys.
--   2. Strict Transaction Type Scope: Restricts transactions strictly to 'RECEIPT',
--      'CONSUMPTION', and 'ADJUSTMENT'. Material transfers are handled by dedicated
--      atomic RPCs in migration 00011.
--   3. Concurrency-Safe Serialization: Uses pg_advisory_xact_lock on the tenant-scoped
--      idempotency key. (Note on advisory lock collisions: pg_advisory_xact_lock uses
--      hashtext integers. Hash collisions between different keys are mathematically
--      exceedingly rare and only result in momentary serialization queueing, never
--      data corruption or cross-tenant leakage).
--   4. Deep Payload Verification: Prevents silent replays or parameter poisoning when
--      an idempotency key is reused with differing parameters (site_id, material_item_id,
--      transaction_type, quantity, performed_by, reference, notes). Mismatches return
--      IDEMPOTENCY_KEY_PAYLOAD_MISMATCH.
--   5. Standard SQL Syntax: Uses standard SQL COALESCE and NULLIF language constructs.
--   6. Subtransaction Collision Guard: In the event of an un-serialized unique_violation,
--      the subtransaction safely recovers and performs the identical deep payload check.
--
-- Compliance:
--   - Does NOT drop or recreate tables.
--   - Preserves SECURITY DEFINER, SET search_path = '', and service_role execute permissions.
--   - Fully backwards compatible with existing Phase 5A and 5B schemas.
-- ==============================================================================

create or replace function public.record_stock_transaction_atomic(
  p_company_id uuid,
  p_site_id uuid,
  p_material_item_id uuid,
  p_transaction_type text,
  p_quantity numeric,
  p_performed_by uuid,
  p_adjustment_mode text default null,
  p_reference text default null,
  p_notes text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
  v_assignment record;
  v_site record;
  v_material record;
  v_current_stock public.site_stock%rowtype;
  v_current_balance numeric(14, 4) := 0.0000;
  v_new_balance numeric(14, 4);
  v_existing_tx public.stock_transactions%rowtype;
  v_inserted_tx public.stock_transactions%rowtype;
begin
  -- 1. Validate Basic Arguments
  if p_company_id is null or p_site_id is null or p_material_item_id is null or p_performed_by is null then
    return jsonb_build_object(
      'success', false,
      'error', 'Company ID, site ID, material ID, and performed_by are required.',
      'code', 'INVALID_ARGUMENTS'
    );
  end if;

  -- Restrict transaction_type strictly to RECEIPT, CONSUMPTION, ADJUSTMENT
  if p_transaction_type is null or p_transaction_type not in ('RECEIPT', 'CONSUMPTION', 'ADJUSTMENT') then
    return jsonb_build_object(
      'success', false,
      'error', 'Invalid transaction type. Permitted types are RECEIPT, CONSUMPTION, or ADJUSTMENT.',
      'code', 'INVALID_TRANSACTION_TYPE'
    );
  end if;

  if p_quantity is null or p_quantity <= 0 then
    return jsonb_build_object(
      'success', false,
      'error', 'Transaction quantity must be strictly greater than zero.',
      'code', 'INVALID_QUANTITY'
    );
  end if;

  if p_transaction_type = 'ADJUSTMENT' then
    if p_adjustment_mode is null or p_adjustment_mode not in ('ADD', 'DEDUCT') then
      return jsonb_build_object(
        'success', false,
        'error', 'Stock adjustments require an adjustment mode of ADD or DEDUCT.',
        'code', 'INVALID_ADJUSTMENT_MODE'
      );
    end if;

    if p_notes is null or char_length(trim(p_notes)) < 3 then
      return jsonb_build_object(
        'success', false,
        'error', 'Stock adjustments require a mandatory note or reason (minimum 3 characters).',
        'code', 'ADJUSTMENT_NOTE_REQUIRED'
      );
    end if;
  end if;

  -- 2. Authorization-First: Verify Actor Active Membership and Roles
  select role, status into v_member
  from public.company_members
  where company_id = p_company_id
    and user_id = p_performed_by;

  if v_member.status is null or v_member.status <> 'active' then
    return jsonb_build_object(
      'success', false,
      'error', 'Performing actor is not an active member of this organization.',
      'code', 'UNAUTHORIZED_MEMBER'
    );
  end if;

  -- RBAC: Site Engineers are strictly forbidden from performing manual inventory adjustments
  if p_transaction_type = 'ADJUSTMENT' and v_member.role = 'site_engineer' then
    return jsonb_build_object(
      'success', false,
      'error', 'Access denied. Site Engineers are not permitted to perform inventory adjustments.',
      'code', 'FORBIDDEN_ROLE'
    );
  end if;

  -- Verify Site Assignment for PM and SE roles (Company Boss has company-wide authority)
  if v_member.role in ('project_manager', 'site_engineer') then
    select id into v_assignment
    from public.site_assignments
    where company_id = p_company_id
      and site_id = p_site_id
      and user_id = p_performed_by
      and status = 'active';

    if v_assignment.id is null then
      return jsonb_build_object(
        'success', false,
        'error', 'Access denied. Actor does not hold an active assignment to this construction site.',
        'code', 'UNAUTHORIZED_SITE_ACCESS'
      );
    end if;
  end if;

  -- 3. Verify & Lock Construction Site (KEY SHARE)
  select id, status, company_id into v_site
  from public.sites
  where id = p_site_id
    and company_id = p_company_id
  for key share;

  if v_site.id is null then
    return jsonb_build_object(
      'success', false,
      'error', 'Construction site not found or belongs to another company.',
      'code', 'SITE_NOT_FOUND'
    );
  end if;

  if v_site.status = 'archived' then
    return jsonb_build_object(
      'success', false,
      'error', 'Cannot perform stock transactions on an archived construction site.',
      'code', 'SITE_ARCHIVED'
    );
  end if;

  -- 4. Verify & Lock Material Item (KEY SHARE)
  select id, status, company_id into v_material
  from public.material_items
  where id = p_material_item_id
    and company_id = p_company_id
  for key share;

  if v_material.id is null then
    return jsonb_build_object(
      'success', false,
      'error', 'Material item not found or belongs to another company.',
      'code', 'MATERIAL_NOT_FOUND'
    );
  end if;

  if v_material.status = 'inactive' then
    return jsonb_build_object(
      'success', false,
      'error', 'Cannot perform transactions on an inactive material item.',
      'code', 'MATERIAL_INACTIVE'
    );
  end if;

  -- 5. Concurrency-Safe Idempotency Check & Advisory Lock (POST-AUTHORIZATION)
  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    -- Serialize concurrent operations with the exact same company-scoped idempotency key.
    -- Advisory lock collisions across distinct keys are harmless and only cause brief queuing.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(p_company_id::text || ':stock_tx:' || trim(p_idempotency_key))
    );

    select * into v_existing_tx
    from public.stock_transactions
    where company_id = p_company_id
      and idempotency_key = trim(p_idempotency_key);

    if found then
      -- Deep payload verification: Reusing an idempotency key with different parameters is rejected.
      if v_existing_tx.site_id <> p_site_id or
         v_existing_tx.material_item_id <> p_material_item_id or
         v_existing_tx.transaction_type <> p_transaction_type or
         v_existing_tx.quantity <> p_quantity or
         v_existing_tx.performed_by <> p_performed_by or
         coalesce(trim(v_existing_tx.reference), '') <> coalesce(trim(p_reference), '') or
         coalesce(trim(v_existing_tx.notes), '') <> coalesce(trim(p_notes), '') then
        return jsonb_build_object(
          'success', false,
          'error', 'Idempotency key was previously used with a different transaction payload.',
          'code', 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        );
      end if;

      return jsonb_build_object(
        'success', true,
        'idempotent_replay', true,
        'transaction', row_to_json(v_existing_tx),
        'balance_after', v_existing_tx.balance_after,
        'message', 'Transaction already executed.'
      );
    end if;
  end if;

  -- 6. Lock Stock Row (FOR UPDATE)
  select * into v_current_stock
  from public.site_stock
  where company_id = p_company_id
    and site_id = p_site_id
    and material_item_id = p_material_item_id
  for update;

  if not found then
    -- Insert initial stock row with 0 if it doesn't exist yet
    insert into public.site_stock (
      company_id,
      site_id,
      material_item_id,
      quantity
    ) values (
      p_company_id,
      p_site_id,
      p_material_item_id,
      0.0000
    )
    on conflict (company_id, site_id, material_item_id) do nothing;

    -- Re-select with exclusive row lock
    select * into v_current_stock
    from public.site_stock
    where company_id = p_company_id
      and site_id = p_site_id
      and material_item_id = p_material_item_id
    for update;

    v_current_balance := coalesce(v_current_stock.quantity, 0.0000);
  else
    v_current_balance := v_current_stock.quantity;
  end if;

  -- 7. Calculate Resulting Balance & Validate Non-Negative Constraint
  if p_transaction_type = 'RECEIPT' then
    v_new_balance := v_current_balance + p_quantity;

  elsif p_transaction_type = 'CONSUMPTION' then
    if v_current_balance < p_quantity then
      return jsonb_build_object(
        'success', false,
        'error', format('Insufficient stock balance. Available: %s, requested: %s.', v_current_balance, p_quantity),
        'code', 'INSUFFICIENT_STOCK',
        'available_quantity', v_current_balance
      );
    end if;
    v_new_balance := v_current_balance - p_quantity;

  elsif p_transaction_type = 'ADJUSTMENT' then
    if p_adjustment_mode = 'ADD' then
      v_new_balance := v_current_balance + p_quantity;
    elsif p_adjustment_mode = 'DEDUCT' then
      if v_current_balance < p_quantity then
        return jsonb_build_object(
          'success', false,
          'error', format('Insufficient stock balance for downward adjustment. Available: %s, deduct: %s.', v_current_balance, p_quantity),
          'code', 'INSUFFICIENT_STOCK',
          'available_quantity', v_current_balance
        );
      end if;
      v_new_balance := v_current_balance - p_quantity;
    end if;
  end if;

  -- 8. Atomic Mutation: Update Site Stock & Insert Ledger Record
  begin
    update public.site_stock
    set quantity = v_new_balance,
        updated_at = pg_catalog.now()
    where id = v_current_stock.id;

    -- 9. Insert Stock Transaction Ledger Record
    insert into public.stock_transactions (
      company_id,
      site_id,
      material_item_id,
      transaction_type,
      quantity,
      balance_after,
      reference,
      notes,
      performed_by,
      idempotency_key
    ) values (
      p_company_id,
      p_site_id,
      p_material_item_id,
      p_transaction_type,
      p_quantity,
      v_new_balance,
      nullif(trim(p_reference), ''),
      nullif(trim(p_notes), ''),
      p_performed_by,
      nullif(trim(p_idempotency_key), '')
    )
    returning * into v_inserted_tx;
  exception
    when unique_violation then
      -- In case of concurrent race hitting unique_company_stock_tx_idempotency,
      -- retrieve the committed winner and validate payload rather than raising an unhandled error.
      if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
        select * into v_existing_tx
        from public.stock_transactions
        where company_id = p_company_id
          and idempotency_key = trim(p_idempotency_key);

        if found then
          if v_existing_tx.site_id <> p_site_id or
             v_existing_tx.material_item_id <> p_material_item_id or
             v_existing_tx.transaction_type <> p_transaction_type or
             v_existing_tx.quantity <> p_quantity or
             v_existing_tx.performed_by <> p_performed_by or
             coalesce(trim(v_existing_tx.reference), '') <> coalesce(trim(p_reference), '') or
             coalesce(trim(v_existing_tx.notes), '') <> coalesce(trim(p_notes), '') then
            return jsonb_build_object(
              'success', false,
              'error', 'Idempotency key was previously used with a different transaction payload.',
              'code', 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
            );
          end if;

          return jsonb_build_object(
            'success', true,
            'idempotent_replay', true,
            'transaction', row_to_json(v_existing_tx),
            'balance_after', v_existing_tx.balance_after,
            'message', 'Transaction already executed.'
          );
        end if;
      end if;

      raise;
  end;

  -- 10. Return Result
  return jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'transaction', row_to_json(v_inserted_tx),
    'previous_balance', v_current_balance,
    'balance_after', v_new_balance
  );
end;
$$;

revoke all on function public.record_stock_transaction_atomic(uuid, uuid, uuid, text, numeric, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_stock_transaction_atomic(uuid, uuid, uuid, text, numeric, uuid, text, text, text, text) to service_role;
