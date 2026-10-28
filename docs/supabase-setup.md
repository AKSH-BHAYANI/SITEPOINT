# SITEPOINT — Supabase Setup & Migration Guide

## Phase 2A: Database Foundation Overview

SITEPOINT uses **Supabase** (managed PostgreSQL with built-in Auth and Realtime capabilities) for persistence and access control. This document provides step-by-step instructions for provisioning a project, configuring local environment variables, and managing SQL migrations safely.

---

## 1. Creating a Supabase Project

1. Log in to [Supabase](https://supabase.com) and navigate to the dashboard.
2. Click **New Project**.
3. Configure project details:
   - **Name:** `sitepoint-production` (or `sitepoint-dev` for local development).
   - **Database Password:** Generate a secure password and store it safely in a password manager.
   - **Region:** Select a region close to your primary construction sites / users (e.g., `us-east-1` or `eu-central-1`).
4. Wait for database provisioning to complete (typically 1–2 minutes).

---

## 2. Retrieving API Credentials

In the Supabase Project Dashboard, go to **Project Settings > API**:

| Key | Client Safe? | Purpose | Where to Configure |
|---|---|---|---|
| **Project URL** | Yes | Base URL for API calls | `VITE_SUPABASE_URL` |
| **anon / public key** | Yes | Browser-safe public API access | `VITE_SUPABASE_ANON_KEY` |
| **service_role key** | **NO (SECRET)** | Bypasses Row Level Security (RLS) | `SUPABASE_SERVICE_ROLE_KEY` |

> ⚠️ **CRITICAL SECURITY REQUIREMENT:**
> - `SUPABASE_SERVICE_ROLE_KEY` must **NEVER** be prefixed with `VITE_`.
> - It must **NEVER** be imported into any `/src` client files.
> - Client requests must always use the browser-safe client configured in `src/lib/supabase.ts`.

---

## 3. Configuring Local Environment Variables

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Replace placeholder values with your project credentials:
   ```env
   # Frontend Public Keys (Client-safe)
   VITE_SUPABASE_URL="https://your-project-id.supabase.co"
   VITE_SUPABASE_ANON_KEY="eyJhbGciOi..."

   # Backend Private Keys (Server-side ONLY)
   SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOi..."
   ```
3. Verify `.env` is ignored by git:
   ```bash
   git status --ignored
   ```
   Ensure `.env` appears in the ignored files list. Never commit `.env` to GitHub.

---

## 4. Applying SQL Migrations

SITEPOINT tracks database changes as version-controlled SQL files located in `supabase/migrations/`.

### Method A: Via Supabase Dashboard (Recommended for Quick Setup)
1. In the Supabase Dashboard, open **SQL Editor**.
2. Click **New Query**.
3. Copy and paste the contents of `supabase/migrations/00001_initial_schema_foundation.sql`.
4. Click **Run**.
5. Verify in **Database > Functions** that `handle_updated_at` exists and extension `pgcrypto` is active.

### Method B: Via Supabase CLI (Recommended for CI/CD)
1. Install Supabase CLI:
   ```bash
   npm install -g supabase
   ```
2. Link your local project:
   ```bash
   supabase login
   supabase link --project-ref your-project-id
   ```
3. Push migrations to remote database:
   ```bash
   supabase db push
   ```

---

## 5. PostgreSQL Row Level Security (RLS) & Access Control Strategy

Before introducing company and site tables in future phases, the following security architecture will be enforced:

1. **Default Deny:**
   Every newly created table must execute `ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;`. By default, no user has access to rows unless an explicit policy grants it.
2. **Tenant Isolation:**
   Each data record is associated with a `company_id`. Queries automatically filter by the authenticated user's organization:
   ```sql
   CREATE POLICY "Tenant isolation for workers"
   ON public.workers
   FOR ALL
   TO authenticated
   USING (
     company_id IN (
       SELECT company_id FROM public.company_members WHERE user_id = auth.uid()
     )
   );
   ```
3. **Role-Based Permissions (RBAC):**
   Future phases will define roles (`boss`, `project_manager`, `site_engineer`). High-privilege mutations (e.g., deleting a site or modifying company billing) will require role verification in the policy:
   ```sql
   USING (
     EXISTS (
       SELECT 1 FROM public.company_members
       WHERE user_id = auth.uid() AND role IN ('boss', 'project_manager')
     )
   );
   ```

---

## 6. Verification Checklist

- [x] `@supabase/supabase-js` client installed.
- [x] Client configuration isolated in `src/lib/supabase.ts` (safe fallback when unconfigured).
- [x] Server-authoritative client isolated in `server/lib/supabase.ts` with browser execution guard.
- [x] Migration directory `supabase/migrations/` established with `00001_initial_schema_foundation.sql`.
- [x] Zero real secrets committed or hardcoded.
