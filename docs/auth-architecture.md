# SITEPOINT — Authentication & Organization Architecture

## Phase 2B: Architecture Review & Security Specification

This document details the authentication and multi-tenant organization foundation for SITEPOINT, addressing synthetic login identifiers, role-based access control, cryptographic token storage, password recovery policies, and security audit outcomes.

---

## 1. Authentication Strategy & Security Trade-Off Analysis

### The Requirement
- Roles: **Boss**, **Project Manager (PM)**, **Site Engineer (SE)**.
- A Boss registers the company and invites PMs and SEs.
- Login identifiers are company-generated IDs (e.g., `AKSH-boss@sarjan.com`), which are **not** guaranteed to be active email inboxes with MX records.
- Standard email verification links and "Forgot Password" email delivery mechanisms cannot be assumed to work.
- Passwords must never be stored in plaintext. Service-role keys must never be exposed to the browser.

### Evaluated Approaches

#### Option A: Native Supabase Auth with Server Admin Bridge (RECOMMENDED)
- **Mechanism**:
  - The synthetic identifier is stored in `auth.users.email` with `email_confirm: true` set via server-side Admin API during registration or invitation acceptance.
  - Supabase Auth handles password hashing (bcrypt), salted hash storage, and JWT session issuance securely.
  - Standard client `signInWithPassword({ email: loginIdentifier, password })` works natively without modification.
  - Recovery does not rely on email sending; instead, it uses the server-verified Boss recovery code or Boss-assisted reset token.
- **Security & Reliability Characteristics**:
  - ✅ **Strengths**: Keeps password hashing and session tokens inside Supabase's audited auth engine. Native `auth.uid()` integrates seamlessly with PostgreSQL Row Level Security (RLS). Zero secret leakage (service-role key remains on backend).
  - ⚠️ **Multi-Service Orchestration**: Because GoTrue Auth and Postgres tables are distinct services, registration cannot execute as a single ACID transaction. The server orchestrates creation with strict correlation tracking (`correlationId`) and executes reverse-dependency compensating rollbacks on partial failure.
  - ⚠️ **Trade-off**: Requires email confirmation to be disabled in Supabase Auth settings (`enable_confirmations = false`), or user creation to be mediated by the backend server via `supabase.auth.admin.createUser`.

#### Option B: Completely Custom Password Table & Custom JWT Minting
- **Mechanism**:
  - Manage passwords in a custom `user_credentials` table with Node.js `bcrypt`. Mint custom JWTs signed with Supabase's JWT secret to pass to Supabase client.
- **Security Trade-offs**:
  - ❌ **Weaknesses**: High operational risk. Manually managing password hashing, salt rounds, token rotation, and refresh token lifecycles increases vulnerability surface area. Bypasses Supabase's built-in brute-force protection and session revocation.
  - ❌ **Verdict**: Rejected in favor of Option A.

---

## 2. Organization Schema & Entity Relationship

```
+--------------------------------------------------------------+
|                         companies                            |
| id (PK, UUID), name, slug, created_by (FK -> auth.users)     |
+--------------------------------------------------------------+
                               |
                               | 1:N
                               v
+--------------------------------------------------------------+
|                      company_members                         |
| id (PK), company_id (FK), user_id (FK), role, status         |
| Role: 'boss' | 'project_manager' | 'site_engineer'           |
| Unique Constraint: (company_id, user_id)                     |
| Partial Unique Index: 1 active 'boss' per company            |
+--------------------------------------------------------------+
        ^                                              ^
        |                                              |
+------------------------+             +-------------------------------+
|     user_profiles      |             |          invitations          |
| id (PK -> auth.users)  |             | id (PK), company_id (FK),     |
| login_identifier (LOW) |             | login_identifier (LOW), role, |
| full_name, phone       |             | token_hash (SHA-256),         |
+------------------------+             | expires_at, status            |
                                       +-------------------------------+
```

---

## 3. Cryptographic Token Lifecycle & Security Rules

### A. Invitations
1. A Boss generates an invitation for a Project Manager or Site Engineer with an assigned login identifier (e.g. `se-01@sarjan.com`).
2. The server generates a cryptographically secure random token (32-byte hex string via `crypto.randomBytes(32)`).
3. The server computes the **SHA-256 hash** of the token and writes it to `public.invitations.token_hash`. The plaintext token is **never** written to the database.
4. The invitation link contains the plaintext token in the query parameter. When redeemed, the server re-hashes the input token to query the record.
5. Tokens are single-use, check `expires_at` (default 7 days), and are marked `accepted` or `revoked`.
6. Concurrency Protection: Token redemption must execute an atomic conditional query:
   ```sql
   UPDATE public.invitations 
   SET status = 'accepted', accepted_at = now() 
   WHERE token_hash = $1 AND status = 'pending' AND expires_at > now() 
   RETURNING *;
   ```

### B. Boss Master Recovery Code
1. Upon company registration, the Boss is issued a high-entropy master recovery code (e.g. `SP-XXXX-XXXX-XXXX`).
2. Its **SHA-256 hash** is saved in `public.boss_recovery_codes`. Persistence is **mandatory**: if saving the hash fails, the entire registration is aborted and rolled back. The plaintext code is never returned to the client unless the hash is verified stored.
3. To prevent online brute-force guessing, the table tracks `failed_attempts` and `locked_until`. After 5 consecutive failed attempts, the code is locked for 60 minutes.
4. If the Boss forgets their password, they submit their login identifier and recovery code to the server recovery endpoint. The server verifies the hash, resets the password via Admin API, and invalidates all existing active sessions.
5. Plaintext recovery codes are displayed exactly once at registration and never logged or stored.

### C. PM & Site Engineer Boss-Assisted Recovery
1. If a PM or Site Engineer loses access, they cannot self-recover via email.
2. The Boss logs in and issues a **Boss-Assisted Password Reset Request** from the company member management screen.
3. The server creates a 24-hour expiring single-use reset token in `public.password_recovery_requests` (stored as SHA-256 hash).
4. The Boss conveys the reset link to the engineer, or the Boss can set a one-time temporary password.
5. On completion, existing sessions for the target user are revoked via `supabase.auth.admin.signOut(targetUserId, 'all')`.

---

## 4. Row Level Security (RLS) Policy Matrix

| Table | Operation | Allowed Roles | Enforcement Mechanism |
|---|---|---|---|
| `companies` | SELECT | All active company members | `is_company_member(id)` (bound to `auth.uid()`) |
| `companies` | INSERT | Authenticated user registering company | `created_by = auth.uid()` + atomic `on_company_created_assign_boss` trigger |
| `companies` | UPDATE / DELETE | Company Boss only | `is_company_boss(id)` + `enforce_companies_created_by_immutable` trigger |
| `user_profiles` | SELECT | Self OR verified company teammates | Shared `company_members` join |
| `user_profiles` | UPDATE / INSERT | Self only | `id = auth.uid()` |
| `company_members`| SELECT | Active company members | `is_company_member(company_id)` |
| `company_members`| INSERT | Company Boss only | `is_company_boss(company_id)` AND `role in ('project_manager', 'site_engineer')` |
| `company_members`| UPDATE | Company Boss only | `is_company_boss(company_id)` AND `role in ('project_manager', 'site_engineer')` |
| `company_members`| DELETE | Company Boss only | `is_company_boss(company_id)` |
| `invitations` | ALL | Company Boss only | `is_company_boss(company_id)` |
| `boss_recovery_codes` | ALL | Server Service-Role ONLY | All access revoked from `public`, `anon`, `authenticated` |
| `password_recovery_requests` | SELECT | Company Boss only | `is_company_boss(company_id)` |
| `security_audit_logs` | SELECT | Company Boss only | `is_company_boss(company_id)` |

---

## 5. Risks of Treating Non-Email Identifiers as Supabase Identities

Treating synthetic strings (`AKSH-boss@sarjan.com`) as email identities introduces distinct operational and security risks:

1. **Lack of Mailbox Verification**: Standard email auth relies on proving inbox control. Because no real inbox exists, authentication security depends 100% on password entropy, Boss-issued invitation hashes, and recovery code protection.
2. **Accidental Outbound Transmission**: If third-party SMTP or Supabase default email delivery is enabled, Supabase may dispatch email notifications to external MX records (e.g. `sarjan.com`). If an external actor registers that domain, sensitive project notifications or invitation alerts could leak. Mitigation: disable email confirmations and suppress transactional emails in Supabase settings.
3. **Format Enforcement**: Supabase GoTrue requires RFC 5322 compliance. Every synthetic identifier must contain `@` and a valid domain format (`user@domain.tld`).
4. **Case Normalization**: PostgreSQL `text unique` is case-sensitive by default, whereas Supabase Auth normalizes emails to lowercase. To avoid account collisions and spoofing, `login_identifier` in `user_profiles` is strictly constrained to lowercase (`login_identifier = lower(trim(login_identifier))`).

---

## 6. Migration Execution

To apply Migration 00002 to your Supabase project:
1. Open the **SQL Editor** in the [Supabase Dashboard](https://supabase.com).
2. Paste the contents of `supabase/migrations/00002_auth_and_organization_schema.sql`.
3. Click **Run**.
4. Confirm tables (`companies`, `user_profiles`, `company_members`, `invitations`, `boss_recovery_codes`, `password_recovery_requests`, `security_audit_logs`) and enums (`user_role`, `member_status`, `invitation_status`) are created with RLS enabled.
