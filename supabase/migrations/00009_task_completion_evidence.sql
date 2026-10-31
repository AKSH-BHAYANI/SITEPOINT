-- ==============================================================================
-- SITEPOINT — Migration 00009: Task Completion Photo Evidence & Storage Foundation
-- ==============================================================================
-- Phase: 4C (Task Completion Photo Evidence)
-- Description:
--   1. Adds completion_evidence_path to public.tasks to store current completion proof.
--   2. Adds evidence_path and evidence_metadata to public.task_status_history to preserve
--      an immutable audit trail of photos submitted during status transitions.
--   3. Updates public.validate_task_integrity() trigger to clear completion_evidence_path
--      if a task leaves the 'DONE' status.
--   4. Updates public.transition_task_status_atomic() RPC to accept optional evidence
--      arguments (p_evidence_path, p_evidence_metadata) and atomically record them
--      in both public.tasks and public.task_status_history.
--   5. Grants column-level UPDATE on public.tasks(completion_evidence_path) to service_role.
--
-- Security Discipline & Invariants:
--   1. Tenant Isolation & Storage Privacy:
--      - Storage paths follow evidence/<company_id>/<site_id>/<task_id>/<timestamp>-<uuid>.<ext>.
--      - Actual image files are stored in a private Supabase Storage bucket ('task-evidence').
--      - Direct public access is forbidden; signed short-lived URLs are minted exclusively
--        by the authenticated backend API after verifying site access and company membership.
--   2. Optimistic Concurrency & Transactional Consistency:
--      - If concurrent modifications trigger a conflict, or if history insertion fails,
--        the entire transaction aborts. The backend cleans up any uploaded storage object.
--   3. Trigger-Preserved Lifecycle:
--      - If a task is transitioned out of 'DONE', completion_evidence_path is reset to null.
--      - Historical status transitions retain their evidence_path permanently in task_status_history.
--   4. Least Privilege:
--      - Direct mutation grants on tasks and task_status_history remain revoked from authenticated/anon.
--      - RPC execution granted strictly to service_role with explicit search_path = ''.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Schema Modifications: Add Evidence Columns
-- ------------------------------------------------------------------------------

alter table public.tasks
  add column if not exists completion_evidence_path text;

comment on column public.tasks.completion_evidence_path is
  'Storage object path in task-evidence bucket representing photo proof for the completed task (null if not completed or not provided).';

alter table public.task_status_history
  add column if not exists evidence_path text,
  add column if not exists evidence_metadata jsonb;

comment on column public.task_status_history.evidence_path is
  'Storage object path in task-evidence bucket capturing photo evidence submitted with this specific status transition.';

comment on column public.task_status_history.evidence_metadata is
  'JSON metadata (original file name, size in bytes, MIME type, upload timestamp) for the evidence photo.';

-- Performance index for tasks with completion evidence
create index if not exists idx_tasks_completion_evidence
  on public.tasks(completion_evidence_path)
  where completion_evidence_path is not null;

-- Performance index for history entries with evidence
create index if not exists idx_task_status_history_evidence
  on public.task_status_history(evidence_path)
  where evidence_path is not null;

-- ------------------------------------------------------------------------------
-- 2. Update Database-Level Task Integrity Validation Trigger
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
    select status into v_creator_status
    from public.company_members
    where company_id = new.company_id
      and user_id = new.created_by
    for key share;

    if v_creator_status is null or v_creator_status is distinct from 'active'::public.member_status then
      raise exception 'TASK_CREATOR_NOT_ACTIVE_MEMBER' using errcode = '22000';
    end if;

    -- 3. Strict server-controlled completed_at timestamp & completion_evidence_path
    if new.status = 'DONE' then
      new.completed_at = pg_catalog.now();
    else
      new.completed_at = null;
      new.completion_evidence_path = null;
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
    select status into v_site_status
    from public.sites
    where id = new.site_id
    for key share;

    if v_site_status is distinct from 'active' then
      raise exception 'CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE' using errcode = '22000';
    end if;

    -- Strict server-controlled completed_at & completion_evidence_path management
    if new.status = 'DONE' then
      if old.status is distinct from 'DONE' then
        -- Transitioning into DONE: set current server timestamp
        new.completed_at = pg_catalog.now();
      else
        -- Already DONE: preserve existing completion timestamp; caller cannot spoof or alter it
        new.completed_at = old.completed_at;
      end if;
    else
      -- Transitioning out of DONE or non-DONE status: reset completed_at and evidence to null
      new.completed_at = null;
      new.completion_evidence_path = null;
    end if;
  end if;

  -- 4. Revalidate Assignee on EVERY INSERT/UPDATE when assigned_to is not null
  if new.assigned_to is not null then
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

revoke all on function public.validate_task_integrity() from public, anon, authenticated;
grant execute on function public.validate_task_integrity() to service_role;

-- ------------------------------------------------------------------------------
-- 3. Update transition_task_status_atomic RPC Function
-- ------------------------------------------------------------------------------

-- Explicitly drop the previous 6-parameter overload from migration 00008 to prevent
-- signature ambiguity or duplicate function overloads in PostgreSQL.
drop function if exists public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text);

create or replace function public.transition_task_status_atomic(
  p_task_id uuid,
  p_company_id uuid,
  p_expected_status text,
  p_new_status text,
  p_changed_by uuid,
  p_change_note text default null,
  p_evidence_path text default null,
  p_evidence_metadata jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_history public.task_status_history%rowtype;
  v_current_status text;
  v_trimmed_note text;
  v_changer_status public.member_status;
  v_effective_evidence_path text;
begin
  -- 1. Input Validation
  if p_task_id is null or p_company_id is null or p_changed_by is null then
    return jsonb_build_object(
      'success', false,
      'error', 'Task ID, company ID, and changed_by are required.',
      'code', 'INVALID_ARGUMENTS'
    );
  end if;

  if p_new_status is null or p_new_status not in ('TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE') then
    return jsonb_build_object(
      'success', false,
      'error', 'Invalid target status. Must be TODO, IN_PROGRESS, BLOCKED, or DONE.',
      'code', 'INVALID_STATUS'
    );
  end if;

  if p_expected_status is null or p_expected_status not in ('TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE') then
    return jsonb_build_object(
      'success', false,
      'error', 'Invalid expected status. Must be TODO, IN_PROGRESS, BLOCKED, or DONE.',
      'code', 'INVALID_EXPECTED_STATUS'
    );
  end if;

  if p_new_status = p_expected_status then
    return jsonb_build_object(
      'success', false,
      'error', 'Target status cannot be identical to current status.',
      'code', 'STATUS_UNCHANGED'
    );
  end if;

  -- Evidence is strictly applicable when transitioning into DONE
  if p_new_status = 'DONE' then
    v_effective_evidence_path := nullif(trim(p_evidence_path), '');
  else
    v_effective_evidence_path := null;
  end if;

  -- 2. Validate changed_by is an active member of p_company_id
  select status into v_changer_status
  from public.company_members
  where company_id = p_company_id
    and user_id = p_changed_by
  for key share;

  if v_changer_status is null or v_changer_status is distinct from 'active'::public.member_status then
    return jsonb_build_object(
      'success', false,
      'error', 'Actor is not an active member of this company.',
      'code', 'ACTOR_NOT_ACTIVE_MEMBER'
    );
  end if;

  -- 3. Atomic Conditional Update on public.tasks
  -- Uses the expected status in the WHERE clause (optimistic concurrency guard).
  update public.tasks
  set status = p_new_status,
      completion_evidence_path = v_effective_evidence_path
  where id = p_task_id
    and company_id = p_company_id
    and status = p_expected_status
  returning * into v_task;

  -- 4. If no row updated, diagnose whether task does not exist or status conflicted
  if v_task.id is null then
    select status into v_current_status
    from public.tasks
    where id = p_task_id
      and company_id = p_company_id;

    if v_current_status is null then
      return jsonb_build_object(
        'success', false,
        'error', 'Task not found.',
        'code', 'TASK_NOT_FOUND'
      );
    else
      return jsonb_build_object(
        'success', false,
        'error', 'Task status was concurrently modified by another request.',
        'code', 'TASK_STATUS_CONFLICT',
        'current_status', v_current_status,
        'expected_status', p_expected_status
      );
    end if;
  end if;

  -- 5. Atomic Append to public.task_status_history
  v_trimmed_note := nullif(trim(p_change_note), '');
  if v_trimmed_note is not null and char_length(v_trimmed_note) > 500 then
    v_trimmed_note := substring(v_trimmed_note from 1 for 500);
  end if;

  insert into public.task_status_history (
    company_id,
    site_id,
    task_id,
    old_status,
    new_status,
    changed_by,
    change_note,
    evidence_path,
    evidence_metadata
  ) values (
    v_task.company_id,
    v_task.site_id,
    v_task.id,
    p_expected_status,
    p_new_status,
    p_changed_by,
    v_trimmed_note,
    v_effective_evidence_path,
    case when v_effective_evidence_path is not null then p_evidence_metadata else null end
  )
  returning * into v_history;

  -- 6. Return composite JSONB with updated task and history record
  return jsonb_build_object(
    'success', true,
    'task', to_jsonb(v_task),
    'history', to_jsonb(v_history)
  );
end;
$$;

comment on function public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text, text, jsonb) is
  'Performs atomic conditional task status transition, completion evidence recording, and append-only status history recording in a single transaction.';

-- Revoke all execute privileges from public, anon, and authenticated
revoke all on function public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text, text, jsonb) from public, anon, authenticated;

-- Grant execution strictly to service_role (invoked by authenticated Express backend API)
grant execute on function public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text, text, jsonb) to service_role;

-- Grant column-level UPDATE on completion_evidence_path to service_role
grant update (completion_evidence_path) on table public.tasks to service_role;
