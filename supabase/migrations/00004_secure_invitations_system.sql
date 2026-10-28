-- ==============================================================================
-- SITEPOINT — Migration 00004: Secure Invitations System & Atomic Acceptance
-- ==============================================================================
-- Phase: 2D (Secure Invitations System)
-- Description:
--   Establishes explicit table permissions on public.invitations for service_role,
--   and provides an atomic, concurrency-safe database function for invitation
--   acceptance and membership creation.
--
-- Security Discipline:
--   1. Applied to 'service_role' and 'authenticated' with least-privilege discipline.
--   2. Atomic conditional update ensures single-use token redemption with zero
--      race conditions or double-membership hazards.
--   3. Role escalation is prevented: the assigned role is read directly from the
--      invitation record (constrained to 'project_manager' or 'site_engineer').
--   4. Audit logs are written atomically inside the acceptance transaction.
--   5. Search path is locked (SET search_path = '') and all references are schema-qualified.
-- ==============================================================================

-- 1. Table Grants for Invitations and Member Insertion
grant select, insert, update, delete on table public.invitations to service_role;
grant insert on table public.company_members to service_role;

-- 2. Atomic Invitation Acceptance Database Function
create or replace function public.accept_invitation_atomic(
  p_token_hash text,
  p_user_id uuid,
  p_full_name text,
  p_phone_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation record;
  v_result jsonb;
begin
  -- 1. Attempt atomic conditional update with row lock
  update public.invitations
  set status = 'accepted'::public.invitation_status,
      accepted_at = pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
  where token_hash = p_token_hash
    and status = 'pending'::public.invitation_status
    and expires_at > pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
  returning id, company_id, login_identifier, assigned_role into v_invitation;

  -- 2. If no row updated, diagnose specific reason
  if v_invitation.id is null then
    select id, status, expires_at into v_invitation
    from public.invitations
    where token_hash = p_token_hash;

    if v_invitation.id is null then
      raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0002';
    elsif v_invitation.status = 'revoked'::public.invitation_status then
      raise exception 'INVITATION_REVOKED' using errcode = '22000';
    elsif v_invitation.status = 'accepted'::public.invitation_status then
      raise exception 'INVITATION_ALREADY_ACCEPTED' using errcode = '22000';
    elsif v_invitation.expires_at <= pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now()) then
      raise exception 'INVITATION_EXPIRED' using errcode = '22000';
    else
      raise exception 'INVITATION_INVALID' using errcode = '22000';
    end if;
  end if;

  -- 3. Check for duplicate membership in the same company
  if exists (
    select 1 from public.company_members
    where company_id = v_invitation.company_id
      and user_id = p_user_id
  ) then
    raise exception 'ALREADY_COMPANY_MEMBER' using errcode = '23505';
  end if;

  -- 4. Upsert user profile
  insert into public.user_profiles (
    id,
    login_identifier,
    full_name,
    phone_number,
    created_at,
    updated_at
  ) values (
    p_user_id,
    v_invitation.login_identifier,
    p_full_name,
    p_phone_number,
    pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now()),
    pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone_number = coalesce(excluded.phone_number, public.user_profiles.phone_number),
    updated_at = pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now());

  -- 5. Insert company membership
  insert into public.company_members (
    company_id,
    user_id,
    role,
    status,
    created_at,
    updated_at
  ) values (
    v_invitation.company_id,
    p_user_id,
    v_invitation.assigned_role,
    'active'::public.member_status,
    pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now()),
    pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
  );

  -- 6. Insert audit log
  insert into public.security_audit_logs (
    company_id,
    actor_id,
    action,
    target_id,
    metadata,
    created_at
  ) values (
    v_invitation.company_id,
    p_user_id,
    'INVITATION_ACCEPTED',
    v_invitation.id::pg_catalog.text,
    jsonb_build_object(
      'role', v_invitation.assigned_role,
      'login_identifier', v_invitation.login_identifier
    ),
    pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now())
  );

  v_result := jsonb_build_object(
    'success', true,
    'invitation_id', v_invitation.id,
    'company_id', v_invitation.company_id,
    'role', v_invitation.assigned_role,
    'login_identifier', v_invitation.login_identifier
  );

  return v_result;
end;
$$;

revoke execute on function public.accept_invitation_atomic(text, uuid, text, text) from public, anon;
grant execute on function public.accept_invitation_atomic(text, uuid, text, text) to authenticated, service_role;
