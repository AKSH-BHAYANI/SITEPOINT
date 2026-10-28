-- ==============================================================================
-- SITEPOINT — Migration 00001: Initial Schema Foundation
-- ==============================================================================
-- Phase: 2A (Database Foundation)
-- Description:
--   Establishes required database extensions, global utility functions,
--   and Row Level Security (RLS) standards.
--
-- Strict Scope Discipline:
--   NO business tables (companies, profiles, sites, tasks, inventory) are created here.
--   Business tables will be introduced sequentially in Phase 2B+ migrations.
-- ==============================================================================

-- 1. Essential PostgreSQL Extensions
-- 'pgcrypto' provides secure random UUID generation (gen_random_uuid())
create extension if not exists "pgcrypto" with schema extensions;

-- 2. Standardized Timestamp Trigger Function
-- Automatically updates 'updated_at' column to CURRENT_TIMESTAMP on record modification.
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.timezone('utc'::pg_catalog.text, pg_catalog.now());
  return new;
end;
$$;

comment on function public.handle_updated_at() is 
  'Trigger function to automatically set updated_at column to current UTC timestamp.';

revoke execute on function public.handle_updated_at() from public, anon;
grant execute on function public.handle_updated_at() to authenticated;

-- 3. Row Level Security (RLS) Architecture Architecture & Guidelines
--
-- All future tables in SITEPOINT must strictly enforce RLS to isolate tenant data:
--
-- Guideline 1: Every table MUST enable RLS immediately upon creation:
--   ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;
--
-- Guideline 2: Restrict default permissions (Least Privilege):
--   REVOKE ALL ON <table_name> FROM public;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON <table_name> TO authenticated;
--
-- Guideline 3: Tenant Isolation Policy Pattern:
--   CREATE POLICY "Users can only access records in their company"
--   ON <table_name>
--   FOR ALL
--   TO authenticated
--   USING (
--     company_id in (
--       select company_id from public.company_members
--       where user_id = auth.uid()
--     )
--   );
--
-- Guideline 4: Service Role Key Isolation:
--   The SUPABASE_SERVICE_ROLE_KEY bypasses RLS and is restricted to trusted
--   server-side scripts only. It must NEVER be provided to client applications.
-- ==============================================================================
