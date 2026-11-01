# SITEPOINT 2.0 — Audit fixes applied to this source snapshot

## Changes

1. `supabase/migrations/00015_persistent_notifications.sql`
   - Replaced the partial unique deduplication index with an unconditional UNIQUE constraint on
     `(company_id, recipient_user_id, dedup_key)`. PostgreSQL permits multiple NULL values by default,
     and this gives PostgREST a conflict target matching the application's `onConflict` columns.
   - This is the corrected migration for a fresh database install or a database where 00015 has NOT
     yet been applied. Do not edit an already-applied migration in production history.

2. `supabase/migrations/00017_notifications_dedup_upsert_compat.sql`
   - Forward-only upgrade for databases where the previous 00015 partial index is already present.
   - Checks the table/column, preflights duplicate non-NULL dedup keys, adds the full unique constraint,
     then drops only the old partial index. Runs in a transaction and does not delete notification rows.
   - Version 00017 is used because a separate candidate 00016 stock-hardening SQL file already exists
     in the working materials and its deployment status must be reconciled first.

3. `server/services/notificationService.ts`
   - Removed fallback INSERT after failed UPSERT. It could obscure the real upsert error and produce
     duplicate-key errors. The service now logs the original upsert error and returns 0 (notifications
     remain non-blocking).

4. `server/test/resources.test.ts`
   - Added the mandatory reason to the duplicate roll-call test where `present` is changed to `half_day`.

5. `supabase/migrations/00011_phase5b_materials_logistics.sql`
   - Removed the byte-identical duplicate from this source snapshot. Kept
     `00011_materials_management_foundation.sql` as the canonical migration.

## Important deployment notes

- No live Supabase database was accessed or modified.
- No SQL migration was executed against PostgreSQL in this work session.
- Before deployment, inspect actual Supabase migration history and compare the live schema.
- If old 00015 was applied, apply the forward-only 00017 patch through the controlled migration pipeline;
  do not edit the applied 00015 in production.
- If corrected 00015 has not been applied, use the corrected 00015 and do not apply 00017 unnecessarily.
- Reconcile the separate candidate 00016 file before running 00017 so migration numbering/history is unambiguous.
- Automated tests could not be rerun from this extracted archive because dependencies (`node_modules`) are not present.
