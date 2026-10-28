-- ==============================================================================
-- SITEPOINT — Migration 00006: Site Assignments & Role-Based Access Control
-- ==============================================================================
-- Phase: 3B (Site Assignments & Role-Based Access Control - Hardened)
-- Description:
--   Establishes public.site_assignments junction table with soft unassignment,
--   server-enforced UTC timestamps, database-level validation triggers, site access
--   evaluation helper, and updated Row Level Security policies allowing assigned
--   Project Managers and Site Engineers to access only active, assigned
--   construction sites while preserving full Company Boss visibility, complete
--   historical audit logs, column-level least-privilege grants, and strict tenant isolation.
--
-- Authorization Boundary & Server-Side Security Model:
--   CRITICAL ARCHITECTURAL DISTINCTION:
--   Backend API administrative operations use the PostgreSQL 'service_role' key,
--   which by design bypasses Row Level Security (BYPASSRLS).
--   The database trigger validates relational consistency (ensuring assigned_by
--   references an active Boss in company_members, site belongs to company, etc.),
--   but the trigger CANNOT independently verify the authenticated HTTP session caller.
--   Therefore, the backend Express API MUST enforce the primary authorization boundary:
--     1. Authenticate caller session bearer token via GoTrue Auth (auth.getUser(token)).
--     2. Resolve and verify active Company Boss membership in company_members.
--     3. Authorize the target company, site, and member assignment.
--     4. Never trust client-supplied user IDs, company IDs, or roles.
--     5. Only then perform the soft-unassignment UPDATE or assignment INSERT.
--
-- Preconditions & Migration Compatibility:
--   - Assumes migrations 00001 through 00005 are applied.
--   - Compatible with fresh databases and safe re-runs over earlier draft tables.
--   - Reconciles missing columns (status, unassigned_at) and lifecycle constraints.
--   - Automatically drops known unconditional unique constraints:
--     ('unique_site_user_assignment', 'site_assignments_site_id_user_id_key').
--   - Precondition limitation: If an existing table was created with custom constraint
--     names outside these standard identifiers, they must be dropped manually before
--     re-assignment history can be inserted.
--
-- Security Discipline & Invariants:
--   1. Column-Level Least Privilege:
--      - 'service_role' receives table-level SELECT and INSERT.
--      - 'service_role' receives column-level UPDATE strictly on (status, unassigned_at).
--        All other columns cannot be updated by any role.
--      - DELETE is strictly revoked and withheld from ALL roles (service_role,
--        authenticated, anon, public). Hard deletion of assignments is impossible.
--      - 'authenticated' receives SELECT only (governed by RLS). Direct mutations are blocked.
--   2. Direct Server Timestamp Semantics:
--      - NEW.unassigned_at is set directly to pg_catalog.now() (timestamptz) inside the
--        database trigger during active -> inactive transition.
--      - No session-dependent timezone conversion roundtrips are used.
--      - Caller-supplied timestamps are completely ignored and overwritten.
--      - Inactive records are frozen permanent history; reactivation or edits are forbidden.
--   3. Partial Unique Index & History Preservation:
--      - Unique constraint applies ONLY WHERE (status = 'active').
--      - Multiple historical (inactive) assignment records can exist for a user/site,
--        while permitting at most ONE active assignment at any time.
--   4. Archived Site Cutoff:
--      - PM and SE access terminates immediately when a site transitions to 'archived'.
--      - Company Boss retains visibility over both active and archived company sites.
--   5. Tenant Isolation:
--      - Assignments strictly require site, assigned user, and authorizing Boss to
--        belong to the identical company_id. Cross-company access is blocked at both
--        the trigger and RLS layers.
--   6. Strict Role Matching:
--      - Only active company members whose current role is 'project_manager' or
--        'site_engineer' can be assigned. Boss accounts cannot be assigned as PM/SE.
--   7. Foreign Key Deletion Protection:
--      - Foreign keys for company_id, site_id, user_id, and assigned_by use
--        ON DELETE RESTRICT to guarantee records cannot be orphan-wiped.
--   8. Security Definer Hardening:
--      - All helper and trigger functions use SET search_path = '' and fully qualified
--        object references to eliminate search-path hijacking and RLS recursion.
--   9. Idempotent Migration: Safe re-runs with DROP IF EXISTS clauses.
-- ==============================================================================

-- 1. Site Assignments Junction Table Definition
create table if not exists public.site_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  user_id uuid not null references public.user_profiles(id) on delete restrict,
  assigned_role public.user_role not null check (assigned_role in ('project_manager', 'site_engineer')),
  assigned_by uuid not null references public.user_profiles(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default pg_catalog.now(),
  unassigned_at timestamptz
);

comment on table public.site_assignments is 'Junction table assigning PMs and SEs to sites with soft-unassignment history preservation.';
comment on column public.site_assignments.assigned_role is 'Role active at assignment time; must match company_members.role.';
comment on column public.site_assignments.assigned_by is 'Active Company Boss who authorized the assignment.';
comment on column public.site_assignments.status is 'Assignment lifecycle status: active or inactive (soft-unassigned). Hard deletes are forbidden.';
comment on column public.site_assignments.unassigned_at is 'UTC timestamptz instant when assignment was soft-unassigned; null while active.';

-- 2. Safe Column & Constraint Reconciliation for Existing Tables
alter table public.site_assignments add column if not exists status text not null default 'active' check (status in ('active', 'inactive'));
alter table public.site_assignments add column if not exists unassigned_at timestamptz;

-- Idempotently drop known unconditional unique constraints on (site_id, user_id)
do $$
declare
  r record;
begin
  for r in (
    select conname
    from pg_catalog.pg_constraint
    where conrelid = 'public.site_assignments'::pg_catalog.regclass
      and contype = 'u'
      and conname in ('unique_site_user_assignment', 'site_assignments_site_id_user_id_key')
  ) loop
    execute 'alter table public.site_assignments drop constraint ' || quote_ident(r.conname);
  end loop;
end $$;

-- Idempotently ensure check_unassigned_at_status constraint exists without wiping historical data
do $$
begin
  -- Reconcile any existing rows before applying constraint
  update public.site_assignments
  set status = 'active', unassigned_at = null
  where status is null or (status = 'active' and unassigned_at is not null);

  update public.site_assignments
  set unassigned_at = pg_catalog.now()
  where status = 'inactive' and unassigned_at is null;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.site_assignments'::pg_catalog.regclass
      and conname = 'check_unassigned_at_status'
  ) then
    alter table public.site_assignments
    add constraint check_unassigned_at_status
    check (
      (status = 'active' and unassigned_at is null) or
      (status = 'inactive' and unassigned_at is not null)
    );
  end if;
end $$;

-- 3. Performance Indexes & Partial Unique Index for Active Assignments
create index if not exists idx_site_assignments_site on public.site_assignments(site_id);
create index if not exists idx_site_assignments_user on public.site_assignments(user_id);
create index if not exists idx_site_assignments_company on public.site_assignments(company_id);
create index if not exists idx_site_assignments_site_status on public.site_assignments(site_id, status);

-- Partial unique index: Allows only ONE active assignment per site/user pair, while preserving past inactive records
drop index if exists public.idx_unique_active_site_user_assignment;
create unique index idx_unique_active_site_user_assignment
on public.site_assignments(site_id, user_id)
where (status = 'active');

-- 4. Hardened Assignment Integrity & Immutability Trigger
create or replace function public.validate_site_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site_company pg_catalog.uuid;
  v_site_status text;
  v_member_role public.user_role;
  v_member_status public.member_status;
  v_assigner_role public.user_role;
  v_assigner_status public.member_status;
begin
  if tg_op = 'INSERT' then
    -- 1. Ensure new assignment starts as active with null unassigned_at
    if new.status is distinct from 'active' then
      raise exception 'NEW_ASSIGNMENT_MUST_BE_ACTIVE' using errcode = '22000';
    end if;

    if new.unassigned_at is not null then
      raise exception 'NEW_ASSIGNMENT_UNASSIGNED_AT_MUST_BE_NULL' using errcode = '22000';
    end if;

    -- 2. Validate site existence, company affiliation, and active status
    select company_id, status into v_site_company, v_site_status
    from public.sites
    where id = new.site_id;

    if v_site_company is null or v_site_company is distinct from new.company_id then
      raise exception 'SITE_COMPANY_MISMATCH' using errcode = '22000';
    end if;

    if v_site_status is distinct from 'active' then
      raise exception 'CANNOT_ASSIGN_ARCHIVED_SITE' using errcode = '22000';
    end if;

    -- 3. Validate target user membership, company affiliation, and role
    select role, status into v_member_role, v_member_status
    from public.company_members
    where company_id = new.company_id
      and user_id = new.user_id;

    if v_member_status is null or v_member_status is distinct from 'active'::public.member_status then
      raise exception 'ASSIGNED_USER_NOT_ACTIVE_MEMBER' using errcode = '22000';
    end if;

    if v_member_role is distinct from new.assigned_role or v_member_role not in ('project_manager'::public.user_role, 'site_engineer'::public.user_role) then
      raise exception 'INVALID_ASSIGNMENT_ROLE' using errcode = '22000';
    end if;

    -- 4. Validate assigner is an active Boss of the same company
    select role, status into v_assigner_role, v_assigner_status
    from public.company_members
    where company_id = new.company_id
      and user_id = new.assigned_by;

    if v_assigner_status is null or v_assigner_status is distinct from 'active'::public.member_status or v_assigner_role is distinct from 'boss'::public.user_role then
      raise exception 'ASSIGNER_NOT_ACTIVE_BOSS' using errcode = '22000';
    end if;

  elsif tg_op = 'UPDATE' then
    -- Enforce immutability of identity, creation, and relational columns
    if new.id is distinct from old.id then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_ID' using errcode = '22000';
    end if;
    if new.company_id is distinct from old.company_id then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_COMPANY' using errcode = '22000';
    end if;
    if new.site_id is distinct from old.site_id then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_SITE' using errcode = '22000';
    end if;
    if new.user_id is distinct from old.user_id then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_USER' using errcode = '22000';
    end if;
    if new.assigned_role is distinct from old.assigned_role then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_ROLE' using errcode = '22000';
    end if;
    if new.assigned_by is distinct from old.assigned_by then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_CREATOR' using errcode = '22000';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'CANNOT_MODIFY_ASSIGNMENT_CREATED_AT' using errcode = '22000';
    end if;

    -- Lifecycle transitions: can only transition from 'active' to 'inactive' (unassignment)
    if old.status = 'inactive' then
      raise exception 'CANNOT_MODIFY_INACTIVE_ASSIGNMENT' using errcode = '22000';
    end if;

    if new.status is distinct from 'inactive' then
      raise exception 'ASSIGNMENT_UPDATE_ONLY_PERMITS_INACTIVATION' using errcode = '22000';
    end if;

    -- Enforce direct server-controlled UTC timestamptz instant
    -- (caller-supplied values are completely overridden without timezone roundtrip artifacts)
    new.unassigned_at = pg_catalog.now();
  end if;

  return new;
end;
$$;

revoke all on function public.validate_site_assignment() from public, anon;
grant execute on function public.validate_site_assignment() to authenticated, service_role;

drop trigger if exists enforce_site_assignment_integrity on public.site_assignments;
create trigger enforce_site_assignment_integrity
before insert or update on public.site_assignments
for each row execute function public.validate_site_assignment();

-- 5. Hardened Site Access Evaluation Helper
create or replace function public.has_site_access(p_site_id pg_catalog.uuid)
returns pg_catalog.bool
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    -- Case 1: Caller is an active Company Boss of the site's company
    -- Boss retains full access to all company sites, including archived sites
    select 1
    from public.sites s
    join public.company_members cm 
      on cm.company_id = s.company_id
    where s.id = p_site_id
      and cm.user_id = auth.uid()
      and cm.role = 'boss'::public.user_role
      and cm.status = 'active'::public.member_status

    union all

    -- Case 2: Caller is an active PM or SE with an ACTIVE assignment to an ACTIVE site
    -- Strict criteria:
    --   1. Site must be active (status = 'active'). Archived sites immediately stop PM/SE access.
    --   2. Site must match p_site_id.
    --   3. Caller must have an ACTIVE assignment to that site (sa.site_id = s.id, sa.user_id = auth.uid(), sa.status = 'active').
    --   4. Assignment must belong to the exact same company as the site (sa.company_id = s.company_id).
    --   5. Caller's company membership must be active (cm.status = 'active').
    --   6. Caller's current role must match the assigned role (cm.role = sa.assigned_role).
    --   7. Role must be PM or SE (boss cannot use PM/SE branch).
    select 1
    from public.sites s
    join public.site_assignments sa 
      on sa.site_id = s.id 
     and sa.company_id = s.company_id
    join public.company_members cm 
      on cm.company_id = sa.company_id 
     and cm.user_id = sa.user_id
    where s.id = p_site_id
      and s.status = 'active'
      and sa.user_id = auth.uid()
      and sa.status = 'active'
      and cm.status = 'active'::public.member_status
      and cm.role = sa.assigned_role
      and cm.role in ('project_manager'::public.user_role, 'site_engineer'::public.user_role)
  );
$$;

revoke all on function public.has_site_access(pg_catalog.uuid) from public, anon;
grant execute on function public.has_site_access(pg_catalog.uuid) to authenticated, service_role;

-- 6. Row Level Security for Site Assignments
alter table public.site_assignments enable row level security;

-- Revoke default public/anon access
revoke all on table public.site_assignments from public, anon;

-- Clean up any prior policies idempotently
drop policy if exists "Boss can view company site assignments" on public.site_assignments;
drop policy if exists "Assigned personnel can view site assignments" on public.site_assignments;

-- Policy 1: Company Boss can view all site assignments within their company (active, inactive, active/archived sites)
create policy "Boss can view company site assignments"
on public.site_assignments
for select
to authenticated
using (public.is_company_boss(company_id));

-- Policy 2: Assigned PM/SE can view assignments only for active sites to which they currently have access
create policy "Assigned personnel can view site assignments"
on public.site_assignments
for select
to authenticated
using (public.has_site_access(site_id));

-- 7. Updated Row Level Security for Public Sites
-- Replace Migration 00005 Boss-only SELECT policy with comprehensive access check
drop policy if exists "Boss can view company sites" on public.sites;
drop policy if exists "Users can view accessible company sites" on public.sites;

create policy "Users can view accessible company sites"
on public.sites
for select
to authenticated
using (public.has_site_access(id));

-- 8. Explicit Table Grants for site_assignments (Least-Privilege & Column-Level UPDATE)
-- Explicitly revoke all table-level mutation privileges from authenticated and public/anon
revoke insert, update, delete on table public.site_assignments from authenticated, public, anon;

-- Explicitly revoke table-wide UPDATE and DELETE from service_role
-- Removes any earlier table-wide UPDATE grant before establishing column-level privileges
revoke update, delete on table public.site_assignments from service_role;

-- service_role: Granted table-level SELECT and INSERT for assignment queries and creation
grant select, insert on table public.site_assignments to service_role;

-- service_role: Granted column-level UPDATE strictly on status and unassigned_at
-- All identity, creator, role, and relational foreign keys cannot be modified via SQL UPDATE
grant update (status, unassigned_at) on table public.site_assignments to service_role;

-- authenticated: Granted SELECT only (governed by RLS policies)
grant select on table public.site_assignments to authenticated;
