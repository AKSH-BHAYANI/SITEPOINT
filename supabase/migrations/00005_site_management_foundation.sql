-- ==============================================================================
-- SITEPOINT — Migration 00005: Site Management Foundation
-- ==============================================================================
-- Phase: 3A (Site Management Foundation - Hardened)
-- Description:
--   Establishes public.sites table, null-safe immutability triggers, audit controls,
--   Row Level Security policies, and least-privilege permissions for construction
--   site management.
--
-- Security Discipline:
--   1. Tenant Isolation: Every site is strictly bound to a company_id.
--   2. Unique Site Code: Enforced per company via UNIQUE(company_id, code).
--   3. Immutability: company_id, created_by, and code cannot be modified post-creation
--      (guaranteed with IS DISTINCT FROM null-safe trigger checks).
--   4. Soft-delete Only: Never hard-deleted; status transitions to 'archived'.
--   5. Least Privilege:
--      - DELETE is withheld from service_role and authenticated.
--      - Direct INSERT, UPDATE, and DELETE are withheld from authenticated; mutations
--        must route through Express API (/api/sites) to ensure security audit logging.
--      - Only SELECT is granted to authenticated, governed by RLS is_company_boss policy.
--   6. Idempotent Migration: Uses DROP TRIGGER IF EXISTS and DROP POLICY IF EXISTS
--      to ensure safe repeatability on fresh or updated databases.
--   7. Zero Live Mutation: This file must be reviewed before applying in production.
-- ==============================================================================

-- 1. Sites Table Definition
create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  name text not null check (char_length(trim(name)) >= 2),
  code text not null check (code ~ '^[A-Z0-9_-]+$' and char_length(code) >= 2),
  location text,
  description text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid not null references public.user_profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  archived_at timestamptz,
  constraint unique_company_site_code unique (company_id, code)
);

comment on table public.sites is 'Construction sites operated by tenant companies with strict audit and archiving controls.';
comment on column public.sites.code is 'Unique human-readable identifier code within the company (e.g. BR-01, PRJ-EAST).';
comment on column public.sites.status is 'Operational status: active or archived. Hard deletions are forbidden.';

-- 2. Performance Indexes
create index if not exists idx_sites_company on public.sites(company_id);
create index if not exists idx_sites_company_status on public.sites(company_id, status);
create index if not exists idx_sites_created_by on public.sites(created_by);

-- 3. Automatic updated_at Trigger & Function Execution Grant
-- Ensure service_role has explicit execute privilege on trigger function
grant execute on function public.handle_updated_at() to service_role;

drop trigger if exists set_sites_updated_at on public.sites;
create trigger set_sites_updated_at
before update on public.sites
for each row execute function public.handle_updated_at();

-- 4. Enforce Immutability of Critical Identity Columns (Null-Safe)
create or replace function public.enforce_site_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.company_id is distinct from old.company_id then
    raise exception 'CANNOT_MODIFY_SITE_COMPANY' using errcode = '22000';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'CANNOT_MODIFY_SITE_CREATOR' using errcode = '22000';
  end if;
  if new.code is distinct from old.code then
    raise exception 'CANNOT_MODIFY_SITE_CODE' using errcode = '22000';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_site_immutability() from public, anon;
grant execute on function public.enforce_site_immutability() to authenticated, service_role;

drop trigger if exists enforce_sites_immutable_fields on public.sites;
create trigger enforce_sites_immutable_fields
before update on public.sites
for each row execute function public.enforce_site_immutability();

-- 5. Row Level Security (RLS)
alter table public.sites enable row level security;

-- Revoke default public/anon access
revoke all on table public.sites from public, anon;

-- Clean up any prior policies idempotently
drop policy if exists "Boss can view company sites" on public.sites;
drop policy if exists "Boss can insert company sites" on public.sites;
drop policy if exists "Boss can update company sites" on public.sites;

-- Authenticated Boss Select Policy (governs direct client read access)
create policy "Boss can view company sites"
on public.sites
for select
to authenticated
using (public.is_company_boss(company_id));

-- Note: Direct client INSERT and UPDATE policies are omitted intentionally.
-- All mutations must be handled by the server API to guarantee audit logging and validation.
-- No DELETE policy is defined under any role. Sites must be archived, never deleted.

-- 6. Explicit Table Grants & Defense-in-Depth Revocations
-- Explicitly revoke any direct mutation privileges from authenticated
revoke insert, update, delete on table public.sites from authenticated;

-- Explicitly revoke hard-delete privilege from service_role to uphold soft-delete discipline
revoke delete on table public.sites from service_role;

-- service_role: Granted SELECT, INSERT, UPDATE for backend API operations (/api/sites)
grant select, insert, update on table public.sites to service_role;

-- authenticated: Granted SELECT only (governed by RLS is_company_boss policy)
grant select on table public.sites to authenticated;

