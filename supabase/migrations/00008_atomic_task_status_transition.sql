-- ==============================================================================
-- SITEPOINT — Migration 00008: Atomic Task Status Transition & History Recording
-- ==============================================================================
-- Phase: 4B (Task Management API - Transactional Consistency Hardening)
-- Description:
--   Establishes public.transition_task_status_atomic() to execute task status
--   update and task_status_history insertion within a single atomic PostgreSQL
--   transaction.
--
-- Architectural Motivation:
--   Executing the task update and task_status_history insert across separate
--   PostgREST HTTP requests introduces a partial-success consistency risk if the
--   server or network fails between calls. This RPC executes both mutations in
--   a single database transaction; failure of history insertion or trigger checks
--   automatically rolls back the task status modification.
--
-- Security Discipline & Invariants:
--   1. Optimistic Concurrency Guard:
--      - Updates public.tasks WHERE id = p_task_id AND company_id = p_company_id
--        AND status = p_expected_status.
--      - If another concurrent transaction modified status between read and transition,
--        0 rows are updated and the function returns TASK_STATUS_CONFLICT with current status.
--   2. Strict Server-Controlled Identity & Tenant Isolation:
--      - p_company_id and p_changed_by are supplied exclusively by the authenticated
--        backend session, never client input.
--      - Asserts that p_changed_by is an active member of p_company_id.
--   3. Trigger-Preserved Lifecycle & Invariants:
--      - public.validate_task_integrity() trigger executes on UPDATE:
--        * Blocks modification if site is archived ('CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE').
--        * Manages completed_at timestamp (sets to now() on DONE, resets to null when not DONE).
--        * Revalidates assigned_to crew membership and active site assignment.
--      - public.validate_task_status_history_integrity() trigger executes on INSERT:
--        * Verifies parent task company and site match.
--        * Sets changed_at to pg_catalog.now().
--   4. Least-Privilege Execution:
--      - Execution granted strictly to 'service_role'.
--      - Revoked from 'public', 'anon', and 'authenticated'. Direct client RPC calls are blocked.
--   5. Security Definer Hardening:
--      - Explicit SET search_path = '' with fully schema-qualified object references.
--   6. Idempotent Migration:
--      - Uses CREATE OR REPLACE FUNCTION and safe GRANT/REVOKE statements.
-- ==============================================================================

create or replace function public.transition_task_status_atomic(
  p_task_id uuid,
  p_company_id uuid,
  p_expected_status text,
  p_new_status text,
  p_changed_by uuid,
  p_change_note text default null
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
  -- Note: The enforce_task_integrity trigger on public.tasks will validate:
  --   a) Site is active (raises CANNOT_MODIFY_TASK_ON_ARCHIVED_SITE if archived)
  --   b) Assignee validity if assigned_to is set
  --   c) completed_at timestamp strictly managed server-side
  --   d) Immutability of core relational fields
  update public.tasks
  set status = p_new_status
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
  -- Both the task update and history insert share the single PostgreSQL transaction.
  -- If this insert fails for any reason, the entire transaction (including the task update above)
  -- is automatically rolled back by the database engine.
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
    change_note
  ) values (
    v_task.company_id,
    v_task.site_id,
    v_task.id,
    p_expected_status,
    p_new_status,
    p_changed_by,
    v_trimmed_note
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

comment on function public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text) is
  'Performs atomic conditional task status transition and append-only status history recording in a single transaction.';

-- Revoke all execute privileges from public, anon, and authenticated
revoke all on function public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text) from public, anon, authenticated;

-- Grant execution strictly to service_role (invoked by authenticated Express backend API)
grant execute on function public.transition_task_status_atomic(uuid, uuid, text, text, uuid, text) to service_role;
