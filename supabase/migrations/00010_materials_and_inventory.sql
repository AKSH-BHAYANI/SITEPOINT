-- ==============================================================================
-- SITEPOINT — Migration 00010: Materials & Inventory Foundation
-- ==============================================================================
-- Phase: 5A (Materials & Inventory Foundation)
-- Description:
--   Establishes public.material_items catalog, public.site_stock balances,
--   public.stock_transactions append-only ledger, and atomic stock mutation RPC.
--
-- Security Discipline & Invariants:
--   1. Tenant Isolation:
--      - Every material item, site stock record, and stock transaction is strictly bound to company_id.
--      - Material codes are unique per company: UNIQUE(company_id, material_code).
--      - Stock balances are unique per company, site, and material: UNIQUE(company_id, site_id, material_item_id).
--   2. Cross-Company Reference Prevention:
--      - Triggers enforce that site and material belong to the exact same company.
--   3. Non-Negative Stock Balance:
--      - CHECK constraint quantity >= 0 on public.site_stock.
--   4. Append-Only Transaction Ledger:
--      - UPDATE and DELETE are revoked from all roles.
--      - Trigger raises exception if any UPDATE or DELETE is attempted.
--      - Every transaction records the resulting balance_after and positive quantity.
--   5. Atomic Concurrency & Row-Level Locking:
--      - public.record_stock_transaction_atomic() acquires SELECT ... FOR UPDATE on site_stock.
--      - Rolls back entirely if balance would become negative or ledger insert fails.
--      - Supports optional idempotency_key to prevent duplicate submissions.
--   6. Archived Site Cutoff:
--      - Stock transactions cannot be performed on archived construction sites.
--   7. Least Privilege:
--      - Direct mutations revoked from authenticated; mutations must route through Express API.
--      - RPC execution granted strictly to service_role with SET search_path = ''.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Material Items Table (Catalog)
-- ------------------------------------------------------------------------------

create table if not exists public.material_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  material_code text not null check (material_code ~ '^[A-Z0-9_-]+$' and char_length(material_code) >= 2 and char_length(material_code) <= 50),
  name text not null check (char_length(trim(name)) >= 2 and char_length(name) <= 200),
  category text not null check (char_length(trim(category)) >= 1 and char_length(category) <= 50),
  unit text not null check (char_length(trim(unit)) >= 1 and char_length(unit) <= 20),
  description text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid not null references public.user_profiles(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint unique_company_material_code unique (company_id, material_code)
);

comment on table public.material_items is 'Master material catalog items scoped per tenant company.';
comment on column public.material_items.material_code is 'Unique material identifier code within company (e.g. CEM-425, STL-REBAR-12).';
comment on column public.material_items.status is 'Lifecycle status: active or inactive. Hard deletion is prevented if stock/transactions exist.';

-- Indexes for performance
create index if not exists idx_material_items_company on public.material_items(company_id);
create index if not exists idx_material_items_company_status on public.material_items(company_id, status);
create index if not exists idx_material_items_category on public.material_items(company_id, category);

-- Automatic updated_at trigger
drop trigger if exists set_material_items_updated_at on public.material_items;
create trigger set_material_items_updated_at
before update on public.material_items
for each row execute function public.handle_updated_at();

-- Enforce Immutability of Material Items Critical Fields
create or replace function public.enforce_material_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.company_id is distinct from old.company_id then
    raise exception 'CANNOT_MODIFY_MATERIAL_COMPANY' using errcode = '22000';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'CANNOT_MODIFY_MATERIAL_CREATOR' using errcode = '22000';
  end if;
  if new.material_code is distinct from old.material_code then
    raise exception 'CANNOT_MODIFY_MATERIAL_CODE' using errcode = '22000';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_material_immutability() from public, anon;
grant execute on function public.enforce_material_immutability() to service_role;

drop trigger if exists enforce_material_items_immutable_fields on public.material_items;
create trigger enforce_material_items_immutable_fields
before update on public.material_items
for each row execute function public.enforce_material_immutability();

-- ------------------------------------------------------------------------------
-- 2. Site Stock Table (Current Balances)
-- ------------------------------------------------------------------------------

create table if not exists public.site_stock (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  material_item_id uuid not null references public.material_items(id) on delete restrict,
  quantity numeric(14, 4) not null default 0.0000 check (quantity >= 0),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint unique_company_site_material unique (company_id, site_id, material_item_id)
);

comment on table public.site_stock is 'Real-time inventory stock balance per site and material item.';
comment on column public.site_stock.quantity is 'Current on-hand quantity. Guaranteed non-negative via check constraint.';

-- Indexes for performance
create index if not exists idx_site_stock_site on public.site_stock(company_id, site_id);
create index if not exists idx_site_stock_material on public.site_stock(material_item_id);

-- Enforce Cross-Company Integrity on Site Stock
create or replace function public.validate_site_stock_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site_company uuid;
  v_material_company uuid;
begin
  -- Verify site belongs to same company
  select company_id into v_site_company
  from public.sites
  where id = new.site_id;

  if v_site_company is null or v_site_company <> new.company_id then
    raise exception 'SITE_COMPANY_MISMATCH' using errcode = '22000';
  end if;

  -- Verify material belongs to same company
  select company_id into v_material_company
  from public.material_items
  where id = new.material_item_id;

  if v_material_company is null or v_material_company <> new.company_id then
    raise exception 'MATERIAL_COMPANY_MISMATCH' using errcode = '22000';
  end if;

  return new;
end;
$$;

revoke execute on function public.validate_site_stock_integrity() from public, anon;
grant execute on function public.validate_site_stock_integrity() to service_role;

drop trigger if exists validate_site_stock_integrity_trigger on public.site_stock;
create trigger validate_site_stock_integrity_trigger
before insert or update on public.site_stock
for each row execute function public.validate_site_stock_integrity();

-- ------------------------------------------------------------------------------
-- 3. Stock Transactions Table (Append-Only Ledger)
-- ------------------------------------------------------------------------------

create table if not exists public.stock_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  material_item_id uuid not null references public.material_items(id) on delete restrict,
  transaction_type text not null check (transaction_type in ('RECEIPT', 'CONSUMPTION', 'ADJUSTMENT')),
  quantity numeric(14, 4) not null check (quantity > 0),
  balance_after numeric(14, 4) not null check (balance_after >= 0),
  reference text check (reference is null or char_length(trim(reference)) <= 100),
  notes text,
  performed_by uuid not null references public.user_profiles(id) on delete restrict,
  idempotency_key text,
  created_at timestamptz not null default pg_catalog.now(),
  constraint unique_company_stock_tx_idempotency unique (company_id, idempotency_key)
);

comment on table public.stock_transactions is 'Append-only ledger of stock movements: receipts, consumption, and adjustments.';
comment on column public.stock_transactions.transaction_type is 'Movement classification: RECEIPT, CONSUMPTION, or ADJUSTMENT.';
comment on column public.stock_transactions.quantity is 'Positive transaction quantity processed.';
comment on column public.stock_transactions.balance_after is 'Resulting site stock balance immediately after this transaction.';
comment on column public.stock_transactions.idempotency_key is 'Optional client-supplied deduplication token scoped to tenant.';

-- Indexes for performance
create index if not exists idx_stock_tx_site on public.stock_transactions(company_id, site_id);
create index if not exists idx_stock_tx_material on public.stock_transactions(material_item_id);
create index if not exists idx_stock_tx_created on public.stock_transactions(company_id, created_at desc);

-- Enforce Append-Only Discipline on Stock Transactions
create or replace function public.enforce_stock_tx_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'STOCK_TRANSACTIONS_ARE_APPEND_ONLY' using errcode = '22000';
end;
$$;

revoke execute on function public.enforce_stock_tx_append_only() from public, anon;
grant execute on function public.enforce_stock_tx_append_only() to service_role;

drop trigger if exists block_stock_tx_mutations on public.stock_transactions;
create trigger block_stock_tx_mutations
before update or delete on public.stock_transactions
for each row execute function public.enforce_stock_tx_append_only();

-- ------------------------------------------------------------------------------
-- 4. Atomic Stock Transaction RPC
-- ------------------------------------------------------------------------------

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
  v_site record;
  v_material record;
  v_performer_status public.member_status;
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

  if p_transaction_type is null or p_transaction_type not in ('RECEIPT', 'CONSUMPTION', 'ADJUSTMENT') then
    return jsonb_build_object(
      'success', false,
      'error', 'Invalid transaction type. Must be RECEIPT, CONSUMPTION, or ADJUSTMENT.',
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

  if p_transaction_type = 'ADJUSTMENT' and (p_adjustment_mode is null or p_adjustment_mode not in ('ADD', 'DEDUCT')) then
    return jsonb_build_object(
      'success', false,
      'error', 'Stock adjustments require an adjustment mode of ADD or DEDUCT.',
      'code', 'INVALID_ADJUSTMENT_MODE'
    );
  end if;

  -- 2. Idempotency Check
  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    select * into v_existing_tx
    from public.stock_transactions
    where company_id = p_company_id
      and idempotency_key = trim(p_idempotency_key);

    if found then
      return jsonb_build_object(
        'success', true,
        'idempotent_replay', true,
        'transaction', row_to_json(v_existing_tx),
        'balance_after', v_existing_tx.balance_after,
        'message', 'Transaction already executed.'
      );
    end if;
  end if;

  -- 3. Verify Actor Active Membership
  select status into v_performer_status
  from public.company_members
  where company_id = p_company_id
    and user_id = p_performed_by;

  if v_performer_status is null or v_performer_status <> 'active' then
    return jsonb_build_object(
      'success', false,
      'error', 'Performing actor is not an active member of this organization.',
      'code', 'UNAUTHORIZED_MEMBER'
    );
  end if;

  -- 4. Verify & Lock Site (KEY SHARE)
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

  -- 5. Verify & Lock Material (KEY SHARE)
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

  -- 6. Lock Stock Row (FOR UPDATE)
  select * into v_current_stock
  from public.site_stock
  where company_id = p_company_id
    and site_id = p_site_id
    and material_item_id = p_material_item_id
  for update;

  if not found then
    -- Insert initial stock row with 0 if it doesn't exist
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

    -- Re-select with row lock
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

  -- 8. Update Site Stock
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
    trim(p_reference),
    trim(p_notes),
    p_performed_by,
    nullif(trim(p_idempotency_key), '')
  )
  returning * into v_inserted_tx;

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

-- ------------------------------------------------------------------------------
-- 5. Row Level Security (RLS) Policies
-- ------------------------------------------------------------------------------

alter table public.material_items enable row level security;
alter table public.site_stock enable row level security;
alter table public.stock_transactions enable row level security;

-- Revoke default public/anon table grants
revoke all on table public.material_items from public, anon;
revoke all on table public.site_stock from public, anon;
revoke all on table public.stock_transactions from public, anon;

-- Direct mutations revoked from authenticated (enforced through backend Express API)
revoke insert, update, delete on table public.material_items from authenticated;
revoke insert, update, delete on table public.site_stock from authenticated;
revoke insert, update, delete on table public.stock_transactions from authenticated;

-- Service role full access
grant select, insert, update on table public.material_items to service_role;
grant select, insert, update on table public.site_stock to service_role;
grant select, insert on table public.stock_transactions to service_role;

-- Read policies for authenticated users
grant select on table public.material_items to authenticated;
grant select on table public.site_stock to authenticated;
grant select on table public.stock_transactions to authenticated;

-- 5.1 Material Items Read Policy (Tenant Scoped)
drop policy if exists "Authenticated members can view company material items" on public.material_items;
create policy "Authenticated members can view company material items"
on public.material_items
for select
to authenticated
using (
  company_id in (
    select cm.company_id
    from public.company_members cm
    where cm.user_id = auth.uid()
      and cm.status = 'active'
  )
);

-- 5.2 Site Stock Read Policy (Site Access Scoped)
drop policy if exists "Authenticated users can view authorized site stock" on public.site_stock;
create policy "Authenticated users can view authorized site stock"
on public.site_stock
for select
to authenticated
using (
  public.has_site_access(site_id)
);

-- 5.3 Stock Transactions Read Policy (Site Access Scoped)
drop policy if exists "Authenticated users can view authorized stock transactions" on public.stock_transactions;
create policy "Authenticated users can view authorized stock transactions"
on public.stock_transactions
for select
to authenticated
using (
  public.has_site_access(site_id)
);
