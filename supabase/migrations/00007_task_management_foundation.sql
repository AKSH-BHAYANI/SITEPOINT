-- ==============================================================================
-- SITEPOINT — Migration 00007: Task Management Database Foundation
-- ==============================================================================
-- Phase: 4A (Task Management Database Foundation - Hardened)
-- Description:
--   Establishes public.tasks and public.task_status_history tables, concurrency-safe
--   relational integrity triggers with row-level KEY SHARE locking, automatic timestamp
--   controls, Row Level Security (RLS) policies, column-level least-privilege grants,
--   and append-only status transition auditing.
--
-- Migration Dependencies:
--   - CRITICAL PRECONDITION: Migration 00007 strictly depends on Migration 00006
--     (00006_site_assignments_and_rbac.sql). Specifically, the RLS policies on both
--     public.tasks and public.task_status_history evaluate caller permissions via
--     public.has_site_access(site_id), and assignment integrity checks validate active
--     crew rows in public.site_assignments. Migration 00006 must be applied prior to 00007.
--
-- Security Discipline & Concurrency Locking:
--   1. Tenant & Site Alignment:
--      - Tasks strictly belong to the same company as their site.
--      - Tasks cannot be created on or modified on archived construction sites.
--      - Acquired via 'FOR KEY SHARE' on public.sites to prevent concurrent archiving or deletion
--        without causing update lock contention between tasks on the same site.
--   2. Crew-Specific Task Assignment & Revalidation:
--      - If 'assigned_to' is specified, the target member is revalidated on EVERY
--        INSERT and UPDATE: must be an active company member with role 'project_manager'
--        or 'site_engineer' (Boss cannot be assigned as task crew).
--      - The assignee MUST hold an active site assignment (public.site_assignments)
--        to the task's site at assignment time, locked via 'FOR KEY SHARE' (which prevents
--        concurrent deactivation/unassignment only during the task transaction; it does not
--        prevent later deactivation).
--   3. History Preservation & Non-Destructive Lifecycle:
--      - All foreign keys (company_id, site_id, assigned_to, created_by, changed_by)
--        use ON DELETE RESTRICT to prevent cascading history erasure.
--      - DELETE is strictly revoked from all roles (service_role, authenticated, anon, public).
--      - Task status history is append-only; updates and deletions are blocked by trigger
--        and permission grants.
--   4. Clear Separation of History Authorization:
--      - Service_role operations bypass RLS (BYPASSRLS). An automatic database trigger on tasks
--        cannot securely infer the true HTTP session caller during server-side operations.
--      - Therefore, public.task_status_history is written by the Express API after GoTrue
--        JWT authentication and verified role authorization in Phase 4B.
--   5. Anti-Spoofing Timestamp Semantics:
--      - NEW.completed_at is strictly server-controlled: set to pg_catalog.now() on transition
--        to 'DONE', reset to NULL when leaving 'DONE', and preserved without modification
--        if the task was already 'DONE'. Caller-supplied completed_at values are overridden.
--      - NEW.changed_at in task_status_history is set directly to pg_catalog.now().
--   6. Column-Level Least Privilege:
--      - Direct client mutations (INSERT, UPDATE, DELETE) are revoked from authenticated.
--      - Authenticated users receive SELECT only (governed by public.has_site_access()).
--      - service_role receives table-level SELECT and INSERT on public.tasks.
--      - service_role receives column-level UPDATE strictly on mutable business fields:
--        (title, description, status, priority, assigned_to, due_date).
--        Identity/audit columns (id, company_id, site_id, created_by, created_at) and
--        system timestamps (completed_at, updated_at) are excluded from the UPDATE grant
--        to prevent manual timestamp tampering and guarantee trigger-exclusive control.
--      - service_role receives table-level SELECT and INSERT on public.task_status_history
--        (UPDATE and DELETE are revoked).
--   7. Security Definer Hardening:
--      - All helper triggers use SET search_path = '' and fully qualified object references.
--   8. Idempotent Migration: Uses DROP TRIGGER IF EXISTS, DROP POLICY IF EXISTS, and safe constraint reconciliation.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Tasks Table Definition
-- ------------------------------------------------------------------------------

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  title text not null check (char_length(trim(title)) >= 1 and char_length(title) <= 200),
  description text,
  status text not null default 'TODO' check (status in ('TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE')),
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  assigned_to uuid references public.user_profiles(id) on delete restrict,
  due_date date,
  created_by uuid not null references public.user_profiles(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  completed_at timestamptz
);

comment on table public.tasks is 'Construction site tasks with strict company/site alignment, crew-only assignment, and audit tracking.';
comment on column public.tasks.title is 'Short title of the task (1-200 characters).';
comment on column public.tasks.status is 'Current lifecycle state: TODO, IN_PROGRESS, BLOCKED, or DONE.';
comment on column public.tasks.priority is 'Task urgency level: LOW, MEDIUM, or HIGH.';
comment on column public.tasks.assigned_to is 'Assignee profile ID; must be an active PM or SE with an active site assignment.';
comment on column public.tasks.completed_at is 'UTC instant when task transitioned to DONE; cleared if re-opened. Managed strictly by server trigger.';

-- Idempotently ensure check_task_completed_at_status constraint exists
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.tasks'::pg_catalog.regclass
      and conname = 'check_task_completed_at_status'
  ) then
    alter table public.tasks
    add constraint check_task_completed_at_status
    check (
      (status = 'DONE' and completed_at is not null) or
      (status <> 'DONE' and completed_at is null)
    );
  end if;
end $$;

-- ------------------------------------------------------------------------------
-- 2. Task Status History Table (Append-Only Audit Trail)
-- ------------------------------------------------------------------------------

create table if not exists public.task_status_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  task_id uuid not null references public.tasks(id) on delete restrict,
  old_status text check (old_status is null or old_status in ('TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE')),
  new_status text not null check (new_status in ('TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE')),
  changed_by uuid not null references public.user_profiles(id) on delete restrict,
  changed_at timestamptz not null default pg_catalog.now(),
  change_note text
);

comment on table public.task_status_history is 'Append-only audit trail capturing task status transitions.';
comment on column public.task_status_history.old_status is 'Prior state before transition (null on initial task creation).';
comment on column public.task_status_history.new_status is 'Target state after transition.';
comment on column public.task_status_history.changed_by is 'User profile ID who performed the transition.';
comment on column public.task_status_history.change_note is 'Optional context or reasoning for status change (e.g. blockers, sign-offs).';

-- Idempotently ensure check_status_transition_distinct constraint exists on task_status_history
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.task_status_history'::pg_catalog.regclass
      and conname = 'check_status_transition_distinct'
  ) then
    alter table public.task_status_history
    add constraint check_status_transition_distinct
    check (old_status is null or old_status <> new_status);
  end if;
end $$;

-- ------------------------------------------------------------------------------
-- 3. Performance Indexes
-- ------------------------------------------------------------------------------

-- Tasks indexes
create index if not exists idx_tasks_company on public.tasks(company_id);
create index if not exists idx_tasks_site on public.tasks(site_id);
create index if not exists idx_tasks_assigned_to on public.tasks(assigned_to);
create index if not exists idx_tasks_status on public.tasks(status);
create index if not exists idx_tasks_due_date on public.tasks(due_date);
create index if not exists idx_tasks_site_status on public.tasks(site_id, status);
create index if not exists idx_tasks_company_status on public.tasks(company_id, status);

-- Task status history indexes
create index if not exists idx_task_status_history_task on public.task_status_history(task_id);
create index if not exists idx_task_status_history_site on public.task_status_history(site_id);
create index if not exists idx_task_status_history_company on public.task_status_history(company_id);
create index if not exists idx_task_status_history_changed_by on public.task_status_history(changed_by);
create index if not exists idx_task_status_history_changed_at on public.task_status_history(changed_at);

-- ------------------------------------------------------------------------------
-- 4. Automatic updated_at Trigger for Tasks
-- ------------------------------------------------------------------------------

drop trigger if exists set_tasks_updated_at on public.tasks;
create trigger set_tasks_updated_at
before update on public.tasks
for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 5. Database-Level Task Integrity Validation Trigger
-- ------------------------------------------------------------------------------

create or replace function public.validate_task_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site_company pg_catalog.uuid;
  v_site_status text;
  v_creator_status public.member_status;
  v_assignee_role public.user_role;
  v_assignee_status public.member_status;
begin
  if tg_op = 'INSERT' then
    -- 1. Validate site existence, company affiliation, and active status
    -- Lock site row via KEY SHARE to prevent concurrent deletion/archival
    select company_id, status into v_site_company, v_site_status
    from public.sites
    where id = new.site_id
    for key share;

    if v_site_company is null or v_site_company is distinct from new.company_id then
      raise exception 'TASK_SITE_COMPANY_MISMATCH' using errcode = '22000';
    end if;

    if v_site_status is distinct from 'active' then
      raise exception 'CANNOT_CREATE_TASK_FOR_ARCHIVED_SITE' using errcode = '22000';
    end if;

    -- 2. Validate creator is an active member of the company
    -- Lock creator membership row via KEY SHARE
    select status into v_creator_status
    from public.company_members
    where company_id = new.company_id
      and user_id = new.created_by
    for key share;

    if v_creator_status is null or v_creator_status is distinct from 'active'::public.member_status then
      raise exception 'TASK_CREATOR_NOT_ACTIVE_MEMBER' using errcode = '22000';
    end if;

    -- 3. Strict server-controlled completed_at timestamp (anti-spoofing)
    if new.status = 'DONE' then
      new.completed_at = pg_catalog.now();
    else
      new.completed_at = null;
    end if;

  elsif tg_op = 'UPDATE' then
    -- Enforce immutability of core relational and creation fields
    if new.id is distinct from old.id then
      raise exception 'CANNOT_MODIFY_TASK_ID' using errcode = '22000';
    end if;
    if new.company_id is distinct from old.company_id then
      raise exception 'CANNOT_MODIFY_TASK_COMPANY' using errcode = '22000';
    end if;
    if new.site_id is distinct from old.site_id then
      raise exception 'CANNOT_MODIFY_TASK_SITE' using errcode = '22000';
    end if;
    if new.created_by is distinct from old.created_by then
      raise exception 'CANNOT_MODIFY_TASK_CREATOR' using errcode = '22000';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'CANNOT_MODIFY_TASK_CREATED_AT' using errcode = '22000';
    end if;

    -- Ensure task's site is still active (cannot edit tasks on archived sites)
    -- Lock site row via KEY SHARE
    select status into v_site_status
    from public.sites
    where id = new.site_id
    for key share;

    if v_site_status is distinct from 'active' then
      raise exception 'CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE' using errcode = '22000';
    end if;

    -- Strict server-controlled completed_at management on status transition (anti-spoofing)
    if new.status = 'DONE' then
      if old.status is distinct from 'DONE' then
        -- Transitioning into DONE: set current server timestamp
        new.completed_at = pg_catalog.now();
      else
        -- Already DONE: preserve existing completion timestamp; caller cannot spoof or alter it
        new.completed_at = old.completed_at;
      end if;
    else
      -- Transitioning out of DONE or non-DONE status: reset completed_at to null
      new.completed_at = null;
    end if;
  end if;

  -- 4. Revalidate Assignee on EVERY INSERT/UPDATE when assigned_to is not null
  if new.assigned_to is not null then
    -- Lock assignee membership row via KEY SHARE to verify active status and role concurrently
    select role, status into v_assignee_role, v_assignee_status
    from public.company_members
    where company_id = new.company_id
      and user_id = new.assigned_to
    for key share;

    if v_assignee_status is null or v_assignee_status is distinct from 'active'::public.member_status then
      raise exception 'TASK_ASSIGNEE_NOT_ACTIVE_MEMBER' using errcode = '22000';
    end if;

    -- Boss cannot be assigned as task assignee (only PM and SE are operational crew)
    if v_assignee_role is distinct from 'project_manager'::public.user_role 
       and v_assignee_role is distinct from 'site_engineer'::public.user_role then
      raise exception 'TASK_ASSIGNEE_INVALID_ROLE' using errcode = '22000';
    end if;

    -- Assignee MUST have an active site assignment to the task's site
    -- Concurrently lock active assignment row via KEY SHARE to prevent concurrent deactivation/unassignment
    -- only during the task transaction; this does not prevent later deactivation after the transaction commits.
    perform 1
    from public.site_assignments sa
    where sa.site_id = new.site_id
      and sa.company_id = new.company_id
      and sa.user_id = new.assigned_to
      and sa.status = 'active'
    for key share;

    if not found then
      raise exception 'TASK_ASSIGNEE_NOT_ASSIGNED_TO_SITE' using errcode = '22000';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.validate_task_integrity() from public, anon;
grant execute on function public.validate_task_integrity() to authenticated, service_role;

drop trigger if exists enforce_task_integrity on public.tasks;
create trigger enforce_task_integrity
before insert or update on public.tasks
for each row execute function public.validate_task_integrity();

-- ------------------------------------------------------------------------------
-- 6. Task Status History Append-Only Validation Trigger
-- ------------------------------------------------------------------------------

create or replace function public.validate_task_status_history_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_company pg_catalog.uuid;
  v_task_site pg_catalog.uuid;
  v_changer_status public.member_status;
begin
  -- Prevent modifications or deletions to history records
  if tg_op in ('UPDATE', 'DELETE') then
    raise exception 'TASK_STATUS_HISTORY_IS_APPEND_ONLY' using errcode = '22000';
  end if;

  -- 1. Validate parent task relationship and tenant consistency
  -- Lock parent task via KEY SHARE
  select company_id, site_id into v_task_company, v_task_site
  from public.tasks
  where id = new.task_id
  for key share;

  if v_task_company is null or v_task_company is distinct from new.company_id then
    raise exception 'TASK_STATUS_HISTORY_COMPANY_MISMATCH' using errcode = '22000';
  end if;

  if v_task_site is null or v_task_site is distinct from new.site_id then
    raise exception 'TASK_STATUS_HISTORY_SITE_MISMATCH' using errcode = '22000';
  end if;

  -- 2. Validate changing actor is an active company member
  -- Lock changer membership row via KEY SHARE
  select status into v_changer_status
  from public.company_members
  where company_id = new.company_id
    and user_id = new.changed_by
  for key share;

  if v_changer_status is null or v_changer_status is distinct from 'active'::public.member_status then
    raise exception 'TASK_CHANGER_NOT_ACTIVE_MEMBER' using errcode = '22000';
  end if;

  -- 3. Ensure server-controlled timestamp (anti-spoofing)
  new.changed_at = pg_catalog.now();

  return new;
end;
$$;

revoke all on function public.validate_task_status_history_integrity() from public, anon;
grant execute on function public.validate_task_status_history_integrity() to authenticated, service_role;

drop trigger if exists enforce_task_status_history_integrity on public.task_status_history;
create trigger enforce_task_status_history_integrity
before insert or update or delete on public.task_status_history
for each row execute function public.validate_task_status_history_integrity();

-- ------------------------------------------------------------------------------
-- 7. Row Level Security (RLS) for Tasks and History
-- ------------------------------------------------------------------------------

alter table public.tasks enable row level security;
alter table public.task_status_history enable row level security;

-- Revoke default public/anon access
revoke all on table public.tasks from public, anon;
revoke all on table public.task_status_history from public, anon;

-- Clean up any prior policies idempotently
drop policy if exists "Users can view tasks for accessible sites" on public.tasks;
drop policy if exists "Users can view task status history for accessible sites" on public.task_status_history;

-- RLS Policy: Authenticated users can view tasks ONLY for sites to which they have verified access
-- DEPENDENCY: Uses public.has_site_access() from Migration 00006 (00006_site_assignments_and_rbac.sql):
--   - Active Company Boss: Can view all tasks for company sites.
--   - Active PM / SE: Can view tasks for active sites to which they have an active site assignment.
create policy "Users can view tasks for accessible sites"
on public.tasks
for select
to authenticated
using (public.has_site_access(site_id));

-- RLS Policy: Authenticated users can view status history ONLY for accessible sites
-- DEPENDENCY: Uses public.has_site_access() from Migration 00006 (00006_site_assignments_and_rbac.sql)
create policy "Users can view task status history for accessible sites"
on public.task_status_history
for select
to authenticated
using (public.has_site_access(site_id));

-- ------------------------------------------------------------------------------
-- 8. Least-Privilege Table & Column Grants
-- ------------------------------------------------------------------------------

-- Explicitly revoke all direct mutations from authenticated users (mutations route through backend API)
revoke insert, update, delete on table public.tasks from authenticated;
revoke insert, update, delete on table public.task_status_history from authenticated;

-- authenticated: Granted SELECT only (governed strictly by RLS)
grant select on table public.tasks to authenticated;
grant select on table public.task_status_history to authenticated;

-- service_role: Revoke table-wide UPDATE and DELETE on tasks
revoke update, delete on table public.tasks from service_role;

-- In PostgreSQL, revoking table-level UPDATE does NOT remove existing column-level grants in pg_attribute.attacl.
-- To guarantee rerun safety and revoke any surviving column-level grants from prior drafts,
-- explicitly revoke column-level UPDATE across all columns before granting permitted columns:
revoke update (
  id,
  company_id,
  site_id,
  title,
  description,
  status,
  priority,
  assigned_to,
  due_date,
  created_by,
  created_at,
  updated_at,
  completed_at
) on table public.tasks from service_role;

-- service_role: Granted table-level SELECT and INSERT for task creation and queries
grant select, insert on table public.tasks to service_role;

-- service_role: Granted column-level UPDATE strictly on mutable business fields
-- completed_at and updated_at are deliberately excluded to ensure timestamps are trigger-managed only.
-- Identity and audit columns (id, company_id, site_id, created_by, created_at) cannot be updated.
grant update (
  title,
  description,
  status,
  priority,
  assigned_to,
  due_date
) on table public.tasks to service_role;

-- service_role: Granted table-level SELECT, INSERT for append-only task history
grant select, insert on table public.task_status_history to service_role;

-- Hard deletion is strictly forbidden across all roles
revoke delete on table public.tasks from service_role, authenticated, anon, public;
revoke update, delete on table public.task_status_history from service_role, authenticated, anon, public;
