-- ==============================================================================
-- SITEPOINT — Migration 00003: Service-Role Table Grants
-- ==============================================================================
-- Phase: 2C (Secure Authentication Foundation - Permission Hardening)
-- Description:
--   Establishes explicit, idempotent table-level grants for the Supabase
--   service_role role on tables accessed by backend administrative handlers.
--
-- Context & Troubleshooting History:
--   During Phase 2C troubleshooting, manual table grants were applied directly
--   to the live database to permit server-side PostgREST operations using the
--   service_role key. This migration codifies those grants permanently so fresh
--   environments and downstream automated setups reproduce the required
--   permissions reliably after running migrations 00001 and 00002.
--
-- Security Discipline & Least Privilege:
--   1. Applied exclusively to the 'service_role' PostgreSQL role.
--   2. NO grants or elevated privileges are given to 'anon' or 'authenticated'.
--   3. Restricts privileges strictly to the DML operations required by the backend
--      server code (registration, session verification, recovery code hash storage,
--      audit logging, and compensating rollback cleanup).
--   4. Excludes hypothetical or future privileges:
--      - 'SELECT' is omitted from 'boss_recovery_codes' because no current route
--        reads stored recovery hashes (recovery verification will be introduced in
--        a future phase with its own audited grant).
--      - 'SELECT' is omitted from 'security_audit_logs' because audit logs are
--        append-only from the server side during registration and not queried by
--        current backend endpoints.
--   5. RLS policies, triggers, table schemas, and data structures are untouched.
-- ==============================================================================

-- 1. Ensure Schema Usage for service_role
grant usage on schema public to service_role;

-- 2. Companies Table Grants
-- Required by server:
--   - SELECT: Pre-flight slug collision check in registration; session verification join
--   - INSERT: Provisioning new company record during Boss registration (returning id, name, slug)
--   - DELETE: Compensating rollback cleanup on partial registration failure
grant select, insert, delete on table public.companies to service_role;

-- 3. User Profiles Table Grants
-- Required by server:
--   - SELECT: Pre-flight login identifier collision check; profile lookup in /api/auth/me
--   - INSERT: Provisioning user profile record during Boss registration
--   - DELETE: Compensating rollback cleanup on partial registration failure
grant select, insert, delete on table public.user_profiles to service_role;

-- 4. Company Members Table Grants
-- Required by server:
--   - SELECT: Membership and role resolution in /api/auth/me
--   - DELETE: Explicit membership cleanup during compensating rollback
-- Note: Direct member insertion is performed by the database trigger on companies.
grant select, delete on table public.company_members to service_role;

-- 5. Boss Recovery Codes Table Grants
-- Note: 'anon' and 'authenticated' remain completely revoked (enforced in Migration 00002).
-- Required by server:
--   - INSERT: Mandatory persistence of SHA-256 recovery code hash during Boss registration
--   - DELETE: Compensating rollback cleanup on partial registration failure
-- Note: SELECT is deliberately omitted; current Phase 2C code does not read recovery codes.
grant insert, delete on table public.boss_recovery_codes to service_role;

-- 6. Security Audit Logs Table Grants
-- Note: Direct client modification remains revoked (enforced in Migration 00002).
-- Required by server:
--   - INSERT: Recording COMPANY_REGISTERED audit trail event during Boss registration
--   - DELETE: Compensating rollback cleanup of uncommitted attempt logs
-- Note: SELECT is deliberately omitted; current Phase 2C code does not query audit logs.
grant insert, delete on table public.security_audit_logs to service_role;
