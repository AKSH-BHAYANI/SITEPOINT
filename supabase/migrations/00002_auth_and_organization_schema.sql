-- ==============================================================================
-- SITEPOINT — Migration 00002: Authentication & Organization Schema
-- ==============================================================================
-- Phase: 2B (Authentication & Organization Database Foundation)
-- Description:
--   Establishes core organization tables (companies, user_profiles, company_members),
--   invitations with hashed single-use tokens, Boss recovery codes, Boss-assisted
--   password recovery tracking, and security audit logs.
--
-- Security Features & Hardening (Final Production Review):
--   1. Strict Row Level Security (RLS) on all exposed business tables.
--   2. Multi-tenant company isolation enforced via SECURITY DEFINER helper functions
--      bound strictly to auth.uid() with SET search_path = '' and fully schema-qualified
--      references to neutralize search_path hijacking and membership probing.
--   3. Initial company/Boss provisioning guaranteed without opening role-escalation:
--      Authenticated users can insert a company with created_by = auth.uid(), which
--      atomically triggers the assignment of the creator as the sole active Boss.
--   4. Least-privilege access: Manual member additions and updates in company_members
--      strictly require an active Boss and restrict roles to PM and SE.
--   5. Single active Boss guarantee per company via partial unique index.
--   6. Token hashing: invitation and recovery tokens stored strictly as SHA-256 hashes.
--   7. Brute-force rate-limiting foundation on Boss recovery codes (failed_attempts, locked_until).
--   8. Case-normalized login_identifier to eliminate account collision vulnerabilities.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Custom Types & Enums
-- ------------------------------------------------------------------------------

create type public.user_role as enum ('boss', 'project_manager', 'site_engineer');
create type public.member_status as enum ('active', 'suspended', 'deactivated');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked', 'expired');

-- ------------------------------------------------------------------------------
-- 2. Companies Table
-- ------------------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  slug text unique not null check (slug ~ '^[a-z0-9-]+$' and char_length(slug) >= 2),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.companies is 'Tenant companies registered by Boss accounts.';

-- ------------------------------------------------------------------------------
-- 3. User Profiles Table (Identity & Synthetic Login Identifier Mapping)
-- ------------------------------------------------------------------------------

create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  login_identifier text unique not null check (
    char_length(trim(login_identifier)) >= 3 and
    login_identifier = lower(trim(login_identifier))
  ),
  full_name text not null check (char_length(trim(full_name)) >= 1),
  phone_number text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.user_profiles is 'Application user identity linking auth.users to company memberships.';

-- ------------------------------------------------------------------------------
-- 4. Company Memberships & Roles
-- ------------------------------------------------------------------------------

create table public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  role public.user_role not null,
  status public.member_status not null default 'active',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint unique_company_user unique (company_id, user_id)
);

comment on table public.company_members is 'Organization membership mapping users to companies and roles.';

-- Guarantee only one active Boss per company (prevents privilege duplication)
create unique index idx_unique_active_company_boss 
on public.company_members(company_id) 
where (role = 'boss' and status = 'active');

-- ------------------------------------------------------------------------------
-- 5. Boss Recovery Codes (Hashed with Brute-Force Rate Limiting)
-- ------------------------------------------------------------------------------

create table public.boss_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  code_hash text not null, -- SHA-256 hash of plaintext master recovery code
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  constraint unique_company_boss_recovery unique (company_id, user_id)
);

comment on table public.boss_recovery_codes is 'Stores SHA-256 hashes of Boss recovery codes with brute-force lockout tracking.';

-- ------------------------------------------------------------------------------
-- 6. Member Invitations (Hashed Single-Use Expiring Tokens)
-- ------------------------------------------------------------------------------

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  login_identifier text not null check (login_identifier = lower(trim(login_identifier))),
  assigned_role public.user_role not null check (assigned_role in ('project_manager', 'site_engineer')),
  token_hash text unique not null, -- SHA-256 hash of single-use invitation token
  invited_by uuid not null references public.user_profiles(id) on delete restrict,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

comment on table public.invitations is 'Pending invitations issued by Boss for PMs and Site Engineers.';

-- ------------------------------------------------------------------------------
-- 7. Password Recovery Requests (Boss-Assisted)
-- ------------------------------------------------------------------------------

create table public.password_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  target_user_id uuid not null references public.user_profiles(id) on delete cascade,
  token_hash text unique not null, -- SHA-256 hash
  created_by uuid not null references public.user_profiles(id) on delete restrict, -- Boss authorizer
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

comment on table public.password_recovery_requests is 'Single-use, time-expiring recovery tokens generated via Boss authorization.';

-- ------------------------------------------------------------------------------
-- 8. Security Audit Logs Foundation
-- ------------------------------------------------------------------------------

create table public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete set null,
  actor_id uuid references public.user_profiles(id) on delete set null,
  action text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default timezone('utc', now())
);

comment on table public.security_audit_logs is 'Immutable audit trail for security-sensitive actions (roles, invites, recovery).';

-- ------------------------------------------------------------------------------
-- 9. Automatic Timestamp Update Triggers
-- ------------------------------------------------------------------------------

create trigger update_companies_timestamp
before update on public.companies
for each row execute function public.handle_updated_at();

create trigger update_user_profiles_timestamp
before update on public.user_profiles
for each row execute function public.handle_updated_at();

create trigger update_company_members_timestamp
before update on public.company_members
for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 10. Company Creator Immutability Trigger
-- ------------------------------------------------------------------------------

-- Enforces that companies.created_by can never be changed after company creation.
-- Uses SECURITY INVOKER because it strictly evaluates OLD and NEW values without requiring elevated privileges.
create or replace function public.enforce_company_creator_immutable()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.created_by is distinct from new.created_by then
    raise exception 'companies.created_by is immutable and cannot be modified after creation';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_company_creator_immutable() from public, anon;
grant execute on function public.enforce_company_creator_immutable() to authenticated;

create trigger enforce_companies_created_by_immutable
before update on public.companies
for each row execute function public.enforce_company_creator_immutable();

-- ------------------------------------------------------------------------------
-- 11. Initial Company/Boss Provisioning Trigger
-- ------------------------------------------------------------------------------

-- Automatically enrolls the company creator as the sole active Boss upon company creation.
-- This ensures that initial company provisioning is atomic and impossible to exploit for role escalation.
create or replace function public.handle_new_company_boss()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.company_members (
    company_id,
    user_id,
    role,
    status
  ) values (
    new.id,
    new.created_by,
    'boss'::public.user_role,
    'active'::public.member_status
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_company_boss() from public, anon;
grant execute on function public.handle_new_company_boss() to authenticated;

create trigger on_company_created_assign_boss
after insert on public.companies
for each row execute function public.handle_new_company_boss();

-- ------------------------------------------------------------------------------
-- 12. Performance Indexes
-- ------------------------------------------------------------------------------

create index idx_company_members_company on public.company_members(company_id);
create index idx_company_members_user on public.company_members(user_id);
create index idx_company_members_role on public.company_members(company_id, role);
create index idx_invitations_token_hash on public.invitations(token_hash);
create index idx_invitations_company on public.invitations(company_id);
create index idx_recovery_requests_token on public.password_recovery_requests(token_hash);
create index idx_audit_logs_company on public.security_audit_logs(company_id, created_at desc);

-- ------------------------------------------------------------------------------
-- 13. Security-Definer Helper Functions for RLS (Bound strictly to auth.uid())
-- ------------------------------------------------------------------------------

-- Returns true if the calling user (auth.uid()) is an active member of the specified company.
-- Uses SET search_path = '' and fully qualified names to prevent search_path hijacking.
create or replace function public.is_company_member(comp_id pg_catalog.uuid)
returns pg_catalog.bool
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members
    where company_id = comp_id
      and user_id = auth.uid()
      and status = 'active'::public.member_status
  );
$$;

-- Returns true if the calling user (auth.uid()) is an active Boss of the specified company.
-- Uses SET search_path = '' and fully qualified names to prevent search_path hijacking.
create or replace function public.is_company_boss(comp_id pg_catalog.uuid)
returns pg_catalog.bool
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members
    where company_id = comp_id
      and user_id = auth.uid()
      and role = 'boss'::public.user_role
      and status = 'active'::public.member_status
  );
$$;

-- Restrict function execution to authenticated callers only (prevents anon probing)
revoke execute on function public.is_company_member(pg_catalog.uuid) from public, anon;
grant execute on function public.is_company_member(pg_catalog.uuid) to authenticated;

revoke execute on function public.is_company_boss(pg_catalog.uuid) from public, anon;
grant execute on function public.is_company_boss(pg_catalog.uuid) to authenticated;

-- ------------------------------------------------------------------------------
-- 14. Row Level Security (RLS) Policies
-- ------------------------------------------------------------------------------

-- Enable RLS on all tables
alter table public.companies enable row level security;
alter table public.user_profiles enable row level security;
alter table public.company_members enable row level security;
alter table public.boss_recovery_codes enable row level security;
alter table public.invitations enable row level security;
alter table public.password_recovery_requests enable row level security;
alter table public.security_audit_logs enable row level security;

-- 14.1 Companies Policies
create policy "Members can view their company"
on public.companies for select
to authenticated
using (public.is_company_member(id));

create policy "Authenticated users can register a company"
on public.companies for insert
to authenticated
with check (created_by = auth.uid());

create policy "Boss can update company settings"
on public.companies for update
to authenticated
using (public.is_company_boss(id))
with check (public.is_company_boss(id));

create policy "Boss can delete their company"
on public.companies for delete
to authenticated
using (public.is_company_boss(id));

-- 14.2 User Profiles Policies
create policy "Users can view own profile or company teammates"
on public.user_profiles for select
to authenticated
using (
  id = auth.uid() or exists (
    select 1 from public.company_members m1
    join public.company_members m2 on m1.company_id = m2.company_id
    where m1.user_id = auth.uid()
      and m2.user_id = public.user_profiles.id
      and m1.status = 'active'::public.member_status
      and m2.status = 'active'::public.member_status
  )
);

create policy "Users can update their own profile"
on public.user_profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "Users can insert their own profile"
on public.user_profiles for insert
to authenticated
with check (id = auth.uid());

-- 14.3 Company Members Policies
create policy "Members can view company roster"
on public.company_members for select
to authenticated
using (public.is_company_member(company_id));

create policy "Only Boss can insert members directly"
on public.company_members for insert
to authenticated
with check (
  public.is_company_boss(company_id) and
  role in ('project_manager'::public.user_role, 'site_engineer'::public.user_role)
);

create policy "Only Boss can update member roles or status"
on public.company_members for update
to authenticated
using (public.is_company_boss(company_id))
with check (
  public.is_company_boss(company_id) and
  role in ('project_manager'::public.user_role, 'site_engineer'::public.user_role)
);

create policy "Only Boss can remove members"
on public.company_members for delete
to authenticated
using (public.is_company_boss(company_id));

-- 14.4 Invitations Policies
create policy "Boss can view company invitations"
on public.invitations for select
to authenticated
using (public.is_company_boss(company_id));

create policy "Boss can create invitations"
on public.invitations for insert
to authenticated
with check (public.is_company_boss(company_id));

create policy "Boss can update/revoke invitations"
on public.invitations for update
to authenticated
using (public.is_company_boss(company_id))
with check (public.is_company_boss(company_id));

-- 14.5 Boss Recovery Codes (Strict Service-Role Protection)
-- Direct client access (anon and authenticated) is completely revoked.
-- Verification occurs strictly through authenticated server-side endpoints.
revoke all on public.boss_recovery_codes from public, anon, authenticated;

-- 14.6 Password Recovery Requests Policies
create policy "Boss can view recovery requests"
on public.password_recovery_requests for select
to authenticated
using (public.is_company_boss(company_id));

-- Direct insert/update of recovery tokens is handled via service-role on server
revoke all on public.password_recovery_requests from public, anon;

-- 14.7 Security Audit Logs Policies
create policy "Boss can view company audit logs"
on public.security_audit_logs for select
to authenticated
using (public.is_company_boss(company_id));

-- Prevent client insertion or manipulation of audit records
revoke all on public.security_audit_logs from public, anon;
